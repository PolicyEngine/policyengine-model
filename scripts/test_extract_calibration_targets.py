"""
Property, regression, and differential tests for extract_calibration_targets.

Run:
    CALIBRATION_DIAGNOSTICS=PATH/TO/calibration_diagnostics.json \
        uvx --with hypothesis pytest scripts/test_extract_calibration_targets.py \
        -q -p no:cacheprovider

The release tests run offline: fetches are served from byte-exact copies of
the pinned release's manifests in fixtures/us_calibration_release/, and any
other network access fails the test. CALIBRATION_DIAGNOSTICS (the release's
calibration_diagnostics.json, which stays outside the repository) adds the
differential check that the script reproduces the committed
src/data/calibrationTargets.json in full. POLICYENGINE_BUNDLE_MANIFEST (an
installed policyengine/data/bundle/manifest.json) adds the check that the
bundle fixture is that manifest's US pin.

Fixture provenance:
- bundle_manifest_us.json: policyengine 6.20.3's bundle manifest reduced to
  ``bundle_version`` and the ``data_releases.us`` fields the script reads.
- release_manifest.json, build_manifest.json, parent_release_manifest.json:
  the files at the pinned revision in the pinned release folder.
- pre_migration/: the release manifest and build manifest the same build had
  before it moved into its release folder (the pinned release manifest's
  ``migrated_from``). The script must refuse them.
The manifests carry frozen build ids and, in the parent release manifest's
build provenance, older names; the script reads none of those fields, and
nothing in fixtures/ is rendered.
"""

import copy
import hashlib
import json
import os
import subprocess
import sys
import urllib.request

import pytest
from hypothesis import given, settings, strategies as st

sys.path.insert(0, os.path.dirname(__file__))
import extract_calibration_targets as ect  # noqa: E402
from extract_calibration_targets import (  # noqa: E402
    HEADER_KEYS,
    LEVEL_KEYS,
    ReleaseMismatch,
    UnsupportedDiagnostics,
    display_source,
    extract,
)

COMMITTED = os.path.join(
    os.path.dirname(__file__), "..", "src", "data", "calibrationTargets.json"
)
FIXTURES = os.path.join(os.path.dirname(__file__), "fixtures", "us_calibration_release")
BUNDLE_FIXTURE = os.path.join(FIXTURES, "bundle_manifest_us.json")
PINNED_BUILD = "populace-us-2024-spm-20260915"
PINNED_REVISION = "0ff35303e4e5c10bf1cfb2da8f65c83d7dfa9ab3"
RELEASE_FOLDER = f"releases/microcosm-us-2024-national/{PINNED_BUILD}"
HF_DATASET = "https://huggingface.co/datasets/policyengine/populace-us"
# Where policyengine.py 6.20.3 reads the pinned release: data_package's
# release_manifest_revision and the build's own folder.
PINNED_BASE = f"{HF_DATASET}/resolve/{PINNED_REVISION}/{RELEASE_FOLDER}/"
MANIFEST_FILES = ("release_manifest.json", "build_manifest.json", "parent_release_manifest.json")

FAMILIES = ["irs_soi", "census_pep", "usda_snap"]
TABLES = ["Table A", "Table B"]
SUFFIXES = ["amount", "return_count", "population"]
CONCEPTS = ["concept_a", "concept_b"]
GEO_LEVELS = ["country", "state", "congressional_district"]

BEA = "bea | T | f | 2024 | https://example.org/bea"
IRS_US_TOTAL = (
    "irs_soi | Historic Table 2 state data, United States total | f.csv | 2022 | "
    "https://example.org/irs"
)


def within_share(rows):
    hits = sum(
        1
        for r in rows
        if isinstance(r, dict)
        and isinstance(r.get("relative_error"), (int, float))
        and not isinstance(r.get("relative_error"), bool)
        and abs(r["relative_error"]) <= 0.10
    )
    return hits / max(len(rows), 1)


