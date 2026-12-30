# QA handoff

**Decision: Not ready for full independent QA.** Developer checks cover the release journey, ten role entry points and most of the workbook's browser scenarios. The [automation register](automation-implementation-register.csv) distinguishes complete browser scripts, partial checks and unscripted variants. See the [automation coverage report](../../testing/reports/developer/browser-workbook.md) and [earlier workflow report](../../testing/reports/developer/documented-workflows.md) for results and defects.

The current developer checkpoint has 323 complete scripts, 31 partial variants and two unscripted variants. The full Chromium run passed 287 of 289 checks. The two failures were test errors and passed after correction. Firefox and WebKit were left out of this pass at the owner's request. Their last full run used the earlier build and 146 checks per browser. The [workbook completion report](../../testing/reports/developer/workbook-completion.md) lists the defects fixed, the checks and what is not verified. The repository [checkpoint notes](../../memory.md) connect this work to the overall requirements tracker.

The owner execution copy is `testing/manual/QualityGate_Manual_Execution.xlsx`. The source workbooks stay under `docs/quality/source`. The 357 manual IDs, 188 grouped specifications, 356 variants, 22 planned smoke candidates, 119 families and 15 end-to-end journeys have been reconciled by `scripts/intake.py`. See the reference manifest and verification matrix. Every independent case starts **Not Run**. Developer reports describe actual developer-only checks.

Use the Test Plan §6 sequence C0–C8 and read START.HERE before executing. Compare independent outcomes to the workbook fixture and oracle entries, including exact denominators and protected failures. Record run ID, app version, role, expected and observed results, defect or retest reference and evidence location. The owner makes the final release decision after independent QA.

