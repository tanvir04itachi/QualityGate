# QualityGate — UI/UX Design & Wireframe Handoff

**Version:** 1.0 · 26 December 2026  
**Baseline:** QG-SRS-001 v1.0 · QualityGate — Release Readiness & Quality Management System  
**Purpose:** Full-stack and SQA portfolio project; BDT 0 hosting target  
**Companion:** The standalone HTML interactive prototype contains all 18 module entry screens and an Overview screen. It runs locally in a normal web browser with no npm install or server. Use the **Wireframe** / **Polished UI** control in its top bar to switch fidelity. In wireframe mode, the common Empty, Loading, Error and Permission denied state previews are available.

## 1. Design intent

QualityGate is an evidence-first enterprise workspace, not a generic project tracker. Users must always know:

1. Which organization, project, candidate build and environment they are viewing.
2. What evidence is current and immutable, what is stale or missing, and why a release is blocked.
3. What action they are permitted to perform, and who owns the next decision.
4. What will change, what will be invalidated, and what history will be retained.

Primary emphasis: clear status labels, traceable references, progressive disclosure, excellent data tables and predictable keyboard navigation. Avoid fake commercial metrics, decorative cards, unnecessary heading repetition and confusing release-ready percentages. The original visual direction is a restrained deep-slate workspace with teal accents, white panels, readable data density and state colors.

The prototype is a **design and local workflow simulation**, not a working implementation of the SRS. It intentionally has a reduced fictional inventory, no real authentication or tenant security, no database or network integrations, and no real deployment, email, or public publication. It is not evidence of actual QA execution or security acceptance. The detailed screen inventory below includes planned screens and extended features that are not all fully simulated in HTML.

## 2. Design system

| Token | Value | Use |
|---|---|---|
| App canvas | #F5F7FA | Workspace background |
| Surface | #FFFFFF | Cards, drawers, tables, forms |
| Navigation | #162936 | Persistent sidebar |
| Text primary | #172336 | Headings and body |
| Text secondary | #617187 | Descriptions and metadata |
| Border | #E1E7EE | Dividers, input/table/card boundaries |
| Primary | #087E8B | Main action, active control, focus context |
| Primary hover | #08626D | Hover action |
| Primary tint | #E1F4F5 | Selected row or active context |
| Positive | #12724C / #E4F6EB | Passed, Approved, Verified |
| Negative | #B62B42 / #FFEDF0 | Failed, Critical, Blocked, Invalidated |
| Warning | #956000 / #FFF4D9 | Needs Review, Deferred, Pending, Unknown |
| Informational | #315BD6 / #EEF2FF | Draft, In Review, Testing |
| Neutral | #64748B / #EEF3F7 | Not Run, Archived, Historical |
| Font | Inter with system sans-serif fallback | UI text; no required paid font |
| Heading 1 | 26px / 1.24 / 750 | Page heading; mobile 23px |
| Section heading | 15–17px / 1.4 / 700 | Section/card heading |
| Body | 13–14px | Forms, descriptions |
| Table | 12–13px | Dense but readable records |
| Small metadata | 11–12px | IDs, dates, captions |
| Metric | 29px / 1.1 / 750 | Evidence counts and rates |
| Spacing | 4px base scale: 4, 8, 12, 16, 20, 24, 32 | Component and page spacing |
| Radius | 7–11px | Inputs/buttons/panels; circular avatar |
| Elevation | Subtle 1px / 3px shadow | Grouped surfaces; drawers elevation only |

Use Lucide React icons in the actual frontend; the offline prototype uses text symbols to avoid dependencies. Ensure each icon-only action has an accessible name. Status styles must include text, not color alone. Verify contrast (WCAG AA target) on the implemented application; the design tokens are starting values, not certification.

### 2.1 Component library for Next.js / shadcn/ui

| Component | Variants / behavior |
|---|---|
| AppShell | Sidebar, topbar, workspace switcher, project breadcrumb, responsive content |
| PageHeader | Title, context subtitle, right-aligned primary/secondary actions |
| StatusBadge | Success, danger, warning, neutral, info; label always visible |
| EntityLink | Human key and title; opens scoped route or detail panel |
| DataTable | Search, filter, sorting, server pagination, row actions, empty/error states |
| MetricCard | Label, value, numerator/denominator, scope, optional drilldown |
| DetailSheet | Right drawer for quick detail; standalone detail route for deep link |
| VersionTimeline | Immutable revision or attempt history; actor, status/date, compare entry |
| Stepper | Release phases with current and completed status; no implied automatic transition |
| GateTable | Rule identifier, actual, comparator/threshold, severity, outcome, reason |
| ExecutionRunner | Case navigator, step content, expected/actual, outcome, evidence, attempt history |
| FormField | Accessible label, helper, error state, required indication; inline validation |
| ConfirmDialog | Entity and exact operation, consequence, explicit confirm, cancel |
| PermissionState | Explain absent capability; navigate back or change role only in demo |
| EmptyState | Clear scope, relevant action or filter reset; no fabricated values |
| LoadingSkeleton | Preserve layout, status text, skeleton rows |
| ErrorState | Retry and stable error message; request ID where useful |
| Toast | Short success/failure feedback, accessible live region |
| CommentThread | Actor/timestamp, safe text, edit marker and revisions |
| AttachmentList | File metadata, permission-checked download, upload progress/error |
| ExportDialog | Current scope, record limit, format; success/failure and download |
| RolePreview | Prototype-only switcher; never a production permission control |
| WireframeMode | Prototype-only neutral/dashed layout; same navigation/actions |

