# Software Requirements Specification (SRS)

# QualityGate — Release Readiness & Quality Management System

| Document control | Value |
|---|---|
| Document ID | QG-SRS-001 |
| Version | 1.0 (proposed implementation baseline) |
| Date | 26 December 2026 |
| Project owner | Tanvir Ahmed |
| Product type | Personal portfolio / recruiter showcase |
| Delivery platform | Responsive web application |
| Stack | Next.js, NestJS, PostgreSQL, Prisma, TypeScript, npm |
| Budget | BDT 0 target; free-tier services only |
| Status | Draft for owner review; not evidence of implemented functionality |
| Intended readers | Product owner, developer, QA engineer, automation engineer, deployment maintainer |

## Document navigation

1. Introduction and objectives
2. Product scope and release phases
3. Architecture, technology and constraints
4. Stakeholders, roles and permissions
5. Functional module requirements (18 modules)
6. Core business rules, lifecycles and quality-gate calculations
7. Data model and integrity
8. API and integration requirements
9. User interface and experience
10. Non-functional requirements and security
11. Deployment, zero-cost operation and demo design
12. QA strategy and acceptance
13. Implementation plan and definition of done
14. Assumptions, decisions and unresolved questions
15. Glossary

## 1. Introduction

### 1.1 Purpose

QualityGate shall provide a single, traceable environment for software development teams to manage requirements, design tests, execute tests against known builds, report and verify defects, assess readiness for release, and record independent approvals. Its main question is: **Does this specific release candidate meet the agreed quality criteria, and is it authorized for deployment?**

The product shall demonstrate full-stack development, database design, rule evaluation, role-based workflows, QA analysis and test automation. The owner will develop and test the product independently. Actual testing evidence, rather than invented quality metrics, shall be published in a portfolio case study.

### 1.2 Business problem

Requirements may exist in documents, test cases in spreadsheets, defects in separate trackers, and deployment decisions in informal messages. Teams can lose traceability between these artifacts, incorrectly reuse old test evidence, or release a build despite unresolved blockers. QualityGate combines these workflows while preserving their history.

### 1.3 Goals and measurable success criteria

| Goal | Acceptance indicator |
|---|---|
| End-to-end traceability | Every scoped requirement can be traced to test cases, exact test versions, available results and linked defects. |
| Evidence-based release decisions | A release candidate cannot be authorized if a protected or other blocking gate fails. |
| Historical accuracy | Editing a case, requirement or policy does not rewrite previously recorded evidence. |
| Secure collaboration | Users can act only within authorized organization/project/role boundaries. |
| Demonstrable QA expertise | Actual test plans, cases, execution evidence, defect reports, automation artifacts and release reports are independently reproducible. |
| Zero-cost showcase | A live sample application and portfolio can run within verified free tiers, without paid upgrades or a paid domain. |
| Recruiter usability | A visitor can open a seeded demo, choose a permitted role, and experience a representative workflow without registration. |

### 1.4 Requirement conventions

- **M** = mandatory for the minimum viable product (MVP), before its public showcase.
- **E** = extended product requirement for a later increment; all E items remain in the complete roadmap but are not MVP release blockers until scheduled.
- **FR-XX-NN** = functional requirement; **BR-NN** = business rule; **NFR-NN** = non-functional requirement; **AC** = observable acceptance criterion.
- “Shall” defines required behavior for the applicable phase. Proposed numeric thresholds and limits in this document are implementation defaults, configurable where stated.
- The requirement and acceptance columns together are normative. An acceptance example is not an exhaustive test suite.
- An implementation decision must be documented and approved if it conflicts with this baseline.

## 2. Product scope and release phases

### 2.1 In scope

| # | Module | MVP | Extended |
|---:|---|---|---|
| 01 | Authentication & account management | Local accounts, secure sessions, invitations | Optional TOTP, verified email delivery |
| 02 | Organization & workspace management | Tenant isolation, membership, predefined roles | Custom role templates |
| 03 | Project management | Projects, modules, assignments | Milestones, enhanced archival tools |
| 04 | Requirements management | Requirements, revisions, approval, linking | Dependencies, attachments |
| 05 | Test plan management | Scope, dates, objectives, assignments | Risk matrix and plan review improvements |
| 06 | Test case repository | Suites, steps, versioning, review, linking | Shared steps, parameter sets, spreadsheet exchange |
| 07 | Test cycles & execution | Frozen run scope, results, evidence, retries | Bulk operations and run comparison |
| 08 | Defect management | Lifecycle, linking, assignment, verification | Kanban, RCA, defect aging |
| 09 | Requirements traceability matrix | Coverage and evidence trace | Advanced exports and filters |
| 10 | Build & environment management | Build identity and candidate environment | CI metadata integration |
| 11 | Release management | Release scope, candidate, lifecycle | Deployment webhooks, release comparison |
| 12 | Dynamic quality gate engine | Required/advisory thresholds and snapshots | Nested rule groups, simulator, risk acknowledgements |
| 13 | QA sign-off & release approval | Sequential independent authorization, invalidation | Delegation and exception review |
| 14 | Regression & impact analysis | Linked change flags, suggested scope | Transitive dependency analysis |
| 15 | Automation integration | Manual execution remains core | JUnit/JSON import, CI ingestion, mapping, flaky-test reports |
| 16 | QA analytics & reporting | Release dashboard, basic CSV | XLSX/PDF, trends, approved public API |
| 17 | Notifications & collaboration | In-app inbox and comments | Mentions, optional email |
| 18 | Audit logs & activity history | Append-only audit events | Audit export, expanded filters |

### 2.2 Out of scope

- Billing, subscription plans, real payment processing, commercial SLA commitments and multi-region production hosting.
- Native mobile and desktop applications; the web UI shall support mobile and desktop browsers.
- Hosting arbitrary user code, executing uploaded tests on the public backend, maintaining CI runners, or deploying customer applications.
- Replacing GitHub, an IDE, a full DevOps platform, or a full security scanner.
- AI-based source-code interpretation, automatic test generation or automatic bug fixing in the initial roadmap.
- Microservices, Turborepo, pnpm, Kubernetes, Kafka, paid domains, paid email services, and infrastructure requiring payment.
- Real customer data, personal employee records, production credentials or confidential company artifacts in the public demo.
- Claiming certification, guaranteed availability or measured performance until tested.

### 2.3 Actors and examples

A fictional organization, Demo Software Studio, owns a fictional Storefront project. A Project Manager approves a checkout requirement. A QA Engineer designs and reviews tests, a Developer registers release candidate 2.1.0-rc1, the QA Engineer runs tests, and a defect blocks release. The Developer registers a fixed candidate; the QA Engineer reruns affected tests, verifies the fix and closes the defect. The gate engine evaluates current-candidate evidence. A QA Lead signs off; a separate Release Manager authorizes deployment. The actual deployment is manually confirmed by a Release Manager for MVP.

The public demo is separate from the owner's real QualityGate self-test project.

## 3. Architecture, technologies and constraints

### 3.1 System context

```mermaid
flowchart LR
  U[Authenticated user] --> W[Next.js web app]
  V[Recruiter / public visitor] --> W
  W -->|HTTPS REST /api/v1| A[NestJS modular monolith]
  A --> P[(PostgreSQL via Prisma)]
  A --> S[Optional private object storage]
  CI[Local tests / GitHub Actions] -->|Authenticated reports, extended| A
  A -->|Approved aggregate only, extended| PF[Portfolio website]
```

The backend owns business validation, tenant authorization, state transitions and metric calculations. The frontend shall never be the sole enforcement point. The database shall enforce essential referential integrity and uniqueness. Protected transitions shall use transactions.

### 3.2 Selected technology stack

| Layer | MVP technology | Optional / later |
|---|---|---|
| Runtime/language | Supported Node.js LTS, TypeScript | Pin installed versions with lockfiles |
| Frontend | Next.js App Router, React, Tailwind CSS, shadcn/ui, Lucide | next-themes |
| UI data and forms | TanStack Query, TanStack Table, React Hook Form, Zod | Zustand only where shared client state is justified |
| Charts and dates | Recharts, Intl / date-fns | dnd-kit for defect board; Tiptap for rich text |
| Backend | NestJS, DTO validation using class-validator/class-transformer | NestJS Schedule only for non-critical best-effort maintenance |
| Authentication | Passport-compatible JWT authentication, Argon2id, secure refresh sessions | TOTP |
| API | Versioned REST, Swagger/OpenAPI | CI ingestion and public report API |
| Data | PostgreSQL, Prisma ORM and migrations | JSONB for policy rules; full-text search if needed |
| Storage | Metadata in PostgreSQL; evidence notes and safe links; optional private Supabase Storage | File attachments, XLSX and PDF via ExcelJS/PDFKit |
| Tooling | npm, npm ci, Git, GitHub, ESLint, Prettier | Docker for local environments; no mandatory Docker deployment |
| QA | Playwright, Jest, Supertest, Postman/Newman or equivalent | React Testing Library, Testcontainers, axe-core, k6, Allure |
| CI/CD | GitHub Actions within free allowance | Dependency scanning, separate report ingestion |
| Hosting | Vercel free tier (frontend), Render free tier (backend), Neon free PostgreSQL | Supabase free storage if suitable; free alternatives only after review |

No Turborepo or pnpm. Do not introduce a paid service, license, payment credential, or recurring cloud expense as a dependency. Recheck platform terms, quotas, build support and credit-card requirements before deployment; a free-tier plan is not a permanent availability guarantee.

### 3.3 Repository layout

```text
qualitygate/
  frontend/           # Next.js; own package.json and package-lock.json
  backend/            # NestJS; own package.json and package-lock.json
    prisma/
    src/modules/
    test/
  testing/
    manual/
    automation/       # Playwright; own package.json and package-lock.json
    api/
    performance/
    security/
    reports/
  docs/
    SRS.md
    architecture/
    decisions/
    user-guides/
  .github/workflows/
  .gitignore
  README.md
```

Each package uses npm independently. A root README shall document setup, version prerequisites and commands. Environment variables shall be separated by environment; sample files contain names and safe placeholders only. Frontend and backend can deploy independently from their respective directories. No business workflow may require a paid service.

## 4. Stakeholders, roles and permissions

### 4.1 Roles

| Role | Scope | Responsibility |
|---|---|---|
| Platform Administrator (PA) | Platform | Owner-only operations, service health, emergency tenant suspension; no implicit access to tenants' content |
| Organization Administrator (OA) | Organization | Manage organization settings, membership and assign project roles |
| Project Manager (PM) | Project | Manage scope, requirements, plans and release coordination |
| Developer (DEV) | Project | Register builds, investigate assigned defects, report fixes |
| QA Engineer (QA) | Project | Design cases, review peer cases informally, execute assigned tests, report/retest defects |
| QA Automation Engineer (AE) | Project | QA execution plus automation mapping and ingestion configuration |
| QA Lead (QL) | Project | Review cases, plans, execution evidence, quality policies and QA sign-off |
| Release Manager (RM) | Project | Release authorization, deployment confirmation, rollback recording |
| Stakeholder (ST) | Project | Read permitted project summaries and reports |
| Auditor (AU) | Project or organization | Read authorized audit records and evidence; no mutation |

A person may have different roles in different projects. Role grants are additive within their scope, except explicit separation-of-duty restrictions. All project resource queries must check active organization membership, active project membership or an explicit project-scoped auditor grant, and the required permission. OA administration does not automatically grant QA sign-off or release authorization. Project permissions do not extend to other projects.

### 4.2 Permission matrix

**W** = create/update or perform action within scope; **R** = read; **A** = approve/authorize; **—** = not granted. A named role may have narrower assignment restrictions, detailed in Section 5. All other actions are denied by default. PA is omitted because platform operations are distinct from normal project permissions.

| Capability | OA | PM | DEV | QA | AE | QL | RM | ST | AU |
|---|---|---|---|---|---|---|---|---|---|
| Organization settings/membership | W | — | — | — | — | — | — | — | R |
| Project creation (OA) and archive (OA/PM) | W | W | — | — | — | — | — | — | R |
| Assign project roles | W | — | — | — | — | — | — | — | R |
| Project details/modules | R | W | R | R | R | R | R | R | R |
| Requirement drafting | — | W | R | R | R | R | R | R | R |
| Requirement approval | — | A | — | — | — | A | — | — | — |
| Test plans and cycle scope | — | W | R | R | R | W | R | R | R |
| Test plan approval | — | — | — | — | — | A | — | — | — |
| Test case design | — | R | R | W | W | W | R | R | R |
| Test case approval (independent reviewer) | — | — | — | — | — | A | — | — | — |
| Assigned test execution | — | R | R | W | W | R | R | R | R |
| Execution correction approval | — | — | — | — | — | A | — | — | — |
| Report defects | — | W | W | W | W | W | R | R | R |
| Triage/assign defects | — | W | R | R | R | W | R | R | R |
| Fix assigned defects | — | R | W | R | R | R | R | R | R |
| Verify and close defects | — | R | R | W | W | W | R | R | R |
| Build registration | — | R | W | R | R | R | R | R | R |
| Release scope/candidate management | — | W | R | R | R | R | W | R | R |
| Draft and publish gate policy | — | R | R | R | R | W | R | R | R |
| Evaluate gates | — | R | R | R | R | W | W | R | R |
| QA sign-off | — | R | R | R | R | A | R | R | R |
| Release authorization | — | R | R | R | R | R | A | R | R |
| Deployment/rollback record | — | R | R | R | R | R | W | R | R |
| Automation mapping/import (E) | — | R | R | R | W | W | R | R | R |
| Reports / traceability | — | R | R | R | R | R | R | R | R |
| Publish approved public aggregates (E) | — | W | — | — | — | W | R | — | R |
| View organization audit history | R | — | — | — | — | — | — | — | R |
| View project audit history | — | R | — | — | — | R | R | — | R |

An OA without a project role has administrative project metadata only, not confidential project content. In conflict, the specific workflow and BR rules override this matrix. Assignment restrictions apply to execution and assigned developer fixes. Organization-wide auditor access is explicit, read-only and logged. Platform support access, if ever added, requires explicit time-limited authorization and audit; it is not part of MVP.

