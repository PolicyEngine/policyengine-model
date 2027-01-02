"""Compute the families on the "How it works" page.

    uv run --with 'policyengine[models]==6.31.6' --python 3.13 scripts/worked_examples.py

Writes data/worked-examples.json. Every line of a family's sum is a variable in
the model, and the script fails if the lines don't add up to net income. It
keeps the pence and cents, so the page rounds each change only once.
"""

import json
import sys
from datetime import date
from importlib.metadata import version
from pathlib import Path

import policyengine as pe

YEAR = 2026
OUT = Path(__file__).parent.parent / "data" / "worked-examples.json"

US_ADD = {
    "employment_income": "Pay",
    "eitc": "Earned Income Tax Credit",
    "refundable_ctc": "Child Tax Credit, paid as a refund",
    "snap": "SNAP",
    "free_school_meals": "Free school meals",
}
US_SUBTRACT = {
    "income_tax_before_refundable_credits": "Federal income tax",
    "household_state_income_tax": "Arizona income tax",
    "employee_payroll_tax": "Social Security and Medicare taxes",
}
UK_ADD = {
    "employment_income": "Pay",
    "universal_credit": "Universal Credit",
    "child_benefit": "Child Benefit",
    "household_energy_payment": "Household Energy Payment",
}
UK_SUBTRACT = {
    "income_tax": "Income Tax",
    "national_insurance": "National Insurance",
    "tv_licence": "TV licence",
}

FAMILIES = {
    "us": {
        "call": lambda pay, reform, extra: pe.us.calculate_household(
            people=[{"age": 34, "employment_income": pay}, {"age": 8}, {"age": 5}],
            tax_unit={"filing_status": "HEAD_OF_HOUSEHOLD"},
            household={"state_code": "AZ", "county_fips": "04013"},
            year=YEAR,
            reform=reform,
            extra_variables=extra,
        ),
        "pay": 30_000,
        "reform": {"gov.irs.credits.ctc.refundable.individual_max": 2_200},
        "add": US_ADD,
        "subtract": US_SUBTRACT,
    },
    "uk": {
        "call": lambda pay, reform, extra: pe.uk.calculate_household(
            people=[{"age": 34, "employment_income": pay}, {"age": 8}, {"age": 5}],
            benunit={"would_claim_uc": True},
            household={
                "region": "NORTH_WEST",
                "brma": "CENTRAL_GREATER_MANCHESTER",
                "council_tax_band": "D",
                "rent": 9_600,
            },
            year=YEAR,
            reform=reform,
            extra_variables=extra,
        ),
        "pay": 25_000,
        "reform": {"gov.dwp.universal_credit.means_test.reduction_rate": 0.5},
        "add": UK_ADD,
        "subtract": UK_SUBTRACT,
    },
}


def total(result, name):
    """A variable summed once over the entity that owns it."""
    found = []
    for entity in ("person", "benunit", "tax_unit", "spm_unit", "household"):
        try:
            value = getattr(result, entity)
        except AttributeError:
            continue
        rows = [dict(row) for row in (value if isinstance(value, list) else [value])]
        amounts = [row[name] for row in rows if name in row]
        if amounts:
            found.append((entity, sum(amounts)))
    if not found:
        raise SystemExit(f"{name} is missing from the result")
    # A person-level copy of a family amount would count it once per person.
    return float(found[-1][1])


def case(country, pay, reform=None):
    family = FAMILIES[country]
    names = [*family["add"], *family["subtract"], "household_net_income"]
    if country == "us":
        names.append("medicaid")
    result = family["call"](pay, reform, names)
    amounts = {name: total(result, name) for name in names}
    print(country, pay, reform, {k: round(v, 2) for k, v in amounts.items()}, flush=True)
    # The page says the whole family qualifies for Medicaid.
    if country == "us" and not all(row["medicaid"] > 0 for row in result.person):
        raise SystemExit("Not everyone in the US family qualifies for Medicaid")
    lines = [
        {"name": label, "amount": round(sign * amounts[name], 2)}
        for group, sign in ((family["add"], 1), (family["subtract"], -1))
        for name, label in group.items()
        if abs(amounts[name]) >= 0.5
    ]
    net = amounts["household_net_income"]
    gap = net - sum(line["amount"] for line in lines)
    return {"pay": pay, "lines": lines, "net": round(net, 2)}, gap


def main():
    output, problems = {}, []
    for country, family in FAMILIES.items():
        pay = family["pay"]
        cases = {}
        for key, args in {
            "today": (pay,),
            "raise": (pay + 1_000,),
            "reform": (pay, family["reform"]),
        }.items():
            cases[key], gap = case(country, *args)
            if abs(gap) > 1:
                problems.append(f"{country} {key}: lines miss {gap:,.2f} of net income")
        output[country] = {
            **cases,
            "year": YEAR,
            "computed": date.today().isoformat(),
            "versions": {
                name: version(name) for name in ("policyengine", f"policyengine-{country}")
            },
        }
    if problems:
        sys.exit("\n".join(problems))
    OUT.write_text(json.dumps(output, indent=2) + "\n")


if __name__ == "__main__":
    main()
