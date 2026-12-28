# Lane D — backend P1 requirement tests and automation mapping (2026-12-28)

Developer verification only. This is **not** independent (Lane U) QA evidence and changes no manual or browser execution state.

Build: uncommitted working tree on top of `a73f780`, 2026-12-28. Local PostgreSQL 18, disposable `qualitygate_test` database.

## Results

| Check | Result |
| --- | --- |
| `npm --prefix backend run test:db` | 14 suites, 216 tests passed (45 new) |
| `npm --prefix backend test` | 31 tests passed (3 new) |
| Backend typecheck, lint, build | Pass |
| `npm --prefix backend run openapi:check` | Contract current |
| Frontend typecheck, lint, build | Pass |
| `npm --prefix testing/automation run typecheck`, `python scripts/intake.py` | Pass |
| `node testing/postman/run.mjs` | 23 modules, 2,503 checks, 0 failed |
| `testing/developer-smoke/browser.mjs` in Edge | 10 role landings passed |

## Automation mapping (KL-06)

- The API refuses to accept a result that has no active mapping, for AE and QL. The refusal changes neither the slot nor the metrics.
- A run now lists its results with their mapping. AE and QL can map a test from there, or on the Automation mappings screen.
- Checked in Edge on a private seeded database, as AE at 1440 px: refusal, conflicting mapping, keyboard use, mapping, acceptance and the empty list. The result buttons were also checked at 390 px. QA can read mappings but not create them.

## New suites

| Suite in `backend/test/db` | Tests | Requirements |
| --- | ---: | --- |
| `p1-projects` | 11 | FR-02-01, FR-03, FR-10-01, FR-10-02, FR-18-04, AT-04 |
| `p1-design` | 12 | FR-04 to FR-06, AT-26, AT-39 |
| `p1-execution` | 9 | FR-07 to FR-09, FR-15-07, AT-15 |
| `p1-release-collaboration` | 9 | FR-11, FR-17, AT-31, AT-41, E2E-12 |

`api.db.spec.ts` gained 3 tests (AT-37, AT-40, E2E-15), `p0-automation-reporting` gained 1 (FR-15-03) and `policy.spec.ts` gained 3 (AT-20, AT-40).

## Defects found and fixed

| Defect | Rule | Fix |
| --- | --- | --- |
| Revising a requirement or case without sending priority, type or mandatory reset them to the defaults. | FR-04-03, FR-06-04 | A field left out keeps its stored value. |
| Archived projects stayed in the default project list. | FR-03-06 | `/me` lists them only with `archived=true`. The project selector shows them apart and never opens one by default. |
| The project overview listed people whose organization membership was suspended. | FR-03-05 | Only active members are listed. |
| An environment address could contain a user name and password. | FR-10-01 | Such an address is refused. |
| A regression cycle could not include a case that has datasets. | FR-06-08, FR-14-03 | One slot is created for each dataset. |
| A defect reported directly against a released release was not counted as post-release. | FR-08-09, FR-11-08 | It is marked when it is created. |
| Release traceability, and its export, left out the linked defects. | FR-09-01 | Defects of the candidate or release, and Critical ones, are listed per requirement. |
| Flaky detection mixed results from different datasets. | FR-15-07 | Results are compared within one dataset, and the definition says so. |
| The API answered 500 while the database was unavailable. | SRS §8.1, AT-37 | It answers 503 and asks the user to try again. Also checked with the built API and an unreachable database port. |

Release reports stored before this change keep their original rows, without the defects.

## Follow-up: invalidation notices (KL-07, 2026-12-28)

By owner decision, QL and RM are told about an evidence change only when it withdraws a current evaluation or approval. The readiness revision still rises on every relevant change. One test was added to `p1-release-collaboration` for this (FR-17-01); it failed before the change.

Build: uncommitted working tree on top of `51edb13`. `test:db`: 217 of 217 passed. An earlier full run, with other checks running beside it, had one timeout in the 10,000-slot gate test (O-06); that test took 7 s in the clean rerun. The results table above belongs to the earlier build.

## Not covered here

- Partial rows need a browser check: FR-08-09, FR-17-02, FR-17-03, AT-37, AT-41, E2E-12 and E2E-15.
- AT-36 is a browser scenario and stays Pending.
