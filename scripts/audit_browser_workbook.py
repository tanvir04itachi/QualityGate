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
COMPLETE = {
    "AUT-QG-01-002-V01", "AUT-QG-01-002-V02", "AUT-QG-01-004-V01", "AUT-QG-01-005-V01", "AUT-QG-01-009-V01",
    "AUT-QG-01-012-V01", "AUT-QG-04-001-V01", "AUT-QG-04-001-V02", "AUT-QG-04-002-V01", "AUT-QG-04-002-V02",
    "AUT-QG-06-002-V01", "AUT-QG-06-002-V02",
    "AUT-QG-07-003-V01", "AUT-QG-09-001-V01", "AUT-QG-10-002-V01",
    "AUT-QG-11-002-V02", "AUT-QG-11-003-V02",
    "AUT-QG-12-002-V01", "AUT-QG-12-002-V03", "AUT-QG-12-003-V03",
    "AUT-QG-13-001-V02", "AUT-QG-13-001-V03", "AUT-QG-13-001-V04", "AUT-QG-13-002-V02",
    "AUT-QG-13-003-V02", "AUT-QG-13-004-V04", "AUT-QG-17-002-V01",
    "AUT-QG-15-001-V01", "AUT-QG-15-001-V02",
    "AUT-QG-04-005-V02", "AUT-QG-11-001-V01",
    "AUT-QG-01-012-V02", "AUT-QG-01-012-V03", "AUT-QG-01-016-V01", "AUT-QG-11-010-V01", "AUT-QG-17-004-V02",
}

PARTIAL = {
    "AUT-QG-01-009-V03": "fictional confirmation and recorded release; absence of payment, email and external controls needs assertions",
    "AUT-QG-01-013-V02": "limit messages and working sign-in; disabled storage and read-only showcase not exercised",
    "AUT-QG-01-015-V01": "RC2 journey, isolation and reset; the Critical defect is seeded rather than reported in the journey",
    "AUT-QG-02-009-V01": "search, bookmark, history and revoked membership; report export and creation in the journey missing",
    "AUT-QG-08-003-V02": "only permitted transitions offered per role; unchanged history after an attempt needs an assertion",
    "AUT-QG-13-003-V01": "rejection returns to Testing and keeps its reason; blank reason not submitted",
    "AUT-QG-14-005-V01": "revision, impact, review, new baseline, retest and gates; traceability screen not opened",
    "AUT-QG-16-002-V01": "release, build, cycle, environment and date filters; project change missing",
    "AUT-QG-16-007-V02": "outage, retry and limit messages; dated read-only fallback missing",
    "AUT-QG-17-004-V01": "comment, author and time on each record type; foreign record denial missing",
    "AUT-QG-01-014-V01": "role landing screens; full route and access matrix missing",
    "AUT-QG-02-004-V02": "grant screen denial; actual grant rows and scope changes missing",
    "AUT-QG-02-005-V01": "role switch and filter reset; open drawer is closed before the switch",
    "AUT-QG-03-005-V01": "metrics, release, activity and empty stakeholder scope; member list comparison missing",
    "AUT-QG-04-002-V03": "Draft and tester approval boundaries and empty approval history checked; add Developer and Stakeholder actors",
    "AUT-QG-05-001-V01": "draft field round trip; exact linked scope revisions need assertions",
    "AUT-QG-06-003-V01": "self-approval unavailable; separate actor approval not asserted in this case",
    "AUT-QG-06-006-V01": "case search and priority ordering checked; add combined suite, status, type and tag filters and clear them",
    "AUT-QG-07-001-V01": "all types and chosen context; exact plan revision needs an assertion",
    "AUT-QG-08-001-V01": "reporting, data and actor; file evidence path not exercised",
    "AUT-QG-11-002-V01": "exact frozen scope and phase; prior-candidate attempt comparison missing",
    "AUT-QG-13-004-V02": "result and defect invalidate authorization; add separate reopen, severity and priority changes with old evidence assertions",
    "AUT-QG-13-004-V05": "withdrawal and restoration invalidate current decisions; exercise deployment reconciliation after restoration",
    "AUT-QG-14-001-V01": "requirement revision and linked-case suggestion verified; exact module context missing",
    "AUT-QG-16-001-V01": "gate, dashboard and RTM denominators; execution runner and defect list comparison missing",
    "AUT-QG-16-001-V02": "summary and CSV; dashboard and evaluation comparison missing",
    "AUT-QG-18-001-V01": "approval, requirement and deployment history; remaining event categories need assertions",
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
            elif any("tenant-scope.spec.ts" in path for path in files):
                reason = "two-tenant visible data and bookmark check; full module-specific scope and controls need verification"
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