def wrap(rows, **overrides):
    """Schema-5 diagnostics whose stated totals agree with ``rows``."""
    diag = {
        "schema_version": 5,
        "weight_entity": "household",
        "n_records": 1000,
        "fraction_within_10pct": within_share(rows),
        "targets": rows,
        **overrides,
    }
    diag.setdefault("target_surface", {"n_targets": len(rows), "n_records": diag["n_records"]})
    return diag


def target(name="a.amount@2024", source=BEA, level="country", concept="c", **extra):
    """A valid administrative target."""
    return {
        "name": name,
        "source": source,
        "metadata": {
            "ledger_geography_level": level,
            "ledger_measure_concept": concept,
            "ledger_measure_unit": "usd",
        },
        "target": 1.0,
        "relative_error": 0.0,
        "period": 2024,
        **extra,
    }


def internal(**extra):
    """A valid build-internal constraint."""
    return {
        "name": "selection_mass_protection.keogh_distributions@0",
        "source": "Locked-source mass measured on the base pool",
        "metadata": {"target_role": "selection_mass_protection"},
        "target": 5.0,
        "relative_error": 0.0,
        "period": 0,
        **extra,
    }


def without(row, key):
    return {k: v for k, v in row.items() if k != key}


def with_metadata(row, **changes):
    return {**row, "metadata": {**row["metadata"], **changes}}


@st.composite
def diagnostics(draw, url_variants=("",)):
    """Schema-5 diagnostics; each administrative row's citation URL is its
    family's URL plus one of ``url_variants``."""
    n = draw(st.integers(min_value=1, max_value=60))
    rows = []
    for i in range(n):
        family = draw(st.sampled_from(FAMILIES))
        table = draw(st.sampled_from(TABLES))
        suffix = draw(st.sampled_from(SUFFIXES))
        if draw(st.booleans()) and draw(st.booleans()):
            source = "Locked-source mass (internal)"
            metadata = {"target_role": "selection_mass_protection"}
            period = 0
        else:
            url = f"https://example.org/{family}{draw(st.sampled_from(url_variants))}"
            source = f"{family} | {table} | file.csv | 2024 | {url}"
            metadata = {
                "ledger_geography_level": draw(st.sampled_from(GEO_LEVELS)),
                "ledger_measure_concept": f"{family}.{draw(st.sampled_from(CONCEPTS))}",
                "ledger_measure_unit": draw(st.sampled_from(["usd", "count"])),
                "ledger_domain": draw(st.sampled_from(["all_returns", "itemizers", None])),
            }
            period = draw(st.sampled_from([2024, 2023]))
        rows.append(
            {
                "name": f"{family}.{table}.{i}.{suffix}@2024",
                "source": source,
                "metadata": metadata,
                "target": draw(st.floats(min_value=-1e12, max_value=1e12, allow_nan=False)),
                "relative_error": draw(st.floats(min_value=-5, max_value=5, allow_nan=False)),
                "period": period,
            }
        )
    return wrap(rows, n_records=draw(st.integers(1, 10**6)))


@settings(max_examples=300, deadline=None)
@given(diagnostics())
def test_groups_partition_the_targets(diag):
    out = extract(diag)
    assert out["totalTargets"] == len(diag["targets"])
    assert sum(r["targetCount"] for r in out["targets"]) == out["totalTargets"]
    assert sum(out["levelCounts"].values()) == out["totalTargets"]
    assert set(out["levelCounts"]) == set(LEVEL_KEYS)
    for level in LEVEL_KEYS:
        key = f"{level}Count"
        assert sum(r[key] for r in out["targets"]) == out["levelCounts"][level]
    for r in out["targets"]:
        assert r["targetCount"] == sum(r[f"{level}Count"] for level in LEVEL_KEYS)
        assert r["targetCount"] > 0


@settings(max_examples=300, deadline=None)
@given(diagnostics())
def test_group_keys_are_unique_and_sorted(diag):
    rows = extract(diag)["targets"]
    keys = [
        (r["sourceFamily"], r["sourceTable"], r["measureConcept"] or "", r["concept"])
        for r in rows
    ]
    assert len(keys) == len(set(keys))
    assert keys == sorted(keys)