### 4.3 User stories

| ID | User story | Acceptance |
|---|---|---|
| US-01 | As an administrator, I want isolated workspaces so teams cannot see each other's data. | Independent tenants cannot list, read or mutate one another's artifacts. |
| US-02 | As a PM, I want approved requirements and revisions so scope changes are traceable. | New revision identifies affected test cases and preserves history. |
| US-03 | As a QA engineer, I want reusable cases and immutable execution attempts. | Rerunning a case does not overwrite a previous result. |
| US-04 | As a developer, I want reproducible defects linked to builds. | Defect shows steps, evidence, build and current assignment. |
| US-05 | As a QA lead, I want automatic eligibility checks so sign-off is evidence-based. | Gate evaluation includes observed values, thresholds and failed reasons. |
| US-06 | As a release manager, I want independent authorization of an exact candidate. | Approval is rejected if evidence changed or the reviewer is ineligible. |
| US-07 | As an automation engineer, I want imported CI results to support evidence. | Duplicate reports do not inflate results and unmatched tests remain flagged. |
| US-08 | As an auditor, I want historical decisions to remain reproducible. | Original policy version, evidence revisions and decision actors are retrievable. |
| US-09 | As a recruiter, I want to try the application without registering. | An isolated sample workspace opens and demo edits cannot affect another session or actual evidence. |
| US-10 | As the owner, I want free hosting and real portfolio metrics. | Deployment uses free-tier services; only approved sanitized metrics are shown. |

## 5. Functional requirements

### 5.01 Authentication & account management

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-01-01 | M | Support owner bootstrapping and invited user registration with unique normalized email, display name and password. | Duplicate normalized email is rejected; invalid fields are identified; passwords are not returned. |
| FR-01-02 | M | Authenticate active users using credentials and issue expiring access and refresh sessions. | Correct credentials establish a session; wrong credentials return a generic error; suspended user cannot sign in. |
| FR-01-03 | M | Store passwords using Argon2id; validate password policy (12–128 characters; permit spaces; no silent truncation). | Boundary values are checked server-side and no plaintext password is persisted. |
| FR-01-04 | M | Rotate refresh credentials and revoke sessions on logout, password reset or suspension. | A used/revoked refresh credential cannot create a new session; concurrent refresh has at most one accepted rotation. |
| FR-01-05 | M | Offer account recovery using single-use expiring reset tokens. In the free demo, owner-generated reset links or Mailpit local delivery may replace email sending. | A used/expired token fails; token is not logged; no account-existence disclosure on recovery request. |
| FR-01-06 | M | Allow profile name and preference updates and password changes requiring current credentials. | User cannot change another profile; wrong current password blocks change. |
| FR-01-07 | M | Support account activation/suspension and session invalidation. | A suspended membership cannot continue protected activity even using a previously valid token. |
| FR-01-08 | M | Provide demo-session login without exposing actual owner credentials. | Role selection creates isolated sample scope; PA/OA privileges are not offered to public visitors. |
| FR-01-09 | E | Support verified email and optional TOTP with recovery codes if free delivery/operation is feasible. | Expired challenges fail; recovery code works once; enabling/disabling is audited. |

### 5.02 Organization & workspace management

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-02-01 | M | Create organizations with name, unique slug and active/suspended status. | Duplicate slug fails; owner becomes OA; suspended organization cannot mutate data. |
| FR-02-02 | M | Invite users to an organization via single-use, expiring invitation links (7-day default). | Accepted invitation links cannot be reused; wrong intended identity is rejected. |
| FR-02-03 | M | Manage membership and project role assignments using predefined roles. | Only OA can grant or revoke project roles; grants outside tenant fail. |
| FR-02-04 | M | Provide workspace/project switching based on active memberships. | Switching clears scoped cached data; a revoked workspace cannot be opened by direct URL. |
| FR-02-05 | M | Enforce server-side tenant and project isolation for reads, searches, files, exports and writes. | Substituting a different tenant/project/resource ID yields no data disclosure. |
| FR-02-06 | M | Prevent removal or demotion of the final active OA unless another OA is assigned in the same transaction. | Concurrent removal attempts leave at least one active OA. |
| FR-02-07 | M | Deactivate memberships without deleting historical actions. | Deactivated user loses current access; earlier action records remain attributed. |
| FR-02-08 | E | Support custom permission templates that cannot grant platform capabilities or bypass protected separation of duties. | A custom template cannot grant cross-tenant access or authorize a self-approval. |

### 5.03 Project management

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-03-01 | M | OA creates projects with unique tenant-scoped key, name, description, platform and initial Draft status, and assigns a project PM. PM may manage/archive an assigned project but cannot create an unrelated project without OA authority. | Duplicate key in the same tenant fails; same key in another tenant is allowed. |
| FR-03-02 | M | Manage project members and role assignments subject to FR-02-03. | Unauthorized user cannot add or alter membership. |
| FR-03-03 | M | Create and archive modules/components with unique names within project. | Archived module cannot be selected for new artifacts; historical links remain valid. |
| FR-03-04 | M | Enforce project states Draft, Active, On Hold, Completed, Archived. | On Hold is read-only except resuming/administration; Archived prevents new work. |
| FR-03-05 | M | Display project overview, counts, current release, members and recent activity. | Counts and actions reflect only accessible scope; empty state is displayed correctly. |
| FR-03-06 | M | Soft-archive projects rather than deleting those referenced by evidence. | Archived project is excluded from default active listing and remains accessible to authorized users. |
| FR-03-07 | E | Support milestones, module dependency configuration and project-level settings. | Milestone dates are validated; dependencies cannot cross project boundaries. |

### 5.04 Requirements management

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-04-01 | M | Create project-scoped requirements with generated key, title, description, type, priority, module, acceptance criteria and owner. | Required fields are validated; key is unique and immutable. |
| FR-04-02 | M | Maintain Draft, In Review, Approved, Rejected and Archived lifecycle for requirement revisions. | Only PM/QL can approve; author cannot approve own revision; invalid transitions fail. |
| FR-04-03 | M | Create a new immutable revision for material changes to approved content, preserving earlier snapshots. | Editing approved acceptance criteria creates a distinct revision; past approval remains attributable only to old revision. |
| FR-04-04 | M | Link exact requirement revisions to exact reviewed test case versions. | Duplicate link fails; cross-project and archived/unapproved targets are rejected for new trace links. |
| FR-04-05 | M | Mark affected cases/links Needs Review when a new requirement revision is approved. | Old execution evidence remains visible, but a pending release using superseded scope is marked stale until reconciled. |
| FR-04-06 | M | Provide searchable requirements list, module/status/priority filters, details and revision comparison. | Filters can combine; empty results are distinguishable from loading/error. |
| FR-04-07 | M | Prevent hard deletion of requirements with linked evidence; support archival with impact warning. | Archival does not remove historical trace rows; pending release scope requires explicit resolution. |
| FR-04-08 | E | Support same-project requirement dependencies and optional sanitized attachments. | Self/circular dependency rejected; authorized download only. |

### 5.05 Test plan management

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-05-01 | M | Create a test plan with purpose, project, requirements/modules, in/out scope, testing types, dates, environment, entry/exit criteria and owner. | End date precedes start date or missing scope: reject. |
| FR-05-02 | M | Assign eligible project testers, review plan and record QL approval or rejection with reason. | Nonmembers cannot be assigned; author cannot approve own plan. |
| FR-05-03 | M | Manage Draft, In Review, Approved, Active, Completed, Archived statuses; rejected review returns to Draft. | Active plan requires approval; archived plan cannot start new cycles. |
| FR-05-04 | M | Associate multiple cycles with a plan and show progress from child executions. | Progress updates after results; no out-of-project cycle can be attached. |
| FR-05-05 | M | Freeze approved scope when activating a cycle and record material plan changes as new revisions. | A later plan edit cannot change a running cycle's frozen membership. |
| FR-05-06 | M | Complete a plan only after all active cycles are closed or explicitly cancelled. | Completion blocked with active cycle; cancellation reason shown. |
| FR-05-07 | E | Add risk likelihood/impact, mitigation, owner and workload report. | Score derives from configured scale, not fabricated measurements. |

### 5.06 Test case repository

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-06-01 | M | Organize suites/folders by project and module, with optional parent folder. | Unique names within parent; moving folder beneath itself/descendant fails. |
| FR-06-02 | M | Create case with immutable TC ID, scenario, module, preconditions, ordered steps, test data, expected result, priority, type, tags and mandatory flag. | Required title, at least one step and expected result; valid enum inputs. |
| FR-06-03 | M | Support case Draft, In Review, Approved, Rejected, Needs Review and Archived states. | QL can approve another author's submitted version; a rejected version requires correction/review. |
| FR-06-04 | M | Version approved case content; retain immutable step snapshots and old revision history. | Editing approved v1 creates draft v2; v1 execution steps do not change. |
| FR-06-05 | M | Create copies using new generated identifiers; search/filter and sort by priority. | Cloning does not copy execution outcomes or duplicate an ID. |
| FR-06-06 | M | Map reviewed cases to approved requirement revisions; support many-to-many links. | Same pair is unique; link removal preserves prior release snapshot. |
| FR-06-07 | M | Archive rather than hard-delete cases with history; exclude archived versions from new cycle scope. | Existing active/historical scope continues to show original version and archive warning. |
| FR-06-08 | E | Support shared steps, parameterized datasets and custom fields with versioned definitions. | Updating a shared step does not change old case snapshots; parameter combinations are uniquely identified. |
| FR-06-09 | E | Import/export structured CSV/XLSX with preview, validation and row-level error report. | No mutation on invalid preview; confirm resolves duplicate keys explicitly; export respects scope. |
| FR-06-10 | E | Map an external automation test identifier to a reviewed case version. | Duplicate ambiguous mapping is rejected; outdated mapping is flagged for review. |

### 5.07 Test cycles & execution

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-07-01 | M | Create named cycles (Smoke, Functional, Regression, UAT, Release Candidate, Hotfix or Custom) against one project, plan revision, build and environment. | Invalid or cross-project references fail; release cycle candidate matches release baseline. |
| FR-07-02 | M | Select approved case versions, assign testers and freeze execution slots when cycle starts. | Duplicate slot within cycle is rejected; archived or unreviewed versions excluded. |
| FR-07-03 | M | Track Not Run, In Progress, Passed, Failed, Blocked and Skipped outcomes. | New slot is Not Run; terminal result records tester, time, build, environment and actual result. |
| FR-07-04 | M | Require reason for Blocked/Skipped, observed result for Fail and approval for optional skips to count toward gate completion. | Blank required evidence is rejected; mandatory skip never satisfies mandatory test gate. |
| FR-07-05 | M | Preserve immutable attempt history; retest creates new attempt rather than editing previous result. | Failed then passed attempts both visible; latest accepted result is unambiguous. |
| FR-07-06 | M | Permit assigned QA/AE to execute; QL may reassign or authorize a correction as an appended superseding attempt. | Other user or stale update rejected; reason and audit retained. |
| FR-07-07 | M | Attach evidence notes and optional approved private screenshots/files; create defect from a failed attempt. | Linked defect inherits case/version, build, environment and attempt references; no duplicate counting. |
| FR-07-08 | M | Close cycle after all slots have a terminal outcome, or cancel with a recorded reason. | Closed cycle disallows direct result edits; reopen by QL records reason and invalidates affected authorization. |
| FR-07-09 | M | Show execution distribution, completion, pass rate, remaining tests and tester filters. | Figures follow BR-12 through BR-17, including empty denominator handling. |
| FR-07-10 | E | Provide bulk assignment/results with per-item validation, batch ID and execution comparison. | Unauthorized rows not changed; report lists accepted and rejected rows without duplicate attempts. |

### 5.08 Defect & bug management

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-08-01 | M | Record unique BUG ID, title, module, severity, priority, preconditions, steps, expected/actual result, reported build/environment, reporter and evidence. | Invalid required data fails; linked execution fields remain traceable. |
| FR-08-02 | M | Support standalone defects and linking to execution attempts, requirements and release scope. | Cross-project links rejected; one defect may relate to multiple attempts without duplicate open count. |
| FR-08-03 | M | Enforce the defect state machine in Section 6. | Invalid transition (New directly to Closed) returns conflict; visible actions match role. |
| FR-08-04 | M | PM/QL triage severity, priority, assignment and disposition with reason for rejection/duplicate/defer. | Duplicate must link a same-project canonical defect; self/cyclic duplicate link fails. |
| FR-08-05 | M | Assigned Developer records fix summary and fixed-in build and requests retest. | Fixed status alone remains unresolved; build and fix notes required before Ready for Retest. |
| FR-08-06 | M | QA/AE/QL who did not submit the fix verifies on a suitable current candidate; failed retest reopens. | Verification evidence required; only successful verification permits Verified/Closed. |
| FR-08-07 | M | Reopening a relevant defect triggers readiness re-evaluation; unresolved critical defect blocks candidate authorization. | Reopened critical before deployment invalidates authorization atomically. |
| FR-08-08 | M | Provide list/detail filters, assignment, comments and full status history. | Sorting and filters produce matching project-only results. |
| FR-08-09 | E | Add Kanban board, root cause category, aging and linked post-release defects. | Dragging to unauthorized state fails; aging calculated with defined timestamps. |

### 5.09 Requirements traceability matrix

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-09-01 | M | Generate RTM per project and optionally per release candidate from versioned requirements, case links, attempts and defects. | Each row identifies exact revision and test version or Uncovered. |
| FR-09-02 | M | Distinguish design coverage, execution coverage and successful verification. | Linked but unexecuted case is designed, not executed/passed. |
| FR-09-03 | M | Flag uncovered, untested, stale, blocked, failed and passed requirements using Section 6 precedence. | Requirement with superseded linked case is marked stale; past result remains accessible. |
| FR-09-04 | M | Navigate from RTM to authorized requirement, case, attempt and defect details. | Cross-tenant links cannot be opened or inferred. |
| FR-09-05 | M | Report coverage numerator, denominator and scope; show N/A for empty scope. | 4 covered of 5 = 80%; empty scope cannot become 100%. |
| FR-09-06 | E | Export RTM with release, policy/build context and versioned references. | Export matches filtered authorized scope and contains no confidential data from other projects. |

