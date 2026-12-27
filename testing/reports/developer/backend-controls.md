# Lane D — backend controls evidence (2026-12-27)

Developer verification only. This is **not** independent (Lane U) QA evidence. It does not change any manual or browser execution state.

Build: uncommitted working tree, 2026-12-27. Local PostgreSQL 18 (project cluster, loopback 55438), disposable database `qualitygate_test`. No schema change.

## Results

| Check | Result |
| --- | --- |
| Backend build, typecheck and lint | Pass (3 earlier lint errors fixed) |
| `npm --prefix backend test` | 3 suites, 28 tests passed |
| Database suites (`backend/test/db`) | 3 suites, 55 tests passed (41 existing + 14 new). Run as separate Jest processes with the `test:db` configuration |
| `node testing/api/release-journey.mjs` | PASS, 66 HTTP responses |
| `node testing/api/backend-surface.mjs` | PASS, 42 HTTP responses |

## Defects found and fixed

| Defect | Fix | Asserted by |
| --- | --- | --- |
| Revising a requirement, case or plan did not check that referenced records and members belong to the project. | Create and revise share one reference check. A reference already on the record may stay after it is archived; it cannot be newly selected. | Isolation tests in `controls.db.spec.ts` |
| Revising a case's shared steps left the old step snapshot in place. | The snapshot is rebuilt on revision; earlier versions keep theirs. | FR-06-08 test |
| The executions export always reported 0 attempts and showed the case ID instead of its key. | It reads the stored attempt count and resolves the key. | Export test |
| Two recovery codes used at the same time could restore a spent code. | The stored list is updated only if it is unchanged since it was read. | Concurrent recovery-code test |
| A delegate could sign off while the delegator's organization membership was suspended. | The delegator must hold an active membership. | FR-13-08 test |

## Also asserted in `backend/test/db/controls.db.spec.ts`

- Exports omit other projects' rows and refuse non-members and foreign releases.
- Self and circular requirement dependencies are rejected.
- A defect raised from an attempt inherits its case, revision, cycle, environment and attempt.
- A mandatory skip cannot be approved, and a Critical defect cannot be deferred.
- A regression cycle cannot leave out a mandatory suggested case.
- CI deployment requires the authorized candidate, and a replay changes nothing.
- A public snapshot needs organization approval, is cacheable, names its release and can be revoked.
- MFA challenges expire, a recovery code works once, and enabling and disabling are audited.
- Event, Version and SecurityEvent rows cannot be edited or deleted. A failed command leaves no audit event.

## Still not covered

- Isolation of every read and search route (exports and revise references only).
- Email verification, portfolio summary and release comparison acceptance.
- Rollback when the audit insert itself fails.
- Recording of an accepted regression review decision.
- The frontend.
