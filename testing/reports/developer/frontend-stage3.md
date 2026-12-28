# Lane D — frontend stage 3: remaining screens (2026-12-29)

Developer verification only. This is **not** independent (Lane U) QA evidence and changes no manual or browser execution state.

Build: uncommitted working tree on top of `6dcfe5e`. Production frontend build and compiled API on private, freshly seeded local databases. Browser: Microsoft Edge.

## Built

| Area | Content |
| --- | --- |
| Test design | Modules, milestones, project settings, requirements, plans, cases, folders with tree, reusable steps, custom fields, CSV/Excel import and export, version comparison, links, impact warning |
| Execution | Cycles with progress and comparison, runner with tester filter, several results at once, files, discussion and linked defects |
| Defects | List, read-only board, aging, full life cycle, independent confirmation of critical dispositions |
| Release management | Builds and deployments, environments, gate policy editor with nested conditions, simulator, release comparison, delegation |
| Reporting | Traceability matrix, summary, dashboard, trends, workload, exports with verification, portfolio, public report page |
| Automation and regression | Report file import, access tokens, import history, flaky tests, suggestions, decisions, regression cycles |
| Workspace | Inbox, comments with mentions, audit history, members, roles and templates, projects, platform operations, account, two-step sign-in, sessions, invitation and reset links |

## Defects found and fixed

| Defect | Fix |
| --- | --- |
| Backend, FR-04-05: "Confirm after review" did not link the case to the new requirement version, so later requirement changes no longer flagged the case | The links of the last approved case version are carried over. A database test failed before the fix and passes after it. |
| Backend: requests failed now and then with status 500 under parallel use, because the API closed idle connections the web server was about to reuse | The API keeps idle connections for 65 seconds. No connection reset in the repeated runs. |
| Module dependencies were looked up as requirements | Links use the kind of the record on screen |
| The simulator was refused unless all three category groups had numbers | Empty groups are sent as not applicable |
| Cycle comparison was refused | Duplicate sort parameter removed |
| The regression cycle form preselected cases that still need review and then failed | These cases are named and left out until reviewed |
| A quarantined automation result did not say why | The reason is shown |
| Low contrast on small text in the selected approval row and on links inside notices; "Correct result" used for builds and comments | Darker colours; separate labels |

## Results

| Check | Result |
| --- | --- |
| Frontend typecheck, lint, build | Pass |
| Backend typecheck, lint, 31 unit tests, 218 database tests | Pass |
| Test design, bulk results and cycle comparison (PM, QA, QL) | 12 of 12 steps |
| Defects, builds, environments, policies, delegation, release comparison (PM, QA, QL, RM, DEV) | 7 of 7 |
| Reports, trace, regression, automation, audit, inbox (PM, QA, QL, AE, AU, ST) | 10 of 10 |
| Invitation, roles, projects, account, two-step sign-in, recovery, platform (OA, PA, new member) | 9 of 9 |
| Regression cycle after review (QL) | 2 of 2 |
| Public report, advisory acknowledgement, sign-off and authorization as a delegate (OA, PM, QL, RM, AE, QA) | Pass |
| Plan, cycle, skip, correction and defect life cycles (PM, QA, QL, DEV) | 7 of 7 |
| Module, requirement, build, environment and policy life cycles, last administrator, evidence downloads, demo (PM, QL, DEV, RM, OA) | 8 of 8 |
| Page overflow and serious or critical axe issues: every menu item, first record, create form and tab, ten roles, 360 to 1440 px | 574 screens, 0 issues |
| Stage 1 and stage 2 journeys, repeated | Pass |
| `testing/developer-smoke/browser.mjs` | 11 of 11 |
| `testing/automation` specs, run in Edge as a developer check with separate output | 67 of 71 |

After the 574-screen sweep only the button labels for build and comment corrections changed. The QA Lead screens (75), the specs and the smoke script were repeated on the final build.

### The four specs that do not pass

The cause of each lies in code this stage did not change (judged from the source; the specs were not run on the earlier build). The specs were not edited.

| Spec | Reason |
| --- | --- |
| AUT-QG-01-002-V02, AUT-QG-01-005-V01 | `getByRole('alert')` also matches the hidden route announcer that Next.js adds to every page |
| AUT-QG-01-004-V01 | Opening `/` again replaces the history entry, so Back leaves the application for a blank page |
| AUT-QG-16-001-V02 | Expects unquoted `PG-04,1,0,FAIL`; the export quotes every value and includes the label |

## Built but not exercised in the browser

- First-time owner setup; assigning several slots at once; the tester filter.
- A flaky test with enough runs to be listed; suggestions that come from dependencies.
- Excel import; putting a project on hold or archiving it.

## Known limits

- The API has no list of open invitations or of published public reports. The withdraw form needs the public link.
- An administrator without a project role cannot see current grants and removes them by choosing member and role.
- An optional value cannot be emptied when a record is revised. The form says so.
- Two-step sign-in shows a setup key and an app link, no QR code.
- The defect board is read-only. State changes are made in the record, where their required fields are.
- Quality gates and the summary open on the newest unfinished release, which can be an empty draft.