### 5.10 Build & environment management

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-10-01 | M | Register environment name, type, optional HTTPS URL and active state. | Names unique within project; invalid/unsafe URLs rejected; no automatic fetch by backend. |
| FR-10-02 | M | Register immutable build key, human version, commit hash or traceable artifact reference, branch, notes and submitter. | Same project/build key cannot be registered twice; correcting notes does not change identity. |
| FR-10-03 | M | Associate builds with one or more environment deployment records, recording deployed timestamp and status. | A run requires an available build deployed to its selected environment. |
| FR-10-04 | M | Associate build with fixed defects and relevant requirements without declaring them verified. | Fix links require same project; open defects remain open until QA verifies. |
| FR-10-05 | M | Archive/retire builds and environments with references without erasing evidence. | Retired build cannot become a new candidate; pending authorization is invalidated if required environment is retired. |
| FR-10-06 | M | Support build statuses Registered, Available, Retired, and environment deployment states Available, Unavailable, Removed. | Registering a build does not claim it has actually deployed; developer records availability. |
| FR-10-07 | E | Receive authenticated, idempotent CI build metadata. | Replayed event does not create additional build; unknown project or invalid credentials rejected. |

### 5.11 Release management

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-11-01 | M | Create release with unique project version, title, target date, owner and scope of approved requirement revisions. | Duplicate release key fails; release scope must belong to project. |
| FR-11-02 | M | Select a single active candidate build and target testing environment; freeze the release scope including canonical execution slots and defect associations. | Candidate must be available in selected environment; old scope snapshot is retained. |
| FR-11-03 | M | Associate eligible test cycles, canonical slots and accepted evidence with candidate baseline. | Other-build or wrong-environment results cannot satisfy current gate. |
| FR-11-04 | M | Enforce the release lifecycle in Section 6 and expose readiness reasons. | Only authorized actions shown; direct invalid state-transition request rejected. |
| FR-11-05 | M | On new candidate or material scope change, create a new baseline revision and invalidate prior pending sign-off/authorization. | Previous candidate decisions remain visible but unusable for the new candidate. |
| FR-11-06 | M | Record deployment confirmation with actor, actual time and candidate identity after rechecking authorization. | No approved current evaluation: confirmation rejected. Confirmation records an external action, does not execute deployment. |
| FR-11-07 | M | Permit cancellation prior to release and recorded rollback after release, each with reason. | Cancelled release cannot authorize/confirm; rollback preserves original release record. |
| FR-11-08 | M | Support post-release review with linked production defects and outcome notes. | Issues discovered after deployment are reflected in review history, not retroactively erased or marked never released. |
| FR-11-09 | E | Support authenticated external deployment confirmation and version comparison. | Callback must match authorized candidate and idempotency key; replay does not change evidence. |

### 5.12 Dynamic quality gate engine

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-12-01 | M | Allow QL to draft, validate and publish immutable policy versions containing metric, operator, threshold, severity (blocking/advisory), scope and label. | Unknown metric/operator, invalid unit or threshold is rejected; published version cannot be edited in place. |
| FR-12-02 | M | Evaluate protected rules plus project-defined blocking and advisory metric rules per current baseline. | Any failed/unknown blocking rule produces Blocked; advisory failure is displayed but does not by itself block. |
| FR-12-03 | M | Support default threshold rules for execution completion, pass rate, unresolved critical defects, high-priority defects and requirement design coverage; optional smoke, regression and automation thresholds when configured. | Computed values follow Section 6; missing required evidence returns Unknown and blocks. |
| FR-12-04 | M | Produce immutable evaluation snapshot with baseline/revision, policy version, evidence fingerprint, rule values/units, expected comparison, outcome, reason, time and triggering actor/system. | Historical snapshot can be reopened without recomputing from today's data. |
| FR-12-05 | M | Re-evaluate when gate-relevant evidence, release scope, candidate, relevant defect, policy or required environment changes. | Release dashboard shows stale/blocked until current evaluation is available; approval transaction rechecks authoritative data. |
| FR-12-06 | M | Support manual re-evaluation without permitting manual edits to metrics or fabricated evidence. | Re-evaluation on unchanged evidence yields identical outcomes; separate evaluation records may exist. |
| FR-12-07 | M | Validate that protected rules cannot be disabled, waived, hidden or weakened. | Attempt to change maximum open critical from 0 to 1 in protected rule is rejected. |
| FR-12-08 | M | Compare raw ratios using integer/rational or exact decimal arithmetic; use rounded values for display only. | 94.99% fails a ≥95% rule; exact 95% passes. |
| FR-12-09 | E | Allow validated nested AND/OR groups for configurable rules, maximum depth 5 and 50 leaf rules per policy. Protected rules remain ANDed separately. | Empty groups, cycles, invalid enum and excessive complexity rejected; OR with one true leaf passes. |
| FR-12-10 | E | Provide a simulation view using hypothetical inputs without modifying evidence or authorizing release. | Simulated eligible status cannot be used for real sign-off. |
| FR-12-11 | E | Permit documented acknowledgement of advisory risk with QL and RM visibility, actor, reason and applicable baseline. | Acknowledgement never changes protected/blocking outcomes or makes stale evidence current. |

### 5.13 QA sign-off & release approval

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-13-01 | M | Require all protected and blocking objective gates to pass before QA sign-off. | A failed or unknown gate returns blocked reason and stores no active approval. |
| FR-13-02 | M | QL records approve/reject of exact candidate/evaluation with remarks; rejection requires reason. | Reviewer must be authorized and not candidate submitter; selected evidence fingerprint must match latest authoritative state. |
| FR-13-03 | M | RM authorizes or rejects only after valid QL sign-off; authorize with explicit decision and remarks. | RM cannot be QA sign-off actor or candidate submitter, even with overlapping roles. |
| FR-13-04 | M | Preserve all decisions and record explicit Invalidated state/reason on any material pre-deployment evidence, baseline or policy change. | Approval history persists; old decision cannot authorize new evidence. |
| FR-13-05 | M | Atomically validate and commit approval/deployment actions against current release revision, protected gates, permissions and fingerprints. | A simultaneous critical defect/release authorization cannot leave an invalid candidate marked authorized. |
| FR-13-06 | M | Require deployment confirmation separately from release authorization. | Authorized → Released only after valid confirmation; no implicit deployment. |
| FR-13-07 | M | Display pending approver, decision history, invalidation reason and current gate readiness. | User understands why action is unavailable; no hidden bypass through direct API. |
| FR-13-08 | E | Support time-limited approver delegation within project role and separation rules. | Expired or conflicting delegation fails; original authority and acting approver recorded. |

### 5.14 Regression testing & impact analysis

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-14-01 | M | On approved requirement revision or linked defect/fix changes, identify directly linked case versions/modules as regression candidates. | Affected cases appear with explicit reason; unrelated cases are not silently marked impacted. |
| FR-14-02 | M | Mark stale test links for review and preserve prior results. | Updated requirement cannot receive current credit from an obsolete trace link. |
| FR-14-03 | M | Allow QA/QL to review suggested regression cases, accept or exclude non-mandatory cases with reason and create a regression cycle. | Excluded mandatory case cannot bypass protected gate; review decisions logged. |
| FR-14-04 | M | Compare candidate regression outcomes with previous runs without mixing their gate metrics. | Historical pass is visible but does not count as current candidate pass. |
| FR-14-05 | E | Traverse configured dependencies with cycle detection/visited set, maximum configurable depth and reason path. | Repeated/cyclic dependency does not hang or duplicate suggested cases. |
| FR-14-06 | E | Provide risk-prioritized regression suggestion using configured priority and explicit links. | Suggested ordering is deterministic and explainable; no claim of automatic code understanding. |

### 5.15 Automation testing integration

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-15-01 | E | Import JUnit XML and a documented QualityGate JSON report via upload or authenticated scoped ingestion endpoint. | Valid bounded report imports; malformed or oversized reports rejected safely; XML external entities disabled. |
| FR-15-02 | E | Capture external run ID, provider, commit/build, environment, suite, test identifier, outcome, duration and attempt count. | Missing/ambiguous build or environment marks run unmatched, not release evidence. |
| FR-15-03 | E | Associate external tests with explicitly mapped approved case versions and canonical release slots. | Unknown/multiple mappings are quarantined as unmapped; they do not count toward evidence. |
| FR-15-04 | E | Deduplicate ingestion by project/provider/external run ID and payload digest. | Identical retry returns existing run; same run key with different content conflicts. |
| FR-15-05 | E | Require authorized QL/AE acceptance of mapped evidence before it may replace latest canonical result. | Duplicate import, unaccepted mapping and wrong candidate cannot inflate pass rate. |
| FR-15-06 | E | Provide scoped revocable ingestion tokens, never owner credentials in CI, and display import history/errors. | Revoked/expired token fails; token value is shown only at creation. |
| FR-15-07 | E | Track flaky test as a mapped case exhibiting both pass and fail across the last 5 accepted comparable runs, with ≥3 runs and sample count displayed. | One outcome or insufficient comparable runs is not flagged; definition shown. |
| FR-15-08 | E | Accept results from GitHub Actions or local Playwright/Jest runner without executing arbitrary uploaded test code. | Report is stored safely; uploader cannot cause remote command execution. |

### 5.16 QA analytics & reporting

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-16-01 | M | Display project and release dashboards for scoped test counts, completion/pass rate, open defect counts by severity, coverage and gate readiness. | Same scope produces same numbers in list/detail/report; all denominators shown. |
| FR-16-02 | M | Filter reports by project, release, candidate build, cycle, environment and time where applicable. | Changing scope refreshes charts/tables; empty data is N/A not fabricated zero-percent success. |
| FR-16-03 | M | Provide CSV export of authorized test execution, defects, traceability and release summary. | Export reflects scope; spreadsheet formula injection mitigated; unauthorized rows omitted. |
| FR-16-04 | M | Show gate failures and unverified critical defects prominently, not merely aggregate readiness percentage. | One protected failure presents Blocked even if 99% gates pass. |
| FR-16-05 | E | Generate XLSX/PDF release evidence package with scope, versions, evaluation, test distribution, defect status, approvals and limitations. | Package references immutable snapshots; marks stale decisions clearly. |
| FR-16-06 | E | Provide trend, tester workload, reopen rate, regression and post-release defect linkage. | Metric definitions/time ranges shown; small sample/empty denominators handled. |
| FR-16-07 | E | Allow approved, owner-controlled public aggregate snapshots with opt-out/revocation. | Public API exposes only allowlisted sanitized metrics and timestamps; internal IDs, names, files and tokens excluded. |
| FR-16-08 | E | Supply portfolio summary API and cacheable/public static snapshot fallback for cold starts. | Snapshot clearly states generation date and project release; no sample data misrepresented as actual QA. |

### 5.17 Notifications & collaboration

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-17-01 | M | Create in-app notifications for assignment, review request, defect retest, requirement change, failed gate, approval request and invalidation. | Intended active recipients only; repeated same event deduplicated by recipient/event key. |
| FR-17-02 | M | Support unread count, mark read/all read and accessible notification list. | Count updates correctly across pagination; unauthorized notifications unavailable. |
| FR-17-03 | M | Support comments on requirements, cases, defects and releases with author/time and safe display. | Same-project authorization required; comment text cannot execute scripts. |
| FR-17-04 | M | Preserve collaboration history on archived artifacts; permit author correction through logged revision rather than silently replacing context. | Edited marker/history available; restricted actions audited. |
| FR-17-05 | E | Support mentions of active project members and configurable notification preferences. | Nonmember mentions not notified; preferences honored for non-critical categories. |
| FR-17-06 | E | Add optional email notifications only with verified no-cost delivery; local Mailpit for testing. | Email unavailability does not block core workflow; failures visible, not silently retried indefinitely. |

### 5.18 Audit logs & activity history

| ID | Phase | Requirement | Acceptance criteria |
|---|---|---|---|
| FR-18-01 | M | Append audit event for membership/role changes, revision approvals, execution acceptance, defect transitions, candidate/policy changes, sign-off, authorization, deployment and exports/public publishing. | Actor/system, target, action, tenant/project, UTC time, reason and safe before/after references stored. |
| FR-18-02 | M | Ensure safety-critical audit writes share the successful business transaction. | Failed mutation produces no false successful audit record; if audit insert fails, protected mutation rolls back. |
| FR-18-03 | M | Restrict audit reads to designated scoped roles; no regular API edits or deletes. | Attempts to modify history rejected; auditor from another tenant sees no events. |
| FR-18-04 | M | Provide search/filter by action, target, actor and date with pagination. | Results scoped and stable; historical actor remains identifiable after membership removal. |
| FR-18-05 | M | Redact secrets, tokens, passwords and sensitive attachment contents from audit and application logs. | Sensitive fields do not appear in exported or displayed audit entries. |
| FR-18-06 | E | Export bounded scoped history and provide optional integrity checksum per evidence package. | Export includes range and generated time; checksum verification flags altered package, not a claim of tamper-proof storage. |

## 6. Business rules, lifecycles and quality-gate calculations

### 6.1 Cross-module business rules

