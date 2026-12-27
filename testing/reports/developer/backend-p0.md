# Lane D — backend P0 requirement tests (2026-12-27)

Developer verification only. This is **not** independent (Lane U) QA evidence and changes no manual or browser execution state.

Build: uncommitted working tree on top of `350d353`, 2026-12-27. Local PostgreSQL 18, disposable `qualitygate_test` database.

## Results

| Check | Result |
| --- | --- |
| `npm --prefix backend run test:db` | 10 suites, 171 tests passed (80 new) |
| `npm --prefix backend test` | 28 tests passed |
| Backend typecheck, lint, build | Pass |
| `npm --prefix backend run openapi:check` | Contract current |
| `node testing/postman/run.mjs` | 23 modules, 2,499 checks, 0 failed |

## New suites

| Suite in `backend/test/db` | Tests | Requirements |
| --- | ---: | --- |
| `p0-identity` | 16 | FR-01, FR-02, FR-03-02, FR-18-05 |
| `p0-design-execution` | 24 | FR-04 to FR-09 |
| `p0-release-gates` | 29 | FR-10 to FR-13 |
| `p0-automation-reporting` | 11 | FR-14 to FR-16, FR-18-01 |

Test names carry the requirement IDs. State rules are checked against the full transition tables of SRS §6.2 to §6.4: every transition that is not listed must be refused because of the state. The write isolation test covers every tenant-scoped POST route and fails when a new route is added without a case.

## Defects found and fixed

| Defect | Rule | Fix |
| --- | --- | --- |
| Linking another case to a scoped requirement left the release Authorized. | BR-09 | Trace-link and traced-case changes invalidate pending decisions. |
| After a re-evaluation, a sign-off made on different evidence was still accepted. | BR-20, §6.6 | Authorization and deployment compare the evidence fingerprint of the earlier decision. |
| A result mapped to one case could be accepted for another case. | FR-15-03, BR-13 | The active mapping must match the case version of the slot. |
| Someone whose invitation expired could not be invited again. | FR-02-02 | A replacement link is issued and the earlier one stops working. |
| An email address with a space before or after it was refused. | FR-01-01 | The address is trimmed before the format check. |

## Not covered here

- Partial rows need a browser check, except FR-15-03, AT-28 and E2E-11, which wait for the owner decision in KL-06.
- E2E-01, E2E-02, E2E-03 and E2E-08 are Lane U scenarios and stay Pending.
