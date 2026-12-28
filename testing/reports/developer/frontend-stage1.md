# Lane D — frontend stage 1: Overview, execution runner and record lists (2026-12-28)

Developer verification only. This is **not** independent (Lane U) QA evidence and changes no manual or browser execution state.

Build: uncommitted working tree on top of `51f095c`. Production frontend build and compiled API on a private, freshly seeded local database. Browser: Microsoft Edge.

## Built

| Screen | Handoff | Content |
| --- | --- | --- |
| Overview | §4 | Four figures with their counts, release candidate, blocking gates, test distribution, blockers with links, recent activity or team. |
| Execution runner | RUN-03, RUN-04, part of RUN-05 | Slot list with cycle, status and tester filters; frozen case version, attempt form, attempt history, linked defects, defect report, QL correction. |
| Record lists and details | §7 | Useful columns, status filter, readable details instead of JSON, address that reopens the record, retry and empty states. |
| Shell | §2, §3 | Handoff colours and sizes, unread count, cached data cleared when the person, role or project changes. |

## Results

| Check | Roles | Result |
| --- | --- | --- |
| Typecheck, lint, build | | Pass |
| Runner: retest, unsaved warning, outcome required, history, defect with references | QA | Pass |
| Overview figures, links, browser Back | QL | Pass |
| Read-only access | ST, AU | Pass |
| Create, submit, independent approval, revise, stale form, server failure, empty list | PM, QL | Pass |
| Automation mapping (before the last change to the refresh prompt) | AE, QA | Pass |
| Page overflow and serious or critical axe issues, all available screens and first record: QL at 360 and 1440 px, AE at 768 px, OA, PA, ST and AU at 360 px | | 143 checks, 0 issues |
| `testing/developer-smoke/browser.mjs` | All ten | Pass |

The sweep first found 53 issues: list pages were wider than a phone screen, some tables could not be scrolled by keyboard, and hovered links had too little contrast. All were fixed.

## Not built yet

- Release readiness workspace, gate evaluation history and the approvals screen still use the general lists.
- Runner: file attachments, bulk assignment and results. Defects: board view.
- Forms offer the same fields as before; several optional fields of the API have no input yet.