### 2.2 Responsive layout

- Desktop ≥ 1151px: 248px persistent navigation + content; top-level 4-up metric grid; detail/overview two-column layout; right-side detail sheet up to 580px.
- Medium 781–1150px: compact 220px sidebar; 2-up metrics; major dashboard cards stack; wide tables have localized horizontal scrolling.
- Small ≤ 780px: collapsible mobile sidebar, topbar compact, cards one/two columns, execution case list above runner, full-width drawer, tables horizontally scroll inside their region. Primary actions must remain accessible without clipping.
- Validate at 1440×900, 1024×768, 768×1024 and 360×800 actual browser viewports. Focus indicators and meaningful status labels are mandatory; respect reduced motion. Keyboard order follows reading order.

## 3. App shell and information architecture

```text
┌──────────────────┬────────────────────────────────────────────────────────┐
│ QualityGate      │ Workspace › Project › Current module    role   inbox  │
│ Workspace switch │────────────────────────────────────────────────────────│
│ WORKSPACE        │ Page title / purpose              [Secondary] [New]  │
│ Overview         │                                                        │
│ Organizations    │ Context / summary metrics                               │
│ Projects         │                                                        │
│ TEST DESIGN      │ Tabs (where applicable)                                │
│ Requirements     │ Search   Status   Filters                               │
│ Test plans       │                                                        │
│ Test cases       │ Main table / content / case runner                     │
│ Test execution   │                                                        │
│ Defects          │                               Detail drawer on action │
│ Traceability     │                                                        │
│ Regression       │ Counts / pagination / next step                         │
│ RELEASE          │                                                        │
│ Builds & envs    │                                                        │
│ Releases         │                                                        │
│ Quality gates    │                                                        │
│ Approvals        │                                                        │
│ Automation       │                                                        │
│ INSIGHTS/SETTINGS│                                                        │
│ Reports          │                                                        │
│ Notifications    │                                                        │
│ Audit / Account  │                                                        │
└──────────────────┴────────────────────────────────────────────────────────┘
```

Public demo users choose an eligible role and enter its starting workflow in the fictional project. Private users sign in to their authorized workspace. Section 8 maps each role to its first screen. Application routes should support direct links and browser Back.

### 3.1 Scope conventions

Persistent breadcrumb: Organization / Project / Module. Release-sensitive screens add release version, candidate build, environment, baseline revision, readiness revision and policy version where relevant. The actual frontend must clear cached project data on switch and ask confirmation for unsaved changes. IDs shown are scoped human-readable IDs; URL and backend use opaque internal IDs. Unauthorized data is never merely hidden by CSS.

## 4. Overview (Design review starting screen)

**Route:** /projects/{id}/overview  
**Actors:** Project members with summary access; stakeholder and auditor read-only.

Top: execution completion, pass rate, open relevant Critical defects, requirement design coverage. Main left: release candidate, readiness label, count of satisfied blocking gates and failure reason; right: test distribution with denominators. Below: blocker list with links to gate/defect, recent activity. A yellow/red critical blocker must not be concealed by a high aggregate score. Primary CTA: open release; secondary: execution or export. Empty project shows setup actions or no evidence; N/A when denominator empty. Prototype dashboard is populated with ten fictional slots and one Critical defect.

## 5. Complete module-level wireframe and screen inventory

Each entry lists primary views, planned subviews, interaction and acceptance states. **Prototype** indicates representative screen and local interactions present. **Implementation** indicates full SRS behavior to build in Next.js/NestJS, including views that are design specifications rather than fully interactive prototype features.

### 01 — Authentication & Account Management · FR-01

**Routes:** /, /login, /invite, /recover, /reset, /me/settings, /me/sessions  
**Actors:** Visitor, authenticated user, OA, PA (administration only).

| Screen | Wireframe layout / controls |
|---|---|
| AUTH-01 Demo landing | Two columns: purpose and scenario on left; QA, Developer, QA Lead, Release Manager, PM and Design review role cards on right. Label fictional data. |
| AUTH-02 Login | Brand, email, password visibility, sign-in, forgot password; generic invalid-credential error, loading, suspended state. |
| AUTH-03 Invite acceptance | Token state summary, intended email, display name, password/confirmation, accept; invalid/expired/used link alternate screen. |
| AUTH-04 Recovery/reset | Email request with generic response; new password and confirmation after token validation; expired token recovery CTA. |
| AUTH-05 Profile/security | Name, timezone/preferences, password change, optional TOTP setup/recovery (E). |
| AUTH-06 Sessions | Device/time list (safe metadata), revoke/logout confirmation; last session expired redirect. |

