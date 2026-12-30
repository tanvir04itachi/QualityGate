"""Report developer JUnit outcomes separately from owner workbook results."""

from collections import Counter, defaultdict
from pathlib import Path
import argparse
import csv
import json
import re
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
ID = re.compile(r"\bAUT-QG-\d{2}-\d{3}-V\d{2}\b")
ENGINES = {"chromium", "firefox", "webkit"}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("junit", type=Path, nargs="+", help="Oldest to newest developer JUnit files.")
    args = parser.parse_args()
    recorded = []
    repeated = set()
    runs = {}
    for path in args.junit:
        run_browsers = defaultdict(Counter)
        run_checks = Counter()
        for suite in ET.parse(path).iter("testsuite"):
            browser = suite.get("hostname")
            if browser not in ENGINES:
                raise ValueError(f"Unknown browser in {path}: {browser}")
            for case in suite.findall("testcase"):
                name = case.attrib["name"]
                state = "failed" if case.find("failure") is not None or case.find("error") is not None else (
                    "skipped" if case.find("skipped") is not None else "passed"
                )
                run_browsers[browser][state] += 1
                ids = tuple(ID.findall(name))
                group = browser, suite.get("name"), case.get("classname"), ids
                run_checks[group] += 1
                recorded.append((group, name, state))
        repeated.update(group for group, count in run_checks.items() if count > 1)
        runs[str(path.parent.name)] = run_browsers

    checks = {}
    for group, name, state in recorded:
        # Single-check variants survive descriptive title edits. Keep distinct
        # viewport and fixture cases when a variant has several checks.
        key = group, name if not group[-1] or group in repeated else None
        checks[key] = name, state

    variants = defaultdict(lambda: defaultdict(list))
    browsers = defaultdict(Counter)
    failed = defaultdict(set)
    for ((browser, _, _, _), _), (name, state) in checks.items():
        browsers[browser][state] += 1
        for variant in ID.findall(name):
            variants[variant][browser].append(state)
            if state == "failed":
                failed[variant].add(browser)

    register = ROOT / "docs" / "quality" / "automation-implementation-register.csv"
    with register.open(encoding="utf-8-sig", newline="") as stream:
        complete = {
            row["Variant ID"]
            for row in csv.DictReader(stream)
            if row["Implementation readiness"] == "Complete browser script"
        }
    all_engine_passes = {
        variant for variant, states in variants.items()
        if states.keys() == ENGINES and all(all(case == "passed" for case in engine) for engine in states.values())
    }
    print(json.dumps({
        "checks_by_browser": browsers,
        "runs": runs,
        "variants_with_results": len(variants),
        "variants_passed_all_three": len(all_engine_passes),
        "complete_variants_passed_all_three": len(complete & all_engine_passes),
        "variant_failures": {variant: sorted(engines) for variant, engines in failed.items()},
    }, sort_keys=True, indent=2))


if __name__ == "__main__":
    main()
