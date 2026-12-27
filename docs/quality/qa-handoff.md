# QA handoff

**Decision: Not ready for full independent QA.** The developer evidence covers the first release journey and the ten role entry points. The complete workbook browser suite, fixture matrix and requirement verification remain in progress.

The owner execution copy is `testing/manual/QualityGate_Manual_Execution.xlsx`. The source workbooks stay under `docs/quality/source`. The 357 manual IDs, 188 grouped specifications, 356 variants, 22 planned smoke candidates, 119 families and 15 end-to-end journeys have been reconciled by `scripts/intake.py`. See the reference manifest and verification matrix. Every independent case starts **Not Run**. Developer reports describe actual developer-only checks.

Use the Test Plan §6 sequence C0–C8 and read START.HERE before executing. Compare independent outcomes to the workbook fixture and oracle entries, including exact denominators and protected failures. Record run ID, app version, role, expected and observed results, defect or retest reference and evidence location. The owner makes the final release decision after independent QA.

