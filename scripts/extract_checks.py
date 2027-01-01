"""Collect the comparisons on the "Checks and limits" page.

    python3 -I scripts/extract_checks.py

Writes data/checks.json from files at pinned commits, so every number on the
page has one source. To refresh, move the pins and run it again.
"""

import csv
import io
import json
import statistics
from pathlib import Path
from urllib.request import urlopen

TAXSIM = "1916901a2b9c"
SCORECARD = "249669dc6b0d"
REPLAY = (
    "results/uk/replays/pe6.11.1_uk2.151.0_"
    "microcosm-uk-2024-25-national-20261025T091414Z-a6299504"
)
EVENTS = [
    "spring_budget_2023", "autumn_statement_2023", "spring_budget_2024",
    "autumn_budget_2024", "spring_statement_2025", "autumn_budget_2025",
]
TWO_CHILD_LIMIT = "ab2025__uc_child_element_remove_two_child_limit"
OUT = Path(__file__).parent.parent / "data" / "checks.json"

# Each CBO alternative in plain words. The script stops if one is missing or new.
CBO_NAMES = {
    "option 16: Eliminate Subsidies": "End certain school, child care and adult care meal subsidies",
    "option 37: Raise tax rates on ordinary income in all": "Raise all seven tax rates on ordinary income by 2 points",
    "option 37: Raise tax rates on ordinary income in the four": "Raise the top four tax rates on ordinary income by 2 points",
    "option 37: Raise tax rates on ordinary income in the two": "Raise the top two tax rates on ordinary income by 2 points",
    "option 38: Impose a surtax of 2 percentage points on AGI above $20,000": "2% surtax on adjusted gross income above $20,000 ($40,000 on joint returns)",
    "option 38: Impose a surtax of 2 percentage points on AGI above $100,000": "2% surtax on adjusted gross income above $100,000 ($200,000 on joint returns)",
    "option 38: Impose a surtax of 2 percentage points on AGI above $300,000": "2% surtax on adjusted gross income above $300,000 ($600,000 on joint returns)",
    "option 39: Eliminate head-of-household": "End head-of-household filing status",
    "option 40: Eliminate itemized deductions": "End itemized deductions",
    "option 42: Eliminate the AOTC": "End both federal education tax credits",
    "option 42: Phase out": "End both education credits and phase out the student loan interest deduction",
    "option 45: ": "Raise tax rates on long-term capital gains and qualified dividends by 2 points",
    "option 48: Impose a payroll tax of 2 percent on all earnings": "2% payroll tax on all earnings",
    "option 49: Do not provide": "Tax all earnings for Social Security, without raising benefits",
}


def raw(repo, commit, path):
    url = f"https://raw.githubusercontent.com/PolicyEngine/{repo}/{commit}/{path}"
    with urlopen(url, timeout=120) as response:
        return response.read().decode()


def taxsim():
    years, metas = [], []
    for year in range(2021, 2026):
        summary = json.loads(
            raw("policyengine-taxsim", TAXSIM, f"dashboard/public/data/{year}/summary_{year}.json")
        )
        years.append(
            {
                "year": year,
                "households": summary["totalRecords"],
                "federal": summary["federalMatchPct"],
                "state": summary["stateMatchPct"],
                "stateWithinOnePercent": summary["stateMatchPctRel"],
                "stateWithoutRebates": summary["stateMatchPctRelNet"],
            }
        )
        metas.append(summary["metadata"])
    [model] = {meta["policyengineUsVersion"] for meta in metas}
    by_state = sorted(
        ({"state": row["state"], "share": row["statePct"]} for row in summary["stateBreakdown"]),
        key=lambda row: row["share"],
    )
    return {
        "years": years,
        "lowestStates": by_state[:3],
        "statesAbove95": sum(row["share"] >= 95 for row in by_state),
        "model": model,
        "computed": max(meta["generatedAt"] for meta in metas)[:10],
        "commit": TAXSIM,
    }


def in_pe_sign(row):
    value = row.get("external_value_pe_sign")
    return row["external_value"] if value is None else value


