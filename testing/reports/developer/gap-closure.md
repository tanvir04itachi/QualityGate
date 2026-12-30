# Lane D developer verification · 2026-12-30

Candidate: uncommitted working tree based on `9c09639`. Windows, production Next.js build, compiled NestJS API, disposable loopback PostgreSQL. The owner's independent QA results remain **Not Run**.

## Changes

| Reference | Change |
| --- | --- |
| KL-08, FR-13-04 | Decision history keeps the name of a person whose project access was removed. `GET /projects/{projectId}/people/{userId}` returns a name only to project readers and only for people who appear in that project's records. Pickers still list current members only. |
| KL-09, FR-11-01 | The Draft release form accepts approved requirements and stores their exact revisions. The release shows them as planned scope until a baseline is frozen. |
| KL-10 | Long unbroken titles wrap in the record heading, table and version comparison. |
| DEMO-06 | Demo workspaces never queue email. |
| FR-17-06 | The inbox marks a notification whose email was not delivered. |
| FR-05-07, FR-16-06 | Workload includes open work of former members. Trends show the period they cover. |
| BR-03 | Screens use the project time zone unless a person has chosen their own. |
| FR-06-07 | The execution runner warns when a slot's test case is archived. |

## Checks

| Check | Result |
| --- | --- |
| Backend, frontend and automation typecheck, backend and frontend lint, builds | Passed |
| Backend unit tests | 31 passed |
| Database suites | 235 tests in 15 suites. The full run passed 232 and failed three. All three passed when their suites were rerun, see below. There has not been a single clean full run. |
| `node dist/openapi.js --check` | Current |
| `python scripts/intake.py` | Source workbook catalogs reconciled |
| Browser suite, `workbook-682ed4877c` | 361 of 363 checks passed: Chromium 121 of 121, Firefox 121 of 121, WebKit 119 of 121 |
| Two WebKit failures rerun, `workbook-003c8907e0` | 2 passed |
| `npm audit --omit=dev` | Frontend: none. Backend: four high advisories in Prisma 6 tooling (KL-03). |

### Failures in the full runs

- **Cross-tenant sweep (database).** The sweep did not fill in the new route's `userId`, so the API answered 400 instead of 404. The test now supplies another tenant's person and receives 404.
- **1,000-slot baseline and 10,000-slot gate (database).** Both exceeded their time limits while three workers shared the computer with other checks. They passed when rerun with fewer workers. The gate cases then took about three to four seconds each.
- **AUT-QG-04-002-V02 and the E2E-01 to E2E-03 journey (WebKit).** Both timed out. WebKit clicks took four to five seconds with several windows open. Without trace recording the journey finished in 33 seconds, so its spec now turns tracing off and keeps failure screenshots. The review test passed unchanged when run with one worker. The cause of its stalled click was not established.

## Not verified

- The failed-email label in the inbox has no browser check. Email was tested with a local SMTP server, not a real mailbox.
- Hosted behavior, manual assistive technology review and the remaining Partial and Pending rows of the [requirements tracker](../../../docs/implementation-progress/requirements.csv).
