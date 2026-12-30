# QualityGate project checkpoint

Updated 2026-12-30. Application baseline `9c09639`. The current Playwright changes and developer evidence are recorded in this working tree.

## Requirements implemented and verified

The [requirements tracker](docs/implementation-progress/requirements.csv) records **214 of 259 entries passed in developer verification (82.6%)**, with 28 partial and 17 pending. The 259 entries include functional and nonfunctional requirements, business rules, demos, acceptance cases, and end-to-end journeys.

All 143 functional requirements are marked implemented for the backend and database. The frontend is marked implemented for all 135 applicable functional requirements. Eight functional requirements have no frontend component. The [SRS](docs/requirements/QualityGate_SRS.md), [UI/UX handoff](docs/requirements/QualityGate_UI_UX_Design.md), and [reference manifest](docs/quality/reference-manifest.md) define the source requirements.

| Requirements | Tracked | Passed | Partial | Pending |
| --- | ---: | ---: | ---: | ---: |
| Functional (`FR`) | 143 | 137 | 6 | 0 |
| Business rules (`BR`) | 25 | 23 | 2 | 0 |
| Nonfunctional (`NFR`) | 22 | 3 | 7 | 12 |
| Demo (`DEMO`) | 9 | 0 | 4 | 5 |
| Acceptance (`AT`) | 45 | 42 | 3 | 0 |
| End-to-end (`E2E`) | 15 | 9 | 6 | 0 |
| **Total** | **259** | **214** | **28** | **17** |

## Repository delivery trace

| Project area | Delivered in the repository | Evidence or primary reference |
| --- | --- | --- |
| Requirements and delivery order | SRS, UI handoff, prototype, roadmap, release rules and requirement-to-test mapping | [SRS](docs/requirements/QualityGate_SRS.md), [roadmap](docs/requirements/QualityGate_Development_Roadmap.md), [prototype](docs/requirements/QualityGate_Prototype.html), [release rules](docs/business-rules/release.md), [verification matrix](docs/quality/verification-matrix.csv) |
| Frontend | Next.js role workspaces, setup and account screens, scoped record forms, execution and evidence views, release decisions and reports | [Application entry](frontend/src/app/page.tsx), [frontend verification](testing/reports/developer/frontend-stage3.md), [workflow verification](testing/reports/developer/documented-workflows.md) |
| Backend and API | NestJS REST endpoints, scoped role checks, workflow commands, gate evaluation, evidence and reporting | [Architecture](docs/architecture/design.md), [API contract](docs/api/contract.md), [OpenAPI](docs/api/openapi.json), [backend evidence](testing/reports/developer/backend-completion.md) |
| Database | Prisma schema, six committed PostgreSQL migrations through `202612290001_invitation_lifecycle`, and local fixture seeding | [Database model](docs/database/model.md), [schema](backend/prisma/schema.prisma), [migrations](backend/prisma/migrations), [seed](backend/prisma/seed.ts) |
| API and database verification | Unit and database suites, gate oracles, a release API journey, a backend API sweep, session checks, and 23 independently runnable Postman module collections | [Gate oracles](testing/reports/developer/gate-oracles.md), [release journey](testing/api/release-journey.mjs), [backend sweep](testing/api/backend-surface.mjs), [session checks](testing/security/session-boundaries.mjs), [Postman suites](testing/postman/README.md) |
| Manual QA | 357 cases reconciled with the source workbook, 119 scenario families, 15 end-to-end journeys and a separate workbook for the owner's execution | [Source manifest](docs/quality/reference-manifest.md), [manual execution workbook](testing/manual/QualityGate_Manual_Execution.xlsx), [manual readiness register](docs/quality/manual-qa-readiness-register.csv) |
| Browser automation | Playwright package, workbook audit, isolated actor and scenario fixtures, three-browser execution, and developer result summaries | [Automation guide](testing/automation/README.md), [fixture runner](testing/automation/run-developer.mjs), [automation register](docs/quality/automation-implementation-register.csv), [browser developer report](testing/reports/developer/browser-workbook.md) |
| Local operation and recovery | Repeatable Windows setup, separate npm packages, a loopback PostgreSQL cluster, local load measurement, and a backup/restore drill | [Local setup](README.md), [database helper](scripts/local-db.ps1), [backup drill](scripts/db-backup.ps1), [performance and restore evidence](testing/reports/developer/backend-completion.md) |
| Demo, handoff and project history | Temporary fictional workspace, requirements checkpoint, tracked limitations, QA handoff, owner release decision record and change history | [Demo guide](docs/user-guides/demo.md), [QA handoff](docs/quality/qa-handoff.md), [known limitations](docs/quality/known-limitations.md), [owner acceptance](docs/quality/decisions/owner-acceptance.md), [change log](CHANGELOG.log) |

