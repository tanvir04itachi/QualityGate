# QA handoff

**Decision: Not ready for full independent QA.** Developer checks cover the release journey, ten role entry points, the authored browser suite, and the documented workflows added or verified on 2026-12-29. The full workbook browser suite, fixture matrix and requirement verification remain in progress. See the [developer workflow report](../../testing/reports/developer/documented-workflows.md).

The owner execution copy is `testing/manual/QualityGate_Manual_Execution.xlsx`. The source workbooks stay under `docs/quality/source`. The 357 manual IDs, 188 grouped specifications, 356 variants, 22 planned smoke candidates, 119 families and 15 end-to-end journeys have been reconciled by `scripts/intake.py`. See the reference manifest and verification matrix. Every independent case starts **Not Run**. Developer reports describe actual developer-only checks.

Use the Test Plan §6 sequence C0–C8 and read START.HERE before executing. Compare independent outcomes to the workbook fixture and oracle entries, including exact denominators and protected failures. Record run ID, app version, role, expected and observed results, defect or retest reference and evidence location. The owner makes the final release decision after independent QA.