| ID | Rule |
|---|---|
| BR-01 | Every tenant-owned object has organization scope, and every project-owned object has project scope. Resource authorization is checked on every operation, including bulk actions and downloads. |
| BR-02 | Human-readable identifiers (REQ, TC, BUG, PLAN, REL) are unique within the relevant project, generated atomically and never reused. Internal IDs are opaque UUIDs. |
| BR-03 | Dates/times are stored in UTC, displayed using user/project timezone (default Asia/Dhaka for demo). Server time decides deadlines and actions. |
| BR-04 | Historical approved revisions, attempts, decisions and evaluations are immutable. New records supersede rather than overwrite evidence. |
| BR-05 | Archived items cannot be selected for new work; referenced records are retained. Historical display includes archive state. Pending baselines affected by material archive changes become stale. |
| BR-06 | The author of an approved requirement, plan or case revision cannot be its reviewer; the candidate build submitter cannot sign off/authorize; QL and RM actors must differ. Multiple roles never bypass restrictions. |
| BR-07 | Null/empty, not-run, failed, blocked, stale and skipped evidence are distinct. A test case definition is not itself an execution. |
| BR-08 | A release has one active baseline revision defining candidate build, required target test environment, approved requirement revision IDs, reviewed case version IDs, canonical slots, defect scope and policy version. Retired baselines remain historical. |
| BR-09 | Material changes to relevant requirement/case links, selected case versions, results, relevant defect state/severity/priority, baseline, policy or deployment availability increment readiness revision and invalidate pending approval; comments/display-only edits do not. Evidence from another candidate is never implicitly carried forward. |
| BR-10 | A released record cannot be retroactively changed back into an unreleased state. Later issues are recorded as post-release findings or rollback; pre-release decisions remain historical. |
| BR-11 | A critical defect is relevant if associated with release scope, current candidate, scoped requirement/module, or a project-wide critical flag. For MVP, every unresolved project critical defect is conservatively relevant unless resolved/validly rejected/merged. A release-associated critical defect cannot be waived/deferred out of evaluation. |
| BR-12 | Define canonical slot as a required planned test execution instance for exact case version, dataset key (default when unparameterized), target environment and test category. Same case may intentionally have distinct Smoke/Regression slots; duplicate attempts never add slots. Multiple cycles may reference a slot but only the frozen baseline canonical mapping counts. |
| BR-13 | For each slot, use its latest accepted attempt on the current candidate and required environment. Attempts created earlier on other builds or with wrong mapping never count. Beginning an explicit retest marks the slot In Progress, supersedes its previous current outcome for gate purposes, and invalidates pending decisions; the previous attempt is retained in history. If no accepted terminal attempt exists, classify as Not Run or In Progress. |
| BR-14 | A Skipped slot is permissible for completion/exclusion from pass denominator only if non-mandatory, not a protected/required scenario, and QL explicitly approves skip reason against current candidate. Otherwise it is unresolved and stays in denominator. |
| BR-15 | Completion = terminal accounted slots / total slots × 100; terminal accounted = Passed + Failed + Blocked + approved optional Skipped. Blocked is an accounted result but is not success. |
| BR-16 | Pass rate = Passed / (total scoped slots − approved optional Skipped) × 100. Failed, Blocked, Not Run, In Progress and unapproved skip remain in denominator. No eligible slots gives N/A, not 100%. All mandatory slots must pass irrespective of aggregate rates. |
| BR-17 | Requirement design coverage = scoped approved requirement revisions with at least one valid reviewed, current trace-linked scoped case version / all scoped approved requirements × 100. Execution coverage = requirements with ≥1 valid terminal non-skipped attempt / same denominator. Verification coverage = requirements with at least one accepted passing linked slot, all linked mandatory slots passed and all remaining linked slots passed or approved optional skipped / same denominator. Empty denominator → N/A. |
| BR-18 | An unresolved defect is any defect not Verified, Closed, validly Rejected or validly Duplicate of a canonical ticket. Deferred, Fixed and Ready for Retest remain unresolved. Critical cannot be Deferred. A duplicate canonical defect remains counted once; rejection/duplicate requires documented review. |
| BR-19 | Gate evaluation has PASS, FAIL or UNKNOWN (missing/invalid evidence); UNKNOWN on any blocking rule blocks. Protected checks apply independently of configurable OR groups. |
| BR-20 | Sign-off/authorization is evidence-bound, not merely release-bound. Each decision stores baseline revision, policy revision, evaluation ID, readiness revision/fingerprint, decision actor and time. |
| BR-21 | Competing evidence changes and approval/deployment operations serialize against the same release readiness lock or equivalent serializable transaction; stale revision conflict returns a refresh instruction. If many relevant releases are impacted, lock in stable order and retry bounded serialization conflicts. |
| BR-22 | Repeated imports, accepted execution attempts, deployment callbacks and destructive transitions use unique idempotency keys or optimistic version checks as applicable. A conflicting replay must not mutate twice. |
| BR-23 | The owner may publish real aggregate QA snapshots only after explicit review and sanitization; demo data is labeled fictional and never included in portfolio achievement metrics. |
| BR-24 | Requests, exports, uploads and public demo quotas are bounded. When free allowances are exhausted, disable optional features or pause showcase rather than incur charges. |
| BR-25 | Every required data change must either fully succeed or roll back, including audit on protected actions. A failure may not leave authorization marked active against changed evidence. |

### 6.2 Defect state transitions

Severity (impact): Critical, Major, Minor, Trivial. Priority (urgency): P0, P1, P2, P3. In gate configuration, “High-priority” means P0 or P1. A critical-severity defect may have any priority but always blocks if unresolved/relevant.

| From | To | Actor / condition |
|---|---|---|
| New | Triaged | PM/QL reviews severity, priority and ownership |
| Triaged | Assigned | PM/QL assigns active DEV |
| Triaged | Rejected | PM/QL records reason; independent second QL review for Critical disposition (cannot be original reporter) |
| Triaged | Duplicate | PM/QL records canonical defect and reason; cannot reduce unresolved critical count by linking to lower severity; escalate canonical severity as needed atomically |
| Triaged | Deferred | PM/QL records risk/review date; never Critical |
| Assigned | In Progress | Assigned DEV |
| In Progress | Fixed | Assigned DEV supplies fix notes and fixed-in build |
| Fixed | Ready for Retest | Assigned DEV requests verification |
| Ready for Retest | Verified | Eligible QA/AE/QL independent of fix, passed current-candidate retest with evidence |
| Ready for Retest | Reopened | Eligible QA/AE/QL, failed retest with evidence |
| Verified | Closed | Eligible QA/AE/QL |
| Verified / Closed | Reopened | Eligible QA/AE/QL with new failure evidence |
| Rejected / Deferred | Triaged | PM/QL reconsiders with reason |
| Duplicate | Triaged | PM/QL invalidates duplicate link with reason |
| Reopened | Assigned | PM/QL assigns for correction |

Other transitions are rejected. Changes to Critical disposition, severity downgrade of Critical, or reopening are audited and re-evaluated. Downgrade of Critical requires independent QL confirmation distinct from the requester and original reporter; pending review leaves original severity active. A Verified defect requires valid QA retest; Released candidates are historical.

### 6.3 Other artifact state transitions

| Artifact | Allowed transitions (subject to role) |
|---|---|
| Project | Draft → Active; Active ↔ On Hold; Active/On Hold → Completed; Completed → Active or Archived; Draft → Archived. Archive requires no active releases or cycles. |
| Requirement revision | Draft → In Review → Approved/Rejected; Rejected → new Draft revision; Approved content change → new Draft revision; active logical item → Archived with reason. |
| Test case revision | Draft → In Review → Approved/Rejected; Rejected → new Draft revision; Approved → new Draft revision for changes. Needs Review is a current logical case/link flag; original approved version remains immutable; cleared when affected links are re-reviewed. |
| Test plan | Draft → In Review → Approved / Draft (rejection); Approved → Active; Active → Completed if cycles closed/cancelled; non-active plan → Archived. Material scope change creates new revision. |
| Cycle | Draft → Active → Closed; Active/Draft → Cancelled; Closed → Active only via QL reason and new readiness revision. |
| Execution slot | Not Run → In Progress → terminal result; direct terminal recording allowed from Not Run. Retest appends attempt; terminal attempt itself is immutable. |
| Build | Registered → Available (deployment record) → Retired; unavailable environment removes eligibility without deleting build. |

### 6.4 Release workflow

To avoid conflicting statuses, release phase and readiness are separate. **Readiness** is computed: Not Evaluated, Stale, Blocked, Eligible. **Phase** is persisted and can be Draft, In Development, Ready for QA, Testing, QA Review, Release Review, Authorized, Released, Post-release Review, Completed, Cancelled or Rolled Back. “Blocked” is a prominent readiness label, not a competing phase. Rejection is a recorded decision that returns the release to Testing.

```mermaid
flowchart TD
  D[Draft] --> I[In Development]
  I --> R[Ready for QA: baseline frozen]
  R --> T[Testing]
  T --> E{Current gates pass?}
  E -->|No or unknown| B[Blocked: fix and retest]
  B --> T
  E -->|Yes| Q[QA Review]
  Q -->|Sign-off| M[Release Review]
  Q -->|Reject / evidence change| T
  M -->|Authorize| A[Authorized]
  M -->|Reject / evidence change| T
  A -->|Material change invalidates| T
  A -->|Recheck and confirm deployment| P[Released]
  P --> V[Post-release Review]
  V --> C[Completed]
  P --> X[Rolled Back]
  V --> X
  C --> X
```

| Transition | Actor / guard |
|---|---|
| Draft → In Development | PM/RM; scope set |
| In Development → Ready for QA | PM/RM; approved requirement scope, available registered candidate, active testing environment and policy; baseline frozen |
| Ready for QA → Testing | QL; at least one canonical slot; active cycle |
| Testing → QA Review | QL; valid current evaluation, all blocking/protected rules PASS |
| QA Review → Release Review | QL signs off exact evaluation; independent actor |
| Release Review → Authorized | RM; valid sign-off, current evaluation, different actor, candidate not self-submitted |
| Authorized → Released | RM; atomic recheck with valid authorization and manual confirmation of external deployment |
| QA Review/Release Review/Authorized → Testing | Rejection or material invalidation; retain decision history and reason |
| Released → Post-release Review → Completed | PM/RM with recorded notes |
| Released/Post-release Review/Completed → Rolled Back | RM records actual rollback and reason |
| Any pre-release phase → Cancelled | PM/RM; reason; invalidate active decisions and cancel release-specific active cycles or detach legally shared cycles |
| Testing/Ready for QA → Ready for QA on new candidate | PM/RM creates new baseline; old candidate evidence cannot satisfy it |

Block direct jumps, including direct Draft → Authorized, Testing → Released and Cancelled → Authorized. Draft may lack complete scope. A candidate-specific build/evidence change never silently advances a phase.

### 6.5 Gate policy model and default thresholds

The gate engine accepts only predefined metrics/operators, never arbitrary executable code, SQL or JavaScript. Policy versions are immutable. Configuration stores typed metric, operator (>=, <=, =, >, <), threshold, unit, category/environment selector where valid, severity and logical group. Numeric percentages range 0–100; count thresholds are nonnegative integers. A new published active policy triggers pending release invalidation; an older baseline has to be refreshed explicitly before it may authorize. Historical released records keep the old policy.

| Key | Metric | Default threshold | Severity |
|---|---|---|---|
| PG-01 | Candidate and required environment available; baseline and policy current | true | Protected |
| PG-02 | Nonempty approved requirement scope and at least one eligible non-excluded canonical slot; no missing/stale mandatory links | true | Protected |
| PG-03 | All mandatory canonical slots passed | true | Protected |
| PG-04 | Relevant unresolved Critical defects | = 0 | Protected |
| QG-01 | Test execution completion | = 100% | Blocking |
| QG-02 | Test pass rate | >= 95% | Blocking |
| QG-03 | Open relevant P0/P1 defects | <= 2 | Blocking |
| QG-04 | Requirement design coverage | = 100% | Blocking |
| QG-05 | Smoke pass rate, if designated required | = 100% | Configurable blocking |
| QG-06 | Regression pass rate, if designated required | >= 98% | Configurable blocking |
| QG-07 | Automation pass rate, if configured in extended version | >= 95% | Configurable blocking |
| QG-08 | Requirement verification coverage | = 100% | Advisory by default |

Objective gates precede sign-off, avoiding circular dependencies. Sign-off plus authorization are separate mandatory release controls, not inputs to objective eligibility.

**Category metrics:** Apply the pass-rate formula to slots of the category. Automation rate uses canonical slots designated for automation with accepted mapped automated evidence; missing evidence is Not Run. A required category with no scoped slot yields UNKNOWN, not an artificial pass. If no automation is planned, do not configure it as a blocking gate.

**Rule decision table (extended groups):**

| Group | Inputs | Outcome |
|---|---|---|
| AND | All PASS | PASS |
| AND | Any FAIL | FAIL |
| AND | None FAIL, at least one UNKNOWN | UNKNOWN |
| OR | Any PASS | PASS |
| OR | All FAIL | FAIL |
| OR | None PASS, at least one UNKNOWN | UNKNOWN |

All protected and top-level blocking rule/group results must PASS. A blocking group may not include a rule configured as purely advisory; advisory groups are evaluated and displayed separately. No protected rule may be nested inside an OR group. Empty rule group is invalid.

**Example calculation (fictional):**

- A release baseline has 100 slots: 94 Passed, 2 Failed, 1 Blocked, 1 Not Run and 2 Skipped (approved optional).
- Completion = (94+2+1+2)/100 = 99%.
- Pass rate = 94/(100−2) = 95.918...%, displayed 95.92%.
- Design coverage = 20 linked approved requirements / 20 = 100%.
- If open relevant critical count = 1, PG-04 is FAIL. Despite passing the 95% rate, the release remains **Blocked** (also completion is below 100%).
- Fix critical defect, record verified current-candidate outcomes, complete the remaining slot, and re-evaluate. Sign-off/authorization still require separate actors.
- If no eligible slots exist (including an all-approved-optional-skip scope), PG-02 fails and pass rate is UNKNOWN.

**RTM status precedence:** Stale (superseded/outdated/unreviewed), Uncovered (no valid case), Failed (linked current failed), Blocked (linked current blocked), Untested (no accepted terminal attempt), Incomplete (partial execution or skips without full verification), Passed (verification coverage criterion satisfied and no linked unresolved failed/blocked slot). Display both design and verification flags; a linked unresolved defect indicator is separate.