### Implemented release workflow

1. An owner sets up the organization, invites members, and grants project access. A project lead configures modules and settings and creates requirements.
2. The team reviews requirements and test design, plans the work, and links cases to approved requirement revisions. Build and environment records provide the execution context.
3. Testers run cycles and preserve attempts, results and attachments. The defect workflow supports triage, assignment, fixes, retests and reopening. Traceability and regression views show affected evidence.
4. A release lead freezes a candidate baseline. QualityGate evaluates the gates against that candidate. The QA lead signs off, a distinct authorized role records release authorization, and deployment is recorded. Material evidence changes can invalidate those decisions.
5. Imported automation results, reports, notifications and audit history support review throughout the journey. The [developer workflow report](testing/reports/developer/documented-workflows.md) records the end-to-end checks and their build references.

## Backend and frontend completion trace

The table maps each SRS functional requirement group to its main implementation files. The last column records developer verification from the requirements tracker. Across the 143 functional requirements, **137 passed (95.8%)**, with six partial and none pending. The eight backend-only requirements are described after the table.

| SRS requirements | Delivered behavior | Backend entry points | Frontend entry points | Developer verification |
| --- | --- | --- | --- | --- |
| `FR-01-01`–`FR-01-09` | Owner setup, account access and session controls | [Auth](backend/src/modules/auth.controller.ts), [Security](backend/src/modules/security.controller.ts) | [Entry](frontend/src/features/Entry.tsx), [Account](frontend/src/features/Account.tsx) | 9 passed |
| `FR-02-01`–`FR-02-08` | Organizations, invitations, role grants and workspace switching | [Administration](backend/src/modules/admin.controller.ts), [Platform](backend/src/modules/platform.controller.ts) | [Administration](frontend/src/features/Administration.tsx), [Workspace shell](frontend/src/app/page.tsx) | 8 passed |
| `FR-03-01`–`FR-03-07` | Project lifecycle, modules, settings and overview | [Administration](backend/src/modules/admin.controller.ts), [Projects](backend/src/modules/project.controller.ts), [Insights](backend/src/modules/insights.controller.ts) | [Administration](frontend/src/features/Administration.tsx), [Project settings](frontend/src/features/ProjectSettings.tsx), [Overview](frontend/src/features/Overview.tsx) | 7 passed |
| `FR-04-01`–`FR-04-08` | Requirements, reviews and revision history | [Projects](backend/src/modules/project.controller.ts), [Workflow](backend/src/modules/workflow.service.ts) | [Test design](frontend/src/features/TestDesign.tsx), [Record view](frontend/src/features/RecordView.tsx) | 8 passed |
| `FR-05-01`–`FR-05-07` | Test plans, scope and risk | [Projects](backend/src/modules/project.controller.ts), [Insights](backend/src/modules/insights.controller.ts) | [Test design](frontend/src/features/TestDesign.tsx), [Record view](frontend/src/features/RecordView.tsx) | 7 passed |
| `FR-06-01`–`FR-06-10` | Suites, versioned test cases, case import and archiving | [Workflow](backend/src/modules/workflow.service.ts), [Case imports](backend/src/modules/imports.controller.ts) | [Test design](frontend/src/features/TestDesign.tsx), [Record view](frontend/src/features/RecordView.tsx) | 10 passed |
| `FR-07-01`–`FR-07-10` | Cycles, assignments, attempts, results and evidence | [Execution](backend/src/modules/executions.controller.ts), [Attachments](backend/src/modules/attachments.controller.ts) | [Runner](frontend/src/features/Runner.tsx), [Bulk actions](frontend/src/features/Bulk.tsx), [Evidence](frontend/src/features/Evidence.tsx) | 10 passed |
| `FR-08-01`–`FR-08-09` | Defect tracking, lifecycle, assignment and retest | [Projects](backend/src/modules/project.controller.ts), [Workflow](backend/src/modules/workflow.service.ts) | [Defects](frontend/src/features/Defects.tsx), [Record view](frontend/src/features/RecordView.tsx) | 8 passed, `FR-08-03` partial |
| `FR-09-01`–`FR-09-06` | Traceability matrix, evidence status and exports | [Insights](backend/src/modules/insights.controller.ts), [Exports](backend/src/modules/exports.controller.ts) | [Traceability](frontend/src/features/Trace.tsx) | 6 passed |
| `FR-10-01`–`FR-10-07` | Environments, build registration and deployment availability | [Projects](backend/src/modules/project.controller.ts), [Deployments](backend/src/modules/deployments.ts), [Integrations](backend/src/modules/integrations.controller.ts) | [Record view](frontend/src/features/RecordView.tsx) | 7 passed |
| `FR-11-01`–`FR-11-09` | Release lifecycle, frozen baselines and candidate comparison | [Workflow](backend/src/modules/workflow.service.ts), [Insights](backend/src/modules/insights.controller.ts) | [Releases](frontend/src/features/Releases.tsx), [Baseline form](frontend/src/features/BaselineForm.tsx), [Comparison](frontend/src/features/CompareReleases.tsx) | 8 passed, `FR-11-04` partial |
| `FR-12-01`–`FR-12-11` | Versioned policies, gate evaluation and readiness | [Policy](backend/src/modules/policy.ts), [Evaluations](backend/src/modules/evaluations.ts), [Readiness](backend/src/modules/readiness.ts) | [Policies](frontend/src/features/Policies.tsx), [Gates](frontend/src/features/Gates.tsx) | 11 passed |
| `FR-13-01`–`FR-13-08` | Sign-off, authorization, decision history and invalidation | [Projects](backend/src/modules/project.controller.ts), [Decisions](backend/src/modules/decisions.ts) | [Approvals](frontend/src/features/Approvals.tsx), [Release actions](frontend/src/features/ReleaseActions.tsx) | 7 passed, `FR-13-07` partial |
| `FR-14-01`–`FR-14-06` | Regression impact and suggested cases | [Regression](backend/src/modules/regression.controller.ts) | [Impact](frontend/src/features/Impact.tsx) | 6 passed |
| `FR-15-01`–`FR-15-08` | Test result ingestion, case mapping and automation results | [Integrations](backend/src/modules/integrations.controller.ts), [Report parsers](backend/src/modules/imports.ts) | [Automation](frontend/src/features/Automation.tsx), [Run results](frontend/src/features/RunResults.tsx) | 8 passed |
| `FR-16-01`–`FR-16-08` | Dashboards, reporting, exports and public snapshots | [Insights](backend/src/modules/insights.controller.ts), [Exports](backend/src/modules/exports.controller.ts), [Public reports](backend/src/modules/public.controller.ts) | [Reports](frontend/src/features/Reports.tsx), [Overview](frontend/src/features/Overview.tsx) | 7 passed, `FR-16-02` partial |
| `FR-17-01`–`FR-17-06` | In-app notifications and comments | [Projects](backend/src/modules/project.controller.ts), [Notifications](backend/src/modules/notifications.ts) | [Inbox](frontend/src/features/Inbox.tsx), [Comments](frontend/src/features/Comments.tsx) | 4 passed, `FR-17-02` and `FR-17-03` partial |
| `FR-18-01`–`FR-18-06` | Audit events, scoped history and audit exports | [Projects](backend/src/modules/project.controller.ts), [Exports](backend/src/modules/exports.controller.ts), [Audit migration](backend/prisma/migrations/202612260003_backend_completion/migration.sql) | [Audit](frontend/src/features/Audit.tsx) | 6 passed |