@settings(max_examples=300, deadline=None)
@given(diagnostics())
def test_within_ten_percent_share_matches_a_recount(diag):
    out = extract(diag)
    within = sum(1 for t in diag["targets"] if abs(t["relative_error"]) <= 0.10)
    assert out["withinTenPctShare"] == round(within / len(diag["targets"]), 4)
    assert 0 <= out["withinTenPctShare"] <= 1
    for r in out["targets"]:
        assert 0 <= r["withinTenPctShare"] <= 1


@settings(max_examples=300, deadline=None)
@given(diagnostics())
def test_national_value_only_for_a_single_national_row(diag):
    for r in extract(diag)["targets"]:
        if r["nationalCount"] != 1:
            assert r["nationalValue"] is None


@settings(max_examples=300, deadline=None)
@given(diagnostics())
def test_extract_is_deterministic_and_order_invariant(diag):
    first = extract(diag)
    reordered = {**diag, "targets": list(reversed(diag["targets"]))}
    second = extract(reordered)
    # nationalValue is only set when a group has exactly one national row,
    # so every field is independent of input order.
    assert json.dumps(first, sort_keys=True) == json.dumps(second, sort_keys=True)


def outcome(diag):
    """extract()'s result, or the refusal it raises, as comparable text."""
    try:
        return ("extracted", json.dumps(extract(diag), sort_keys=True))
    except UnsupportedDiagnostics as error:
        return ("refused", str(error))


@settings(max_examples=300, deadline=None)
@given(diagnostics(url_variants=("", "/other")), st.data())
def test_any_row_order_gives_the_same_result_when_groups_cite_several_urls(diag, data):
    # Families draw two URLs here, so a group can cite both; the output (or
    # the refusal) must not depend on which row comes first.
    shuffled = {**diag, "targets": data.draw(st.permutations(diag["targets"]))}
    assert outcome(diag) == outcome(shuffled)


TWO_URLS = ("https://example.org/first", "https://example.org/second")


@pytest.mark.parametrize("urls", [TWO_URLS, TWO_URLS[::-1]], ids=["first-second", "second-first"])
def test_rejects_a_group_that_cites_two_urls_in_either_order(urls):
    # Both rows share family, table, measure concept and name suffix, so they
    # form one group; the page can link only one source for it.
    rows = [
        target("a.us.amount@2024", f"bea | T | f | 2024 | {urls[0]}"),
        target("b.us.amount@2024", f"bea | T | f | 2024 | {urls[1]}"),
    ]
    with pytest.raises(UnsupportedDiagnostics) as error:
        extract(wrap(rows))
    # The refusal names both URLs, sorted, whatever the row order.
    assert repr(list(TWO_URLS)) in str(error.value)


def test_a_group_citing_one_url_keeps_it():
    rows = [
        target("a.us.amount@2024", f"bea | T | f1 | 2024 | {TWO_URLS[0]}"),
        target("b.us.amount@2024", f"bea | T | f2 | 2023 | {TWO_URLS[0]}"),
    ]
    (group,) = extract(wrap(rows))["targets"]
    assert group["sourceUrl"] == TWO_URLS[0]
    assert group["targetCount"] == 2


def test_same_name_suffix_with_different_concepts_stays_separate():
    # Shipped case: two national IRS rows in one table both end in
    # .return_count but measure all returns and EITC returns respectively.
    out = extract(
        wrap(
            [
                target("irs.us.all.return_count@2024", IRS_US_TOTAL,
                       concept="irs_soi.individual_income_tax_returns"),
                target("irs.us.eitc.return_count@2024", IRS_US_TOTAL,
                       concept="irs_soi.returns_with_earned_income_credit"),
            ]
        )
    )
    assert len(out["targets"]) == 2
    assert {r["measureConcept"] for r in out["targets"]} == {
        "irs_soi.individual_income_tax_returns",
        "irs_soi.returns_with_earned_income_credit",
    }
    assert all(r["nationalValue"] == 1.0 for r in out["targets"])