def cbo(rows):
    options, used, models, dates, data = [], set(), set(), set(), set()
    for row in rows:
        if row["url"] != "https://www.cbo.gov/publication/62259" or "2027-2036" not in row["source_column"]:
            continue
        latest = row["latest"]
        if latest["status"] != "constructed":
            continue
        key, name = next(item for item in CBO_NAMES.items() if item[0] in row["name"])
        assert key not in used, f"two rows match {key}"
        used.add(key)
        ours, theirs = latest["value"], in_pe_sign(row)
        options.append({"name": name, "ours": -ours, "cbo": -theirs, "gap": ours / theirs - 1})
        models.add(latest["engine_version"])
        dates.add(latest["computed_at"][:10])
        data.add(latest["data_bundle"])
    assert used == set(CBO_NAMES), f"no row for {set(CBO_NAMES) - used}"
    [model], [dataset] = models, data
    gaps = [abs(option["gap"]) for option in options]
    return {
        "options": sorted(options, key=lambda option: abs(option["gap"])),
        "median": statistics.median(gaps),
        "within25": sum(gap <= 0.25 for gap in gaps),
        "numberedOptions": len({key.split(":")[0] for key in used}),
        "model": model,
        "dataset": dataset,
        "computed": max(dates),
        "commit": SCORECARD,
    }


def two_child_limit(rows):
    found = {}
    for row in rows:
        conditions = row["conditions"]
        latest = row["latest"] or {}
        if (
            row["source"] == "dwp"
            and latest.get("status") == "comparable"
            and row["metric"] == "poverty_count_change"
            and "FYE 2030" in row["source_column"]
            and conditions.get("housing_costs")
            and conditions["measure_key"] == TWO_CHILD_LIMIT
            and conditions["poverty_line"] == "relative"
        ):
            group = row["source_column"].split(", ")[1].split(":")[0]
            assert (group, conditions["housing_costs"]) not in found, f"two rows for {group}"
            found[(group, conditions["housing_costs"])] = {
                "ours": -latest["value"],
                "dwp": -in_pe_sign(row),
                "model": latest["engine_version"],
                "computed": latest["computed_at"][:10],
            }
    shown = {f"{group}_{costs}": value for (group, costs), value in found.items()}
    return {key: shown[key] for key in ("children_ahc", "individuals_ahc", "children_bhc")}


def obr():
    receipt = json.loads(raw("policyengine-scorecard", SCORECARD, f"{REPLAY}/REPLAY_RECEIPT.json"))
    model = receipt["variant_id"].split("_uk")[1].split("_")[0]
    bins, measures, computed, part_only = {}, set(), set(), 0
    for event in EVENTS:
        for row in csv.DictReader(io.StringIO(raw("policyengine-scorecard", SCORECARD, f"{REPLAY}/{event}/COMPARISON.csv"))):
            measures.add((event, row["measure_key"]))
            if row["pe_value_gbp"] == "":
                continue
            computed.add((event, row["measure_key"]))
            bins[row["ratio_bin"]] = bins.get(row["ratio_bin"], 0) + 1
            part_only += row["classification"] == "partial" and row["ratio_bin"] != "both_zero"
    amounts = sum(bins.values()) - bins.get("both_zero", 0)
    return {
        "measures": len(measures),
        "measuresEstimated": len(computed),
        "bothZero": bins.get("both_zero", 0),
        "amounts": amounts,
        "amountsPartOnly": part_only,
        "close": bins["same_sign_ratio_0.8_to_1.25"],
        "bins": bins,
        "model": model,
        "commit": SCORECARD,
    }


def main():
    rows = json.loads(raw("policyengine-scorecard", SCORECARD, "app/public/data/populations.json"))["rows"]
    checks = {
        "us": {"taxsim": taxsim(), "cbo": cbo(rows)},
        "uk": {"twoChildLimit": two_child_limit(rows), "obr": obr()},
    }
    OUT.write_text(json.dumps(checks, indent=2) + "\n")
    print(json.dumps(checks, indent=1))


if __name__ == "__main__":
    main()
