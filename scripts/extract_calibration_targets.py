"""
Extract calibration targets from the Microcosm US release used by policyengine.org
and output a grouped JSON for the Calibration page.

Usage:
    uv run --no-project python scripts/extract_calibration_targets.py
    uv run --no-project python scripts/extract_calibration_targets.py \
        --bundle-manifest PATH/TO/policyengine/data/bundle/manifest.json \
        --diagnostics PATH/TO/calibration_diagnostics.json
    uv run --no-project python scripts/extract_calibration_targets.py \
        --release BUILD_ID [--revision REVISION]

Read the US release pin (``data_releases.us``) from the bundle manifest of the
policyengine Python package version used by policyengine.org unless
--bundle-manifest names a file or URL. Every location comes from
that pin, as policyengine.py itself resolves it:

- the release manifest's repository, revision and path from ``data_package``
  (``repo_id``, ``repo_type``, ``release_manifest_revision``,
  ``release_manifest_path``);
- each release file at ``<build folder>/<file>`` and that same revision, the
  way policyengine.py pins a build published in its own folder
  (``releases/<release>/<build>/``);
- the expected repository, path, revision and sha256 of each file from the
  bundle's ``datasets`` records and ``certified_data_artifact`` (``uri`` with
  an ``@revision``). A release manifest whose files disagree with those
  records is refused before anything else is read.

Each file the script downloads (build manifest, parent release manifest,
calibration diagnostics) must match the sha256 the release manifest records,
which the bundle's own records have already confirmed.

A release can inherit its calibration from a parent build (a source-enrichment
release adds input columns without refitting weights). In that case the build
manifest names the parent, the release carries the parent's release manifest,
and the calibration date comes from it.

--release reads another build from the pinned release's folder at --revision
(default ``main``). The bundle records only the pinned build, so an override
is checked against its own release manifest alone and carries no package
version.

Targets are grouped by (source family, source table, measured concept) and
written to src/data/calibrationTargets.json.
"""

import argparse
import hashlib
import json
import math
import os
import subprocess
import urllib.request
from collections import defaultdict
from dataclasses import dataclass
from urllib.parse import quote

# Look up policyengine[models]== in policyengine-api's pyproject.toml.
SITE_PACKAGE_VERSION = "6.25.3"
BUNDLE_MANIFEST_URL = (
    f"https://raw.githubusercontent.com/PolicyEngine/policyengine.py/{SITE_PACKAGE_VERSION}/"
    "src/policyengine/data/bundle/manifest.json"
)
OUTPUT_PATH = os.path.join(
    os.path.dirname(__file__), "..", "src", "data", "calibrationTargets.json"
)
COUNTRY = "us"
# policyengine.py's names for the build-folder layout (provenance/manifest.py).
RELEASES_FOLDER = "releases"
RELEASE_MANIFEST_NAME = "release_manifest.json"
# Revision an override reads when none is given; the publisher writes a build's
# files and manifest in one commit and never changes them, so any revision that
# holds the manifest holds the same files.
OVERRIDE_REVISION = "main"
# Fields of calibrationTargets.json that describe the release rather than the
# targets.
HEADER_KEYS = (
    "releaseId",
    "policyenginePackageVersion",
    "calibrationReleaseId",
    "calibratedAt",
)

# ledger_geography_level values -> page levels.
LEVELS = {
    "country": "national",
    "state": "state",
    "congressional_district": "district",
}
LEVEL_KEYS = ("national", "state", "district", "other")
# Targets with no ledger geography are accepted only when the build marks them
# as one of these internal constraint roles; any other missing or unknown
# geography is an error rather than a silent "build-internal" row.
INTERNAL_TARGET_ROLES = {"selection_mass_protection"}
# Source family the page shows for those internal constraints.
INTERNAL_FAMILY = "policyengine_build"
# calibration_diagnostics.json schema versions this script understands.
SUPPORTED_SCHEMA_VERSIONS = {5}
# ledger_measure_unit values an administrative target may carry.
MEASURE_UNITS = {"usd", "count"}
# Plausible calibration years for an administrative target's period.
CALIBRATION_YEARS = (1990, 2100)