**Prototype:** role selection, fictional login, recovery confirmation, profile/session preview. No real credential checks beyond sample sign-in; no email or token generation.  
**Implementation:** password validation, single-use invitation/reset, rotation, suspension, no secrets in UI/URL/logs. Do not expose role switching outside the isolated demo.

### 02 — Organization & Workspace Management · FR-02

**Routes:** /workspace, /organizations/{id}/settings, /members, /invitations, /roles  
**Actors:** OA; scoped auditor reads; PA owner-only platform operations.

| Screen | Wireframe layout / controls |
|---|---|
| ORG-01 Workspace directory | Search, workspace cards/table, active status, member count; open organization. |
| ORG-02 Settings | General name/slug/status, organization ID, edit/suspend confirmation. |
| ORG-03 Members | Search/filter by role/status, member detail, grant/revoke project assignment. |
| ORG-04 Invitations | Pending/accepted/revoked/expired list; create single-use link, copy/revoke; expiry date visible. |
| ORG-05 Permissions | Capability × role table, role assignment drawer; custom role template builder (E). |

Member change shows impact on scoped projects; last-active-admin restriction, no cross-tenant suggestions.  
**Prototype:** directory, members, invite form preview, permission matrix, local role/status edit.  
**Implementation:** project-scoped role grants, last-admin guard, invitation expiration, tenant isolation. Avoid showing hidden foreign resource metadata when denying access.

### 03 — Project Management · FR-03

**Routes:** /organizations/{id}/projects, /projects/{id}/settings, /modules  
**Actors:** OA create/assign; PM manage assigned project; other members read according to role.

| Screen | Wireframe layout / controls |
|---|---|
| PRJ-01 Directory | Search, status/platform filters, project cards with key, description, module count and status. |
| PRJ-02 Create/Edit | Project key/name/description/platform, modules; validation and archive warning. |
| PRJ-03 Project details | Overview, team, modules, settings tabs, lifecycle. |
| PRJ-04 Module/milestone views | Module name, active/archive flag, dependency/milestones (E). |
| PRJ-05 Archive confirmation | Active cycles/releases warning, reason, explicit archive, historical read-only view. |

**Prototype:** Storefront active and POS draft, create project metadata, directory/detail, archive/restore draft, draft empty state.  
**Implementation:** trigger real scoped data navigation; do not share inventory between projects; immutable human project key, referenced history preserved.

### 04 — Requirements Management · FR-04

**Route:** /projects/{id}/requirements · /{requirementId}/revisions/{version}  
**Actors:** PM drafts; PM/QL independent review; QA links cases; others scoped read.

| Screen | Wireframe layout / controls |
|---|---|
| REQ-01 Repository | Metrics total/approved/needs-review; table ID, title, module, priority, revision, status, linked cases. |
| REQ-02 Editor | Title, module, type, priority, description, acceptance criteria, owner, dependencies/attachments (E); Save draft. |
| REQ-03 Detail | Current revision, status, acceptance criteria, linked cases, comment panel, revision timeline. |
| REQ-04 Review | Compare prior/new revision, approve/reject with reason, author separation; link impacts. |
| REQ-05 Archive / impact | Linked evidence list, pending release invalidation warning, explicit archive; read-only history. |

**Prototype:** repository, new draft/revision, review and approval, linked cases, status/history preview.  
**Implementation:** immutable snapshots, link exact approved revisions, reject invalid transitions and author self-approval. Needs Review is an explicit visual flag on linked cases and RTM, with warning in release readiness.

### 05 — Test Plan Management · FR-05

**Routes:** /projects/{id}/test-plans, /{planId}, /{planId}/revisions  
**Actors:** PM/QL create; independent QL approve; others read.

| Screen | Wireframe layout / controls |
|---|---|
| PLAN-01 List | Plan ID/name, owner, environment, dates, phase, test cycle progress. |
| PLAN-02 Editor | Objective, in/out scope, requirements/modules, entry/exit, type, assigned testers, start/end dates, environment. |
| PLAN-03 Detail | Summary, scope, linked cycles, milestones and status. |
| PLAN-04 Review | Read-only scope and revision; approve/reject; creator cannot self-approve. |
| PLAN-05 Risk register (E) | Likelihood × impact, mitigation, owner and status. |

**Prototype:** list, create with date validation, detail, submit/approve/activate actions.  
**Implementation:** prevent plan completion with active cycles; preserve frozen plan revisions and scope when activating cycle.

### 06 — Test Case Repository · FR-06

**Routes:** /projects/{id}/test-cases, /{caseId}/versions/{version}, /suites  
**Actors:** QA/AE/QL design; independent QL approves.