def test_internal_constraint_is_counted_as_other():
    out = extract(wrap([target(), internal()]))
    assert out["levelCounts"] == {"national": 1, "state": 0, "district": 0, "other": 1}
    families = {r["sourceFamily"] for r in out["targets"]}
    assert families == {"bea", "policyengine_build"}


def test_ten_percent_exactly_counts_as_within():
    # The calibrator counts abs(relative_error) <= 0.10 as within tolerance.
    rows = [target(relative_error=0.10), target("b.amount@2024", relative_error=-0.10),
            target("c.amount@2024", relative_error=0.1000001)]
    out = extract(wrap(rows))
    assert out["withinTenPctShare"] == round(2 / 3, 4)
    assert out["targets"][0]["withinTenPctShare"] == round(2 / 3, 4)


def test_internal_constraint_keeps_its_family_whatever_its_source_looks_like():
    row = internal(source="bea | T | f | 2024 | https://example.org/bea")
    out = extract(wrap([target(), row]))
    families = sorted(r["sourceFamily"] for r in out["targets"])
    assert families == ["bea", "policyengine_build"]


def test_source_text_cites_microcosm_issues_by_the_current_repository_name():
    row = internal(source="Locked-source mass (PolicyEngine/populace#445; #434 protect-swap)")
    out = extract(wrap([target(), row]))
    tables = {r["sourceTable"] for r in out["targets"]}
    assert "Locked-source mass (PolicyEngine/microcosm#445; #434 protect-swap)" in tables
    assert not any("populace" in t.lower() for t in tables)


@given(st.text(max_size=40), st.text(max_size=40))
def test_display_source_renames_only_the_repository_path(before, after):
    # Text around a citation is kept; a second pass changes nothing.
    text = f"{before}PolicyEngine/populace#7{after}"
    shown = display_source(text)
    assert shown.startswith(display_source(before))
    assert "PolicyEngine/microcosm#7" in shown
    assert display_source(shown) == shown


def test_empty_domain_is_treated_as_no_domain():
    out = extract(wrap([with_metadata(target(), ledger_domain="")]))
    assert out["targets"][0]["domain"] is None


def test_rejects_the_legacy_local_area_schema():
    # Shape of the July 2026 ACS local-area release's
    # calibration_diagnostics.json: no schema_version, `households` instead of
    # n_records, and targets without metadata or relative_error.
    legacy = {
        "households": 1588854,
        "n_targets": 2,
        "targets": [
            {"name": "pop_cd_0101", "target": 1.0, "compiled_target": 1.0,
             "initial_estimate": 1.0, "final_estimate": 1.0},
            {"name": "pop_state_01", "target": 2.0, "compiled_target": 2.0,
             "initial_estimate": 2.0, "final_estimate": 2.0},
        ],
    }
    with pytest.raises(UnsupportedDiagnostics):
        extract(legacy)


@pytest.mark.parametrize("bad", [[], None, "x", 5])
def test_rejects_diagnostics_that_are_not_an_object(bad):
    with pytest.raises(UnsupportedDiagnostics):
        extract(bad)


@pytest.mark.parametrize(
    "overrides",
    [
        {"schema_version": 4},
        {"schema_version": None},
        {"schema_version": True},
        {"schema_version": [5]},
        {"schema_version": 5.0},
        {"weight_entity": "person"},
        {"n_records": None},
        {"n_records": 0},
        {"n_records": True},
        {"n_records": 1000.0},
        {"targets": []},
        {"targets": {}},
    ],
)
def test_rejects_unsupported_top_level_fields(overrides):
    with pytest.raises(UnsupportedDiagnostics):
        extract(wrap([target()], **overrides))


