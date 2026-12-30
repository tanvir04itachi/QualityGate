"""Reconcile Playwright discovery with the workbook without changing execution results."""

from collections import Counter, defaultdict
from pathlib import Path
import csv
import json
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
BROWSER = ROOT / "testing" / "automation"
REGISTER = ROOT / "docs" / "quality" / "automation-implementation-register.csv"
ID = re.compile(r"\bAUT-QG-\d{2}-\d{3}-V\d{2}\b")

# These reviews cover the browser oracle. Technical and manual complements still
# apply separately. Passing a run is not a prerequisite for a complete assertion.
COMPLETE = {f"AUT-QG-{module}-{case}" for module, cases in {
    "01": (
        "001-V01 001-V02 001-V03 002-V01 002-V02 002-V03 003-V01 004-V01 004-V02 004-V03 005-V01 005-V02 "
        "005-V03 007-V01 007-V02 008-V01 009-V01 009-V02 009-V03 011-V01 012-V01 012-V02 012-V03 013-V01 "
        "003-V02 006-V01 006-V02 010-V01 010-V02 014-V01 014-V02 016-V01 017-V01"
    ),
    "02": (
        "002-V01 003-V01 003-V02 004-V01 004-V02 004-V03 005-V01 005-V02 005-V03 006-V01 006-V02 007-V01 "
        "007-V02 008-V01 008-V02 009-V01 001-V01 001-V02 006-V03 010-V02"
    ),
    "03": (
        "001-V03 002-V01 007-V01 001-V01 001-V02 001-V04 003-V01 003-V02 004-V01 004-V02 005-V01 006-V02 "
        "007-V02 008-V02"
    ),
    "04": (
        "002-V01 002-V02 002-V03 003-V01 003-V02 004-V01 004-V02 009-V01 001-V01 001-V02 007-V01 008-V01 "
        "009-V02 010-V02 005-V01 005-V02"
    ),
    "05": (
        "002-V01 008-V01 001-V01 001-V02 002-V02 003-V01 003-V02 004-V01 007-V01 008-V02 009-V02 006-V01"
    ),
    "06": (
        "003-V01 004-V01 004-V02 007-V01 014-V01 001-V01 001-V02 002-V01 002-V02 003-V02 005-V01 008-V01 "
        "009-V01 011-V02 012-V01 013-V01 014-V02 015-V02 010-V01"
    ),
    "07": (
        "001-V01 001-V02 002-V01 002-V02 002-V03 003-V02 004-V01 004-V02 005-V01 005-V02 005-V03 006-V01 "
        "007-V01 010-V01 010-V02 011-V01 011-V02 014-V01 015-V01 003-V01 007-V02 008-V01 009-V01 012-V01 "
        "013-V01 015-V02 016-V02"
    ),
    "08": (
        "002-V01 003-V01 003-V02 003-V03 004-V01 004-V02 005-V01 005-V02 005-V03 005-V04 005-V05 006-V01 "
        "006-V02 006-V03 007-V01 011-V01 012-V01 001-V01 008-V01 008-V02 010-V01 012-V02 013-V02"
    ),
    "09": (
        "001-V02 002-V01 002-V02 002-V03 002-V04 003-V01 003-V02 001-V01 003-V03 004-V01 005-V02"
    ),
    "10": (
        "003-V01 003-V02 004-V01 005-V01 007-V01 001-V01 001-V02 002-V01 002-V02 003-V03 006-V01 007-V02 "
        "008-V02"
    ),
    "11": (
        "002-V01 002-V02 002-V03 003-V01 003-V02 004-V01 005-V01 005-V02 007-V01 008-V01 009-V01 011-V01 "
        "001-V01 001-V02 006-V01 006-V02 010-V01 011-V02 012-V02"
    ),
    "12": (
        "001-V01 001-V02 001-V03 002-V01 002-V02 002-V03 003-V01 003-V02 003-V03 003-V04 003-V05 004-V01 "
        "004-V02 004-V03 005-V01 006-V01 006-V02 007-V01 008-V01 008-V02 009-V01 009-V02 010-V02 011-V01"
    ),
    "13": (
        "001-V01 001-V02 001-V03 001-V04 002-V01 002-V02 003-V01 003-V02 004-V01 004-V02 004-V03 004-V04 "
        "004-V05 006-V01 006-V02 006-V03 008-V01 009-V01 010-V01 011-V01 012-V01 003-V03 005-V01 007-V01 "
        "012-V02 013-V02"
    ),
    "14": (
        "002-V01 002-V02 003-V01 005-V01 006-V01 001-V01 001-V02 004-V02 006-V02 007-V02"
    ),
    "15": (
        "001-V01 001-V02 001-V03 002-V01 002-V02 002-V03 003-V01 003-V02 004-V01 004-V02 004-V03 005-V01 "
        "007-V01 008-V01 006-V01 008-V02 009-V02"
    ),
    "16": (
        "001-V01 001-V02 003-V02 006-V01 006-V02 006-V03 008-V01 009-V01 002-V01 002-V02 003-V01 003-V03 "
        "007-V01 007-V02 009-V02 010-V02 011-V01"
    ),
    "17": (
        "003-V01 007-V01 001-V01 001-V02 002-V01 004-V01 004-V02 004-V03 007-V02 008-V02 005-V01"
    ),
    "18": (
        "001-V01 001-V02 003-V01 003-V02 005-V01 001-V03 002-V01 003-V03 004-V01 005-V02 006-V02"
    ),
}.items() for case in cases.split()}