| Screen | Wireframe layout / controls |
|---|---|
| CASE-01 Repository | Left suite/module tree, case table ID/title, type, priority, version, review status, mandatory flag; search and filters. |
| CASE-02 Case editor | Scenario, module, requirement revision, category, priority/type, preconditions, ordered steps/data/expected result, tags and mandatory flag. |
| CASE-03 Case detail | Read-only selected version, requirement trace, steps, linked executions, revision timeline. |
| CASE-04 Review/compare | Draft vs previous approved content; approve/reject, reviewer and rationale. |
| CASE-05 Clone/archive | New generated ID on clone, unlink/retain history warning; verify folder move hierarchy. |
| CASE-06 Import/export (E) | Upload CSV/XLSX, map columns, preview row errors/duplicates, confirm valid batch, downloadable error file. |
| CASE-07 Shared steps and parameters (E) | Shared-step version, dataset key, custom field definitions and automation identifier. |

**Prototype:** folder filter, case detail, create/version, submit/approve, simple CSV draft importer.  
**Implementation:** approved versions immutable, steps reorderable, exact approved links and canonical parameter identity. Actual result/status belong to attempts, not case definition.

### 07 — Test Cycles & Test Execution · FR-07

**Routes:** /projects/{id}/test-cycles, /{cycleId}, /{cycleId}/execute/{slotId}, /attempts  
**Actors:** QL creates/assigns/reopens; assigned QA/AE records results; QL accepts skip/correction.

```text
┌─────────────────────────────────────────────────────────────────────┐
│ Regression & release validation · RC2 · Staging · Baseline 2        │
│ Complete   Pass rate   Critical defects   Requirement coverage       │
├─────────────────┬───────────────────────────────────────────────────┤
│ Canonical slots │ TC-005 / v1    Mandatory    [Current status]      │
│ Search / filter │ Preconditions                                      │
│ TC-001  Passed  │ Ordered actions and expected result                │
│ TC-002  Passed  │ Test data                                          │
│ TC-005  Failed  │ Actual result [_________________________]          │
│ ...             │ Evidence note [_________________________]          │
│                 │ Outcome [Passed / Failed / Blocked / Skipped]      │
│                 │ [Save attempt] [Report defect] [History]          │
└─────────────────┴───────────────────────────────────────────────────┘
```

| Screen | Wireframe layout / controls |
|---|---|
| RUN-01 Cycle overview | Plan, build/env, category, assigned tester, distribution and completion; list of frozen slots. |
| RUN-02 Create cycle | Plan revision, environment/build, scope selection, canonical dataset/category, mandatory snapshot, assign testers, Start. |
| RUN-03 Runner | Left slots; right selected exact case version/steps/data, actual result, outcome, evidence; record attempt. |
| RUN-04 Attempt history | Attempt number, case version, build, baseline, tester, time, outcome, actual/evidence, linked defect. |
| RUN-05 Skip/correction/reopen | Reason, QL decision, superseded attempt; mandatory skip never passes. |
| RUN-06 Bulk operations/comparison (E) | Assign/execute batch with explicit confirmation, per-row validation and comparison. |

**Prototype:** cycle overview/runner/history, save attempts, QL optional skip approval, sample batch pass shortcut, close/reopen cycle. Batch pass is explicitly fictional, not a genuine QA result.  
**Implementation:** new baseline cannot reuse old attempts; protected actions need revision check, atomic history/audit and current evidence. Close only when allowed; actual result and reason required as applicable.

### 08 — Defect & Bug Management · FR-08

**Routes:** /projects/{id}/defects, /{defectId}, /board  
**Actors:** QA/AE/DEV/PM/QL report; PM/QL triage; assigned DEV fixes; independent QA verifies.

| Screen | Wireframe layout / controls |
|---|---|
| BUG-01 List | Unresolved/Critical/ready for retest metrics; ID/title/severity/priority/status/assignee/build. |
| BUG-02 Board (E) | Reported/active fix/retest/resolved columns; each ticket shows severity and status; no invalid drag transition. |
| BUG-03 Report form | Title, module, severity/priority, steps, expected/actual, linked attempt/case, candidate/environment, evidence. |
| BUG-04 Detail | Status/assignment, repro/expected/actual, fixed-in version, retest and full history/comments. |
| BUG-05 Transition forms | Triage, fix summary, ready for retest, verify/reopen; rejection/duplicate/defer and Critical downgrade independent review. |
| BUG-06 RCA/aging (E) | Root cause, dates, reopen count, aging view, post-release linked issues. |

**Prototype:** list/board, report, assign/start/record fix/ready/verify/close/reopen. Verification requires current candidate fixed-in build and passed linked test.  
**Implementation:** enforce permitted transitions and critical disposition rules. Critical Fixed remains unresolved; don't use "fixed" to satisfy gate. Preserve execution links, canonical duplicate severity and audit history.

### 09 — Requirements Traceability Matrix · FR-09

**Route:** /projects/{id}/traceability?release=...  
**Actors:** authorized project readers.

| Screen | Wireframe layout / controls |
|---|---|
| RTM-01 Matrix | Coverage metrics design/execution/verification, candidate scope, exact requirement revision, linked case versions, attempt statuses, defects, trace result. |
| RTM-02 Drilldown | Requirement → case revision → exact execution → defect → release evaluation. |
| RTM-03 Coverage filters | Uncovered, Stale, Failed, Blocked, Untested, Incomplete, Passed; missing/stale warnings. |
| RTM-04 Export (E) | Scope and timestamp, include versioned references, CSV/XLSX. |

