# Lane D — gate oracle evidence

**Lane:** D (developer technical verification). This is not independent Lane U QA, and it does not change any workbook execution status.

| Field | Value |
| --- | --- |
| Run date | 2026-12-26 |
| Build | Uncommitted working tree (the repository has no commits yet). Engine sources: `backend/src/modules/readiness.ts` sha256 `4595daec…44413c`, `backend/src/modules/policy.ts` sha256 `cce608e6…0cab` |
| Environment | Windows 11, Node.js 24.16.0, npm 11.17.0, PostgreSQL 18 project cluster on 127.0.0.1:55438, disposable database `qualitygate_test` |
| Command | `npm --prefix backend run test:db` |
| Suite | `backend/test/db/gate-oracles.db.spec.ts` (harness: `test/db/database.ts`, `test/db/workspace.ts`) |
| Result | 36 passed, 0 failed, 0 skipped, 0 not run (about 20 s) |

## What the suite does

Each test builds its own fictional organization and project directly in the disposable database, then calls the real `evaluate()` inside a RepeatableRead transaction. Expected values are literals from the Test Strategy §7.2 oracle table (`testing/fixtures/oracles.csv`) and SRS §6.5. They are not taken from application output.

The harness refuses to run unless the target is a loopback host and the database name ends in `_test`. The database is created and migrated with the committed migrations (`prisma migrate deploy`) on first use.

| Oracle | Checked behavior |
| --- | --- |
| Happy path | All protected and blocking gates PASS, so readiness is Eligible |
| O-01 | 100 slots (94 P, 2 F, 1 B, 1 NR, 2 approved skips): completion 99 % fails; 94/98 displays 95.92 % and passes |
| O-02 | 0 slots: pass rate and completion are N/A (UNKNOWN), PG-02 fails. Three approved optional skips: completion 100 %, pass rate N/A, PG-02 fails |
| O-03 / O-04 | Unapproved optional skip gives 90 % / 90 %. Approved skip gives 100 % / 100 % |
| O-05 | Mandatory skip with a forged `skipApproved` flag: 90 % / 90 %, PG-03 fails |
| O-06 | 9,499 / 9,500 / 9,501 of 10,000 at 95 %: FAIL / PASS / PASS |
| O-07 | 1,899 / 1,999 displays 95.00 %, but the raw value is below 95 %, so it fails |
| O-08 | 5 requirements, 4 designed, 3 executed, 2 verified: 80 / 60 / 40 %. A stale case version does not count |
| O-09 | A slot from another candidate build fails PG-02. An In Progress retest replaces the earlier pass |
| O-10 | A Critical defect in New, Assigned, Fixed, Ready for Retest, Reopened or Deferred blocks (PG-04 = 1). Verified, Closed, Rejected and Duplicate do not |
| BR-11 | An unresolved Critical defect on another build is still relevant |
| O-11 | A Critical duplicate of an open canonical Critical defect is counted once |
| O-12 | 1 / 2 / 3 open P0/P1 defects against the ≤ 2 rule: PASS / PASS / FAIL |
| O-13 | Configured regression gate with zero regression slots is UNKNOWN and blocks |
| O-14 | A requirement revised after testing makes the RTM row Stale and fails PG-02. A revised case drops design coverage to 0 |
| BR-19 | A blocking group that is UNKNOWN blocks. An OR group with one PASS branch passes. A failing advisory group does not block. A superseded policy fails PG-01 |

## Sensitivity check (mutation)

To show the suite is not vacuous, two defects were injected into a temporary copy of the engine. The original files were then restored, and their hashes were verified against the change index.

| Injected defect | Tests that failed |
| --- | --- |
| Count any optional skip as approved (`readiness.ts`) | Happy path, O-03, O-04 |
| Weaken `>=` to `>` in rational comparison (`policy.ts`) | O-06 at exactly 9,500, O-13, both rule-group tests, advisory group |

In total, 7 of 36 tests failed under the mutation and all 36 passed after the restore.

## Not covered here

These need command-level or concurrency tests:

- Approve-skip and defer commands (BR-14, BR-18)
- Decision invalidation and serialization (BR-09, BR-13, BR-20, BR-21)
- Empty group and invalid enum rejection (FR-12-09)
- Policy publication (FR-12-01)
- Evaluation snapshot fields (FR-12-04)

Another open point: an RTM row whose only link targets a superseded case version reports **Uncovered** rather than **Stale**. SRS §6.5 lists "outdated" links under Stale. This needs an owner decision before the behavior changes. It is recorded in `docs/quality/known-limitations.md`.
