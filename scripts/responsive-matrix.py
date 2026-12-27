"""Map the workbook accessibility variants to actual role screens."""
import csv
import json
from pathlib import Path
root = Path(__file__).resolve().parents[1]
views = ["entry","Members & projects","Project modules","Requirements","Test plans","Test cases","Execution runner","Defect tracker","Traceability matrix","Builds","Releases","Quality gates","Approvals","Regression impact","Automation runs","Quality summary","Notifications","Audit history"]
with (root/"testing/automation/data/variants.csv").open(encoding="utf-8", newline="") as source:
    rows = [r for r in csv.DictReader(source) if "responsive layout and keyboard accessibility" in r["Test scenario"]]
output = []
for row in rows:
    module = int(row["Variant ID"].split("-")[2])
    output.append(dict(id=row["Variant ID"],title=row["Test scenario"],actor=row["Role / actor"].split("-")[1],view=views[module-1],tags=row["Run tags"]))
assert len(output)==18
(root/"testing/automation/data/responsive.json").write_text(json.dumps(output,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")