**Prototype:** calculated metrics/matrix, current links, outcome chips, clickable detail, CSV.  
**Implementation:** valid review links only; separate denominators, preserve historical snapshot, missing denominator N/A.

### 10 — Build & Environment Management · FR-10

**Routes:** /projects/{id}/builds, /{buildId}, /environments  
**Actors:** DEV registers; PM/RM settings; others scoped read.

| Screen | Wireframe layout / controls |
|---|---|
| BLD-01 Build inventory | Version/key, commit hash, branch, environment availability, submitter, current candidate indicator. |
| BLD-02 Register build | Unique build key, human version, commit/reference, branch, notes, environment availability. |
| BLD-03 Build detail | Identity, deployment records, linked fixed defects and scope, history. |
| ENV-01 Environment list | Name/type/optional validated HTTPS URL/status. |
| ENV-02 Editor/retire | Add/change active state, archive warning if candidate depends on environment. |
| BLD-04 CI metadata (E) | Integration metadata and received event status; authenticated event deduplication. |

**Prototype:** register fictional build, choose candidate shortcut, environment list/form/active state.  
**Implementation:** no server fetch for arbitrary links, available deployment binding, exact build immutability, environment retirement invalidates pending authorization.

### 11 — Release Management · FR-11

**Routes:** /projects/{id}/releases, /{releaseId}, /baselines, /history  
**Actors:** PM/RM coordinates scope/candidate; QL review; RM confirmation.

| Screen | Wireframe layout / controls |
|---|---|
| REL-01 Release list | Version/key, phase, candidate, target date, readiness (separate phase and status), filters. |
| REL-02 Create/revise baseline | Approved requirement revisions, selected available build/environment, canonical reviewed slots, policy version, freeze reason. |
| REL-03 Readiness workspace | Candidate header, blocker summary, release stepper, all gate results, current decisions. |
| REL-04 Baseline & scope | Exact immutable baseline version and revisions, compare candidate, history. |
| REL-05 Deployment confirm | Candidate, active evaluation and authorization, actual time and notes, recorded confirmation; explicit no deployment execution in MVP. |
| REL-06 Cancel/rollback/post-release | Reason, actual timestamp, links to post-release defects, history not erased. |
| REL-07 External callback/comparison (E) | Audit event and candidate comparison; never infer approval from webhook alone. |

**Prototype:** current and historical release, candidate selector, baseline reset with invalidation, readiness, decision history and simulated deployment confirmation. Single active fictional release; no external deploy.  
**Implementation:** signed/authorized candidate only, correct phase transitions and concurrency checks, cancelled/rolled-back history.

### 12 — Dynamic Quality Gate Engine · FR-12

**Routes:** /projects/{id}/quality-gates, /policies/{id}/versions, /evaluations, /simulator  
**Actors:** QL drafts/publishes, QL/RM evaluate, read-only stakeholders.

```text
┌───────────────────────────────────────────────────────────────────┐
│ Release v2.1.0 · RC1 · Staging · BLOCKED                         │
│ 7 / 10 blocking gates passed     [Inspect release] [Evaluate]    │
│ Critical defect 1; mandatory tests not passed; pass threshold    │
├───────────────────────────────────────────────────────────────────┤
│ Gate   Metric                       Actual Required Type Result  │
│ PG-04  Unresolved Critical             1      0   Protect FAIL   │
│ QG-01  Completion                      100%   100% Block PASS   │
│ QG-02  Pass rate                       90%    95%  Block FAIL   │
│ ...                                                              │
│ QA sign-off disabled until every required check has passed.      │
└───────────────────────────────────────────────────────────────────┘
```

| Screen | Wireframe layout / controls |
|---|---|
| GATE-01 Evaluation | Header baseline/build/policy/time; protected and configurable rule rows with actual and threshold/unit, result and reason. |
| GATE-02 Policy list/version | Active version, publication history, author, policy version compare. |
| GATE-03 Configure policy | Locked protected checks; metric/operator/threshold/type/scope, validate and publish confirmation. |
| GATE-04 Rule builder (E) | Nested AND/OR groups, metric type restrictions, depth/leaf limits, separate advisory group; no arbitrary code. |
| GATE-05 Simulator (E) | Hypothetical input controls + result with clear simulation label; no real approval. |
| GATE-06 Evaluation history | Immutable snapshot, fingerprint/revision, per-rule reason and historical status. |
| GATE-07 Advisory acknowledgment (E) | Reason, baseline, actors; cannot override protected or blocking gates. |

**Prototype:** current protected/default rules, threshold publication, six-input simulation, evaluation snapshots.  
**Implementation:** predefined metrics only, exact raw comparisons (round display only), Unknown blocks mandatory rules, no policy bypass. Gate evaluation and pending decision invalidation must be authoritative backend logic.

### 13 — QA Sign-off & Release Approval · FR-13

**Routes:** /projects/{id}/approvals, /releases/{id}/signoff, /authorization  
**Actors:** QL signs off, independent RM authorizes. Candidate submitter prohibited from both.