class UnsupportedDiagnostics(ValueError):
    """The diagnostics file is not a schema this extraction understands."""


class ReleaseMismatch(ValueError):
    """A release file or record disagrees with the bundle or release manifest."""


def fetch_bytes(url: str) -> bytes:
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "policyengine-model"})
        with urllib.request.urlopen(req) as resp:
            return resp.read()
    except Exception:
        # Fallback to curl if Python SSL certs aren't configured
        return subprocess.check_output(["curl", "-sfL", url])


def read_source(path_or_url: str) -> bytes:
    if path_or_url.startswith(("http://", "https://")):
        return fetch_bytes(path_or_url)
    with open(path_or_url, "rb") as f:
        return f.read()


def sha256(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


@dataclass(frozen=True)
class FileRef:
    """One file in a Hugging Face repository, pinned to a revision."""

    repo_id: str
    repo_type: str
    path: str
    revision: str | None
    sha256: str | None = None

    @property
    def identity(self) -> tuple:
        return (self.repo_id, self.path, self.revision)

    @property
    def url(self) -> str:
        # As policyengine.py's https_dataset_uri builds it.
        if self.revision is None:
            raise ReleaseMismatch(f"{self.repo_id}/{self.path} has no revision pin")
        prefix = "datasets/" if self.repo_type == "dataset" else ""
        return (
            f"https://huggingface.co/{prefix}{self.repo_id}/resolve/"
            f"{quote(self.revision, safe='')}/{quote(self.path)}"
        )


@dataclass(frozen=True)
class Pin:
    """The release to read: the bundle's pin, or a --release override."""

    build_id: str
    bundle_version: str | None
    manifest: FileRef
    # The bundle's records of the pinned build's files; empty for an override,
    # which the bundle does not describe.
    datasets: dict
    certified: dict | None


def build_folder(manifest_path: str) -> tuple[str, str, str]:
    """(folder, release, build) of a ``releases/<release>/<build>/release_manifest.json`` path."""
    folder, _, name = manifest_path.rpartition("/")
    parts = folder.split("/")
    if name != RELEASE_MANIFEST_NAME or len(parts) != 3 or parts[0] != RELEASES_FOLDER:
        raise ReleaseMismatch(
            f"release manifest path {manifest_path!r} is not "
            f"{RELEASES_FOLDER}/<release>/<build>/{RELEASE_MANIFEST_NAME}"
        )
    return folder, parts[1], parts[2]


def resolve_pin(bundle: dict, release: str | None = None, revision: str | None = None) -> Pin:
    """The US release policyengine.py pins, or an override in the same release folder."""
    entry = bundle["data_releases"][COUNTRY]
    package = entry["data_package"]
    pinned_build = entry["build_id"]
    pinned_revision = package.get("release_manifest_revision")
    if not pinned_revision:
        raise ReleaseMismatch("bundle data_package has no release_manifest_revision")
    _folder, release_name, folder_build = build_folder(package["release_manifest_path"])
    if folder_build != pinned_build:
        raise ReleaseMismatch(
            f"bundle release_manifest_path {package['release_manifest_path']!r} is not "
            f"the folder of the pinned build {pinned_build!r}"
        )
    repo_id = package["repo_id"]
    repo_type = package.get("repo_type") or "model"
    version = bundle.get("bundle_version")
    build = release or pinned_build
    if build == pinned_build and revision in (None, pinned_revision):
        return Pin(
            build_id=pinned_build,
            bundle_version=version,
            manifest=FileRef(
                repo_id,
                repo_type,
                package["release_manifest_path"],
                pinned_revision,
                # Recorded for the local-area release (regional_*); used here
                # if a bundle ever records one for the national release.
                entry.get("source_manifest_sha256"),
            ),
            datasets=entry.get("datasets") or {},
            certified=entry.get("certified_data_artifact"),
        )
    override_revision = revision or OVERRIDE_REVISION
    print(
        f"Note: --release {build} at {override_revision} is not the release "
        f"policyengine.py {version} pins ({pinned_build} at {pinned_revision}); "
        f"its files are checked against its own release manifest only."
    )
    return Pin(
        build_id=build,
        bundle_version=None,
        manifest=FileRef(
            repo_id,
            repo_type,
            f"{RELEASES_FOLDER}/{release_name}/{build}/{RELEASE_MANIFEST_NAME}",
            override_revision,
        ),
        datasets={},
        certified=None,
    )


def _is_bare_file_name(name: str) -> bool:
    # A path segment that cannot step out of the build folder.
    return bool(name) and name not in {".", ".."} and not set(name) & {"/", "\\"}


def release_files(manifest: dict, pin: Pin) -> dict[str, FileRef]:
    """Where each artifact of a build-folder release manifest lives.

    As policyengine.py's ``read_build_folder``: the manifest must name the
    release and build of the folder it was read from, and its own files are
    pinned at ``<folder>/<file>`` and the revision the manifest was read at.
    Files in other repositories keep their own paths and pins.
    """
    folder, release_name, build = build_folder(pin.manifest.path)
    if manifest.get("release") != release_name or manifest.get("build") != build:
        raise ReleaseMismatch(
            f"release manifest at {pin.manifest.url} names release "
            f"{manifest.get('release')!r} and build {manifest.get('build')!r}, "
            f"not {release_name!r} and {build!r} (build-folder layout)"
        )
    artifacts = manifest.get("artifacts")
    if not isinstance(artifacts, dict):
        raise ReleaseMismatch("release manifest has no artifacts")
    files = {}
    for name, artifact in artifacts.items():
        if artifact.get("repo_id") != pin.manifest.repo_id:
            files[name] = FileRef(
                artifact["repo_id"],
                artifact.get("repo_type") or pin.manifest.repo_type,
                artifact["path"],
                artifact.get("revision"),
                artifact.get("sha256"),
            )
            continue
        path = artifact["path"]
        file_name = path.removeprefix(f"{folder}/") if "/" in path else path
        if not _is_bare_file_name(file_name):
            raise ReleaseMismatch(
                f"artifact {name!r} ({path}) is not a file directly inside {folder}/"
            )
        files[name] = FileRef(
            pin.manifest.repo_id,
            pin.manifest.repo_type,
            f"{folder}/{file_name}",
            pin.manifest.revision,
            artifact.get("sha256"),
        )
    return files


def check_against_bundle(files: dict[str, FileRef], pin: Pin) -> None:
    """Refuse a release whose files differ from what the bundle pins.

    As policyengine.py's ``_validate_bundle_artifacts``: the certified dataset
    must sit at the bundle's ``uri`` (``hf://<repo>/<path>@<revision>``) with
    its sha256, and every file the bundle records must have the bundle's
    repository, path, revision and sha256. Bundle records with no counterpart
    in this release (the local-area file) are another release's.
    """
    if pin.certified is not None:
        name = pin.certified["dataset"]
        uri = pin.certified["uri"]
        if not uri.startswith("hf://") or "@" not in uri:
            raise ReleaseMismatch(f"certified artifact uri {uri!r} is not hf://<repo>/<path>@<revision>")
        location, revision = uri.removeprefix("hf://").rsplit("@", 1)
        owner, repo, path = location.split("/", 2)
        artifact = files.get(name)
        if artifact is None:
            raise ReleaseMismatch(f"release manifest has no certified dataset {name!r}")
        if artifact.identity != (f"{owner}/{repo}", path, revision):
            raise ReleaseMismatch(
                f"certified dataset {name!r}: bundle pins {(f'{owner}/{repo}', path, revision)!r}, "
                f"release manifest resolves to {artifact.identity!r}"
            )
        if pin.certified.get("sha256") is not None and artifact.sha256 != pin.certified["sha256"]:
            raise ReleaseMismatch(f"certified dataset {name!r}: sha256 differs from the bundle")
    for name, record in pin.datasets.items():
        artifact = files.get(name)
        if artifact is None:
            continue
        expected = (
            record.get("repo_id") or pin.manifest.repo_id,
            record["path"],
            record.get("revision") or pin.manifest.revision,
        )
        if artifact.identity != expected:
            raise ReleaseMismatch(
                f"{name}: bundle pins {expected!r}, release manifest resolves to "
                f"{artifact.identity!r}"
            )
        if record.get("sha256") is not None and artifact.sha256 != record["sha256"]:
            raise ReleaseMismatch(
                f"{name}: release manifest records sha256 {artifact.sha256}, "
                f"bundle records {record['sha256']}"
            )


def check_sha256(raw: bytes, expected: str | None, label: str) -> None:
    digest = sha256(raw)
    if digest != expected:
        raise ReleaseMismatch(f"{label} sha256 {digest} does not match the recorded {expected}")


def fetch_verified(files: dict[str, FileRef], name: str) -> bytes:
    """Download one release file and check it against its recorded sha256."""
    ref = files.get(name)
    if ref is None:
        raise ReleaseMismatch(f"release manifest has no {name}")
    if ref.sha256 is None:
        raise ReleaseMismatch(f"release manifest records no sha256 for {name}")
    raw = fetch_bytes(ref.url)
    check_sha256(raw, ref.sha256, f"{name} at {ref.url}")
    return raw


def _build_details(manifest: dict) -> tuple:
    """(build id, built_at) of a release manifest in either layout."""
    build = manifest.get("build")
    if isinstance(build, dict):
        return build.get("build_id"), build.get("built_at")
    return build, manifest.get("built_at")


@dataclass(frozen=True)
class Located:
    header: dict
    diagnostics: FileRef


def locate(pin: Pin) -> Located:
    """Read and check the release's manifests; name the calibration it carries."""
    raw = fetch_bytes(pin.manifest.url)
    print(f"Release manifest {pin.manifest.url} (sha256 {sha256(raw)})")
    if pin.manifest.sha256 is not None:
        check_sha256(raw, pin.manifest.sha256, "release manifest")
    manifest = json.loads(raw)
    files = release_files(manifest, pin)
    check_against_bundle(files, pin)

    diagnostics = files.get("calibration_diagnostics")
    if diagnostics is None or diagnostics.sha256 is None:
        raise ReleaseMismatch("release manifest records no calibration_diagnostics sha256")

    calibration_release_id = pin.build_id
    calibrated_at = _build_details(manifest)[1]
    if "build_manifest" in files:
        build_manifest = json.loads(fetch_verified(files, "build_manifest"))
        calibration = build_manifest.get("calibration") or {}
        recorded = calibration.get("diagnostics_sha256")
        if recorded is not None and recorded != diagnostics.sha256:
            raise ReleaseMismatch(
                f"build manifest records diagnostics sha256 {recorded}, release "
                f"manifest records {diagnostics.sha256}"
            )
        if calibration.get("mode") == "inherited":
            parent_id = calibration["parent_build_id"]
            parent = json.loads(fetch_verified(files, "parent_release_manifest"))
            parent_build, calibrated_at = _build_details(parent)
            if parent_build != parent_id:
                raise ReleaseMismatch(
                    f"parent release manifest is build {parent_build!r}, build "
                    f"manifest names {parent_id!r}"
                )
            parent_diagnostics = (
                (parent.get("artifacts") or {}).get("calibration_diagnostics") or {}
            ).get("sha256")
            # Inherited weights carry the parent's diagnostics, so the parent's
            # date describes these diagnostics only if the bytes are the same.
            if parent_diagnostics != diagnostics.sha256:
                raise ReleaseMismatch(
                    f"parent's calibration_diagnostics sha256 {parent_diagnostics} "
                    f"differs from the release's {diagnostics.sha256}"
                )
            calibration_release_id = parent_id
            print(f"Calibration inherited from {calibration_release_id}")
    return Located(
        header={
            "releaseId": pin.build_id,
            "policyenginePackageVersion": pin.bundle_version,
            "calibrationReleaseId": calibration_release_id,
            "calibratedAt": calibrated_at,
        },
        diagnostics=diagnostics,
    )


def _one_of(value, allowed) -> bool:
    """Membership that is False, not a TypeError, for unhashable JSON values."""
    return isinstance(value, str) and value in allowed


def geography_level(target: dict) -> str:
    metadata = target.get("metadata") or {}
    level = metadata.get("ledger_geography_level")
    if _one_of(level, LEVELS):
        return LEVELS[level]
    # Ledger facts never carry a target_role, so a row with ledger metadata is
    # administrative even if it also claims an internal role.
    if (
        level is None
        and _one_of(metadata.get("target_role"), INTERNAL_TARGET_ROLES)
        and not any(str(k).startswith("ledger_") for k in metadata)
    ):
        return "other"
    raise UnsupportedDiagnostics(
        f"target {target.get('name')!r}: unrecognized geography {level!r} "
        f"and no internal target role"
    )


def _is_finite_number(value) -> bool:
    if isinstance(value, bool):
        return False
    if isinstance(value, int):
        return True
    return isinstance(value, float) and math.isfinite(value)


def _is_nonempty_string(value) -> bool:
    return isinstance(value, str) and bool(value.strip())


def validate_target(t) -> None:
    """Every field extract() reads must be present and well-formed."""
    if not isinstance(t, dict) or not _is_nonempty_string(t.get("name")):
        raise UnsupportedDiagnostics(f"target without a name: {t!r:.200}")
    name = t["name"]
    if not suffix_from_name(name).strip():
        raise UnsupportedDiagnostics(f"target {name!r}: name has no final segment")

    def fail(problem: str):
        raise UnsupportedDiagnostics(f"target {name!r}: {problem}")

    if not _is_nonempty_string(t.get("source")):
        fail("no source")
    metadata = t.get("metadata")
    if not isinstance(metadata, dict):
        fail("metadata is not an object")
    if not _is_finite_number(t.get("target")):
        fail(f"target value {t.get('target')!r} is not a finite number")
    # The release contract requires relative_error on every target; a missing
    # one would silently count as outside 10%.
    if not _is_finite_number(t.get("relative_error")):
        fail(f"relative_error {t.get('relative_error')!r} is not a finite number")
    period = t.get("period")
    if not isinstance(period, int) or isinstance(period, bool) or period < 0:
        fail(f"period {period!r} is not a non-negative integer")
    domain = metadata.get("ledger_domain")
    if domain is not None and not isinstance(domain, str):
        fail(f"ledger_domain {domain!r} is not a string")

    if geography_level(t) == "other":
        return
    # An administrative citation that is not 'family | table | file | vintage |
    # url' would be filed under the build-internal family, or link to the
    # wrong part.
    parts = [p.strip() for p in t["source"].split(" | ")]
    if len(parts) != 5 or not all(parts) or not parts[4].startswith(("http://", "https://")):
        fail(f"source {t['source']!r} is not 'family | table | file | vintage | url'")
    # Without a measure concept, different concepts that share a name suffix
    # would merge into one group.
    concept = metadata.get("ledger_measure_concept")
    if not _is_nonempty_string(concept) or concept != concept.strip():
        fail(f"ledger_measure_concept {concept!r} is missing or padded")
    if not _one_of(metadata.get("ledger_measure_unit"), MEASURE_UNITS):
        fail(
            f"ledger_measure_unit {metadata.get('ledger_measure_unit')!r} "
            f"is not one of {sorted(MEASURE_UNITS)}"
        )
    if not CALIBRATION_YEARS[0] <= period <= CALIBRATION_YEARS[1]:
        fail(f"period {period!r} is not a calibration year")


def validate(diagnostics) -> None:
    """Refuse diagnostics this extraction would misread, before writing anything."""
    if not isinstance(diagnostics, dict):
        raise UnsupportedDiagnostics("diagnostics is not an object")
    version = diagnostics.get("schema_version")
    if not isinstance(version, int) or isinstance(version, bool) or version not in SUPPORTED_SCHEMA_VERSIONS:
        raise UnsupportedDiagnostics(
            f"diagnostics schema_version {version!r} is not one of "
            f"{sorted(SUPPORTED_SCHEMA_VERSIONS)}"
        )
    if diagnostics.get("weight_entity") != "household":
        raise UnsupportedDiagnostics(
            f"weight_entity {diagnostics.get('weight_entity')!r} is not 'household'"
        )
    n_records = diagnostics.get("n_records")
    if not isinstance(n_records, int) or isinstance(n_records, bool) or n_records <= 0:
        raise UnsupportedDiagnostics(f"n_records {n_records!r} is not a positive integer")
    targets = diagnostics.get("targets")
    if not isinstance(targets, list) or not targets:
        raise UnsupportedDiagnostics("targets is missing or empty")
    for t in targets:
        validate_target(t)

    # Cross-checks against the totals the diagnostics state about themselves,
    # so a truncated or duplicated target list is caught.
    names = [t["name"] for t in targets]
    if len(set(names)) != len(names):
        raise UnsupportedDiagnostics("target names are not unique")
    surface = diagnostics.get("target_surface")
    surface = surface if isinstance(surface, dict) else {}
    if surface.get("n_targets") != len(targets):
        raise UnsupportedDiagnostics(
            f"target_surface.n_targets {surface.get('n_targets')!r} does not match "
            f"{len(targets)} targets"
        )
    if surface.get("n_records") != n_records:
        raise UnsupportedDiagnostics(
            f"target_surface.n_records {surface.get('n_records')!r} does not match "
            f"n_records {n_records!r}"
        )
    stated_share = diagnostics.get("fraction_within_10pct")
    share = sum(1 for t in targets if abs(t["relative_error"]) <= 0.10) / len(targets)
    if not _is_finite_number(stated_share) or abs(stated_share - share) > 1e-9:
        raise UnsupportedDiagnostics(
            f"fraction_within_10pct {stated_share!r} does not match the targets ({share!r})"
        )


# Microcosm's GitHub repository had another name before August 2026, and
# targets built earlier cite its issues by that name. GitHub redirects the old
# path, so the page cites the same issue under the current name.
RENAMED_REPO_CITATIONS = (("PolicyEngine/populace#", "PolicyEngine/microcosm#"),)


def display_source(text: str) -> str:
    """Source text as the page shows it: repository citations renamed."""
    for old, new in RENAMED_REPO_CITATIONS:
        text = text.replace(old, new)
    return text


def suffix_from_name(name: str) -> str:
    """Final dot-path segment of the target name, without the @period suffix."""
    base = name.split("@", 1)[0]
    return base.rsplit(".", 1)[-1]


def extract(diagnostics: dict) -> dict:
    """Group targets by source table and measured concept.

    A group is one ledger measure concept (``metadata.ledger_measure_concept``)
    from one source table. The final name segment (``concept``) also enters the
    key, so an amount and a count of the same concept stay separate.

    The page links each group to one source, so a group whose rows cite more
    than one URL is refused rather than linked to whichever row came first.
    """
    validate(diagnostics)
    targets = diagnostics["targets"]

    groups: dict[tuple[str, str, str, str], dict] = {}
    level_totals: dict[str, int] = defaultdict(int)
    for t in targets:
        metadata = t["metadata"]
        level = geography_level(t)
        if level == "other":
            family, table, url = INTERNAL_FAMILY, t["source"], ""
        else:
            family, table, _file, _vintage, url = (p.strip() for p in t["source"].split(" | "))
        table = display_source(table)
        concept = suffix_from_name(t["name"])
        measure_concept = metadata.get("ledger_measure_concept") or ""
        level_totals[level] += 1
        g = groups.setdefault(
            (family, table, measure_concept, concept),
            {
                "concept": concept,
                "measureConcept": measure_concept or None,
                "sourceFamily": family,
                "sourceTable": table,
                "sourceUrls": set(),
                "counts": defaultdict(int),
                "units": set(),
                "domains": set(),
                "withinTenPct": 0,
                "nationalValues": [],
                "periods": set(),
            },
        )
        g["sourceUrls"].add(url)
        g["counts"][level] += 1
        g["units"].add(metadata.get("ledger_measure_unit"))
        g["domains"].add(metadata.get("ledger_domain") or None)
        if abs(t["relative_error"]) <= 0.10:
            g["withinTenPct"] += 1
        if level == "national":
            g["nationalValues"].append(t["target"])
        period = t.get("period")
        if period:
            g["periods"].add(period)

    def only(values: set):
        return next(iter(values)) if len(values) == 1 else None

    # Sorted, so the group reported does not depend on row order either.
    for key in sorted(groups):
        g = groups[key]
        if len(g["sourceUrls"]) != 1:
            raise UnsupportedDiagnostics(
                f"group {key!r} cites {len(g['sourceUrls'])} source URLs "
                f"{sorted(g['sourceUrls'])!r}; the page links one source per group"
            )

    rows = []
    for g in groups.values():
        total = sum(g["counts"].values())
        rows.append(
            {
                "concept": g["concept"],
                "measureConcept": g["measureConcept"],
                "sourceFamily": g["sourceFamily"],
                "sourceTable": g["sourceTable"],
                "sourceUrl": only(g["sourceUrls"]),
                # ledger_domain (the population the figure covers) when shared
                "domain": only(g["domains"]),
                "nationalCount": g["counts"]["national"],
                "stateCount": g["counts"]["state"],
                "districtCount": g["counts"]["district"],
                "otherCount": g["counts"]["other"],
                "targetCount": total,
                # 'usd' or 'count' when every row in the group shares it
                "unit": only(g["units"]),
                "withinTenPctShare": round(g["withinTenPct"] / total, 4),
                "nationalValue": (
                    g["nationalValues"][0] if len(g["nationalValues"]) == 1 else None
                ),
                "periods": sorted(g["periods"]),
            }
        )
    rows.sort(
        key=lambda r: (
            r["sourceFamily"],
            r["sourceTable"],
            r["measureConcept"] or "",
            r["concept"],
        )
    )

    n_targets = len(targets)
    within = sum(1 for t in targets if abs(t["relative_error"]) <= 0.10)
    return {
        "households": diagnostics["n_records"],
        "totalTargets": n_targets,
        "withinTenPctShare": round(within / n_targets, 4),
        "levelCounts": {k: level_totals.get(k, 0) for k in LEVEL_KEYS},
        "targets": rows,
    }


def generate(
    bundle: dict,
    *,
    release: str | None = None,
    revision: str | None = None,
    diagnostics_path: str | None = None,
) -> dict:
    """The complete calibrationTargets.json for the pinned (or overridden) release."""
    pin = resolve_pin(bundle, release, revision)
    print(
        f"Release: {pin.build_id} at {pin.manifest.revision} "
        f"(policyengine.py {pin.bundle_version or 'override'})"
    )
    located = locate(pin)
    if diagnostics_path:
        with open(diagnostics_path, "rb") as f:
            raw = f.read()
    else:
        print(f"Downloading {located.diagnostics.url}")
        raw = fetch_bytes(located.diagnostics.url)
    check_sha256(raw, located.diagnostics.sha256, "calibration_diagnostics.json")
    return {**located.header, **extract(json.loads(raw))}


def main(argv: list[str] | None = None):
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--bundle-manifest",
        default=BUNDLE_MANIFEST_URL,
        help="policyengine.py bundle manifest.json, as a path or URL "
        f"(default: policyengine {SITE_PACKAGE_VERSION}, used by policyengine.org)",
    )
    parser.add_argument(
        "--release",
        help="Build to extract from the pinned release's folder (default: the policyengine.py pin)",
    )
    parser.add_argument(
        "--revision",
        help=f"Revision to read an overridden --release at (default: {OVERRIDE_REVISION})",
    )
    parser.add_argument(
        "--diagnostics",
        help="Path to an already-downloaded calibration_diagnostics.json",
    )
    parser.add_argument("--output", default=OUTPUT_PATH, help="Where to write the JSON")
    args = parser.parse_args(argv)

    bundle = json.loads(read_source(args.bundle_manifest))
    try:
        output = generate(
            bundle,
            release=args.release,
            revision=args.revision,
            diagnostics_path=args.diagnostics,
        )
    except ReleaseMismatch as error:
        raise SystemExit(f"Refusing the release: {error}") from error
    levels = output["levelCounts"]
    print(
        f"{output['totalTargets']} targets "
        f"({levels['national']} national, {levels['state']} state, "
        f"{levels['district']} district, {levels['other']} build-internal) "
        f"in {len(output['targets'])} groups; "
        f"{output['withinTenPctShare']:.1%} within 10%"
    )

    out_path = os.path.normpath(args.output)
    with open(out_path, "w") as f:
        json.dump(output, f, indent=2, allow_nan=False)
        f.write("\n")
    print(f"Written to {out_path}")


if __name__ == "__main__":
    main()