PARTIAL = {
    "AUT-QG-01-013-V02": "limit messages and working sign-in; disabled storage and a read-only showcase not exercised",
    "AUT-QG-01-015-V01": "RC2 journey, isolation and reset; the Critical defect is seeded rather than reported in the journey",
    "AUT-QG-03-006-V01": "a milestone needs one valid date; the application has no start and end range",
    "AUT-QG-04-006-V01": "archive, kept links and selection checked; cancelling the archive and the effect on a pending release scope not exercised",
    "AUT-QG-05-005-V01": "new scope needs a new approved plan and the running cycle is unchanged; the owner decided that an active plan is not revised (KL-12)",
    "AUT-QG-06-006-V01": "title, status, type and priority filters, order and clearing checked; the application has no tag filter and the folder filter is not combined",
    "AUT-QG-06-006-V02": "paging and the 200-character limit checked; the page size is fixed at 25 on screen, and the maximum of 100 is an API check",
    "AUT-QG-06-011-V01": "CSV preview, confirmation and created rows checked; the Excel import is covered by the database suite only",
    "AUT-QG-08-001-V02": "title, notes and build are required and nothing partial is saved; steps, expected and actual result are optional in the application",
    "AUT-QG-08-009-V01": "root cause and release checked; aging against a controlled creation date not exercised",
    "AUT-QG-12-007-V02": "five levels and invalid rules checked; the form offers no sixth level or 51st rule, so that refusal is an API check",
    "AUT-QG-16-004-V01": "both packages, their state, decisions and limitations compared in Excel; only the file type of the PDF is checked",
    "AUT-QG-16-005-V01": "rate, counts and empty scope checked; Trends has no date filter",
}


def load(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        return reader.fieldnames, list(reader)


def discover():
    report = json.loads(subprocess.check_output(
        ["node", "node_modules/@playwright/test/cli.js", "test", "--list", "--project=chromium", "--reporter=json"],
        cwd=BROWSER, encoding="utf-8",
    ))
    paths = defaultdict(set)

    def visit(suite):
        for spec in suite.get("specs", []):
            for variant in ID.findall(spec["title"]):
                paths[variant].add("testing/automation/tests/" + spec["file"].replace("\\", "/"))
        for child in suite.get("suites", []):
            visit(child)

    for suite in report["suites"]:
        visit(suite)
    return paths


def main():
    fields, rows = load(REGISTER)
    _, source = load(BROWSER / "data" / "variants.csv")
    _, groups = load(BROWSER / "data" / "specifications.csv")
    _, manual = load(ROOT / "testing" / "manual" / "manual-catalog.csv")
    keys = {row["Variant ID"] for row in source}
    if len(rows) != 356 or len(keys) != 356 or {row["Variant ID"] for row in rows} != keys:
        raise ValueError("The register no longer matches the 356 workbook variants.")
    group_ids = {row["Automation case ID"] for row in groups}
    if {row["Automation case ID"] for row in source} - group_ids:
        raise ValueError("A workbook variant has no automation group.")
    manual_ids = {row["TC ID"] for row in manual}
    for row in source:
        references = set(re.findall(r"TC-QG-\d{2}-\d{3}", row["Manual case reference"]))
        if references - manual_ids:
            raise ValueError(f"Unknown manual reference for {row['Variant ID']}.")
    scripts = discover()
    if scripts.keys() - keys or (COMPLETE | PARTIAL.keys()) - scripts.keys():
        raise ValueError("Playwright discovery and the reviewed workbook IDs disagree.")

    totals = Counter()
    for row in rows:
        variant = row["Variant ID"]
        files = scripts.get(variant, set())
        row["Actual script"] = "; ".join(sorted(files))
        if variant in COMPLETE:
            status, state = "Complete browser script", "complete"
        elif files:
            if variant in PARTIAL:
                reason = PARTIAL[variant]
            else:
                reason = "viewport/keyboard/axe smoke; full interaction or visual checks remain"
            status, state = "Partial — " + reason, "partial"
        elif row["Automation suitability"] == "Fixture-dependent UI":
            status, state = "Unscripted — controlled fixture and browser assertions required", "unscripted"
        elif row["Automation suitability"] == "Automate + manual visual":
            status, state = "Unscripted — browser assertions and manual visual checks required", "unscripted"
        else:
            status, state = "Unscripted — browser actions and assertions required", "unscripted"
        row["Implementation readiness"] = status
        totals[state] += 1
        if row["Smoke candidate"] == "Yes":
            totals["smoke_" + state] += 1

    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", newline="", dir=REGISTER.parent, delete=False,
    ) as stream:
        temporary = Path(stream.name)
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)
    try:
        temporary.replace(REGISTER)
    finally:
        temporary.unlink(missing_ok=True)
    print(json.dumps(totals, sort_keys=True))


if __name__ == "__main__":
    main()