| Screen | Wireframe layout / controls |
|---|---|
| APR-01 Pending queue | Release/version, candidate, current stage, blocked reason, required actor. |
| APR-02 QA sign-off detail | Gate evidence, exact policy/baseline/revision, QA reviewer and decision remarks. |
| APR-03 RM review | Valid sign-off, actor independence, authorize/reject; no deploy yet. |
| APR-04 Decisions history | Candidate, evaluation, actor, decision, reason, time, active/invalidated/historical labels. |
| APR-05 Rejection/invalidation | Explicit reason and link to changed evidence; return to Testing; old approval not reused. |
| APR-06 Delegation (E) | Time-limited actor, same permitted role, no self-approval bypass. |

**Prototype:** separate actor selection, sign-off/authorization with remarks, disabled actions when gates fail, invalidation on relevant evidence changes.  
**Implementation:** atomic check at commit, scope/permission and actor independence, current fingerprint. A late change must not leave invalid active authorization.

### 14 — Regression Testing & Impact Analysis · FR-14

**Routes:** /projects/{id}/regression, /impact, /cycles/new?source=impact  
**Actors:** QA/QL.

| Screen | Wireframe layout / controls |
|---|---|
| REG-01 Impact summary | Changed requirement/defect, linked cases, version/review state, mandatory count. |
| REG-02 Suggested coverage | Reason path, priority, current result, accept/exclude optional with reason. |
| REG-03 Cycle creation | Selected cases, candidate/environment and assignments; mandatory exclusions forbidden. |
| REG-04 Comparison (E) | Previous versus current candidate and version; prior pass never counts automatically. |
| REG-05 Dependency graph (E) | Explicit configured paths, bounded traversal, repeated nodes grouped. |

**Prototype:** direct link-based suggestions, critical/mandatory warning, open a targeted regression runner preview.  
**Implementation:** actual distinct persisted cycles, review decisions and dependency traversal; no claim of AI/source-code comprehension.

### 15 — Automation Testing Integration · FR-15 (extended)

**Routes:** /projects/{id}/automation/runs, /imports, /mappings, /tokens  
**Actors:** AE/QL, scoped ingestion token only.

| Screen | Wireframe layout / controls |
|---|---|
| AUTO-01 Runs | Provider, external run ID, candidate/environment, result count, import status. |
| AUTO-02 Import | JUnit XML/JSON upload or token-backed CI, bounded validation, duplicate conflict and errors. |
| AUTO-03 Mapping | External test key → approved case version, reviewed/unmapped/outdated flag. |
| AUTO-04 Run detail | Individual results, durations, unmapped quarantine, select eligible evidence and accept. |
| AUTO-05 Token settings | Scoped token create/revoke/expiry, one-time secret display; no token in logs. |
| AUTO-06 Flaky tests | Comparable runs and sample count, pass/fail pattern, explicit definition. |

**Prototype:** local sample JSON parsing, run ID conflict/replay, mapping and accept eligible mapped results. No arbitrary code executed or actual CI connection.  
**Implementation:** authoritative validation/authentication, exact candidate/env and idempotency, mapped approved version, no unaccepted evidence credited.

### 16 — QA Analytics & Reporting · FR-16

**Routes:** /projects/{id}/reports, /exports, /public-snapshots; public /quality/{key} (E)  
**Actors:** authorized readers; owner-reviewed publisher PM/QL.

| Screen | Wireframe layout / controls |
|---|---|
| RPT-01 Dashboard | Project/release/candidate/environment/time scopes, execution counts, rates, coverage, defects. |
| RPT-02 Trends | Comparable release trend, defect distribution/aging/reopen, regression and leakage. |
| RPT-03 Export | Format, scope/date, time, limitation, download progress/error, no confidential fields. |
| RPT-04 Evidence package (E) | Candidate, policy/evaluation snapshots, exact results, unresolved risks, decision history. |
| RPT-05 Public aggregate (E) | Approved sanitization preview, timestamp, publish/revoke; owner controls; static fallback. |

**Prototype:** scoped fictional analytics, actual client-side CSV exports, public report preview flag with no real publish.  
**Implementation:** define denominator/scope for every metric, exact snapshots, no invented recruitment claims, approved read-only public allowlist.

### 17 — Notifications & Collaboration · FR-17

**Routes:** /me/notifications, artifact /comments  
**Actors:** recipient and scoped collaborators.

| Screen | Wireframe layout / controls |
|---|---|
| NTF-01 Inbox | All/unread tabs, event type, resource, reason and timestamp, mark read/all read. |
| NTF-02 Navigation | Open exact linked scoped resource; unavailable/archived handling. |
| NTF-03 Comments | Per artifact thread, safe content, edit revision, timestamps. |
| NTF-04 Preferences/mentions (E) | Active member suggestions, notification categories/optional email if free. |

**Prototype:** inbox, unread count, mark/read/open, created local events after changes.  
**Implementation:** recipient scoping and dedup, real comment revision history, no paid email dependency.

### 18 — Audit Logs & Activity History · FR-18

