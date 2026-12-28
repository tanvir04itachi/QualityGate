# Lane D — frontend stage 2: release readiness, quality gates and approvals (2026-12-28)

Developer verification only. This is **not** independent (Lane U) QA evidence and changes no manual or browser execution state.

Build: uncommitted working tree on top of `6dcfe5e`. Production frontend build and compiled API on a private, freshly seeded local database. Browser: Microsoft Edge. The backend was not changed.

## Built

| Screen | Handoff | Content |
| --- | --- | --- |
| Release workspace | §5.11 | Phase, readiness and candidate, next step, four figures, and tabs for gates, decisions, baseline and scope, evaluations and history. Evidence package and summary downloads. |
| Baseline form | REL-02 | Offers eligible builds, environments, policies, approved requirements and test slots only. Changing a baseline starts from the previous scope. |
| Quality gates | §5.12 | Failing checks first, evaluation, review request, and stored evaluations that can be reopened. |
| Approvals | §5.13 | Releases waiting for a decision, who must act, QA sign-off and authorization, decision history with the reason a decision was withdrawn. |

A decision that is not possible yet is disabled and its reason is shown. Decisions carry the evaluation on screen, so the API refuses them when evidence has changed. Opening a menu item reads the data again. Percentages are rounded down, so 94.99% is never shown as 95%.

## Results

| Check | Roles | Result |
| --- | --- | --- |
| Typecheck, lint, build | | Pass |
| Blocked release: failing gates, disabled review with reason, stored evaluation reopened unchanged | QL, RM | Pass |
| Evaluate, review, sign-off, authorization, deployment record, decisions become Consumed | QL, RM | Pass |
| Authorization refused when evidence changed while the dialog was open | RM | Pass |
| Rejection by each approver: reason required (checked for QL), returns to Testing, sign-off withdrawn | QL, RM | Pass |
| Candidate submitter is told why they cannot decide (submitter simulated in the browser response) | RM | Pass |
| Create, develop, freeze and change a baseline; old baseline and decision stay visible; cancel | PM | Pass |
| Production defect link, rollback, post-release review completed with notes | RM | Pass |
| Read-only access | AU | Pass |
| Page overflow and serious or critical axe issues: release tabs at 360 and 768 px, baseline dialog, and the sweep of available screens | | 134 screens in the sweep, 0 issues |
| Stage 1 journeys and automation mapping, repeated | QA, QL, PM, AE, ST, AU | Pass |
| `testing/developer-smoke/browser.mjs` | All ten | Pass |

## Built but not exercised in the browser

- Acknowledging an advisory risk.
- Deciding as a delegated approver.

## Not built yet

- Gate policy editor and simulation, release comparison, delegation management.
- Runner attachments and bulk actions; defect board.
- The release form has no version, target date or owner fields.