### 6.6 Approval race and stale evidence acceptance

The following invariants are mandatory:

1. When a critical defect is reported just before authorization commits, authorization fails or is immediately atomically invalidated; there must never be a committed active authorization that conflicts with committed relevant critical evidence.
2. New test results on a current baseline (even a pass after a previous pass if it changes accepted attempt identity), changes of material scope, prerequisite role revocation (active pending approver or decision actor) or publication of a new active policy invalidate any outstanding decision tied to earlier evidence.
3. Approval and deployment confirmation recheck candidate, current revision, current permissions and both decision actors; the system uses transaction/revision checks, not a client-supplied readiness percentage.
4. A job or polling delay may delay a dashboard refresh, but cannot permit unsafe approval. Mark evaluation Stale when its revision no longer matches authoritative state.
5. Re-evaluation on unchanged fingerprint may create a new evaluation record; existing sign-off is still valid only if all gate results remain identical and all bound version/fingerprint fields match. Never invalidate merely due to a harmless refresh.

## 7. Data model and integrity

### 7.1 Conceptual data model

```mermaid
erDiagram
  USER ||--o{ ORG_MEMBERSHIP : belongs
  ORGANIZATION ||--o{ ORG_MEMBERSHIP : has
  ORGANIZATION ||--o{ PROJECT : owns
  PROJECT ||--o{ PROJECT_MEMBER : grants
  USER ||--o{ PROJECT_MEMBER : receives
  PROJECT ||--o{ PROJECT_MODULE : contains
  PROJECT ||--o{ REQUIREMENT : contains
  REQUIREMENT ||--o{ REQUIREMENT_REVISION : versions
  PROJECT ||--o{ TEST_SUITE : groups
  TEST_SUITE ||--o{ TEST_CASE : contains
  TEST_CASE ||--o{ TEST_CASE_VERSION : versions
  REQUIREMENT_REVISION ||--o{ TRACE_LINK : maps
  TEST_CASE_VERSION ||--o{ TRACE_LINK : maps
  PROJECT ||--o{ TEST_PLAN : defines
  TEST_PLAN ||--o{ PLAN_REVISION : versions
  PLAN_REVISION ||--o{ TEST_CYCLE : runs
  TEST_CYCLE ||--o{ EXECUTION_SLOT : plans
  TEST_CASE_VERSION ||--o{ EXECUTION_SLOT : binds
  EXECUTION_SLOT ||--o{ EXECUTION_ATTEMPT : records
  PROJECT ||--o{ BUILD : registers
  PROJECT ||--o{ ENVIRONMENT : defines
  BUILD ||--o{ BUILD_DEPLOYMENT : deployed
  ENVIRONMENT ||--o{ BUILD_DEPLOYMENT : hosts
  BUILD_DEPLOYMENT ||--o{ TEST_CYCLE : tests
  PROJECT ||--o{ DEFECT : tracks
  DEFECT ||--o{ DEFECT_LINK : has
  PROJECT ||--o{ RELEASE : schedules
  RELEASE ||--o{ RELEASE_BASELINE : revisions
  BUILD_DEPLOYMENT ||--o{ RELEASE_BASELINE : candidate
  RELEASE_BASELINE ||--o{ BASELINE_SLOT : selects
  EXECUTION_SLOT ||--o{ BASELINE_SLOT : references
  PROJECT ||--o{ GATE_POLICY : defines
  GATE_POLICY ||--o{ POLICY_VERSION : versions
  POLICY_VERSION ||--o{ GATE_EVALUATION : used
  RELEASE_BASELINE ||--o{ GATE_EVALUATION : evaluates
  GATE_EVALUATION ||--o{ APPROVAL : binds
  ORGANIZATION ||--o{ AUDIT_EVENT : records
```

### 7.2 Logical entity dictionary

All IDs are UUID unless a public human key is explicitly identified. Every tenant/project child carries validated scope columns to support access checks. Timestamp fields are UTC timestamptz. Use a revision integer on mutable entities for optimistic concurrency. Exact schema and Prisma model names are implementation design artifacts.

| Entity | Key attributes / constraints |
|---|---|
| User | normalizedEmail unique, passwordHash, displayName, status, timestamps |
| Session | userId, refreshHash, familyId, expiry, revokedAt, rotation parent; hash unique |
| Invitation / reset | intended identity or membership, hashed token, expiry, consumedAt; token hash unique |
| Organization | name, unique slug, status, demo flag, createdBy |
| OrganizationMembership | orgId, userId, status, orgRole; unique (orgId,userId) |
| Project | orgId, projectKey, name, platform, status, revision; unique (orgId,projectKey) |
| ProjectMember/role assignment | orgId, projectId, userId, role, active; unique assignment |
| ProjectModule | projectId, name, archivedAt; scoped unique name |
| Requirement | projectId, requirementKey, currentApprovedRevisionId, archivedAt |
| RequirementRevision | requirementId, version, title, criteria, type, priority, module, status, author, review decision reference; unique (requirementId,version) |
| RequirementDependency (E) | source/target revision; no self/cross-project links |
| TestSuite | projectId, parentId nullable, name, archive state; prevent hierarchy cycle |
| TestCase | projectId, suiteId, testKey, approvedVersionId, needsReview, archive state |
| TestCaseVersion | caseId, version, scenario, preconditions, expected result, priority/type, mandatory flag, author, status; unique (caseId,version) |
| TestStep | testCaseVersionId, order, action, data, expected; unique (versionId,order) |
| TraceLink | requirementRevisionId, caseVersionId, review state, reviewer; unique pair |
| TestPlan / PlanRevision | plan key, projectId, revision, objectives, scope, dates, criteria, reviewer, lifecycle |
| TestCycle | planRevisionId, deploymentId, type, name, status, owner, frozenAt |
| ExecutionSlot | cycleId, caseVersionId, datasetKey, environmentId, category, assignedTesterId, mandatorySnapshot, revision; unique canonical key in cycle |
| ExecutionAttempt | slotId, attemptNo, outcome, actor, acceptedAt, actual result, reason, evidence references, source, idempotency key, supersedesId; unique (slotId,attemptNo) |
| SkipDecision | attemptId, QL actor, reason, status, time; references current baseline/attempt |
| Environment | projectId, name, type, safe URL, active; unique scoped name |
| Build | projectId, buildKey, version label, commit/artifact reference, branch, registeredBy, state; immutable identity |
| BuildDeployment | buildId, environmentId, availability, deployment time; scoped references |
| Defect | key, projectId/moduleId, severity, priority, status, reporter, assignee, fixedInBuildId, canonicalDuplicateId, projectWideCritical flag, revision |
| DefectLink | defectId plus strongly typed link table(s) for requirement, execution, release or module; unique pair, same project |
| DefectTransition | defectId, from/to, actor, reason, linked attempt, occurredAt |
| Release | projectId, releaseKey/version, phase, targetDate, currentBaselineId, readinessRevision; unique release key |
| ReleaseBaseline | releaseId, revision, candidateDeploymentId, policyVersionId, scope fingerprint, createdBy, frozenAt; unique (releaseId,revision) |
| BaselineRequirement | baselineId, approvedRequirementRevisionId; unique pair |
| BaselineSlot | baselineId, canonicalScopeKey, slotId, mandatoryFlag; unique (baselineId,canonicalScopeKey) |
| BaselineDefectLink | baselineId, linked defectId; unique pair; relevant live defects also evaluated by BR-11 |
| GatePolicy | projectId, activeVersionId, name |
| PolicyVersion | policyId, version, typed configuration JSONB, publishedBy, publishedAt |
| GateEvaluation | baselineId, policyVersionId, readinessRevision, evidenceHash, values and rule results snapshot, outcome, evaluatedAt |
| Approval | releaseId, baselineId, evaluationId, actorId, decisionType, outcome, evidenceHash, status, reason, at |
| ApprovalInvalidation | approvalId, cause, actor/system, invalidatedAt |
| DeploymentRecord | releaseId, candidateId, authorizationId, confirmedBy, deployedAt, notes |
| RollbackRecord | deploymentId, actor, reason, actualAt |
| AutomationMapping (E) | projectId, provider, externalTestKey, caseVersionId; unique key/current version |
| AutomationRun/Result (E) | externalRunId, payload digest, candidate metadata, external test key, attempts, result, mapping/acceptance status |
| IngestionToken (E) | scoped project, hashed token, permissions, expiry, revokedAt |
| Attachment | orgId, projectId, uploader, private object key, allowed MIME, byte count, checksum, status |
| Comment / CommentRevision | scoped target, actor, text, parent, edit history |
| Notification | recipientId, eventKey, scope, safe message, readAt; unique (recipientId,eventKey) |
| AuditEvent | scope, actor/system, action, target type/id, safe before/after metadata, reason, timestamp |
| PublicSnapshot (E) | owner-approved public key, sanitized aggregate JSON, generatedAt, release reference, published/revoked state |
| DemoSession | opaque session nonce hash, isolated orgId, selected role/user, expiresAt, createdAt |

### 7.3 Database constraints and indexes

- Use composite unique constraints on scoped human keys, versions, mappings and idempotency keys; foreign keys or explicit composite scope references prevent cross-tenant relational links.
- Use indexed orgId/projectId and relevant parent references, plus composite project/status/severity, cycle/status, release/version and audit scope/time indexes. Confirm query plans on realistic seed data.
- Use compound membership checks and server-side projection; never trust a client-provided tenant claim alone. PostgreSQL row-level security may be defense in depth later, not a replacement for application authorization.
- Critical state transition, readiness invalidation, approval and corresponding audit events commit atomically; use optimistic concurrency and transaction isolation/locking for races. Do not run nested long external requests inside transactions.
- Use restrictive deletion for evidence-linked rows, explicit archival and tightly bounded demo cleanup. Migrations are committed to Git and tested on fresh and existing seeded schemas.
- Maintain data definitions and fixtures without personal data. Approved evidence is not exposed via public database access.
- By default retain actual evidence and historical audit records until owner explicitly performs documented project retention action. Demo workspaces expire separately; see Section 11.

## 8. API and integration requirements

### 8.1 API conventions

Base path: /api/v1. Swagger docs are suitable for local/QA, and public showcase docs may be read-only with safe examples. Never expose internal secrets or active admin credentials. Use JSON for normal requests and responses; multipart only for bounded approved evidence/report uploads.

- Authentication: secure session via Next.js same-origin API proxy/BFF or carefully scoped first-party deployment; chosen MVP uses same-origin proxy to NestJS and HttpOnly Secure cookies in production. Backend validates token/session, authorization and scoped permission on every protected route. Do not persist tokens in localStorage. Forward appropriate Set-Cookie headers through proxy; protect mutations with CSRF token and Origin validation; explicitly limit CORS and credentials. Local settings may permit HTTP only on localhost.
- Use URL project scope (e.g. /projects/{projectId}/cases), verify it against actual membership and every referenced object.
- Pagination default 25, max 100; search max 200 characters; stable server-side ordering with ID tie-breaker. Validate allowlisted filters, sorts and DTOs; reject unexpected protected fields.
- Response examples use IDs rather than actual credentials. Return 201 created, 200 OK, 204 no body where appropriate; 400 validation, 401 unauthenticated, 403 denied action for accessible resource, 404 missing/out-of-scope resource, 409 conflict/stale state, 413 too large, 429 rate limit, 503 temporary unavailable.
- Error shape: { code, message, fieldErrors?, requestId }; no stack trace or sensitive object metadata. On 409 include safe reason and current revision if authorized. On 429 include retry guidance.
- Supply current revision in protected mutations (If-Match or request revision); reject stale writes. Use Idempotency-Key on import, create attempt and deployment confirmation; identical replay returns original result, changed payload conflicts.
- Store and generate OpenAPI contract, validate it in CI. Endpoints below are the required capability surface; exact naming may be refined in API design while maintaining behavior.

### 8.2 Endpoint catalog

Prefix project-scoped resources with /projects/{projectId} where indicated by P. Each operation must follow the relevant module FR and permission matrix.