@pytest.mark.parametrize(
    "bad",
    [
        # relative_error is required: a missing one would count as a miss
        without(target(), "relative_error"),
        target(relative_error=None),
        target(relative_error=float("nan")),
        target(relative_error=True),
        # target values must be finite, non-boolean numbers
        target(target=True),
        target(target=float("nan")),
        target(target=float("inf")),
        target(target="1.0"),
        target(target=None),
        # names and sources must be non-empty
        target(name=""),
        target(source=" "),
        # the final name segment is the group's concept suffix
        target(name="@2024"),
        target(name="a.b.@2024"),
        # an administrative citation must be 'family | table | file | vintage |
        # url': anything else would be filed as build-internal or mis-linked
        target(source="bea | T | f | 2024"),
        target(source="bea | T | x | f | 2024 | https://example.org/bea"),
        target(source="bea |  | f | 2024 | https://example.org/bea"),
        target(source="bea | T | f | 2024 | not-a-url"),
        target(source="PolicyEngine Ledger source-backed fact"),
        # administrative targets need a measure concept, a unit, and a year
        with_metadata(target(), ledger_measure_concept=None),
        with_metadata(target(), ledger_measure_concept=""),
        with_metadata(target(), ledger_measure_concept="c "),
        with_metadata(target(), ledger_measure_unit="euros"),
        with_metadata(target(), ledger_measure_unit=None),
        with_metadata(target(), ledger_measure_unit=["usd"]),
        {**target(), "metadata": without(target()["metadata"], "ledger_measure_unit")},
        with_metadata(target(), ledger_domain=["all_returns"]),
        target(period=0),
        target(period=None),
        target(period=True),
        target(period=-1),
        target(period=2024.0),
        target(period=1),
        target(period=20240),
        # geography must be recognised, or the row must declare an internal role
        target(level="county"),
        with_metadata(target(), ledger_geography_level=None),
        {**target(), "metadata": None},
        {**target(), "metadata": []},
        internal(metadata={"target_role": "something_new"}),
        internal(metadata={"target_role": ["selection_mass_protection"]}),
        # an administrative row cannot pass as internal by losing its geography
        # and gaining the internal role
        {**target(), "metadata": {**without(target()["metadata"], "ledger_geography_level"),
                                  "target_role": "selection_mass_protection"}},
        "not a target",
    ],
)
def test_rejects_malformed_targets(bad):
    with pytest.raises(UnsupportedDiagnostics):
        extract(wrap([target("ok.amount@2024"), bad]))


def test_missing_measure_concept_cannot_merge_groups():
    # Dropping the concept from the shipped all-returns/EITC pair used to
    # merge them into one "return_count" group; now it is refused.
    rows = [
        with_metadata(target("irs.us.all.return_count@2024", IRS_US_TOTAL), ledger_measure_concept=None),
        with_metadata(target("irs.us.eitc.return_count@2024", IRS_US_TOTAL), ledger_measure_concept=None),
    ]
    with pytest.raises(UnsupportedDiagnostics):
        extract(wrap(rows))


def test_rejects_totals_that_disagree_with_the_targets():
    rows = [target(), target("b.amount@2024")]
    # a truncated or padded list no longer matches the stated target count
    with pytest.raises(UnsupportedDiagnostics):
        extract(wrap(rows, target_surface={"n_targets": 3, "n_records": 1000}))
    with pytest.raises(UnsupportedDiagnostics):
        extract(wrap(rows, target_surface=None))
    # the household count must match the constraint matrix's
    with pytest.raises(UnsupportedDiagnostics):
        extract(wrap(rows, target_surface={"n_targets": 2, "n_records": 999}))
    # the stated fit share must equal a recount
    with pytest.raises(UnsupportedDiagnostics):
        extract(wrap(rows, fraction_within_10pct=0.5))
    with pytest.raises(UnsupportedDiagnostics):
        extract(wrap(rows, fraction_within_10pct=None))
    # duplicate rows would be double-counted
    with pytest.raises(UnsupportedDiagnostics):
        extract(wrap([target(), target()]))


# --- The pinned release, offline -------------------------------------------


def fixture_bytes(name: str) -> bytes:
    with open(os.path.join(FIXTURES, name), "rb") as f:
        return f.read()


def fixture_json(name: str):
    return json.loads(fixture_bytes(name))


def committed():
    with open(COMMITTED) as f:
        return json.load(f)


