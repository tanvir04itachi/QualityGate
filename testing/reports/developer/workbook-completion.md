# Lane D developer verification · workbook completion · 2026-12-30

Candidate: uncommitted working tree based on `54ca07f`. Windows, production Next.js build, compiled NestJS API, disposable loopback PostgreSQL. The owner's independent QA results remain **Not Run**.

## Defects found and fixed

| Reference | Defect | Fix |
| --- | --- | --- |
| FR-12-08 | A rate such as 94.9975% was shown as 95% next to a failed 95% gate. | Rates show two decimals and never round up to a whole number, on screen and in reports. |
| BR-13 | A defect could be verified with a pass from another environment. | Verification needs a pass in the environment where the defect was reported. |
| SRS §6.2 | A Critical disposition could only be confirmed in some of the states where it can be pending. | The QA Lead sees **Confirm disposition** in every state that allows it. |
| FR-08-08 | The defect list could not be filtered by assignee, and the slot view missed defects linked later. | Both are included. |
| FR-16-03 | An export above the row limit was cut without telling the person. A list of exactly the limit was reported as cut. | The file name ends in `first-…-rows`, the Exports tab explains it, and only a longer list counts as cut. |
| FR-16-08, DEMO-08 | A public report said "withdrawn" while the service was only unavailable. | It names the outage, offers a retry and shows a returning reader the last copy with its date. A withdrawn report leaves no copy. |
| FR-02-01 | Creating an organization left no audit event. | It is recorded. |
| NFR-08 | Dashboards read all records of a project without a bound. | Whole-project reads stop at a limit with an explanation. |
| NFR-21 | The service reported ready with a missing or failed migration. | The readiness address answers 503 until every migration is applied. |

`backend/src/common/clock.ts` is now the only source of the current time (NFR-13). `scripts/release-check.mjs` ties a set of local checks to one commit (NFR-21). The [hosting guide](../../../docs/user-guides/hosting.md) lists the settings for a free host (NFR-15).

## Checks

| Check | Result |
| --- | --- |
| Backend, frontend and automation typecheck, backend and frontend lint, builds, OpenAPI check | Passed |
| Backend unit tests | 32 passed |
| Database suites | 251 of 251 passed |
| Backup and restore drill | Passed on the local database |
| Release check | Passed: migrations on an empty database, API build, API contract, lint, unit tests and web build. It ran in a separate local copy with this working tree committed there. The first run failed at the web build because the script passed on `NODE_ENV=development` from `backend/.env`. The script was corrected. Run it again on the final commit. |
| Browser suite in Chromium, `workbook-0378e64aec` | 287 of 289 passed |

Both failures were in the tests. The organization test and the release journey share an administrator, and the journey did not wait for its new organization. Two tests also pressed **Evaluate** before the page had the newest evidence, which the server correctly refused with "Record changed. Refresh and try again." After the corrections the journey passed twice in `workbook-223b3ced1e`, together with the organization test, and the release test passed in `workbook-c5b9629886`. An earlier rerun, `workbook-0926689e63`, still had one journey failure of the second kind and one failure from repeating a test on data it had already changed. The whole suite was not run again after these test corrections.

**Not run in Firefox and WebKit.** Firefox and WebKit were left out of this pass at the owner's request. Their last full run used the earlier build and 146 checks per browser.

## Workbook coverage

323 of 356 variants have a complete browser script, 31 are partial and two have none. All 22 smoke variants are complete. "Complete" means that a script asserts every part of the expected result. It does not replace the owner's run.

- **Partial, 18.** Each module's responsive and accessibility variant. Size, keyboard and axe checks run at three viewports, and visual quality needs a person.
- **Partial, 13.** The reason stands in the [register](../../../docs/quality/automation-implementation-register.csv). Several ask for something the application does not offer: a milestone range, a tag filter, a selectable page size, a date filter on Trends, revising an active plan, and mandatory steps and results on a defect.
- **No script, 2.** AUT-QG-14-004-V01 needs a changeable regression depth, and AUT-QG-17-006-V01 a mail server that fails.

## For the owner to decide

- A defect in **Assigned** cannot be handed to another developer. If that developer is suspended, the defect stays where it is. SRS §6.2 has no step for this.
- An active test plan is not revised. New scope needs a new approved plan (AUT-QG-05-005-V01).
- The delegation form lists yourself, although the server refuses it.

## Not verified

- The new tests and the current build in Firefox and WebKit (NFR-10).
- Hosted HTTPS, response times and cold starts (NFR-02, NFR-07), a hosted rollout (NFR-21) and a real mailbox.
- Assistive technology and visual review by a person (NFR-09, NFR-10).
- The owner's portfolio evidence (BR-23, DEMO-07, DEMO-08).