| Domain | Method & route (relative to /api/v1) | Access / purpose |
|---|---|---|
| Auth | POST /auth/login, /auth/refresh, /auth/logout | Secure session lifecycle |
| Auth | POST /auth/invitations/accept, /auth/recovery/request, /auth/recovery/reset | Token-scoped registration/recovery |
| Profile | GET/PATCH /me; POST /me/password | Current user |
| Demo | POST /demo/sessions; POST /demo/sessions/reset | Isolated demo, rate limited |
| Organizations | GET/POST /organizations; GET/PATCH /organizations/{orgId} | Own workspace/admin |
| Membership | GET/POST /organizations/{orgId}/invitations; PATCH /organizations/{orgId}/members/{userId} | OA |
| Projects | GET/POST /organizations/{orgId}/projects; GET/PATCH /projects/{projectId} | Active membership read; OA create; scoped OA/PM metadata management |
| Project roles | GET/POST P/members; PATCH P/members/{userId} | OA role grants |
| Modules | GET/POST P/modules; PATCH P/modules/{id} | PM |
| Requirements | GET/POST P/requirements; GET P/requirements/{id}; POST P/requirements/{id}/revisions | Authorized read/PM draft |
| Review | POST P/requirements/{id}/revisions/{version}/submit; POST .../review | Author, independent reviewer |
| Trace links | GET/POST P/trace-links; POST P/trace-links/{id}/retire | QA/QL |
| Plans | GET/POST P/plans; GET P/plans/{id}; POST P/plans/{id}/revisions; POST P/plans/{id}/transition | PM/QL |
| Suites/cases | GET/POST P/suites; PATCH P/suites/{id}; GET/POST P/cases; GET P/cases/{id} | QA/AE/QL write |
| Case versions | POST P/cases/{id}/versions; POST P/cases/{id}/versions/{version}/submit; POST .../review | Author/QL |
| Cycles | GET/POST P/cycles; GET P/cycles/{id}; POST P/cycles/{id}/slots; POST P/cycles/{id}/transition | QL, read scoped |
| Attempts | GET P/slots/{id}/attempts; POST P/slots/{id}/attempts; POST P/attempts/{id}/skip-decision | Assigned tester/QL |
| Defects | GET/POST P/defects; GET/PATCH P/defects/{id}; POST P/defects/{id}/transition; POST P/defects/{id}/links | Role/state restrictions |
| RTM | GET P/traceability?releaseId=... | Authorized read |
| Environments | GET/POST P/environments; PATCH P/environments/{id} | PM/RM administration; DEV register availability |
| Builds | GET/POST P/builds; GET P/builds/{id}; POST P/builds/{id}/deployments | DEV, scoped read |
| Releases | GET/POST P/releases; GET P/releases/{id}; POST P/releases/{id}/baselines; POST .../transition | PM/RM, QL phase actions |
| Policy | GET/POST P/policies; POST P/policies/{id}/versions; POST .../publish | QL |
| Evaluation | POST P/releases/{id}/evaluate; GET P/releases/{id}/evaluations | QL/RM evaluation |
| Approval | POST P/releases/{id}/qa-signoff; POST .../authorization; POST .../deployment; POST .../rollback | Independent QL/RM |
| Regression | GET P/releases/{id}/impact; POST P/releases/{id}/regression-cycles | QA/QL |
| Automation (E) | POST P/automation/imports; GET P/automation/runs; POST P/automation/mappings; POST .../accept | Scoped AE/QL/token |
| Reporting | GET P/reports/summary; GET P/reports/executions.csv; GET P/reports/defects.csv; GET P/reports/traceability.csv; GET P/reports/releases.csv | Scoped read |
| Public (E) | GET /public/projects/{publicKey}/summary; GET /public/projects/{publicKey}/releases | Sanitized approved snapshot only |
| Publish (E) | POST P/public-snapshots; POST P/public-snapshots/{id}/revoke | Owner policy + designated project publisher |
| Notifications | GET /me/notifications; POST /me/notifications/{id}/read; POST /me/notifications/read-all | Recipient only |
| Comments | GET/POST P/comments; POST P/comments/{id}/revisions | Scoped target permission |
| Attachments | POST P/attachments; GET P/attachments/{id}/download; POST .../archive | Authorized private storage, if enabled |
| Audit | GET P/audit; GET /organizations/{orgId}/audit | QL/RM/PM/AU or OA/AU per scope |
| Health | GET /health/live; GET /health/ready | Minimal no-secret response |

Here "..." repeats the immediately preceding base route, not literal path syntax. Permission-specific endpoints must enforce the state and separation rules in Sections 4–6; read permission does not imply mutation permission. Environment and module administration: PM manages project configuration, RM may manage release environment settings, DEV records deployment availability, QL selects configured environment for cycles.

### 8.3 Illustrative gate response

```json
{
  "releaseId": "example-release-id",
  "baselineRevision": 2,
  "readinessRevision": 12,
  "policyVersion": 1,
  "readiness": "BLOCKED",
  "gates": [
    {
      "key": "PG-04",
      "metric": "unresolvedCriticalDefects",
      "actual": 1,
      "operator": "=",
      "threshold": 0,
      "unit": "count",
      "severity": "PROTECTED",
      "outcome": "FAIL",
      "reason": "One relevant critical defect is unresolved."
    }
  ],
  "qaSignoff": "NOT_AVAILABLE",
  "authorization": "NOT_AVAILABLE"
}
```

This example deliberately shows a single failed gate; the actual response includes all applicable gates, timestamps and authorized links. The frontend must not infer authorization from a single gate.

### 8.4 Attachment and external import boundaries

- Optional private object storage; metadata in PostgreSQL. MVP can function with text evidence and reviewed HTTPS references if storage unavailable, with no feature depending on persistent local hosting disk.
- Allowed uploads initially PNG, JPEG and PDF, maximum 5 MiB each, max 5 per artifact; validate extension, MIME and signature where possible. Never inline arbitrary HTML/SVG or executable content. Use private bucket/download authorization and short-lived signed URLs; demo file upload disabled or tightly bounded.
- Do not fetch submitted arbitrary URLs server-side; display as validated HTTPS links. Do not accept local/private-network URLs as production evidence links.
- JUnit/JSON imports capped at 2 MiB and 5,000 test result elements per report. Reject compression bombs, malformed structures, external entities and unrecognized outcomes. Never run uploaded code. Use bounded parsing, explicit field mapping and project token checks.
- Public report API returns only approved aggregates and timestamp, with rate limiting/caching. Public keys must not be internal database identifiers. Revocation disables API publication; previously downloaded/public cached material cannot be guaranteed retractable.

## 9. User interface and experience

### 9.1 Information architecture

Design an original enterprise interface with neutral background, dark text, accessible teal/blue accents, restrained status colors and dense but readable tables. Do not replicate an existing proprietary product interface. Support keyboard usage and progressive disclosure rather than decorative cards or filler.

| Area / route pattern | Primary screens | Key actions |
|---|---|---|
| Public / | Product overview; demo access; public evidence (E) | Open role demo, inspect project evidence |
| /login, /invite, /recover | Authentication and account recovery | Sign in, accept invite/reset |
| /workspace | Workspace selection and project list | Choose authorized workspace/project |
| /projects/{id}/overview | Quality dashboard | Select release, open blockers/metrics |
| /requirements | Requirements list, editor, details, revisions | Create, review, link cases |
| /test-plans | Plans list/detail | Create, approve, assign, open cycles |
| /test-cases | Tree/table and versioned detail | Create, review, compare, archive |
| /test-cycles | Cycles list/detail/runner | Assign, execute, attach evidence, report defect |
| /defects | Defect list/detail, later Kanban | Triage, assign, fix, verify, reopen |
| /traceability | RTM table and filters | Inspect missing/stale coverage, export |
| /environments, /builds | Environment/build inventory | Register build, availability, view history |
| /releases | Releases list, candidate workspace | Scope, readiness, gates, decisions, confirmation |
| /quality-gates | Policy list/editor/evaluation history | Configure rules, publish, simulate (E) |
| /approvals | Pending decisions and history | Sign-off, authorize/reject |
| /regression | Impact suggestions | Review links, create regression cycle |
| /automation (E) | Imports, mappings, run history | Import, map, accept |
| /reports | Scope filters, charts, exports | Download evidence |
| /notifications | Inbox | View and mark read |
| /audit, /settings | Access settings, audit | Govern role grants and history |

Project subroutes are nested under /projects/{id}; organization settings under selected workspace. URL scope is always checked by server even if route navigation hides unauthorized links.

### 9.2 Core interaction wireframes (text)

**QA Engineer — execution workspace**

```text
+------------------------------------------------------------------+
| QualityGate   Workspace / Storefront         Notifications Profile |
+-------------------+----------------------------------------------+
| Overview          | Regression cycle • RC2 • Staging            |
| Requirements      | Passed 18  Failed 2  Blocked 1  Not Run 9   |
| Test Plans        | [Search] [Assignee] [Outcome]                |
| Test Cases        |----------------------------------------------|
| Test Cycles       | TC-021 / Verify valid checkout              |
| Defects           | Preconditions | Steps | Expected | Actual  |
| Traceability      | 1. Add product ...                          |
| Releases          | Evidence: [Add]    Actual result: [ ... ]   |
| Reports           | [Pass] [Fail] [Blocked] [Skip]              |
|                   | [Save attempt]   [Report defect]            |
+-------------------+----------------------------------------------+
```

**QA Lead / Release Manager — readiness workspace**

```text
+------------------------------------------------------------------+
| Release v2.1.0  •  Candidate RC2  •  Staging  •  BLOCKED            |
| Testing phase                  Evaluated: <timestamp>              |
+------------------------------------------------------------------+
| Blocking reason: 1 unresolved Critical defect                      |
| Protected checks                          Outcome                |
| Candidate available                        PASS                   |
| Mandatory cases passed                     PASS                   |
| Critical defects: 1 / required 0           FAIL                   |
|------------------------------------------------------------------|
| Gate                        Actual       Required     Result       |
| Execution completion        100%         100%         PASS        |
| Pass rate                   96%          >=95%        PASS        |
| Requirement coverage        100%         100%         PASS        |
|------------------------------------------------------------------|
| [Inspect failing defects] [Evaluate again] [QA Sign-off disabled] |
| Decision history: prior RC1 sign-off invalidated                   |
+------------------------------------------------------------------+
```

**Public recruiter showcase**

A landing screen offers “Try demo” with clearly labeled QA Engineer, Developer, QA Lead, Release Manager and Project Manager roles. Each session starts from a fictional project with a failing release, works through a guided but non-precompleted example, and can switch between eligible simulated roles within the same isolated session for demonstrating distinct actor identities. Switching roles revokes the preceding role session. Real QA evidence is a separate owner-controlled read-only view.

### 9.3 Common UI requirements

- Display consistent persistent workspace/project context; confirm switching if unsaved form changes.
- Every data view has loading, empty, error, permission-denied and retry states. Render cold-start message during backend startup rather than a false login failure.
- Validate forms inline and summarize errors; preserve safe input on server conflicts; show clear confirmation for archival, rejection, cancellation, policy publication and deployment.
- Use real accessible text labels and icons for state; never rely on color alone. Table headers, sort order, filter reset, page count and selection behavior must be clear.
- Show current candidate/build, environment, revision and scope on execution, RTM, approval and report screens; display stale evidence and invalidated sign-off visibly.
- Responsive layout: desktop full tables and sidebar, tablet compact layout, mobile stacked details and accessible overflow for wide tables. No native app requirement.
- Show direct links to blocker evidence and historical revisions. Buttons hidden/disabled based on permissions are usability aids, not security controls.
- Export actions indicate scope, generation time and format. No fake dashboards or placeholder achievement metrics in the real portfolio.

## 10. Non-functional requirements

Targets below are proposed acceptance goals for a small showcase, measured locally or on documented staging. Free-tier cold starts and provider outage are reported separately rather than disguised as application performance.

| ID | Phase | Requirement and measurable acceptance |
|---|---|---|
| NFR-01 | M | Security: implement server-side RBAC/tenant checks consistently, default deny; all cross-tenant read/write/search/export/file cases fail with no disclosure. |
| NFR-02 | M | Authentication: production HTTPS; HttpOnly/Secure session cookies; access token lifetime 15 minutes, rotating refresh session maximum 7 days; verify server-side active session/membership; never log secrets. |
| NFR-03 | M | Session protection: revoke refresh family on confirmed reuse; protect mutations using CSRF/Origin controls; no wildcard credentialed CORS; apply security headers and bounded login rates. Test concurrent refresh and revoked-user access. |
| NFR-04 | M | Rate limiting: proposed demo/login limit 10 attempts per 15 minutes per relevant IP/account key; general API 120 requests/minute per authenticated user; ingestion/upload limits stricter. Allow safe retry; shared IP fairness considered. |
| NFR-05 | M | Integrity: unique and referential constraints; immutable revisions and audit events; race tests show no duplicate ID, duplicate accepted attempt or stale authorized release. |
| NFR-06 | M | Performance: local warm API list/detail p95 <= 750 ms and gate evaluation p95 <= 2 seconds for seed of 1,000 cases, 5,000 attempts, 300 defects and 5 active users; record machine, dataset and results. |
| NFR-07 | M | Hosted usability: target warm core page interactions <= 3 seconds under typical connection; report cold start separately and show progress/retry. No SLA or guaranteed 24/7 uptime. |
| NFR-08 | M | Capacity: paginate all large listings; no unbounded scan/export/upload; limit exports to 10,000 records initially; use date/scope filtering for larger report requests. |
| NFR-09 | M | Accessibility: aim for WCAG 2.2 AA on core workflows; keyboard access, visible focus, label/error association, sufficient contrast, accessible dialogs and meaningful names. Perform manual keyboard + axe checks; do not claim conformance without evaluation. |
| NFR-10 | M | Compatibility: test current Chromium, Firefox and WebKit via Playwright; practical viewports 360x800, 768x1024 and 1440x900. Critical workflow remains operable. |
| NFR-11 | M | Reliability: graceful API/network/validation errors; retry safe reads and idempotent writes only; interrupted attempt does not generate duplicate outcome. |
| NFR-12 | M | Maintainability: NestJS modules with controllers/services and clear dependency boundaries; Next.js feature components; npm lockfiles; lint and typecheck clean; domain calculation unit tests. |
| NFR-13 | M | Testability: stable semantic selectors, deterministic seed data, clock abstraction for time-dependent tests, isolated test environment/database and mock integrations where appropriate. |
| NFR-14 | M | Observability: structured logs with requestId, duration and safe error context; health endpoints reveal no credentials, database host or personal details; audit separate from diagnostics. |
| NFR-15 | M | Portability: reproducible local setup from README with npm ci, migration and seed commands; free provider configuration documented; no hardcoded hosting addresses in business logic. |
| NFR-16 | M | Data privacy: fictional demo data only; minimize personal fields; authorization-gated attachments; remove secrets from Git/reports. Public publication requires review/opt-out. |
| NFR-17 | M | Recovery: documented local backup/restore of owner-controlled demo seed and exportable approved evidence; run at least one restore drill in non-production. No guaranteed cloud backup retention claimed. |
| NFR-18 | M | Cost: no paid mandatory tool or resource; disable paid upgrades; architecture works without optional storage/email/Redis/background workers. Stop or degrade demo safely at quota limits. |
| NFR-19 | E | Import/export performance: bounded 5,000-element report and 10,000-row export complete within documented local target (proposed <=30 seconds); reject oversized payloads cleanly. |
| NFR-20 | M | Supply-chain quality: commit lockfiles, use npm ci, scan dependencies, investigate high/critical findings before deployment; no secret values in repository or build logs. |
| NFR-21 | M | Build and deployment safeguards: code/build/test results tied to commit; migrations reviewed and run once before compatible rollout; failed migration prevents deployment authorization. |
| NFR-22 | M | Accessibility and clarity of QA metrics: exact definitions, displayed denominators, dates, current/stale flags and status labels; no ambiguous aggregate reporting. |

