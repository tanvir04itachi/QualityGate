# Lane D developer verification · 2026-12-29

Candidate: working tree based on `c8f034a`. Windows, production Next.js build, compiled NestJS API and disposable loopback PostgreSQL. The browser fixture used a migrated `qualitygate_completion_test` database. First-time setup ran before seeding, then the ten fictional role accounts and a separate project for supplemental workflow checks were added. The browser API used higher login and API rate limits in its process environment for the repeated synthetic sign-ins.

| Check | Result |
| --- | --- |
| Backend and frontend build and lint, frontend and automation typecheck | Passed |
| Backend unit tests | 31 passed |
| Database suites, `npm exec -- jest --config jest.db.config.cjs --maxWorkers=2` from `backend` | 222 passed in 14 suites, including the large gate oracle and baseline fixtures. All 52 affected design and revision tests passed again after the final compatibility adjustment. |
| Prisma migration deploy and schema comparison in the disposable browser database | Passed, no schema differences |
| `npm --prefix backend run openapi:check` | Current |
| `node testing/api/release-journey.mjs` | 66 HTTP responses checked across the Critical block, retest, independent approvals, stale authorization and fictional deployment |
| `python scripts/intake.py` | Source workbook catalogs reconciled |
| All authored Playwright browser cases in Edge, developer reporter and artifacts | 71 passed, including all four cases flagged in the stage 3 report. The sample count was exercised on the final build. |
| Targeted Playwright checks on the final build in Chromium, Firefox and WebKit | 21 passed across the four previously failing variants and three Automation viewports per browser. An initial WebKit failure showed that a background tab could retain protected UI after logout. A shared session cookie check now clears the stale view. |

| Screen and actor | Observed behavior |
| --- | --- |
| Entry, first-time owner | A valid setup key establishes the first owner and opens organization administration. |
| Members & projects, OA without a project role | Current grants are visible. An invitation appears as Pending, and revocation changes it to Revoked. A new Draft project can be archived. |
| Defect tracker board, assigned DEV | Dragging an Assigned defect to Resolved shows a refusal and leaves it Assigned. The keyboard action transitions it to In Progress. A valid drop opens the fix form, and the card moves only after the required build and evidence are submitted. |
| Regression impact, QL | The dependent case shows the source requirement and dependency path. |
| Execution runner, QL | Bulk assignment accepts both selected slots. Filtering for the old tester hides them, and filtering for the new tester shows both. |
| Automation runs, QL | The flaky case shows two passes, one failure and three accepted results. |
| Quality summary, QL | Publication history shows a link to the public report and lets the publisher withdraw it without pasting the link. |
| Test cases, QA | An optional note stays empty after reopening the saved revision. Excel import previews a valid row and creates a Draft case after confirmation. |
| Requirements and Overview, PM | An optional owner can be cleared and stays unset in the saved version. Overview selects the Testing release when a newer Draft exists, and an explicit draft choice survives reload. |

The new database cases assert invitation statuses, token redaction, organization scope, grant visibility without project evidence access, project publisher scope, revocation, and removal of optional values without altering earlier record versions.

The workbook execution statuses and owner acceptance record belong to independent QA. The authored browser suite covers only part of the 356-variant workbook. Hosted behavior, real SMTP delivery, the remaining tracker evidence, and the stakeholder permission decision still require follow-through.
