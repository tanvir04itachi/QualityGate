# Lane D · Playwright workbook coverage

The workbook lists 356 variants across 188 groups. Playwright discovery reports individual checks per browser and viewport. The implementation register tracks unique workbook variants. A passing partial script does not satisfy the full workbook assertion.

The inventory covers all 356 rows. It identifies 323 complete browser scripts, 31 partial variants and two unscripted variants. All 22 planned smoke variants are complete. The [workbook completion report](workbook-completion.md) describes the latest pass, and the text below covers the earlier runs. The owner execution cells remain **Not Run**.

The new fixtures cover separate candidate phases and role identities, four independent protected gate failures, high-priority boundaries, paginated notifications, an uncovered trace requirement, exact execution outcomes, and two independent tenants. Test setup uses a generated loopback database whose name ends in `_test`. The tests themselves drive and assert browser-visible behavior.

## Developer results

These counts use the broad run and subsequent focused runs. Each cell gives passed and failed checks. A check can be a browser or viewport repetition of a workbook variant. Each run has its own `results.xml` under `testing/reports/private/developer/<run>/`.

| Run | Scope | Chromium | Firefox | WebKit |
| --- | --- | --- | --- | --- |
| `workbook-6c236c2348` | Release, gate and authentication smoke | 11 passed | — | — |
| `workbook-60f514e6ac` | Gate boundaries, revocation and notifications | 5 passed, 1 failed | — | — |
| `workbook-59d75afc2c` | Broad browser run before focused corrections | 94 passed, 5 failed | 94 passed, 5 failed | 87 passed, 12 failed |
| `workbook-7b14d9447b` | Tenant scope, outcomes, traceability, plans and reports | 16 passed, 1 failed | 16 passed, 1 failed | 14 passed, 3 failed |
| `workbook-e4ede1dc37` | Identity, review, approvals, build and application checks | 11 passed, 2 failed | 11 passed, 2 failed | 9 passed, 4 failed |
| `workbook-80c66eacba` | Corrected tenant defect fixture and isolated mobile title check | 1 passed, 1 failed | 1 passed, 1 failed | 1 passed, 1 failed |
| `workbook-0c3c274dea` | Corrected Overview selector | 1 passed | 1 passed | 1 passed |
| `workbook-682ed4877c` | Whole suite, 2026-12-30 build | 121 passed | 121 passed | 119 passed, 2 failed |
| `workbook-003c8907e0` | The two WebKit failures, one worker | — | — | 2 passed |
| `workbook-af6d932a6b` | Whole suite, known limitations pass | 146 passed | 146 passed | 143 passed, 3 failed |
| `workbook-0378e64aec` | Whole suite, workbook completion pass | 287 passed, 2 failed | — | — |
| `workbook-0926689e63` | The two failures and the organization test, twice each | 4 passed, 2 failed | — | — |
| `workbook-223b3ced1e` | Release journey and organization test, twice each | 4 passed | — | — |
| `workbook-c5b9629886` | Release phase test | 1 passed | — | — |
| `workbook-ff2c4a1930` | Whole suite, owner decisions build | 283 passed, 6 failed | — | — |
| `workbook-8b241350d7` | Whole suite after test corrections | 286 passed, 3 failed | — | — |
| `workbook-b01f65acc7`, `workbook-c2c7413667` | The three failures, twice | 3 passed each | — | — |

The known limitations run used 36 complete and 57 partial variants. Its three WebKit failures passed after fixes. See the [known limitations pass](limitations-pass.md).

For the two whole-suite runs before it, using the latest result for each check, all 121 checks passed in each browser. **All 31 complete variants passed in all three browsers**, and the 47 partial variants passed the assertions they currently implement. The whole suite has not had a single clean run, because the two WebKit checks timed out in the full run and passed on rerun. The [2026-12-30 report](gap-closure.md) describes both.

## Findings

The 2026-12-29 runs found three application defects. All three are fixed and pass in Chromium, Firefox and WebKit. Owner confirmation is pending.

| Variant | Finding | Fix |
| --- | --- | --- |
| AUT-QG-13-004-V04 | Removing the QA Lead's grant changed the approver in decision history to **Former member**. | The original name is kept (KL-08). |
| AUT-QG-11-001-V01 | The Draft release form could not select approved scope. | The form accepts approved requirements and keeps their revisions (KL-09). |
| AUT-QG-04-005-V02 | A 160-character title overflowed the mobile drawer. | The heading, table and version comparison wrap (KL-10). |

## Reproduce the developer checks

Run `node testing/automation/run-developer.mjs --workers=2 --timeout=60000` from the repository root with the production frontend build and local PostgreSQL available. The runner prints its ignored report directory, which contains Chromium, Firefox and WebKit JUnit results and failure traces. Run `python scripts/audit_browser_workbook.py` to recalculate script coverage. Run `python scripts/browser_run_summary.py <results.xml> [<later-results.xml> ...]` to calculate browser and workbook results separately.

Workbook dependencies stay with their variant rows. The 21 mixed visual scenarios still require human judgment for visual fidelity, focus or assistive technology where specified. The 53 fixture-dependent variants require the controlled setup described in their respective rows. The 329 variants that also need developer evidence still require their technical assertions. The independent execution fields remain with the owner.