**Routes:** /projects/{id}/audit, /organizations/{id}/audit  
**Actors:** OA/AU organization scope; PM/QL/RM/AU project scope according to SRS.

| Screen | Wireframe layout / controls |
|---|---|
| AUD-01 Event log | Timestamp, actor, action, target, safe detail, search/action/scope/date filters. |
| AUD-02 Event detail | Safe before/after metadata, reason, target references, request context where allowed. |
| AUD-03 Export (E) | Bounded date range, filtered records, checksum/evidence package (E). |
| AUD-04 Empty/error/denied | No events, missing target, insufficient scope; never expose other organization's data. |

**Prototype:** local activity table, event detail and CSV; no edit/delete control.  
**Implementation:** append-only server audit in the protected transaction; exclude secrets and personal evidence; no UI claims of tamper-proof storage.

## 6. Critical user journeys

### 6.1 Demonstration journey (click through the offline prototype)

1. Open dashboard. Initial RC1 is Testing/Blocked, with one fictional Critical defect and a failed mandatory checkout test.
2. Choose **Developer** in Preview as. Builds & environments → Register build → key RC2, version 2.1.0-rc.2, commit reference demo123, Staging, Available → Save.
3. Defects → BUG-021 → Start fix → reopen its details → Record fix → select RC2, enter notes → Save → reopen → Ready for retest.
4. Switch to **Release Manager**. Releases → Change candidate → RC2 → reason → Freeze new baseline. All current results reset; RC1 remains in attempt history.
5. Switch to **QA Engineer**. Test execution → Execution runner → record each actual sample result; for a quick visual walkthrough use Record remaining as passed, which explicitly records fictional attempts. Open BUG-021 → Verify fix only after the linked case passes → optionally close it.
6. Inspect Quality gates (switch QA Lead), confirm all blocking checks are satisfied and Evaluate now to create a snapshot. Approvals → Sign off → enter review remarks.
7. Switch to **Release Manager**. Approvals → Authorize release → enter decision. Releases → Confirm simulated deployment → confirm. No real deployment takes place.
8. Inspect history and audit. Before deployment, a changed candidate, newly reported relevant defect, updated attempt or policy publication changes readiness revision and invalidates pending decisions. Use Reset sample data to repeat.

### 6.2 Requirements change journey

PM creates/revises requirement → submits for review → independent QL reviews → linked cases marked Needs Review → QA revises case and submits → QL reviews → PM/RM refreshes candidate baseline → retest → current RTM and gates. Previous revisions and attempts remain history. Prototype represents version metadata and stale flags; full snapshots and compare are implementation requirements.

### 6.3 Automation journey (extended)

AE selects Automation → Add mapping (checkout-valid → TC-005) → Import preview JSON → Validate/import → Runs → Review → Accept mapped results. Unknown external test remains unmapped and cannot count. Identical run ID/content does not duplicate results; conflicting payload rejected. Import candidate must match active build.

### 6.4 Demo/public trust journey

Visitor chooses a fictional demo role. Actual implementation creates isolated sample org/session with separately identified demo actors; no real registration. Owner's independently verified QA reports remain separate and publish only approved sanitized aggregates. Prototype state is stored in this browser's localStorage when permitted and can be reset; it is not secure isolation.

## 7. Shared interaction and state contract

| State | Visual behavior |
|---|---|
| Loading | Reserve layout and table width with skeletons; show “Loading…” and disable duplicate submit. |
| Empty data | Clear purpose, scoped empty message and relevant creation action if allowed. |
| Empty filter | Show “No records match”, retain filters, offer Clear filters. |
| Validation | Field-specific and summary error, keep values, focus first invalid field. |
| Forbidden | Explain permission without revealing confidential data. |
| Token expired | Session-expired message and safe sign-in; preserve only non-sensitive draft where appropriate. |
| Stale/conflict | Show evidence revision changed, refresh/review instructions; no false successful approval. |
| Cold start/network | Show safe wait/retry, don't conflate with invalid credentials. |
| Success | Toast or inline status; table/detail updates; history remains visible. |
| Destructive | Confirm entity, impact, reason, action; canceled operation changes nothing. |
| Unknown metric | N/A/Unknown + reason; mandatory blocking result, never green 100%. |
| Archived/history | Read-only version, archived label, links accessible to authorized users. |
| Unsupported extension | Clearly marked later-phase feature; no inert control pretending completion. |

## 8. Role-oriented navigation and actions

The sidebar starts with the active role’s main workflow. Choosing a role opens its starting screen and clears the previous screen’s filters and open drawer. Project roles share the same candidate and its evidence as work passes between them. Wireframe mode uses the same destinations and controls as the polished preview.