The tracker marks the frontend as not applicable for `FR-02-05`, `FR-10-07`, `FR-12-07`, `FR-15-04`, `FR-15-08`, `FR-18-01`, `FR-18-02`, and `FR-18-05`. The backend and database are marked implemented for each. Shared persistence is defined by the [Prisma schema](backend/prisma/schema.prisma). The [requirements tracker](docs/implementation-progress/requirements.csv) retains the individual acceptance criteria, implementation states, test references, and verification notes.

The 2026-12-30 verification passed both builds, lint, typechecks, 31 unit tests and the OpenAPI check. Of 235 database tests, 232 passed in the full run and the other three passed on rerun. See the [latest developer report](testing/reports/developer/gap-closure.md).

The 2026-12-29 verification recorded successful backend and frontend builds, 31 backend unit tests, 222 database checks, a current OpenAPI contract, and 66 release-journey API response checks. Details and build references are in the [developer workflow report](testing/reports/developer/documented-workflows.md).

### Verification trace outside the functional requirements

| Area | Developer-verified IDs | Partial IDs | Pending IDs |
| --- | --- | --- | --- |
| Business rules | `BR-01`–`BR-22`, `BR-25` | `BR-23`–`BR-24` | — |
| Nonfunctional | `NFR-01`, `NFR-06`, `NFR-14` | `NFR-03`–`NFR-04`, `NFR-09`–`NFR-10`, `NFR-17`, `NFR-19`–`NFR-20` | `NFR-02`, `NFR-05`, `NFR-07`–`NFR-08`, `NFR-11`–`NFR-13`, `NFR-15`–`NFR-16`, `NFR-18`, `NFR-21`–`NFR-22` |
| Demo | — | `DEMO-01`, `DEMO-03`, `DEMO-05`–`DEMO-06` | `DEMO-02`, `DEMO-04`, `DEMO-07`–`DEMO-09` |
| Acceptance | `AT-01`–`AT-35`, `AT-38`–`AT-40`, `AT-42`–`AT-45` | `AT-36`, `AT-37`, `AT-41` | — |
| End-to-end | `E2E-02`–`E2E-06`, `E2E-09`–`E2E-11`, `E2E-14` | `E2E-01`, `E2E-07`–`E2E-08`, `E2E-12`–`E2E-13`, `E2E-15` | — |