### 10.1 Security threat model

| Threat | Required mitigation | Verification |
|---|---|---|
| Broken object-level authorization | Attested tenant/project scope and role on every artifact | Negative access tests and direct URL/API checks |
| Privilege escalation | OA grants only permitted scoped roles, protected separation of duties | Multi-role self-approval test |
| Stale authorization | Revision/fingerprint locks and transactional invalidation | Concurrent critical defect/approval test |
| XSS / malicious rich text | Escaped text or strict sanitized allowlist | Benign local security payload tests |
| CSRF / session theft | HttpOnly Secure cookies, CSRF/Origin validation, short expiry and revoke | Local credential/session boundary tests |
| SQL injection / mass assignment | Prisma parameterized queries, allowlisted DTOs and filters | Invalid input tests; no concatenated raw SQL |
| Malicious attachments/reports | Private storage, strict file caps and types, safe XML parsing, no execution | Malformed/oversize upload tests |
| Export formula execution | Neutralize leading formula characters in uncontrolled CSV/XLSX fields | Open safe sample export, validate cell text |
| Denial of service / cost exhaustion | Bounded queries, rate limits, capped demo data, no paid autoscaling | Local bounded load test and quota simulation |
| Exposure of internal evidence | Public snapshot allowlist and owner approval | Compare public response with private fields |
| Audit deletion or tampering | Application append-only permissions and restrictive database grants | Mutation attempt rejected, audit history retained |
| Lost/replayed event | Idempotency keys and unique constraints | Simulate retry/timeouts and conflicting payload |

Security assessment is performed only against the owner's authorized local/QA environments, not arbitrary third-party systems or shared provider infrastructure.

## 11. Deployment, zero-cost operation and demo design

### 11.1 Environment strategy

| Environment | Frontend | Backend | Database / evidence | Purpose |
|---|---|---|---|---|
| Local development | localhost:3000 | localhost:4000 | Local PostgreSQL or isolated free dev DB | Development, broad testing |
| Local QA / CI | Isolated start/build | Isolated process | Dedicated test DB, synthetic attachments | Unit/API/E2E/security/load tests; never live data |
| Live showcase | Vercel free-tier plan | Render free web service (subject to verification) | Neon free PostgreSQL; optional Supabase free storage | Recruiter demo and approved owner reports |
| Optional staging | Preview/local | Local or explicitly verified free instance | Isolated schema/database | Release candidate checks; avoid another paid instance |

The intended frontend/backend/database services are choices from the project brief, not guaranteed current offers. Verify eligibility and allowances before provisioning. If free service unavailable, use another verified free provider or local recorded demo; do not authorize charges. Free provider sleep/cold starts, storage quotas, limited compute, inactivity suspension and provider policy changes are accepted risks. Do not rely on a background process running continuously.

### 11.2 Build/deploy contract

- Use GitHub repository with frontend/, backend/, testing/automation/ and their separate npm lockfiles.
- Vercel root = frontend; install npm ci; build npm run build. Render root = backend; install npm ci (including dev dependencies during build), generate Prisma client, build npm run build, run npm run start:prod with provider PORT. Actual host commands depend on chosen supported versions.
- Backend binds assigned PORT and serves health endpoints. Configure DATABASE_URL and if needed a separate direct migration connection using chosen Prisma/PostgreSQL setup. Run npx prisma migrate deploy in one controlled deployment step; never use destructive db push/reset on live database.
- Development default ports are 3000 and 4000; do not assume specific hostnames are available.
- Store NEXT_PUBLIC_* only for nonsecret configuration, API endpoint where appropriate; backend secrets not sent to browser.
- Environment names to document: DATABASE_URL, migration connection setting if required, PORT, JWT/SESSION_SECRET, ALLOWED_ORIGIN, frontend proxy target, NODE_ENV, optional private storage keys, optional demo feature flag. Exact names finalized with implementation and .env.example.
- CI runs npm ci, lint, type checking, unit and integration tests, build and focused Playwright tests in isolated data. Archive actual reports. Use free GitHub Actions quotas or run locally; auto-deploy only selected safe branch and protect owner credentials.
- Use a same-origin frontend proxy for API/session compatibility across different provider domains; verify cookies, CSRF and production request/response behavior in deployment acceptance.
- For MVP, use local/CI test reports as independent source of truth. Extended QualityGate gate import may assist deploy decisions, but CI shall fail independently on failed required checks. If QualityGate backend is unavailable, do not treat absence as pass.
- Heavy security/performance tests run locally. Do not load-test public free-tier providers without explicit authorization. Background notifications are transactional in-app records; no correctness dependency on external queue or scheduler.

### 11.3 Demo isolation and lifecycle

| ID | Requirement |
|---|---|
| DEMO-01 | Seed a fictional organization with one project, 5 requirements, reviewed cases, two builds, one failing and one historical release, defects and a configured policy. Data must be clearly labeled demo. |
| DEMO-02 | Create isolated ephemeral organization per demo session, with distinct fictional actor users for QA/DEV/QL/RM/PM; role selection issues a fresh role-scoped session within that same demo. Do not use globally shared editable credentials. |
| DEMO-03 | Enforce same backend tenant/permission controls as standard accounts. Restrict invites, role escalation, public publication, email, exports containing out-of-scope data, platform settings, destructive admin operations and external integrations. |
| DEMO-04 | Proposed demo lifetime 2 hours; enforce expiration on requests. Bound creation (e.g. 5 sessions/day/IP, maximum 20 active demo orgs, adjust after free quota review). Rate-limit by safe privacy-conscious identifier. |
| DEMO-05 | Reset regenerates only the current demo's sample data within explicit confirmation; new session IDs/tokens invalidate prior access. Cleanup expired demo tenants during bounded admin maintenance or opportunistic requests; correctness never depends on cron running while backend sleeps. |
| DEMO-06 | Disable actual payment/email/production deployment/fetching remote links. Demo deployment confirmation is clearly fictional. |
| DEMO-07 | Keep actual QA evidence in a separate owner-controlled tenant or exported immutable report; demo modifications never affect published accomplishments. |
| DEMO-08 | Provide error/retry when free compute sleeps or quota is reached, plus safe static screenshots/video or read-only aggregate fallback on portfolio. |
| DEMO-09 | Support separate sample scenario: QA fails checkout, reports critical bug; DEV fixes and submits RC2; QA reruns and verifies; QL signs off; RM authorizes and records simulated deployment. Seed data must not force acceptance or bypass role checks. |

If per-session materialization exceeds free capacity, a read-only seeded demo with local recorded walkthrough is an acceptable temporary fallback, but must be labeled as reduced demo mode and cannot count DEMO-02/09 as fully satisfied.

### 11.4 Cost and operational strategy

| Cost item | Target |
|---|---:|
| Next.js frontend hosting | BDT 0 |
| NestJS backend hosting | BDT 0 |
| PostgreSQL database | BDT 0 |
| Optional storage | BDT 0 |
| Git/GitHub/npm and open-source tooling | BDT 0 |
| CI usage | BDT 0 within free allowance or local execution |
| HTTPS and provider subdomain | BDT 0 |
| Total incremental service cost | BDT 0 target |

Do not buy a domain, turn on auto-upgrades or require a paid account. If a free provider needs payment details or has an unacceptable usage policy, reassess before signup. Local electricity/internet/computer are existing resources, not accounted for as hosted project cost. Watch quotas and periodically export sanitized evidence. No Redis, BullMQ or WebSocket requirement for MVP; TanStack Query invalidation and polling provide sufficient freshness.

## 12. QA strategy and acceptance requirements

### 12.1 QA objectives and boundary

Test QualityGate independently from its own metrics. During development maintain an external requirement/test case source and independent Playwright/Jest reports; after stability, import or link real test evidence into QualityGate. Preserve originals in Git/test artifacts. Separate manual black-box tests from additional developer-side API/database/integration checks.

| Type | Objective / tools |
|---|---|
| Manual functional, positive/negative | End-user workflows, forms, roles, usability; spreadsheet or QualityGate after stable |
| Boundary/equivalence | Thresholds, IDs, sizes, date ranges, password and import limits |
| Decision table/state transition | Gate logic, release and defect lifecycles |
| Role/tenant tests | Every scope and role capability, revoked membership, multi-role conflicts |
| Unit tests | Jest; exact metrics, state machine, rule groups, fingerprint and invalidation |
| Component tests | React Testing Library; forms, disabled controls, error states |
| API/integration tests | Supertest, Postman/Newman; DTOs, HTTP codes, permission, idempotency |
| Database integration | Dedicated PostgreSQL / optional Testcontainers; constraints, rollback, isolation |
| E2E automation | Playwright; critical journey, fixtures and role-specific sessions |
| Concurrent/recovery | Race operations, network retry, stale updates, commit invariants |
| Compatibility/accessibility | Playwright browsers and mobile widths, axe-core and manual keyboard |
| Performance | k6 locally with scoped data, record percentiles and errors |
| Security | Local authorized checks, OWASP ZAP when appropriate, npm audit review |
| Regression | Risk-based suite plus mandatory protected gate/authorization cases |
| Reporting | Independent expected counts and snapshots; compare UI/CSV/API outputs |

### 12.2 Example test case structure

Use the owner's preferred manual report columns:

| TC ID | Module | Test Scenario | Preconditions | Test Steps | Test Data | Expected Result | Actual Result | Priority | Type | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| TC-QG-001 | Quality Gates | Pass rate exactly at threshold | Baseline configured, 100 eligible slots | Record 95 passes and 5 failures; evaluate | 95% required | Rate gate PASS; other gates separately evaluated | Not executed | P0 | Boundary | Not Run |
| TC-QG-002 | Quality Gates | Critical defect blocks eligible release | Other blocking gates pass | Report relevant Critical defect; evaluate | Critical=1 | Protected gate FAIL; authorization unavailable | Not executed | P0 | Negative | Not Run |
| TC-QG-003 | Approval | Candidate changes after authorization | RC1 authorized but not deployed | Register RC2; change baseline; reopen release | RC1 → RC2 | RC1 decision invalidated; RC2 requires fresh evidence/sign-off | Not executed | P0 | State transition | Not Run |

These are designed examples, not completed results. Case IDs must be mapped to requirement IDs in RTM. Actual result and execution status belong to attempt history in the app.

### 12.3 High-risk acceptance scenarios

Every row requires independently reproducible evidence, not simply testing whether a button is visible. The trace references identify related functional and business requirements.

| AT ID | Trace | Scenario / test design | Expected result | Priority |
|---|---|---|---|---|
| AT-01 | FR-01-02/04/07 | Login, logout, refresh reuse and suspended account | Valid session only; revoked credentials rejected | P0 |
| AT-02 | FR-02-05, BR-01 | Tenant A substitutes tenant B IDs in all visible routes and direct API | No unauthorized data read/write, search or download | P0 |
| AT-03 | FR-02-06 | Concurrent last-admin removals | At least one active OA remains | P1 |
| AT-04 | FR-03-04/06 | Archive project with active release or open cycle | Block archive until resolved; history preserved | P1 |
| AT-05 | FR-04-03/05 | Approve revised requirement after prior execution | New revision, stale links/authorization, historical evidence intact | P0 |
| AT-06 | FR-06-03/04 | Author tries to approve own case; then another QL reviews | Self-review denied; independent review accepted | P0 |
| AT-07 | FR-06-04, FR-07-02 | Case edited after active cycle freeze | Old steps/results unchanged, new revision requires review | P0 |
| AT-08 | FR-07-03/05 | Fail then pass on retest | Two attempts; latest accepted outcome counted once | P0 |
| AT-09 | FR-07-06, BR-21/22 | Concurrent updates from two testers using same revision | Exactly one accepted current update or conflict; no duplicate slot | P0 |
| AT-10 | FR-07-04, BR-14/16 | Mandatory skipped and optional approved/unapproved skipped | Mandatory gate fails; only approved optional excluded | P0 |
| AT-11 | FR-07-09 | Zero tests, all optional approved skips | N/A pass rate, protected gate blocked | P0 |
| AT-12 | FR-08-03/05 | New defect marked Closed by DEV; fixed but not verified | Invalid transition denied; Fixed remains unresolved | P0 |
| AT-13 | FR-08-06/07 | Retest fails after fix, critical reopened | History and readiness reflect reopened critical | P0 |
| AT-14 | FR-08-04, BR-18 | Critical duplicate linked to lower-severity canonical defect | No reduction of critical exposure without escalation/review | P0 |
| AT-15 | FR-09-02/05 | 4/5 designed, 3/5 executed, 2/5 verified | 80%, 60%, 40% separately displayed for constructed data | P1 |
| AT-16 | FR-10-03, FR-11-03 | Passing attempt belongs to RC1 or wrong environment | Not counted toward RC2 authorization | P0 |
| AT-17 | FR-12-08, BR-16 | Raw rate 94.99%, 95%, 95.01% | Fail, Pass, Pass respectively; no rounding bypass | P0 |
| AT-18 | FR-12-02/07 | All optional gates pass, one protected failure | Blocked; protected policy not configurable away | P0 |
| AT-19 | FR-12-03/04 | Required regression category has zero slots | UNKNOWN and Blocked with reason | P0 |
| AT-20 | FR-12-01/09 | Invalid metric, empty group and nested AND/OR boundary (E) | Validation rejects malformed configuration; proper truth table | P1 |
| AT-21 | FR-13-03, BR-06 | Same person holds DEV/QL/RM roles | Candidate author and QL/RM same-person approvals denied | P0 |
| AT-22 | FR-13-04/05 | QL approval races with new critical defect | Final committed state has no valid approval against changed evidence | P0 |
| AT-23 | FR-13-04 | New active policy after sign-off | Invalidated decision, re-evaluation with new baseline required | P0 |
| AT-24 | FR-13-05/06 | Deployment confirmation races with candidate/defect update | Only valid ordering accepted; no stale authorization | P0 |
| AT-25 | FR-11-08, BR-10 | Defect appears after real/simulated release | Linked post-release issue; historical deployment remains | P1 |
| AT-26 | FR-14-01/03 | Change requirement with linked cases and unrelated modules | Explicit reasons and correct regression suggestion scope | P1 |
| AT-27 | FR-15-04 (E) | Identical CI report replay then conflicting content | Dedup first replay; 409 differing payload; no inflated results | P0 |
| AT-28 | FR-15-03/05 (E) | Unknown external test and wrong build | Unmapped/quarantined; not gate evidence | P0 |
| AT-29 | FR-16-03 | CSV formula-leading value and unauthorized project scope | Safe text export; no foreign rows | P1 |
| AT-30 | FR-16-07/08 (E), DEMO-07 | Publish reviewed real QA summary then edit demo | Public aggregate unchanged; no internal/user data | P0 |
| AT-31 | FR-17-01/02 | Role reassigned and event retried | One notification per intended authorized recipient; accurate unread count | P1 |
| AT-32 | FR-18-02/03 | Protected update fails or audit write fails; try edit audit | Rollback atomic; audit immutable | P0 |
| AT-33 | DEMO-02/05 | Two recruiters edit same fictional case in separate sessions | Isolated data; reset/expiry affects only owner's demo session | P0 |
| AT-34 | NFR-02/03 | Expired token, CSRF missing/wrong Origin | Protected request rejected, no state change | P0 |
| AT-35 | NFR-06/08 | Local volume of 1,000 cases / 5,000 attempts | Bounded paginated response; p95 measured and reported | P1 |
| AT-36 | NFR-09/10 | Keyboard-only, small viewport, cross-browser critical journey | Main flows operable with accessible labels and status | P1 |
| AT-37 | DEMO-08, NFR-07 | Backend asleep or temporarily unavailable | Clear wait/retry/fallback, no fake success or unhandled screen | P1 |
| AT-38 | FR-04-02/05, FR-12-05 | Requirement revision approval and evidence change around same time | Current release marked stale, earlier approval not reused | P0 |
| AT-39 | FR-06-09 (E) | Spreadsheet duplicate IDs/invalid rows | Preview errors; no invalid writes; valid confirmed rows only | P1 |
| AT-40 | FR-15-01 (E), NFR-08 | Oversized or malformed XML/JSON import | Safe rejection without processing external entities | P1 |
| AT-41 | FR-13-07, NFR-22 | Blocked release UI and CSV metric comparison | Identical scope/denominators; clear failed reason | P1 |
| AT-42 | FR-10-05 | Retire required candidate environment after authorization | Authorization invalidated; deployment confirmation fails | P0 |
| AT-43 | FR-01-08, DEMO-03 | Public demo tries org admin grants, invite/public publish | All privileged operations denied | P0 |
| AT-44 | FR-18-05, NFR-14/16 | Audit/log/export includes sensitive request fields | No password/token/secret leakage | P0 |
| AT-45 | FR-13-05, BR-25 | Retry identical deployment confirmation after response lost | One deployment record and stable returned outcome | P0 |