| Preview role | First screen and layout | First task |
|---|---|---|
| QA Engineer | Execution runner, with the case list beside the selected case’s steps, expected result and attempt form | Record the observed outcome or report a defect linked to the case |
| Developer | My assigned defects, with priority, fix status, reported build and fixed build in one row per open assignment | Open an assigned defect to start a fix, or register its build |
| Automation Engineer | Automation runs, with mapping and import tabs beside the run list | Import a sample run, then review its mapped results |
| QA Lead | Gate evaluation, with the candidate’s failing checks above the rule evidence | Inspect blockers, evaluate the candidate and review QA sign-off in Approvals |
| Release Manager | Release readiness, with the baseline, lifecycle, gate evidence and decisions | Review QA sign-off before authorization, then record simulated deployment |
| Project Manager | Requirements repository, with revision status, linked cases and review counts | Draft a requirement or check how a scope change affects coverage |
| Stakeholder | Read-only quality summary, with execution distribution, coverage and unresolved defects | Read the release indicators or export the summary |
| Auditor | Audit event table, with actor, target, time and an event detail drawer | Trace a decision and inspect its evidence |
| Organization Admin | Members tab, with role and membership status for each person | Inspect a member, preview a role grant or invite a member |
| Platform Admin | Platform operations, with fictional service status and incident count | Inspect platform health in the owner preview |

The Approvals wireframe keeps the candidate, decision history and both decision states visible to reviewers. The QA Lead gets the sign-off controls. The Release Manager gets authorization controls, with authorization disabled until the gates pass and QA sign-off is current. The Auditor sees the same decisions as evidence. On a defect, the assigned Developer records the fix and the QA reviewer verifies the retest against the fixed build.

In production, render navigation and query data only for permitted scopes. Do not substitute frontend checks for NestJS authorization. OA without project grant sees workspace metadata rather than project evidence; PA platform administration isolated; ST and AU read-only in applicable scope. Detail quick actions are based on role, workflow state, assignment and separation-of-duty condition, not one role string alone.

The prototype offers Design review, nine named role variants and a platform owner role to inspect layouts; design review permits some basic form previews. It checks representative workflow actor restrictions and demonstrates restricted organization-only screens; it does **not** implement the full SRS permission matrix or secure identity. Actual permissions and all 143 requirement acceptance criteria need backend implementation and testing.

## 9. Implementation mapping

Recommended Next.js component organization:

```text
frontend/src/
  app/(public)/                 # landing/auth/recovery
  app/(workspace)/              # workspace/org shell
  app/(workspace)/projects/[id]/
    overview/
    requirements/
    test-plans/
    test-cases/
    test-cycles/
    defects/
    traceability/
    builds/
    environments/
    releases/
    quality-gates/
    approvals/
    regression/
    automation/
    reports/
    audit/
  features/                     # module-specific query hooks/forms
  components/
    app-shell/
    data-table/
    forms/
    status/
    evidence/
    charts/
  lib/                          # formatters, API client, safe config
```

Use Next.js App Router, TypeScript, Tailwind, shadcn/ui with React Hook Form/Zod and TanStack Query/Table. Use npm and a separate frontend package-lock. Follow original UI/UX rather than copying a proprietary interface. Fetch authoritative metrics and permission flags from NestJS; refetch/invalidate scoped state on mutations. Do not transplant localStorage demo business logic into production auth/data access. Browser route paths above align with SRS route capabilities and may be refined in implementation ADR.

Use versioned typed API responses including status, scope, revision, allowed actions and safe failure reasons. Implement exact stage transitions, validation and transaction rules as specified in SRS. For reporting use Recharts with accessible alternative tables. For drawer forms, provide direct route equivalents, focus trap/return, Escape, and SR labels.

## 10. Prototype verification and limitations

Local JavaScript syntax was checked. A Node-based local test harness generated all 19 navigation routes (18 modules + Overview), module tab variants, exercised the representative build/fix/new baseline/retest/verification/sign-off/authorization/deployment path, and checked critical-defect invalidation and wireframe state handling using a mocked DOM environment. This validates local logic and markup generation, **not** pixel-level browser rendering, end-to-end UI, accessibility, responsive compatibility, secure authorization or SRS completion. The installed Chromium executable was missing in the workspace, so full browser screenshots and interactive browser testing could not be performed.

Before implementing or presenting a public demo, manually open the HTML in Chrome/Edge/Firefox, test all primary interactions, inspect mobile widths, verify keyboard navigation, confirm the prototype does not display clipped content, and revise based on feedback. Run UI automation, contrast/accessibility tests and role/access tests against the actual implementation. Static prototype sessions and audit events are editable local data, not production evidence.

## 11. Design acceptance checklist before frontend implementation

- [ ] Owner reviews visual direction and terminology.
- [ ] All 18 module entries are retained in the product roadmap; MVP versus extended visible in backlog.
- [ ] Core screens have loading, empty, error, denied and stale states.
- [ ] Candidate/build/environment/revision displayed in all evidence-sensitive screens.
- [ ] Gate decision table and approval sequence match SRS.
- [ ] QA vs Developer vs QA Lead vs RM permissions and actor independence agreed.
- [ ] Main forms, inputs, statuses and confirmation copy reviewed.
- [ ] Responsive and keyboard layouts manually inspected.
- [ ] Public demo and actual evidence clearly separated.
- [ ] npm/Next.js/NestJS/PostgreSQL and free-tier constraints preserved.
- [ ] All differences from SRS recorded rather than silently omitted.

**End of UI/UX design handoff.**