## Application milestones

| Local commit | Delivery |
| --- | --- |
| `29f7c5a` | Initial release-readiness application, database and project documentation |
| `350d353` | Postman collections for each API module |
| `a73f780`, `51edb13`, `51f095c` | P0/P1 backend verification and fixes, automation mappings, and invalidation notification rules |
| `6dcfe5e`, `c8f034a` | Project overview, execution runner, typed record lists and frontend workflow completion |
| `fc93f62`, `9c09639` | Documented application workflow updates, developer evidence and changelog baseline |
| Local working tree | Expanded Playwright workbook coverage, isolated browser fixtures, current developer results and this checkpoint |

## Playwright workbook checkpoint

All 356 variants across 188 groups were audited. **31 variants have complete browser scripts (8.7%)**, 47 have partial scripts, and 278 still require scripts. All 22 planned smoke variants have a script, with 14 complete and eight partial. Added isolated fixtures and browser checks for protected gates, sign-off and authorization, evidence changes, tenant scoping, report import and traceability, and extended existing identity and design tests.

Across the broad and focused developer runs, **all 31 complete variants passed in Chromium, Firefox and WebKit**. The 47 partial variants also passed the assertions they currently implement. Two WebKit checks timed out in the full run and passed on rerun. The [automation register](docs/quality/automation-implementation-register.csv) records each variant's implementation and dependencies. The [browser workbook report](testing/reports/developer/browser-workbook.md) records run IDs, failures and reproduction steps. The [QA handoff](docs/quality/qa-handoff.md) describes independent execution. The owner's execution results are still **Not Run**.

## Open work

- Finish the eight partial smoke variants and remaining P0 workflows, then continue the workbook in priority order. Use the expected result, actor, fixture, and dependency noted for each row.
- Review the [known limitations](docs/quality/known-limitations.md). KL-08, KL-09 and KL-10 are fixed and await owner confirmation. The Prisma upgrade (KL-03) and the stakeholder access decision (KL-05) are open.
- Close the remaining developer evidence items and obtain independent owner QA before a release decision. Hosted behavior and real SMTP delivery remain unverified.