### 12.4 Test planning scope by module

Tentative manual scenario planning estimates for the complete roadmap, not a required count or executed results. Risk-based coverage is more important than reaching a number.

| Module | Planned scenarios | Key focus |
|---|---:|---|
| Authentication | 40 | Login, token, recovery, permissions |
| Organizations | 45 | Isolation, role grants, suspended members |
| Projects | 25 | Lifecycle and archive |
| Requirements | 35 | Review, revisions, impact |
| Test plans | 25 | Scope, dates, activation |
| Case repository | 50 | Review/versioning/import |
| Execution | 50 | Attempt history, skip, concurrency |
| Defects | 45 | State, review, severity, duplicate |
| RTM | 25 | Correct coverage and stale indicators |
| Build/environment | 25 | Candidate binding, availability |
| Release | 40 | Baseline and transition |
| Quality gates | 60 | Decision tables, boundaries, missing evidence |
| Approvals | 35 | Separation, invalidation, races |
| Regression | 25 | Impact and links |
| Automation | 35 | Import, mapping/idempotency |
| Reports | 30 | Aggregates, exports, public privacy |
| Notifications | 20 | Routing and deduplication |
| Audit | 20 | Atomicity and historical integrity |
| **Total** | **630** | Planning estimate only |

Automation planning target for complete scope: 150–250 focused scenarios plus developer tests, not an artificial minimum. For MVP, begin with P0 acceptance pathways and expand from defects/risk, not only UI happy paths.

### 12.5 Test entry/exit criteria

**Entry:** Baseline reviewed, FR/BR IDs available, testable build registered, QA environment and synthetic seed prepared, known limitations recorded, test accounts/roles verified and required fixtures established.

**MVP exit:**
1. Every scheduled M functional requirement linked to at least one accepted acceptance test; all P0 scenarios executed and passed, no unresolved Critical defects.
2. 100% of planned required slots accounted for; >=95% pass rate, 100% mandatory tests passed, <=2 open P0/P1 issues only if not Critical and owner records risk review.
3. Negative tenant isolation and separation-of-duty tests pass.
4. Gate calculation unit tests and concurrency/invalidation integration tests pass.
5. Independent QA reviewer role and separate release authorizer role simulated with different seeded actors; owner truthfully described as a solo developer/tester, not an actual multi-person team.
6. Application builds using npm ci in local/CI; free-host demo sign-in, cold start handling and core journey verified if provider available.
7. Test summary report, actual defects, unresolved limitation list, source code and reproducible instructions available.
8. Public metrics are real or explicitly labeled demo/sample; no private data disclosed.

No requirement may be silently marked passed if not tested. Blocked/skipped cases must state why, and required execution remains subject to protected rules. Extended items use same exit criteria for their scheduled release.

### 12.6 QA evidence deliverables

- Requirement clarification log, risk assessment, test strategy and test plan.
- Manual case workbook or equivalent with module, priority, type, preconditions, steps/data, expected/actual and status.
- RTM with FR/BR-to-case mapping and release/build references.
- Defect reports with reproducible steps, severity/priority, evidence, affected environment/build, fix/retest history.
- Test execution summary, regression suite, Playwright HTML/JUnit reports, unit/integration reports, Postman/Newman collection, performance/security/accessibility reports with limitations.
- Release evidence package with exact version, gates, unresolved risks and approvals; public sanitized portfolio case study with source, live link, actual execution counts and report links.
- Store test source and independent report snapshots in repository or explicitly retained artifacts. Never log credentials or private evidence.

## 13. Implementation roadmap and definition of done

Build in vertical slices rather than all modules at once. Timelines are suggestions for a solo developer, not commitments.

| Increment | Deliverables | Exit checkpoint |
|---|---|---|
| v0.1 Foundation | npm frontend/backend, Prisma migrations, accounts/sessions, org membership, project/roles, audit foundation | Tenant isolation tests pass |
| v0.2 Test design | Requirements/review, plan, suite/case versioning, trace links | Historical versions and RTM correct |
| v0.3 Execution | Build/environment, cycles/slots, immutable attempts, defects, notifications | End-to-end fail → fix → retest works |
| v0.4 Release readiness | Release baseline, protected/configurable policies, calculations, sign-off, authorization/invalidation | All core gate and race acceptance tests pass |
| v0.5 MVP showcase | Basic reports, regression suggestions, UX/accessibility, demo isolation, deploy/README, independent QA evidence | MVP exit criteria and zero-cost validation |
| v0.6+ Extended | Spreadsheet exchange, automation import, advanced groups, reporting/public API, risk/UX features | Extended feature-specific tests and no cost increase |
| v1.0 Complete roadmap | Scheduled E features completed or explicitly deferred in approved version scope | Actual final release evidence and portfolio case study |

An indicative 12–16 week roadmap can be used with smaller milestones; extended scope may take considerably longer based on available time. Prefer completing v0.5 well before adding optional complexity.

### Definition of done for each requirement

- Requirement and acceptance criteria reviewed; implementation preserves scope/permissions and error states.
- Relevant database migration, business logic, frontend integration, API contract and documentation updated.
- Positive/negative/boundary/role/state/concurrency tests added as applicable; independent tests executed.
- No sensitive data or credentials committed; lint/typecheck/build succeed.
- Known defect, limitation or explicitly deferred requirement documented, not hidden.
- Change reviewed against release policy and test evidence captured.
- Update traceability and version notes before moving to next increment.

### Developer handoff

Use this SRS as the governing reference in docs/SRS.md. Begin with v0.1; do not attempt all modules in one unreviewed change. Generate architecture decisions, Prisma schema, migration/seed strategy, API contract and backlog from the numbered requirements. Use independent npm packages, no pnpm/Turborepo or paid provider. Clarify the unresolved items below, record decisions, and preserve requirement IDs in acceptance tests. No invented implementation/test results. Do not create real cloud resources without owner approval.

## 14. Assumptions and decisions requiring owner review

The following proposed decisions resolve ambiguity sufficiently to start implementation; they are not externally confirmed business requirements. Changing them requires revision of affected cases and SRS.

| ID | Proposed default / unresolved decision | Consequence and question |
|---|---|---|
| DEC-01 | Invite-only standard workspace access; no unrestricted public registration | Confirm whether personal self-registration is needed beyond demo. |
| DEC-02 | Distinct actors for QA sign-off and release authorization; separate seeded demo identities | Confirm whether an individual owner may ever bypass this in private workspace. Recommended: no bypass, even solo; use separate role identities for demonstrations, disclose simulation. |
| DEC-03 | Protected project-wide unresolved Critical rule | Confirm whether future stricter release-only defect relevance is acceptable; current default conservative. |
| DEC-04 | 95% pass, 100% completion/design coverage, <=2 open high-priority defaults | Thresholds are fictional product defaults; owner can configure nonprotected policy. |
| DEC-05 | Completion includes Blocked as accounted, not passed; pass denominator includes Not Run/Blocked and excludes only approved optional skips | Confirm business metric semantics before implementing analytics. |
| DEC-06 | No mandatory gate waivers; advisory risk acknowledgements only | Confirm whether future waivable nonprotected blocking gates are desirable. They would need explicit policy and audit requirements. |
| DEC-07 | Exact release baseline, no automatic carry-forward of results | Confirm whether retest effort is acceptable; initial release safety takes priority. |
| DEC-08 | Build deployment and release confirmation are manually recorded, not actual deploy actions | Optional later CI webhooks require secure validation and free resources. |
| DEC-09 | Same-origin proxy/cookie auth; invite/recovery links can be owner-issued; in-app notifications | Confirm email verification/TOTP timing; no paid mail service. |
| DEC-10 | Free Vercel/Render/Neon, optional Supabase storage; hosting plans verified before deploying | If free tiers change, pause or select free alternative; never enable paid plans. |
| DEC-11 | Attachment storage optional; no persistent local host disk dependency | Confirm whether screenshots are required in MVP or evidence notes/links are sufficient. |
| DEC-12 | Demo expires after 2h with capped isolated sessions | Validate quota and tune after testing. Read-only fallback clearly labeled if needed. |
| DEC-13 | Archive rather than delete evidence; retain actual history until explicit owner retention decision | Confirm retention and export/privacy policy before use by any real organization. |
| DEC-14 | Public reports opt-in and owner sanitized | Confirm public fields/date format and portfolio integration URL after implementation. |
| DEC-15 | No paid features/no real customer data; MVP before extended | Confirm implementation order, available time and exact version labels. |
| DEC-16 | Controlled policy publication by QL; no separate policy approval committee | Consider independent policy review only if needed; audit every publication. |
| DEC-17 | Default project timezone Asia/Dhaka, UTC server storage | Confirm timezone and date format; add user preference if required. |
| DEC-18 | Role names, severity scale, priority scale and IDs as documented | Confirm terminology before schema/enum migrations. |

### Known project risks

| Risk | Mitigation |
|---|---|
| Scope exceeds solo development capacity | Complete MVP vertical slices, prioritize gate engine and portfolio evidence. |
| Free provider cold start or pause | Clear UX, static fallback, local walkthrough and actual documented limitations. |
| System self-reporting hides its own defect | Independent automation artifacts and expected metric comparisons; don't use QualityGate as sole source of truth. |
| Approvals vulnerable to concurrent updates | Transaction/revision invariants and explicit race tests from early increments. |
| Data leakage through public demo or exports | Isolated synthetic tenants, explicit publish allowlist, role checks and negative tests. |
| Provider quota exhaustion | Bounded demo, import/exports, local heavy tests, disable optional features rather than pay. |
| Version incompatibility | Pin supported Node/Prisma/Nest/Next versions after testing, commit locks and document migration. |

## 15. Glossary

| Term | Meaning |
|---|---|
| Baseline | Immutable release candidate scope and policy binding, not a mutable dashboard filter |
| Build | Identified software artifact/version submitted by a developer |
| Candidate | Exact active build deployment selected for release testing |
| Canonical slot | One planned versioned test instance counted once in release metrics |
| Attempt | Immutable execution result for a slot, with history and acceptance metadata |
| Quality gate | A typed evidence rule that yields PASS, FAIL or UNKNOWN |
| Protected gate | Non-bypassable baseline requirement for authorization |
| Advisory gate | Visible risk condition not itself blocking |
| Sign-off | Independent QA verification of current evidence |
| Authorization | Independent RM permission to proceed with deployment, not deployment itself |
| Stale | Evidence or decision no longer matches authoritative current baseline/revision |
| RTM | Requirements Traceability Matrix |
| RBAC | Role-based access control |
| Tenant | Isolated organization and its data |
| Idempotency | Repeated identical request has a single logical effect |
| MVP | Minimum showcase-ready scope marked M |
| E | Extended roadmap scope, not required for MVP until scheduled |
| P0 | Highest test/defect priority; P1 high, P2 medium, P3 lower |
| Post-release defect | Issue discovered after confirmed release; never rewrites old approval |

---

**End of SRS — QG-SRS-001, version 1.0.**

This document is a proposed, testable requirements baseline. It contains no claim that QualityGate has already been built, deployed, tested, or approved. All example values, counts, thresholds, and targets are fictional or planned unless later replaced with independently verified project evidence.
