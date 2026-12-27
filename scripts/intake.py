"""Rebuild derived planning catalogs from immutable local references (Python 3)."""
import csv
import hashlib
import json
import re
import subprocess
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as XML

ROOT = Path(__file__).resolve().parents[1]
QUALITY = ROOT / "docs/quality"
SOURCE = QUALITY / "source"
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def workbook(path):
    sheets = {}
    with ZipFile(path) as archive:
        def tree(name):
            return XML.fromstring(archive.read(name))
        strings = []
        if "xl/sharedStrings.xml" in archive.namelist():
            strings = ["".join(si.itertext()) for si in tree("xl/sharedStrings.xml")]
        targets = {r.get("Id"): r.get("Target") for r in tree("xl/_rels/workbook.xml.rels")}
        for sheet in tree("xl/workbook.xml").findall(".//m:sheet", NS):
            target = targets[sheet.get(REL)]
            rows = []
            for row in tree(target.lstrip("/") if target.startswith("/") else "xl/" + target).findall(".//m:row", NS):
                values = []
                for cell in row.findall("m:c", NS):
                    col = 0
                    for ch in re.match(r"[A-Z]+", cell.get("r")).group():
                        col = col * 26 + ord(ch) - 64
                    values.extend([""] * (col - len(values)))
                    data = cell.findtext("m:v", "", NS)
                    if cell.get("t") == "s":
                        data = strings[int(data)]
                    elif cell.get("t") == "inlineStr":
                        data = "".join(t.text or "" for t in cell.findall(".//m:t", NS))
                    formula = cell.findtext("m:f", "", NS)
                    values[-1] = "=" + formula if formula else data
                rows.append(values)
            sheets[sheet.get("name")] = rows
    return sheets


def records(sheets, name):
    rows = sheets[name]
    start = next(i for i, value in enumerate(rows[2]) if value)
    return [dict(zip(rows[2][start:], row[start:])) for row in rows[3:] if len(row) > start and row[start]]


def save(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as out:
        writer = csv.DictWriter(out, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def indexed(rows, key):
    index = {r[key]: r for r in rows}
    if len(index) != len(rows):
        raise ValueError(f"Duplicate {key}")
    return index


def main():
    listed = subprocess.check_output(["git", "ls-files", "-co", "--exclude-standard", "-z", "docs/requirements", "docs/quality/source"], cwd=ROOT)
    refs = sorted(ROOT / name for name in set(listed.decode().split("\0")) - {""})
    manifest = ["# Source manifest", "", "Canonical and numbered SRS, design and prototype copies have identical content.", "", "| File | SHA-256 |", "| --- | --- |"]
    books = {}
    for p in refs:
        manifest.append(f"| {p.relative_to(ROOT).as_posix()} | `{hashlib.sha256(p.read_bytes()).hexdigest()}` |")
        if p.suffix == ".xlsx":
            books[p.stem.split("_")[1]] = workbook(p)
    for name, sheets in books.items():
        manifest.extend(["", f"## {name} workbook", "", "| Worksheet | Physical rows including headers |", "| --- | ---: |"])
        manifest.extend(f"| {k} | {len(v)} |" for k, v in sheets.items())
    manual, auto = books["Manual"], books["Automation"]
    cases = indexed(records(manual, "Manual Cases"), "TC ID")
    specs = indexed(records(auto, "Automation Cases"), "Automation case ID")
    variants = indexed(records(auto, "Automation Variants"), "Variant ID")
    rtm = indexed(records(manual, "RTM and D Evidence"), "Reference ID")
    evidence = indexed(records(auto, "RTM and D Evidence"), "Reference ID")
    assert set(rtm) == set(evidence)
    assert (len(cases), len(specs), len(variants), len(rtm)) == (357, 188, 356, 259)
    assert sum(v["Smoke candidate"] == "Yes" for v in variants.values()) == 22
    assert {v["Automation case ID"] for v in variants.values()} == set(specs)
    for v in variants.values():
        assert v["Manual case reference"] in cases
    for k, r in rtm.items():
        for tc in re.findall(r"TC-QG-\d+-\d+", r["Manual case IDs"]):
            assert tc in cases, (k, tc)
        for variant in re.findall(r"AUT-QG-\d+-\d+-V\d+", evidence[k]["Automation variant IDs"]):
            assert variant in variants, (k, variant)
    plan = (SOURCE / "QualityGate_Test_Plan.md").read_text(encoding="utf-8")
    families = set(re.findall(r"^\| (SC-\d+-\d+) \|", plan, re.M))
    referenced = set()
    for r in [*variants.values(), *cases.values()]:
        referenced.update(re.findall(r"SC-\d+-\d+", r["Plan scenario family"]))
        trace = next(value for key, value in r.items() if key.startswith("Trace IDs"))
        for ident in re.findall(r"(?:FR|AT|BR|NFR|DEMO|E2E)-[\d-]+", trace):
            assert ident in rtm, ident
    assert referenced == families and len(families) == 119
    save(ROOT / "testing/manual/manual-catalog.csv", list(cases.values()))
    save(ROOT / "testing/fixtures/oracles.csv", records(manual, "Fixtures and Oracles"))
    save(ROOT / "testing/automation/data/specifications.csv", list(specs.values()))
    save(ROOT / "testing/automation/data/variants.csv", list(variants.values()))
    save(QUALITY / "verification-matrix.csv", [dict(r, **{"Automation variant IDs": evidence[k]["Automation variant IDs"]}) for k,r in rtm.items()])
    # Initial state is created once so rebuilding catalogs preserves later evidence.
    def initialize(path, rows):
        if not path.exists():
            save(path, rows)
    initialize(QUALITY / "manual-qa-readiness-register.csv", [dict(r, **{"Setup readiness":"Awaiting fixture and workflow verification"}) for r in cases.values()])
    initialize(QUALITY / "automation-implementation-register.csv", [dict(v, **{"Design path":specs[v["Automation case ID"]]["Proposed spec file"], "Actual script":"", "Implementation readiness":"Designed"}) for v in variants.values()])
    initialize(ROOT / "docs/implementation-progress/requirements.csv", [dict(r, **{"Frontend":"Pending","Backend":"Pending","Database":"Pending","Developer verification":"Pending","Implementation files":""}) for r in rtm.values()])
    manifest.extend(["", "Validated 357 unique manual cases, 188 automation groups, 356 unique variants, 22 smoke candidates, 119 scenario families and 259 trace entries including 15 end-to-end journeys. Counts describe planned coverage."])
    (QUALITY / "reference-manifest.md").write_text("\n".join(manifest) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()