def sha(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


class Release:
    """Serves the pinned release's files by URL; any other fetch fails."""

    def __init__(self, base: str = PINNED_BASE):
        self.files = {base + name: fixture_bytes(name) for name in MANIFEST_FILES}
        self.requested: list[str] = []

    def fetch(self, url: str) -> bytes:
        self.requested.append(url)
        if url not in self.files:
            raise AssertionError(f"unexpected fetch of {url}")
        return self.files[url]


@pytest.fixture
def release(monkeypatch):
    served = Release()
    monkeypatch.setattr(ect, "fetch_bytes", served.fetch)

    def no_network(*args, **kwargs):
        raise AssertionError("network access in an offline test")

    monkeypatch.setattr(urllib.request, "urlopen", no_network)
    monkeypatch.setattr(subprocess, "check_output", no_network)
    return served


@pytest.fixture
def bundle():
    return fixture_json("bundle_manifest_us.json")


def test_reads_each_manifest_where_the_bundle_pins_it(release, bundle):
    located = ect.locate(ect.resolve_pin(bundle))
    # The release folder at data_package.release_manifest_revision, not the
    # build id as both revision and path.
    assert release.requested == [PINNED_BASE + name for name in MANIFEST_FILES]
    assert located.diagnostics.url == PINNED_BASE + "calibration_diagnostics.json"
    assert located.diagnostics.sha256 == (
        bundle["data_releases"]["us"]["datasets"]["calibration_diagnostics"]["sha256"]
    )
    # Every release field of the committed JSON, without the diagnostics.
    assert located.header == {key: committed()[key] for key in HEADER_KEYS}


def test_pre_migration_manifests_explain_the_two_build_manifest_hashes(bundle):
    pinned = fixture_json("release_manifest.json")
    old_release = fixture_bytes("pre_migration/release_manifest.json")
    old_build = fixture_bytes("pre_migration/build_manifest.json")
    new_build = fixture_bytes("build_manifest.json")
    # The pinned release manifest records the manifest it replaced ...
    assert sha(old_release) == pinned["migrated_from"]["release_manifest_sha256"]
    # ... which recorded the old build manifest, while the pinned release and
    # the bundle record the rewritten one.
    assert json.loads(old_release)["artifacts"]["build_manifest"]["sha256"] == sha(old_build)
    recorded = pinned["artifacts"]["build_manifest"]["sha256"]
    assert recorded == sha(new_build) != sha(old_build)
    assert recorded == bundle["data_releases"]["us"]["datasets"]["build_manifest"]["sha256"]
    # The rewrite moved the build's name into the folder layout; the
    # calibration the page reports is the same.
    assert json.loads(old_build)["calibration"] == json.loads(new_build)["calibration"]


@pytest.mark.parametrize(
    "name", ["release_manifest.json", "build_manifest.json"]
)
def test_refuses_the_pre_migration_manifest_at_the_pinned_location(release, bundle, name):
    release.files[PINNED_BASE + name] = fixture_bytes(f"pre_migration/{name}")
    with pytest.raises(ReleaseMismatch):
        ect.locate(ect.resolve_pin(bundle))


def test_refuses_a_parent_release_manifest_that_does_not_match_its_hash(release, bundle):
    url = PINNED_BASE + "parent_release_manifest.json"
    release.files[url] = release.files[url].replace(b"2026-07-28T03", b"2026-07-29T03")
    with pytest.raises(ReleaseMismatch, match="sha256"):
        ect.locate(ect.resolve_pin(bundle))


def _set(record: dict, path: tuple, value):
    for key in path[:-1]:
        record = record[key]
    record[path[-1]] = value


@pytest.mark.parametrize(
    "path, value",
    [
        (("datasets", "build_manifest", "sha256"), "0" * 64),
        (("datasets", "calibration_diagnostics", "sha256"), "0" * 64),
        (("datasets", "calibration_diagnostics", "revision"), PINNED_BUILD),
        (("datasets", "calibration_diagnostics", "path"), "releases/x/calibration_diagnostics.json"),
        (("datasets", "parent_release_manifest", "repo_id"), "policyengine/other"),
        (("certified_data_artifact", "sha256"), "0" * 64),
        (
            ("certified_data_artifact", "uri"),
            f"hf://policyengine/populace-us/{RELEASE_FOLDER}/populace_us_2024.h5@{PINNED_BUILD}",
        ),
        (("data_package", "release_manifest_revision"), None),
        (("data_package", "release_manifest_path"), f"releases/{PINNED_BUILD}/release_manifest.json"),
    ],
)
def test_refuses_a_release_the_bundle_records_differently(release, bundle, path, value):
    changed = copy.deepcopy(bundle)
    _set(changed["data_releases"]["us"], path, value)
    with pytest.raises(ReleaseMismatch):
        ect.locate(ect.resolve_pin(changed))


def test_refuses_diagnostics_that_do_not_match_the_recorded_hash(release, bundle, tmp_path):
    release.files[PINNED_BASE + "calibration_diagnostics.json"] = b"{}"
    with pytest.raises(ReleaseMismatch, match="calibration_diagnostics"):
        ect.generate(bundle)
    other = tmp_path / "calibration_diagnostics.json"
    other.write_bytes(b"{}")
    with pytest.raises(ReleaseMismatch, match="calibration_diagnostics"):
        ect.generate(bundle, diagnostics_path=str(other))


def test_release_override_reads_the_named_build_at_the_given_revision(release, bundle):
    base = f"{HF_DATASET}/resolve/main/{RELEASE_FOLDER}/"
    release.files = {base + name: fixture_bytes(name) for name in MANIFEST_FILES}
    # The bundle's records describe the pinned revision only, so an override
    # is not refused for reading another one.
    located = ect.locate(ect.resolve_pin(bundle, PINNED_BUILD, "main"))
    assert release.requested == [base + name for name in MANIFEST_FILES]
    header = {key: committed()[key] for key in HEADER_KEYS}
    assert located.header == {**header, "policyenginePackageVersion": None}


def test_release_override_refuses_a_manifest_for_another_build(release, bundle):
    url = f"{HF_DATASET}/resolve/main/releases/microcosm-us-2024-national/other-build/release_manifest.json"
    release.files[url] = fixture_bytes("release_manifest.json")
    with pytest.raises(ReleaseMismatch, match="other-build"):
        ect.locate(ect.resolve_pin(bundle, "other-build"))
    assert release.requested == [url]


def test_bundle_fixture_is_the_installed_bundle_us_pin():
    path = os.environ.get("POLICYENGINE_BUNDLE_MANIFEST")
    if not path:
        pytest.skip("set POLICYENGINE_BUNDLE_MANIFEST to check the bundle fixture")
    with open(path) as f:
        installed = json.load(f)
    fixture = fixture_json("bundle_manifest_us.json")
    assert fixture["bundle_version"] == installed["bundle_version"]
    us = fixture["data_releases"]["us"]
    assert us == {key: installed["data_releases"]["us"][key] for key in us}


@pytest.mark.parametrize("diagnostics_from", ["download", "path"])
def test_script_reproduces_the_committed_json(release, tmp_path, diagnostics_from):
    path = os.environ.get("CALIBRATION_DIAGNOSTICS")
    if not path:
        pytest.skip("set CALIBRATION_DIAGNOSTICS to run the differential check")
    argv = ["--bundle-manifest", BUNDLE_FIXTURE, "--output", str(tmp_path / "out.json")]
    if diagnostics_from == "download":
        with open(path, "rb") as f:
            release.files[PINNED_BASE + "calibration_diagnostics.json"] = f.read()
    else:
        argv += ["--diagnostics", path]
    ect.main(argv)
    with open(tmp_path / "out.json") as f:
        generated = json.load(f)
    expected = committed()
    # Release fields first, for a readable failure; then the whole file.
    assert {k: generated.get(k) for k in HEADER_KEYS} == {k: expected.get(k) for k in HEADER_KEYS}
    assert generated == expected
