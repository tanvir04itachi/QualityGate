# QualityGate — Complete System Test Plan

| Document control | Value |
|---|---|
| Document ID | QG-TP-001 |
| Version | 1.0 — proposed execution baseline |
| Date | 26 December 2026 |
| Product | QualityGate — Release Readiness & Quality Management System |
| Owner / QA | Tanvir Ahmed |
| Reference | QG-SRS-001 v1.0, QualityGate UI/UX design v1.0, HTML prototype, QG-TS-001 v1.0 |
| Release under test | TBD — record actual application commit, build, environment and scope before execution |
| Test status | Planned / Not Run — no actual results are asserted |
| Primary scope | All 18 modules of completed application (MVP and extended), manual black-box and UI automation |

## 1. Test objective and assumptions

After development, independently test the actual Next.js/NestJS/PostgreSQL application to demonstrate that requirements, permissions, calculations, evidence, user interfaces, state transitions and release decisions work together safely. Verify one full fictional requirement-to-release journey across distinct seeded roles and test adverse conditions that would incorrectly authorize a release.

The SRS is authoritative. UI/UX and prototype guide layout and navigation, not actual data/security. Confirm completed features and open DEC-01 through DEC-18 decisions before finalizing expected results. A prototype interaction passing does not count as testing implemented application functionality.

**Two lanes:** U = manual black-box UI and/or Playwright UI automation (your primary QA role); D = separate developer-side technical evidence (unit/API/database/security/performance/build tests). U excludes backend/API inspection, Postman, DevTools/network, direct DB, server logs and source access. D is collected separately by the developer on owned local QA resources; required D acceptance aspects cannot be silently passed from visible UI alone. Some requirements need U+D. Use visible audit UI as a product feature, not application server logs.

All outcomes are planned until actually executed. This plan defines scope and scenario families, not 630 fully written step-by-step test cases. A separate detailed case workbook is to be created from these families and maintained with the RTM before execution.

## 2. Test items and scope baseline

| Module | FR range | M | E | Planned scenarios* | Risk | Primary cycle |
|---|---|---:|---:|---:|---|---|
| 01 Authentication & accounts | FR-01-01–09 | 8 | 1 | 40 | Critical | C1 |
| 02 Organization & workspace | FR-02-01–08 | 7 | 1 | 45 | Critical | C1 |
| 03 Projects | FR-03-01–07 | 6 | 1 | 25 | High | C1 |
| 04 Requirements | FR-04-01–08 | 7 | 1 | 35 | High | C2 |
| 05 Test plans | FR-05-01–07 | 6 | 1 | 25 | High | C2 |
| 06 Test cases | FR-06-01–10 | 7 | 3 | 50 | Critical | C2 |
| 07 Test cycles/execution | FR-07-01–10 | 9 | 1 | 50 | Critical | C3 |
| 08 Defects | FR-08-01–09 | 8 | 1 | 45 | Critical | C3 |
| 09 RTM | FR-09-01–06 | 5 | 1 | 25 | High | C2/C3 |
| 10 Builds/environments | FR-10-01–07 | 6 | 1 | 25 | Critical | C3 |
| 11 Releases | FR-11-01–09 | 8 | 1 | 40 | Critical | C4 |
| 12 Quality gates | FR-12-01–11 | 8 | 3 | 60 | Critical | C4 |
| 13 Approvals | FR-13-01–08 | 7 | 1 | 35 | Critical | C4 |
| 14 Regression/impact | FR-14-01–06 | 4 | 2 | 25 | High | C5 |
| 15 Automation integration | FR-15-01–08 | 0 | 8 | 35 | Critical (E) | C5 |
| 16 Analytics/reports | FR-16-01–08 | 4 | 4 | 30 | High | C5 |
| 17 Notifications/collaboration | FR-17-01–06 | 4 | 2 | 20 | Medium/High | C5 |
| 18 Audit/history | FR-18-01–06 | 5 | 1 | 20 | Critical | C1–C5 |
| **Total** | **18 modules; 143 FR** | **109** | **34** | **630** | **Risk-based** | **C1–C5** |

*Estimates from the SRS, not executed or guaranteed counts. Cross-module and D verification add work; reuse cross-cutting cases instead of duplicating them across module counts. Automation target 150–250 cases drawn from risk-prioritized user journeys, not an additional required case count. Evaluate BR-01–25, NFR-01–22, DEMO-01–09 and AT-01–45 in addition to FR coverage. All E requirements are planned for full system acceptance; select E explicitly for intermediate releases.

### Out of scope

Real business/customer deployments, payment, external email delivery not confirmed as free and safe, actual production/customer data, unsupported native mobile, paid services, third-party security assessments, public load/stress tests. No external account creation, publishing, chargeable upgrade or actual deployment confirmation without authorization. Product support for recorded demo deployment is in scope; triggering real external software deployment is not.

## 3. Roles, responsibilities and communication

| Responsibility | Assigned role |
|---|---|
| Review SRS scope, ambiguity and acceptance | Owner/PM |
| Develop actual application, fixtures, build and D reports | Owner in developer role |
| Design independent cases, execute and report defects | Owner in QA role |
| Automate selected UI journeys, maintain external reports | Owner in QA automation role |
| Review case/test plan and sign-off workflow | Seeded distinct QL identity for product verification |
| Review authorization and deployment confirmation | Seeded distinct RM identity for product verification |
| Final portfolio Go/No-Go, data publication and free-tier approval | Owner |

The owner is a solo developer and tester. Distinct role accounts test actual application permissions and actor independence; they are not real independent human approvals. Report progress after each daily session: build, cycles, counts by outcome, blockers, new/reopened defects, important risks, next scope. Critical defect is escalated immediately and affected dependent flows suspended.

## 4. Environments and readiness

| ID | Environment | Use | Allowed activity |
|---|---|---|---|
| ENV-U | Local QA web application | Main UI/manual/exploratory/Playwright | Full synthetic role workflow; approved disposable records only |
| ENV-D | Separate local developer QA or CI | D evidence | Developer-controlled isolated fixtures, technical tests, faults, load, restore |
| ENV-S | Optional no-cost staging | Browser/production-like acceptance | Synthetic scoped data only, no stress |
| ENV-L | Authorized live showcase | Final limited smoke | Isolated demo; read-only actual evidence; no real publishing, security stress or quota exhaustion |

Local default frontend URL may be http://localhost:3000; confirm actual endpoint from developer. Backend URL/DB not used by manual test execution. Record actual URL, commit, application version, database fixture version supplied by developer, browser OS/version, viewport, date/time zone. SRS proposes Asia/Dhaka default and UTC stored timestamps; use a known displayed event time for comparisons. No provider account or payment changes are part of testing. Verify provider availability/free limits before any authorized deployment. If hosted environment not available, local evidence remains valid for local scope only; ENV-L Not Run/Blocked and no live availability claim.

### 4.1 Entry checklist (per candidate)

- [ ] Confirm M/E implementation summary and unresolved requirements from developer.
- [ ] Exact app commit/build/version and fixture recorded. Not confuse QualityGate's own build with fictional Storefront candidate RC1/RC2 inside it.
- [ ] UI starts and functions, external independent case/RTM/defect logs available.
- [ ] SRS/business rules reviewed, open clarification affecting current test resolved or blocked.
- [ ] Valid synthetic accounts and roles; two separate tenants exist.
- [ ] Test data is disposable except independent historical evidence; no actual private data.
- [ ] No paid resource and no unauthorized live actions.
- [ ] Smoke suite passed before broad module testing.
- [ ] D evidence owner identified; missing proof tracked separately.
- [ ] Required browser engines and test fixture switches available (or their absence recorded).

## 5. Synthetic data setup and role matrix

Ask the developer to seed the following fixtures in an isolated QA environment; alternatively create via approved UI workflows. Use independent copies per test scenario where necessary. Do not manually modify the underlying database. Do not use the HTML prototype or actual QA evidence store as the test subject.

### 5.1 Test identities

| Fixture | Role / context | Primary use |
|---|---|---|
| U-PA | Platform admin, no implicit tenant content | Verify platform separation and suspension |
| U-OA-A / U-OA-A2 | Organization A administrators | Create/grant/remove, last admin protection |
| U-PM-A | Project A1 PM | Requirements, plans, release scope |
| U-DEV-A / U-DEV-A2 | Distinct Devs | Register candidate, assigned/nonassigned fixes |
| U-QA-A / U-QA-A2 | Distinct QA | Design/execute/retest, assignment rejection/races |
| U-AE-A | Automation engineer | Map/import acceptance per SRS |
| U-QL-A / U-QL-A2 | Distinct QA leads | Independent reviews, critical disposition, sign-off |
| U-RM-A | Release manager | Authorize/confirm/rollback |
| U-ST-A | Stakeholder | Read-only summary/data allowed by scope |
| U-AU-A | Explicit auditor scope | Read history, no mutations |
| U-MIX-A | Same identity with DEV+QL+RM | Protected self-approval rules |
| U-B | Equivalent role in Organization B | Cross-tenant denial |
| U-MULTI | QA in A1, ST or no role in A2; appropriate limited role in B if configured | Switching and scope differences |
| U-REVOKED | Former member with prior session | Revocation/suspension/history |
| DEMO-A / DEMO-B | Separate public visitor contexts | No global editable sample, reset/expiry/privacy |

Use reserved example-domain fictional addresses assigned locally; do not place passwords or real credentials here. Role-action tests: use the exact SRS §4.2 matrix as authority; for each capability test eligible role (correct own scope), unauthorized role in same project, correct role in another project/tenant, revoked member, and where applicable author/candidate submitter same identity. Directly navigate only through known user-facing bookmarked URLs in Lane U. Backend request substitutions are D. DO NOT change demo role switch to test genuine authorization; test normal role sessions with distinct authenticated accounts.

### 5.2 Projects and data entities

| Fixture ID | Seeded data | Expected usage |
|---|---|---|
| TD-01 | Org A and B, A1 Storefront, A2 POS, B1 different project; same display case/key in two tenants | Isolation and scoping |
| TD-02 | Draft, Active, On Hold, Completed, Archived projects and modules | Lifecycle and archived selection |
| TD-03 | REQ-001..005 approved; one draft, rejected, archived; reviewed v1 and new v2 with stale link | Review/RTM |
| TD-04 | Test plan TP-001 approved/active, another draft, bad dates, scoped requirement set | Plan lifecycle/assignment |
| TD-05 | Suites, reviewed mandatory/optional cases, draft/rejected, shared step, datasets and old/new version | Repository and freeze |
| TD-06 | RC1, RC2, RC3 unavailable/retired; Staging + QA + inactive environment; historical released version 2.0 | Candidate/build isolation |
| TD-07 | 10 canonical slots with controlled 9-pass/1-fail or optional-skip patterns, and prior/retaken attempts | Execution metric oracle |
| TD-08 | 100 slots 94 pass/2 fail/1 blocked/1 not run/2 approved optional skipped | 99% completion, exact pass-rate 95.92% display |
| TD-09 | 5 scoped approved requirements with 4 valid designs, 3 executed, 2 verified; one stale variant | Distinct 80%, 60%, 40% |
| TD-10 | Critical BUG-021 checkout, Major/P1 and minor/trivial fixtures; duplicate link, Fixed, Ready for Retest, Verified, Closed, Reopened | Defect gates, transition and count |
| TD-11 | Default gate policy v1 + unpublished draft, active v2; protected checks, advisory fail and blocking Unknown | Gate and approval invalidation |
| TD-12 | Earlier signed RC1 and pending pre-deploy RC2/authorization; separate released historical snapshot | Current vs historic decision |
| TD-13 | Requirement/defect dependency graph and optional vs mandatory regression suggestions | Impact, cycle prevention |
| TD-14 | Small known valid JUnit/JSON file; duplicated run, conflicting payload, unknown ID, wrong build/env, ambiguous/stale map; deterministic mixed outcomes | Extended automation import |
| TD-15 | Safe synthetic PNG/JPEG/PDF (if enabled), unacceptable format, exact/oversize fixtures; valid/invalid CSV/XLSX rows | File and exchange tests |
| TD-16 | Notifications to intended recipients; historical audit actor later removed; literal text with characters from CSV export | Collaboration/audit/report |
| TD-17 | Two independent demo sessions with 5 requirements, failing and historical release; owner controlled sanitized aggregate | DEMO-01–09 |
| TD-18 | D-only large volume seed (1,000 cases, 5,000 attempts, 300 defects, 5 active users) and deterministic boundary fractions | Local performance and exact numeric checks |

For password boundaries, use disposable credentials of lengths 11, 12, 13, 127, 128 and 129; spaces allowed; record lengths not passwords. Invite default expiration 7 days; access 15 min, refresh maximum 7 days, demo proposed 2h; use safely controlled fixture clock in D for deterministic expiry, and externally documented elapsed time or pre-created expired invite for U. Verify actual configured reset lifetime/limits, not inferred from prototype. SRS caps: list max 100 rows/default 25; search <=200 chars; files PNG/JPEG/PDF <=5 MiB and max 5 per artifact; report <=2 MiB/5,000 elements; export <=10,000 rows; configured free quotas subject to owner review. Boundary values are planned using controlled local fixtures; never intentionally fill hosted quota.

## 6. Test cycles and execution sequence

Test actual application after development. Do not wait until final version to report P0 flaws; re-run after each fixed build. Prepare fixtures and roles once per cycle and use independent versions for conflicting scenarios.

| Cycle | Focus | Entry conditions | Exit/evidence |
|---|---|---|---|
| C0 — Smoke | Launch, sign-in, workspace/project, cases, builds, release, gate, roles, export/inbox basics | Build available, synthetic data | P0 basic paths operable, no blocker; otherwise pause |
| C1 — Foundation | Modules 01–03; authorization isolation; audit foundation | C0 passes | Scope checks, revoked, role actions and last OA verified; critical issues fixed |
| C2 — Test Design | 04–06 and 09; requirement/case version, plan and trace | C1 stable | Review independence, archives and current vs historical RTM |
| C3 — Evidence | 10 first, then 07–08, update 09; builds and attempts, fixes | Approved fixture scope | Frozen slots, retest, defect count and link consistency |
| C4 — Release Readiness | 11–13; gates, approval, candidate invalidation and races | C2/C3 fixtures | All protected gate and authorization P0 criteria, no stale release |
| C5 — Extended and insights | 14–18, E for all funded/scheduled scope | Core complete and independent oracle | Impact, imports, scoped reports, demo notification/audit correctness |
| C6 — Cross-module regression | E2E, multi-role and cross-tenant, all current gates, targeted fixes, exhaustive high-risk AT | Previous cycles, latest candidate | All high-risk AT and required regression, actual defects reconciled |
| C7 — Compatibility/non-functional | Keyboard, browsers, mobile, error/cold start; D verification (local) | Safe local environment and test budget | Measured reports/limitations, no pending mandatory safety evidence |
| C8 — Demo/UAT/final | DEMO-01–09, portfolio snapshot, hosted smoke if authorized, final decision | Readiness exit criteria | Independent final evidence packet, Go/No-Go, disclose deferred/not verified |

Indicative solo manual schedule: C0/data/RTM preparation 2–3 days; C1 3–4; C2 3–4; C3 3–4; C4 4–5; C5 4–5; C6–C8 4–6 days. Total about 23–31 working days depending on feature completeness, case detail and interruptions; defect repair, repeated regression and automation creation may extend this. 630 scenarios × illustrative 8 minutes of active execution ≈84 hours before setup, analysis, evidence, retests and exploratory time. Re-estimate after pilot, not commit to a fixed deadline.

## 7. Module-by-module test scenario inventory

**Legend:** P0 = critical invariant, P1 = high/core, P2 = medium/later enhancement, P3 = low cosmetic. U = manual/UI automation; D = separately collected developer evidence; U+D = both. These scenario families are expanded into detailed TC IDs before running. Module plans include E features when implemented; “Not Implemented/Deferred” is scope disposition, never a test pass.

Every visible list/detail/form across modules also inherits search, combined filters, sorting, pagination/default limits, empty/loading/error/permission/stale states, keyboard/focus, small viewport, refresh persistence, duplicate submit and scope tests. Validate UI/UX handoff rather than literal prototype placeholders.

### 7.01 Module 01 — Authentication & Account Management

Primary actors: PA/OA for owner/invite context, normal users; public demo visitor. Cycle C1. Priority P0 first for session/role boundaries.

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-01-01 | FR-01-01/03 | Bootstrap/invited valid registration; required fields; invalid email, normalized duplicate, display name, password boundaries 11/12/13/127/128/129 and spaces; no silent truncation; no password returned | P0 | U+D |
| SC-01-02 | FR-01-02 | Active sign-in success; incorrect email/password generic denial; suspended account denied; no session on invalid input | P0 | U |
| SC-01-03 | FR-01-04 | Logout, password reset, expired session, concurrent sessions/refresh, browser back and revisiting protected view; invalidated sessions cannot act | P0 | U+D |
| SC-01-04 | FR-01-05 | Recovery request for known/unknown account identical generic response; valid/expired/used reset link; replay and invalid identity; actual password changes only on success | P0 | U+D |
| SC-01-05 | FR-01-06/07 | Change profile/preference/current password, wrong old password, suspended/revoked membership cannot continue; other user's profile unavailable | P0 | U+D |
| SC-01-06 | FR-01-08 | Public demo role cards; no owner credentials, PA/OA actions or signup escalation; isolated separate demo | P0 | U+D |
| SC-01-07 | FR-01-09 (E) | Verified email/TOTP if enabled, wrong/expired challenge, recovery code once, enabling/disabling audited; no real email outside authorized local test | P1 | U+D |
| SC-01-08 | NFR-02/03/04 | Visible session expiration and login rate feedback; D secure cookie/token rotation, CSRF, hash and redaction checks. UI never alone proves these | P0 | U+D |

### 7.02 Module 02 — Organization & Workspace Management

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-02-01 | FR-02-01 | Create valid org, duplicate slug, required names; suspension prevents mutation; owner becomes OA | P1 | U |
| SC-02-02 | FR-02-02 | Invite eligible member, wrong recipient, expired and reused link, default configured 7d boundary | P0 | U+D |
| SC-02-03 | FR-02-03 | OA role grant/revoke; PM/QA/DEV non-admin blocked; project role differs between A1/A2; no cross-tenant grant | P0 | U+D |
| SC-02-04 | FR-02-04/05 | Switch A/B workspace and project; stale cache/list/search/direct UI URL/file/export/selected ID; no unauthorized reads/writes, no leaked titles/counts | P0 | U+D |
| SC-02-05 | FR-02-06 | Last active OA cannot be removed/demoted; two OA removals race; retain one active admin | P0 | U+D |
| SC-02-06 | FR-02-07 | Deactivate member with open session, old view, notification/exports and historical actor; no ongoing action after revoke | P0 | U+D |
| SC-02-07 | FR-02-08 (E) | Custom permission templates valid/invalid, no platform escalation or separation-of-duty bypass | P0 | U+D |

### 7.03 Module 03 — Project Management

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-03-01 | FR-03-01 | OA creates Draft, required fields, duplicate key same org fails, same key across org allowed; PM cannot create unrelated project | P1 | U+D |
| SC-03-02 | FR-03-02 | Eligible project membership changes and assignment visibility; outsider/non-OA cannot grant | P0 | U+D |
| SC-03-03 | FR-03-03 | Create module, duplicate names, archive; excluded in new selection but linked old evidence intact | P1 | U |
| SC-03-04 | FR-03-04/06 | All project transitions incl On Hold read-only; archive requires no active releases/cycles; archived omitted from active view, history accessible to authorized users | P1 | U+D |
| SC-03-05 | FR-03-05 | Overview project-only counts, active release, members, recent activity, empty/permission/error | P1 | U |
| SC-03-06 | FR-03-07 (E) | Milestone start/end ordering, same-project dependency, settings and invalid cross-project choice | P2 | U |

### 7.04 Module 04 — Requirements Management

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-04-01 | FR-04-01 | Create functional/non-functional requirement; missing criteria/priority/module, unique immutable generated key and scope | P1 | U+D |
| SC-04-02 | FR-04-02 | Draft→Review→Approve/Reject; correct PM/QL, author cannot self-approve, rejecting/resubmission as new draft; invalid transitions denied | P0 | U+D |
| SC-04-03 | FR-04-03 | Edit approved content creates new revision; old snapshot/approval remains exact | P0 | U+D |
| SC-04-04 | FR-04-04/05 | Link approved exact revisions/versions; reject duplicate/unapproved/archived/foreign links; new requirement approval flags old links stale/Needs Review and invalidates pending approval | P0 | U+D |
| SC-04-05 | FR-04-06 | Search by ID/title, combine module/status/priority, compare revisions; no-match vs loading/error distinct | P2 | U |
| SC-04-06 | FR-04-07 | Archive linked requirement with warning/explicit scope resolution; retained history/historical RTM, no hard delete | P1 | U+D |
| SC-04-07 | FR-04-08 (E) | Same-project dependencies, self/circular rejection; safe attachment upload/download, denied other tenant | P1 | U+D |

### 7.05 Module 05 — Test Plan Management

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-05-01 | FR-05-01 | Valid purpose/scope/module/type/environment/dates/criteria; required/empty scope; date start=end, end before start and later date | P1 | U |
| SC-05-02 | FR-05-02 | Assign active project testers only; invalid/nonmember; independent QL review/reject with reason; author cannot approve | P0 | U+D |
| SC-05-03 | FR-05-03 | Draft, In Review, Approved, Active, Completed, Archived; reject returns Draft; no new cycle from unapproved/archived plan | P1 | U |
| SC-05-04 | FR-05-04/05 | Multiple child cycles progress; out-of-project attach denied; activated plan revision frozen; later edit creates revision not changing running scope | P0 | U+D |
| SC-05-05 | FR-05-06 | Completion with active cycle denied; closed/cancelled children allow completion with reason history | P1 | U |
| SC-05-06 | FR-05-07 (E) | Risk likelihood/impact boundaries, configured score, owner/mitigation, workload report and empty state | P2 | U |

### 7.06 Module 06 — Test Case Repository

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-06-01 | FR-06-01 | Suite/folder root, parent, rename/move, duplicate siblings, self/descendant loop and project isolation | P1 | U+D |
| SC-06-02 | FR-06-02 | Required scenario, steps, expected outcome, data, enums, tags and mandatory flag; reordered steps; stable ID | P1 | U |
| SC-06-03 | FR-06-03/04 | Draft→Review→Approve/Reject, author independence, Needs Review; v1 execution unchanged while draft v2 created; version compare | P0 | U+D |
| SC-06-04 | FR-06-05 | Clone case creates unique key, no copied attempts; priorities/filter/sort/pagination | P1 | U+D |
| SC-06-05 | FR-06-06/07 | Many-to-many reviewed links, duplicate pair denied, unlink/archive excludes from new cycles but prior scope/snapshots remain | P0 | U+D |
| SC-06-06 | FR-06-08 (E) | Shared steps, versioned definitions, data parameter instance unique, old frozen case unaffected by shared changes | P1 | U+D |
| SC-06-07 | FR-06-09 (E) | Valid/malformed CSV/XLSX, invalid/duplicate rows in preview, explicit confirm, no invalid preview mutations; scoped export safe | P1 | U+D |
| SC-06-08 | FR-06-10 (E) | Explicit external mapping reviewed version; ambiguous duplicate, outdated mapping flags review | P1 | U+D |

### 7.07 Module 07 — Test Cycles & Test Execution

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-07-01 | FR-07-01/02 | Create each valid cycle type, exact plan revision/build/env, approve cases only, wrong candidate reference denied, assigned eligible tester, freeze canonical slots; duplicate and parameter identity | P0 | U+D |
| SC-07-02 | FR-07-03 | Outcomes Not Run/In Progress/Passed/Failed/Blocked/Skipped; recorded actual result/tester/date/build/env; invalid terminal change forbidden | P1 | U |
| SC-07-03 | FR-07-04 | Fail actual required; blocked/skipped reason; optional QL approval; mandatory skipped never passes; unapproved skip counted | P0 | U+D |
| SC-07-04 | FR-07-05/06 | Fail then pass adds immutable attempt; starting explicit retest supersedes pass for current gate; assigned QA/AE only, correction appended by QL; stale concurrent writes | P0 | U+D |
| SC-07-05 | FR-07-07 | Attach valid evidence if enabled and create defect from fail; inherited exact metadata; cross-scope attachment denied; no duplicate count | P1 | U+D |
| SC-07-06 | FR-07-08 | Close only when terminal, cancel reason, cannot edit closed; QL reopen reason triggers invalidation | P0 | U+D |
| SC-07-07 | FR-07-09 | Oracle: totals, progress, pass ratio, tester filter, zero denominator, duplicate attempts not duplicate slots; reload/export consistency | P0 | U+D |
| SC-07-08 | FR-07-10 (E) | Bulk selection/assignment/outcomes, validate each row, partial accepted/rejected list with batch ID, no unauthorized rows or repeat attempts | P1 | U+D |

### 7.08 Module 08 — Defect & Bug Management

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-08-01 | FR-08-01/02 | Linked and standalone defect required fields, unique ID, one defect linked to multiple attempts/requirement/release counted once, wrong project/build links denied | P1 | U+D |
| SC-08-02 | FR-08-03 | Every allowed state edge and role; New→Closed, Fixed→Closed, unauthorized actor direct UI action rejected; reason/history | P0 | U+D |
| SC-08-03 | FR-08-04 | PM/QL triage, severity/priority, eligible DEV; invalid defer Critical; duplicate self/cycle/foreign ID; Critical duplicate escalates canonical severity; rejection/downgrade independent second QL | P0 | U+D |
| SC-08-04 | FR-08-05 | Assigned DEV only fix, required fixed-in build/notes, ready for retest; Fixed stays unresolved | P0 | U |
| SC-08-05 | FR-08-06 | Independent QA/AE/QL valid current-candidate pass retest/evidence permits Verified/Closed; failed retest reopens; developer or old candidate cannot verify | P0 | U+D |
| SC-08-06 | FR-08-07 | Reopen/report relevant Critical before sign-off, after sign-off and after authorization; atomic invalidation/no deploy; post-release issue must not erase deployment | P0 | U+D |
| SC-08-07 | FR-08-08 | Search/filter severity/priority/status/assignee, comments/history and role view; empty and foreign project | P1 | U |
| SC-08-08 | FR-08-09 (E) | Kanban valid drag and denied invalid role/transition, RCA category, aging date/time, post-release link | P1 | U |

### 7.09 Module 09 — Requirements Traceability Matrix

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-09-01 | FR-09-01 | Project/release matrix shows exact requirement revision, reviewed case version, current attempt and defect; uncovered displayed | P1 | U |
| SC-09-02 | FR-09-02/05 | 5 requirements, 4 designed, 3 executed, 2 verified = 80/60/40%; no tests/empty scope N/A; duplicate links don't inflate | P0 | U+D |
| SC-09-03 | FR-09-03 | RTM precedence Stale > Uncovered > Failed > Blocked > Untested > Incomplete > Passed; stale revision not covered as current; distinct unresolved defect indicator | P0 | U+D |
| SC-09-04 | FR-09-04 | Navigate from requirement to case/version/attempt/defect; scoped read-only; forbidden foreign linked artifact, no inferable confidential title | P0 | U+D |
| SC-09-05 | FR-09-06 (E) | Scoped versioned export matches selected baseline/context and visible results; no foreign data | P1 | U+D |

### 7.10 Module 10 — Build & Environment Management

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-10-01 | FR-10-01 | Register env type/name/HTTPS URL; duplicates and invalid unsafe input denied, no remote fetch test outside local D validation | P1 | U+D |
| SC-10-02 | FR-10-02 | DEV registers unique build key and traceable reference/branch/notes, required fields; correction doesn't alter identity | P1 | U+D |
| SC-10-03 | FR-10-03/06 | Registered ≠ deployed/available; environment deployment state/date, eligible candidate only if exact environment Available; wrong/stale/unavailable fails | P0 | U+D |
| SC-10-04 | FR-10-04 | Associate fixed defects/requirements same project; fix links never count verified | P0 | U |
| SC-10-05 | FR-10-05 | Retire referenced build/env, preserve history, exclude new candidate and invalidate pending approval if required env retired | P0 | U+D |
| SC-10-06 | FR-10-07 (E) | CI metadata duplicate retry/invalid credentials/unknown project not creating duplicate; inspect received event only if UI provided, D authenticated ingestion | P1 | U+D |

### 7.11 Module 11 — Release Management

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-11-01 | FR-11-01 | Draft release unique version/title/date/owner, approved requirement revisions only; cross-project and duplicate key fail | P1 | U |
| SC-11-02 | FR-11-02/03 | Single active candidate and target env available, frozen exact baseline/slots/defect scope; RC1 and wrong environment results cannot satisfy RC2 | P0 | U+D |
| SC-11-03 | FR-11-04 | Persisted phase vs computed readiness separate; all permitted transitions and invalid jumps (Draft→Authorized, Testing→Released, Cancelled→Authorized); role guards | P0 | U+D |
| SC-11-04 | FR-11-05 | Candidate/scope refresh creates new baseline; old sign-off/authorization invalidated, new results required, history retained | P0 | U+D |
| SC-11-05 | FR-11-06 | RM confirms exact authorized current candidate/time; unauthorized/stale/double confirmation rejected or returns single record; no actual deployment triggered | P0 | U+D |
| SC-11-06 | FR-11-07/08 | Cancel pre-release with reason; no future authorization; rollback post-release with reason; post-release defect/review does not retroactively erase release | P1 | U+D |
| SC-11-07 | FR-11-09 (E) | External deployment callback matches exact authorized candidate and idempotency key, replay/conflict; version comparison visible; D endpoint tests | P0 | U+D |

### 7.12 Module 12 — Dynamic Quality Gate Engine

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-12-01 | FR-12-01 | QL draft/publish policy, valid metric/operator/unit/scope/threshold, invalid percentage/count, protected rules cannot edit; immutable published version | P0 | U+D |
| SC-12-02 | FR-12-02/03 | All protected rules + configurable blocking/advisory; reject FAIL/UNKNOWN blocking; advisory fail displayed but not blocking; default and category thresholds, zero scope | P0 | U+D |
| SC-12-03 | FR-12-04 | Immutable evaluation with observed values/operators, candidate/baseline/policy/revision/fingerprint/reason/actor/time; reopen historical snapshot after new result | P0 | U+D |
| SC-12-04 | FR-12-05/06 | Required evidence changes invalidate pending decisions; stale indicator; reevaluate unchanged data yields same result; manual metric overwrite impossible | P0 | U+D |
| SC-12-05 | FR-12-07 | Try disabling, hiding, weakening or OR-nesting protected rule and Critical waiver; cannot bypass | P0 | U+D |
| SC-12-06 | FR-12-08 | Exact ratio boundary 94.99/95/95.01, rounded 94.997… displayed 95.00 still fails; completion 99/100, Critical 0/1, open high 1/2/3, coverage 99/100 | P0 | U+D |
| SC-12-07 | FR-12-09 (E) | AND/OR PASS/FAIL/UNKNOWN truth table, empty/invalid groups, max depth 5, 50 leaves, no cycles/mixed advisory groups | P0 | U+D |
| SC-12-08 | FR-12-10/11 (E) | Simulator hypothetical values never changes real evidence/authorization; advisory acknowledgement reason/scope/actor, cannot treat as protected or blocking waiver | P0 | U+D |

### 7.13 Module 13 — QA Sign-off & Release Approval

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-13-01 | FR-13-01 | Failed/Unknown gate or Not Evaluated/Stale evidence blocks QL sign-off; exact current pass enables review only | P0 | U+D |
| SC-13-02 | FR-13-02 | QL approve/reject with remarks/reason and current fingerprint; candidate submitter/self-auth forbidden, revoked reviewer denied | P0 | U+D |
| SC-13-03 | FR-13-03 | RM authorize only after valid sign-off; distinct from QL and candidate submitter; mixed-role identity denied, no active unauthorized decision | P0 | U+D |
| SC-13-04 | FR-13-04 | Each material change: result, retest, requirement/version/link/scope, defect/severity/priority, candidate, policy, environment, approver role; old decision invalidated/reason remains; nonmaterial comment alone doesn't invalidate | P0 | U+D |
| SC-13-05 | FR-13-05 | Two contexts: sign-off/authorization/concurrent Critical report or candidate change; committed final state no invalid active decision; D atomic deterministic races | P0 | U+D |
| SC-13-06 | FR-13-06/07 | Authorized ≠ Released; separate confirmation; pending approver, blocked reason and invalidation visible; stale bookmarked page rejected | P0 | U+D |
| SC-13-07 | FR-13-08 (E) | Valid scoped delegation, expired/conflict/no self-approval or unauthorized project; original and actual actor visible | P1 | U+D |

### 7.14 Module 14 — Regression & Impact Analysis

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-14-01 | FR-14-01/02 | Requirement revision and linked defect/fix select directly linked cases/modules with reason; unrelated not silently affected; stale links preserve old result | P1 | U |
| SC-14-02 | FR-14-03 | QA/QL accepts or excludes nonmandatory with reason and creates target cycle; mandatory cannot bypass gate; decision audited | P0 | U+D |
| SC-14-03 | FR-14-04 | Compare previous/current candidate versions/results; old pass visible but never counted for new candidate | P0 | U+D |
| SC-14-04 | FR-14-05/06 (E) | Configured dependency traversal depth/cycle/visited paths, no hang/duplicate, risk ordering deterministic and explainable | P1 | U+D |

### 7.15 Module 15 — Automation Testing Integration (all E)

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-15-01 | FR-15-01 | Valid JUnit XML/JSON, malformed/empty/unsupported type and >2 MiB/>5,000 results; safe error and no arbitrary execution or parser external entities (D) | P0 | U+D |
| SC-15-02 | FR-15-02/03 | Required run metadata, build/env/identifier/outcome/duration, approved mapping current case version/canonical slot; unknown/ambiguous/wrong build quarantined not evidence | P0 | U+D |
| SC-15-03 | FR-15-04 | Identical run retry dedup, same key conflicting content denied; no duplicate run/attempt counts | P0 | U+D |
| SC-15-04 | FR-15-05 | QL/AE acceptance only; unaccepted, outdated, unknown or wrong candidate result cannot replace latest; accepted evidence updates current metrics/invalidation | P0 | U+D |
| SC-15-05 | FR-15-06 | Scoped revocable ingestion token shown once, no secret in screenshots/logs; expired or revoked fails in authorized D test; UI import history/errors | P0 | U+D |
| SC-15-06 | FR-15-07 | Comparable last five accepted runs with pass and fail, min three runs; <3/uniform/noncomparable not flaky; display sample count | P1 | U+D |
| SC-15-07 | FR-15-08 | Local Playwright/Jest/GitHub Actions reports stored safely as data; no remote code executed; optional CI not needed for manual upload demo | P0 | U+D |

### 7.16 Module 16 — QA Analytics & Reporting

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-16-01 | FR-16-01/02 | Independent oracle counts/rates/denominators identical across dashboard/list/detail/filter; scope project/candidate/cycle/env/date; empty N/A | P0 | U+D |
| SC-16-02 | FR-16-03 | CSV execution/defect/RTM/release summary matches authorized visible filter; opened safe file content, literal formula-leading test strings inert, no foreign rows | P1 | U+D |
| SC-16-03 | FR-16-04 | 99% gates passed but one protected fail ⇒ Blocked prominent; explain unverified Critical and actual gate reason | P0 | U |
| SC-16-04 | FR-16-05 (E) | PDF/XLSX evidence package includes exact scope/version/evaluation/decisions/limitations; stale history not rewritten | P1 | U |
| SC-16-05 | FR-16-06 (E) | Trends, workload, reopen rate, regression/post-release links, configured dates/metric definitions, small sample and empty N/A | P2 | U+D |
| SC-16-06 | FR-16-07/08 (E) | Owner approves sanitized public aggregate, deny foreign/private fields, timestamp/revoke, safe cold-start fallback and demo edits do not affect actual published metrics; no real publication during QA | P0 | U+D |

### 7.17 Module 17 — Notifications & Collaboration

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-17-01 | FR-17-01 | Assignment, review, defect retest, requirement change, gate fail, approval request and invalidation; intended active recipient only, repeat event dedup | P1 | U+D |
| SC-17-02 | FR-17-02 | Read/unread count across pages, mark one/all, refresh, denied other user's notification | P1 | U+D |
| SC-17-03 | FR-17-03/04 | Comments on four artifact types, same project permission, safe literal text, author/time/edit marker and archived history, no silent overwrite | P1 | U+D |
| SC-17-04 | FR-17-05 (E) | Mentions active eligible member only; non-critical preferences honored; unauthorized mention no delivered event | P2 | U |
| SC-17-05 | FR-17-06 (E) | Optional free email preview/local Mailpit D test, disabled/unavailable delivery never blocks core workflow; failure visible, bounded retry | P2 | U+D |

### 7.18 Module 18 — Audit Logs & Activity History

| Family | FR refs | Scope and expected behavior | Priority | Lane |
|---|---|---|---|---|
| SC-18-01 | FR-18-01 | Every protected mutation, grant, approval, release, export/publication creates one scoped event; actor/target/action/time/reason and safe before/after IDs are correct | P0 | U+D |
| SC-18-02 | FR-18-02 | Failed mutation no false success history; if audit write fails D fault injection proves protected mutation rolled back; no stale authorization | P0 | U+D |
| SC-18-03 | FR-18-03 | Scope-specific auditor/OA/PM/QL/RM access and read-only; other tenant cannot see/infer data; no editing/deleting history (D verifies direct scope) | P0 | U+D |
| SC-18-04 | FR-18-04 | Search/action/target/actor/date filters, stable pagination/timezone; deactivated actor's old event remains attributable | P1 | U |
| SC-18-05 | FR-18-05 | Redacted displayed/exported audit and user-aligned evidence; D diagnostic log verification; no secret/password/token/raw private evidence | P0 | U+D |
| SC-18-06 | FR-18-06 (E) | Scoped bounded audit export, date/time, optional evidence checksum verifies altered package if enabled; no claim of tamper-proof storage | P1 | U+D |

## 8. Cross-module end-to-end journeys (mandatory at full product)

| Journey | Setup and user path | Expected outcome | Priority |
|---|---|---|---|
| E2E-01 Full lifecycle | OA creates tenant/project → PM approved requirement via independent QL → plan → QA case → QL review → DEV registers RC1 → release baseline → QL cycle → QA executes | Valid scoped evidence, correct versions, RTM, audit and notification routing | P0 |
| E2E-02 Failure and fix | RC1 mandatory checkout test Failed → linked Critical defect → PM triage/assign → DEV fix + RC2 → PM/RM baseline → QA retests RC2 → independent verification | RC1 historical, RC2 requires all current required attempts; Critical stays unresolved until valid verification; report updated | P0 |
| E2E-03 Authorization | Current protected/blocking gates PASS → QL evaluates/signs → different RM authorizes → RM confirms recorded deployment | Authorized only after decisions; Released once after confirmation; no actual software deployment | P0 |
| E2E-04 Stale decision | During pre-deploy authorized candidate, independently change one gate-relevant input at a time | Decision invalidated with reason; phase returns Testing when appropriate; no stale authorization; comment-only control not invalidated | P0 |
| E2E-05 Actor conflict | Same candidate submitter or same QL/RM identity with mixed roles attempts review/authorize | Denied, no active invalid decision | P0 |
| E2E-06 Wrong candidate | RC1 passed, new RC2, wrong env/old case version import | Old pass/unaccepted evidence excluded; new mandatory slots Not Run; Blocked | P0 |
| E2E-07 Cross-tenant | A creates case + report + evidence, B tries accessible UI route and search; switch/back/revoke | B data isolated; no unauthorized title/count/download; D direct checks complement | P0 |
| E2E-08 Change impact | Approve requirement v2 after v1 passes; regression suggestion → case review → refreshed baseline → retest | Stale link flagged, old v1 remains; approved current trace required | P0 |
| E2E-09 Concurrent state | Context A opens eligible signoff; B records/reopens relevant Critical or changes candidate; A attempts decision using stale view | Final valid state never has active authorization against conflicting committed evidence; stale retry message | P0 |
| E2E-10 Replay | Same accepted attempt/import/deployment-confirmation repeated; conflicting payload | One effective result or conflict, no double count; D deterministic replay | P0 |
| E2E-11 Automation (E) | AE import small known report, unknown mapping, map reviewed case, QL/AE accept correct candidate | Only mapped accepted current evidence contributes; import history preserved | P0 |
| E2E-12 Post-release | Released record → linked post-release bug → review → recorded rollback if appropriate | Original deploy history remains; not retroactively unreleased | P1 |
| E2E-13 Public demo | Visitor A/B independent demos → role switching → RC1→RC2 fictional journey → reset A | B/actual evidence unchanged; no admin/external operations; clearly fictional confirmation | P0 |
| E2E-14 Public report (E) | Owner-approved sanitized synthetic snapshot in QA; edit demo; view public, revoke | No confidential details/demo contamination; revocation respected according to cache policy | P0 |
| E2E-15 Resilience | Sign-in and restore protected page after expiry; refresh/retry after interruption; show cold-start/wait | No duplicate writes, understandable state, no falsely successful release | P1 |

E2E-06 is P0 (wrong evidence can authorize release). All scenarios requiring deterministic races, direct security enforcement or technical fault proof need D lane too.

## 9. Compatibility, usability and non-functional execution

| Area | U independent checks | D evidence / target where required |
|---|---|---|
| Browsers | Chromium, Firefox, WebKit; record actual browser/version | Browser engine unavailable → Blocked, not simulated browser pass |
| Viewports | 1440×900, 768×1024, 360×800; also 1024×768 recommended from design | Desktop/nav/forms, tablet, mobile scroll, no unreachable action |
| Accessibility | Keyboard Tab/Shift+Tab/Enter/Escape, focus return, labels/errors/dialog, contrast, status text; axe on critical screens | WCAG 2.2 AA target, actual issues/limitations (not conformance claim) |
| UI design | Page title/context, sidebar, breadcrumb, tabs, metrics/status, list/details/drawers, filters, responsive | Compare real application against design; no placeholder/hardcoded demo data in real project |
| User wait | Warm core interaction target ≤3s; record environment and timing observed, cold start separately | D local warm API list/detail p95 ≤750ms, gate eval p95 ≤2s for prescribed seed/5 users; local only |
| Boundary / scale | UI table default 25/max100, search 200 chars, safe date filters; bounded import/download; show proper error | D 1,000 cases/5,000 attempts/300 defects seed, local performance; E 5,000 report elements/10,000 export rows ≤30s proposed |
| Recoverability | Reload, back/forward, double submit, stale view, interrupted request reaction, expire session | D free hosting pause simulation; independent rollback/restore drill and idempotency proof |
| Security | Normal visible UI denial/wrong role/tenant, reset links, safe literal text, authorized file download and public snapshot | D backend enforcement, secure session/cookie, CSRF, input parsing, rate limit, dependency scan, redaction |
| Cost | Recruiter CPU sleep notice, retry, quota display/fallback; no paid upsell dependency | D free eligibility review, disable paid upgrades, safe bounded quota test locally |
| Portability | Actual live preview (only when authorized) navigable, correct demo/privacy | D clean npm ci/build, migrate once + seed local separate data, docs/CI evidence |

Use no actual secret, personal identifier, URL or exploit payload in published artifacts. Do not run large scale load, automated abuse or quota-exhaustion tests against live Vercel/Render/Neon/Supabase resources.

## 10. Test execution protocol

1. Identify exact QualityGate build and environment under test, and separate fictional candidate values inside it (e.g., RC1, RC2).
2. Establish independent test ledger and RTM with Not Run status; record scope/fixture.
3. Test in priority order inside cycle. Sign in to the correct synthetic role, verify context, capture precondition and candidate.
4. Perform UI actions, compare observed results against reviewed SRS expected behavior and independent oracle. Do not infer success from toast alone; reload and inspect scoped list/history/report where useful.
5. Record actual result, date, actor, candidate, evidence link and status. A failed case produces linked defect; blocked case references blocker, skipped requires reason and scope review; no fake results.
6. Verify failed operation leaves no incorrect visible data change. Use technical D evidence where UI cannot establish atomicity/permission.
7. Retest fixed issue on actual new QualityGate build. Within fictional application ensure correct candidate-level retest semantics; preserve previous failure attempt.
8. Run targeted regression based on changed FR/BR and affected modules, plus P0 critical suite. If calculating release metrics, do not use pass from an older build or invalid scope.
9. After each cycle compare independent numbers to QualityGate report where appropriate. Keep independent reports; do not allow QualityGate's own gate engine to be sole acceptance source.
10. End cycle with status summary and open risks; avoid unnecessarily re-running unrelated cases when no change, except required P0/full release coverage.

### 10.1 Manual test case record (preferred format)

| TC ID | Module | Test Scenario | Preconditions | Test Steps | Test Data | Expected Result | Actual Result | Priority | Type | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| TC-QG-12-001 | Quality gates | One unresolved Critical defect blocks release | Current baseline has otherwise passing blocking gates | Open release/evaluation; report relevant Critical defect via authorized QA; evaluate again; inspect approval controls | TD-10, RC2, Critical = 1 | PG-04 fails, readiness Blocked, authorization unavailable, reason visible and history intact | Not executed | P0 | Negative/state | Not Run |
| TC-QG-13-001 | Approvals | Candidate change invalidates previous authorization | RC1 valid sign-off and authorization, not deployed | Sign in PM/RM; choose available RC2; enter reason; freeze baseline; inspect old decision/history; attempt confirmation | TD-06, TD-12 | Old decisions invalidated; RC2 demands fresh evidence; prior approval cannot confirm; historical record retained | Not executed | P0 | State/role | Not Run |
| TC-QG-09-001 | RTM | Separate design/execution/verification coverage | Five scoped approved requirements, independent 4/3/2 fixture | Open candidate RTM; inspect linked revisions and existing attempts; compare metrics with independent known counts | TD-09 | 80%, 60%, 40% displayed separately with scope/denominator | Not executed | P1 | Functional/calculation | Not Run |

Use additional columns or separate ledger for FR/BR/AT link, actual app build/commit, tester role, environment/fictional candidate, timestamp, evidence, defect ID, execution attempt and lane. These three are examples, not total test suite.

### 10.2 Bug report template

- Bug ID / short reproducible title:
- Module / related FR, BR, AT and TC ID:
- Severity (Critical/Major/Minor/Trivial) and priority (P0–P3):
- App build/commit, environment, browser/version and viewport:
- Role, organization/project, fictional candidate/baseline/policy (if applicable):
- Preconditions and synthetic data:
- Steps to reproduce:
- Expected result:
- Actual result:
- Reproduction frequency:
- Screenshot/video/export path (sanitized):
- Status / assignee / fixed-in app build:
- Retest result, date, regression evidence:
- Notes/limitations:

### 10.3 Daily execution report template

| Field | Value to record |
|---|---|
| Date / tester / actual app build | TBD |
| Cycle / module / environment / browser | TBD |
| Planned cases / scope | TBD |
| Passed / Failed / Blocked / Skipped / Not Run / In Progress | TBD — no actual figures |
| Accounted and pass rate | Calculation and denominator, not a guessed percentage |
| FR/BR/NFR/DEMO/AT verified | TBD; missing U/D evidence |
| New / reopened defects and risks | TBD |
| Retest status / affected regression | TBD |
| Evidence paths and limitations | TBD |
| Next testing scope | TBD |

## 11. Automation execution backlog

Suggested priorities rather than a fixed count.

| Suite | Initial candidate scenarios | Why |
|---|---|---|
| Smoke | Login/logout, valid workspace/project details, create/read case, list build, open release, gate status, report view, inbox/audit access | Catch unusable build quickly |
| RBAC/isolation | Valid/invalid project role actions, revoked member, tenant A/B bookmarked UI routes, export/download and demo privilege denial | P0 security |
| Release invariants | Candidate change, critical open/fix/retest, mandatory skip, stale evidence, independent approvals, confirmation | Core differentiator |
| Case/execution/defects | Version/frozen history, duplicate attempt/retest, close/reopen, fixed verified, duplicate count | Evidence integrity |
| RTM/report | Design/execute/verify metrics, exact threshold fixtures, report scope/empty, export safe field | Incorrect results are high risk |
| Automation (E) | Valid/malformed local sample upload, map, duplicate import, accepted mapped and wrong candidate outcomes | Protect against report inflation |
| Demo | Separate browser contexts, reset, role switch, no admin or actual owner data | Showcase safety |
| Cross-browser/accessibility | Critical E2E and role/gate flows on representative browsers/widths; keyboard and axe | Usability evidence |

Use npm + Playwright TypeScript; page objects/fixtures, semantic locators, isolated contexts, test tags and reproducible seed. Keep browser automation strictly UI-based per strategy. Test setup requiring large controlled datasets belongs to developer fixture creation (D), not hidden backend operations in UI tests. Prioritize 15–25 smoke paths, expand to 150–250 stable full-roadmap scenarios. Run affected tests after changes plus P0 regression gate, then complete planned regression at release. Collect actual HTML/JUnit reports, failures/screens, trace and browser/environment details. Do not invent results or turn flaky retries into accepted passes.

## 12. Entry/exit, suspension, resumption and sign-off

Use the strategy's entry/exit criteria. For exit validate all 109 M plus all scheduled 34 E if targeting full completion; explicitly flag deferred/unimplemented requirements. Required technical proof must exist in Lane D. Every P0 acceptance scenario passed, no unresolved Critical and no unresolved release-blocking P0 product risk, 100% required slots accounted, >=95% raw pass rate, all mandatory slots passed, <=2 open P0/P1 noncritical only with risk review; negative isolation and separation tests, current gate evaluation and approval evidence required. No protected gate fail/unknown. For early MVP, unscheduled E marked deferred, not passed.

If build smoke fails, role/isolation issue, invalid authorization, corrupted fixture, unavailable environment or quota risk: suspend affected flows, capture evidence and block dependent cases. Continue only independent safe cases. Resume when fixed build registered, evidence/fixtures re-established, related smoke/P0 passes. Do not test paid actions, stress live infrastructure, or publish protected evidence.

**Final acceptance / summary (to fill after testing):**

| Item | Outcome / evidence |
|---|---|
| Actual app build and commit | TBD |
| M/E release scope / deferred FRs | TBD |
| Total independent planned / executed / pass / fail / blocked / skipped | TBD |
| FR/BR/NFR/DEMO/AT coverage, U and D | TBD |
| P0 acceptance | TBD |
| Unresolved Critical / P0/P1 defects | TBD |
| Independent metric oracle comparison | TBD |
| Tenant isolation / separation / concurrency | TBD |
| Browser/keyboard/accessibility | TBD |
| Local technical proof and restore | TBD |
| Recruiter demo / authorized hosted smoke | TBD |
| Known limitations and owner residual risk decision | TBD |
| Product simulation QA sign-off actor / RM authorize actor | TBD — distinct synthetic identities |
| Owner's actual decision | Not evaluated (Go / No-Go after evidence) |

No-Go if any protected criterion or required evidence fails. A reduced read-only showcase can be explicitly approved with limitations if free tier does not support full demo; never claim full DEMO-02/09 or full SRS acceptance. See SRS §§6, 11 and 12 for authoritative rules.

## 13. Deliverables and evidence layout

Use versioned external project folders, e.g. testing/manual/test-cases, testing/manual/bug-reports, testing/manual/execution-reports, testing/automation, testing/reports/{build}, docs/requirements and docs/quality. Store full confidential evidence privately, redact before portfolio use. Minimum deliverables: requirement clarification log, RTM, scenario inventory, actual detailed cases, independent run record, defects with fix retest, automation reports, D evidence, accessibility/compatibility results, final approval/limitations and release evidence package.

## 14. Clarifications before testing

Confirm all DEC-01–18 from SRS with owner before finalizing expected behavior; use baseline defaults until approved change. Especially: invite-only accounts, distinct actor separation (no bypass even solo), project-wide Critical scope, formula/threshold semantics, protected gates no waiver, no result carry-forward, manual confirmation not real deploy, owner-issued recovery, optional storage/email/TOTP, demo expiration/quotas, actual public field allowlist, release E scope and timeframe, UTC/timezone. Missing attachment storage/optional email does not permit claiming screenshot/notification capability passed. Add explicit coverage/notes for implementation decisions. Record unresolved ambiguities as test design blockers rather than guessing expected behavior.

## 15. Requirement-level coverage control appendices

The following registers are pre-populated from the verified SRS. They are planning indexes, not actual test cases or completed executions. For each requirement create one or more detailed TC IDs from matching module families, update design/execution evidence in an independent RTM, and record exact lane result. Where an acceptance criterion explicitly includes backend controls, technical evidence is required even if its UI behavior passes.

### Appendix A — Functional requirement coverage index

| SRS FR | Phase | Planned family | Priority | Lane | Acceptance reference (SRS) | Status |
|---|---|---|---|---|---|---|
| FR-01-01 | M | SC-01-01 | P0 | U+D | Duplicate normalized email is rejected; invalid fields are identified; passwords are not returned. | Not Run |
| FR-01-02 | M | SC-01-02 | P0 | U | Correct credentials establish a session; wrong credentials return a generic error; suspended user cannot sign in. | Not Run |
| FR-01-03 | M | SC-01-01, SC-01-08 | P0 | U+D | Boundary values are checked server-side and no plaintext password is persisted. | Not Run |
| FR-01-04 | M | SC-01-03, SC-01-08 | P0 | U+D | A used/revoked refresh credential cannot create a new session; concurrent refresh has at most one accepted rotation. | Not Run |
| FR-01-05 | M | SC-01-04 | P0 | U+D | A used/expired token fails; token is not logged; no account-existence disclosure on recovery request. | Not Run |
| FR-01-06 | M | SC-01-05 | P0 | U+D | User cannot change another profile; wrong current password blocks change. | Not Run |
| FR-01-07 | M | SC-01-05, SC-01-02 | P0 | U+D | A suspended membership cannot continue protected activity even using a previously valid token. | Not Run |
| FR-01-08 | M | SC-01-06 | P0 | U+D | Role selection creates isolated sample scope; PA/OA privileges are not offered to public visitors. | Not Run |
| FR-01-09 | E | SC-01-07 | P1 | U+D | Expired challenges fail; recovery code works once; enabling/disabling is audited. | Not Run |
| FR-02-01 | M | SC-02-01 | P1 | U | Duplicate slug fails; owner becomes OA; suspended organization cannot mutate data. | Not Run |
| FR-02-02 | M | SC-02-02 | P0 | U+D | Accepted invitation links cannot be reused; wrong intended identity is rejected. | Not Run |
| FR-02-03 | M | SC-02-03 | P0 | U+D | Only OA can grant or revoke project roles; grants outside tenant fail. | Not Run |
| FR-02-04 | M | SC-02-04 | P0 | U+D | Switching clears scoped cached data; a revoked workspace cannot be opened by direct URL. | Not Run |
| FR-02-05 | M | SC-02-04 | P0 | U+D | Substituting a different tenant/project/resource ID yields no data disclosure. | Not Run |
| FR-02-06 | M | SC-02-05 | P0 | U+D | Concurrent removal attempts leave at least one active OA. | Not Run |
| FR-02-07 | M | SC-02-06 | P0 | U+D | Deactivated user loses current access; earlier action records remain attributed. | Not Run |
| FR-02-08 | E | SC-02-07 | P0 | U+D | A custom template cannot grant cross-tenant access or authorize a self-approval. | Not Run |
| FR-03-01 | M | SC-03-01 | P1 | U+D | Duplicate key in the same tenant fails; same key in another tenant is allowed. | Not Run |
| FR-03-02 | M | SC-03-02 | P0 | U+D | Unauthorized user cannot add or alter membership. | Not Run |
| FR-03-03 | M | SC-03-03 | P1 | U | Archived module cannot be selected for new artifacts; historical links remain valid. | Not Run |
| FR-03-04 | M | SC-03-04 | P1 | U+D | On Hold is read-only except resuming/administration; Archived prevents new work. | Not Run |
| FR-03-05 | M | SC-03-05 | P1 | U | Counts and actions reflect only accessible scope; empty state is displayed correctly. | Not Run |
| FR-03-06 | M | SC-03-04 | P1 | U+D | Archived project is excluded from default active listing and remains accessible to authorized users. | Not Run |
| FR-03-07 | E | SC-03-06 | P2 | U | Milestone dates are validated; dependencies cannot cross project boundaries. | Not Run |
| FR-04-01 | M | SC-04-01 | P1 | U+D | Required fields are validated; key is unique and immutable. | Not Run |
| FR-04-02 | M | SC-04-02 | P0 | U+D | Only PM/QL can approve; author cannot approve own revision; invalid transitions fail. | Not Run |
| FR-04-03 | M | SC-04-03 | P0 | U+D | Editing approved acceptance criteria creates a distinct revision; past approval remains attributable only to old revision. | Not Run |
| FR-04-04 | M | SC-04-04 | P0 | U+D | Duplicate link fails; cross-project and archived/unapproved targets are rejected for new trace links. | Not Run |
| FR-04-05 | M | SC-04-04 | P0 | U+D | Old execution evidence remains visible, but a pending release using superseded scope is marked stale until reconciled. | Not Run |
| FR-04-06 | M | SC-04-05 | P2 | U | Filters can combine; empty results are distinguishable from loading/error. | Not Run |
| FR-04-07 | M | SC-04-06 | P1 | U+D | Archival does not remove historical trace rows; pending release scope requires explicit resolution. | Not Run |
| FR-04-08 | E | SC-04-07 | P1 | U+D | Self/circular dependency rejected; authorized download only. | Not Run |
| FR-05-01 | M | SC-05-01 | P1 | U | End date precedes start date or missing scope: reject. | Not Run |
| FR-05-02 | M | SC-05-02 | P0 | U+D | Nonmembers cannot be assigned; author cannot approve own plan. | Not Run |
| FR-05-03 | M | SC-05-03 | P1 | U | Active plan requires approval; archived plan cannot start new cycles. | Not Run |
| FR-05-04 | M | SC-05-04 | P0 | U+D | Progress updates after results; no out-of-project cycle can be attached. | Not Run |
| FR-05-05 | M | SC-05-04 | P0 | U+D | A later plan edit cannot change a running cycle's frozen membership. | Not Run |
| FR-05-06 | M | SC-05-05 | P1 | U | Completion blocked with active cycle; cancellation reason shown. | Not Run |
| FR-05-07 | E | SC-05-06 | P2 | U | Score derives from configured scale, not fabricated measurements. | Not Run |
| FR-06-01 | M | SC-06-01 | P1 | U+D | Unique names within parent; moving folder beneath itself/descendant fails. | Not Run |
| FR-06-02 | M | SC-06-02 | P1 | U | Required title, at least one step and expected result; valid enum inputs. | Not Run |
| FR-06-03 | M | SC-06-03 | P0 | U+D | QL can approve another author's submitted version; a rejected version requires correction/review. | Not Run |
| FR-06-04 | M | SC-06-03 | P0 | U+D | Editing approved v1 creates draft v2; v1 execution steps do not change. | Not Run |
| FR-06-05 | M | SC-06-04 | P1 | U+D | Cloning does not copy execution outcomes or duplicate an ID. | Not Run |
| FR-06-06 | M | SC-06-05 | P0 | U+D | Same pair is unique; link removal preserves prior release snapshot. | Not Run |
| FR-06-07 | M | SC-06-05 | P0 | U+D | Existing active/historical scope continues to show original version and archive warning. | Not Run |
| FR-06-08 | E | SC-06-06 | P1 | U+D | Updating a shared step does not change old case snapshots; parameter combinations are uniquely identified. | Not Run |
| FR-06-09 | E | SC-06-07 | P1 | U+D | No mutation on invalid preview; confirm resolves duplicate keys explicitly; export respects scope. | Not Run |
| FR-06-10 | E | SC-06-08 | P1 | U+D | Duplicate ambiguous mapping is rejected; outdated mapping is flagged for review. | Not Run |
| FR-07-01 | M | SC-07-01 | P0 | U+D | Invalid or cross-project references fail; release cycle candidate matches release baseline. | Not Run |
| FR-07-02 | M | SC-07-01 | P0 | U+D | Duplicate slot within cycle is rejected; archived or unreviewed versions excluded. | Not Run |
| FR-07-03 | M | SC-07-02 | P1 | U | New slot is Not Run; terminal result records tester, time, build, environment and actual result. | Not Run |
| FR-07-04 | M | SC-07-03 | P0 | U+D | Blank required evidence is rejected; mandatory skip never satisfies mandatory test gate. | Not Run |
| FR-07-05 | M | SC-07-04 | P0 | U+D | Failed then passed attempts both visible; latest accepted result is unambiguous. | Not Run |
| FR-07-06 | M | SC-07-04 | P0 | U+D | Other user or stale update rejected; reason and audit retained. | Not Run |
| FR-07-07 | M | SC-07-05 | P1 | U+D | Linked defect inherits case/version, build, environment and attempt references; no duplicate counting. | Not Run |
| FR-07-08 | M | SC-07-06 | P0 | U+D | Closed cycle disallows direct result edits; reopen by QL records reason and invalidates affected authorization. | Not Run |
| FR-07-09 | M | SC-07-07 | P0 | U+D | Figures follow BR-12 through BR-17, including empty denominator handling. | Not Run |
| FR-07-10 | E | SC-07-08 | P1 | U+D | Unauthorized rows not changed; report lists accepted and rejected rows without duplicate attempts. | Not Run |
| FR-08-01 | M | SC-08-01 | P1 | U+D | Invalid required data fails; linked execution fields remain traceable. | Not Run |
| FR-08-02 | M | SC-08-01 | P1 | U+D | Cross-project links rejected; one defect may relate to multiple attempts without duplicate open count. | Not Run |
| FR-08-03 | M | SC-08-02 | P0 | U+D | Invalid transition (New directly to Closed) returns conflict; visible actions match role. | Not Run |
| FR-08-04 | M | SC-08-03 | P0 | U+D | Duplicate must link a same-project canonical defect; self/cyclic duplicate link fails. | Not Run |
| FR-08-05 | M | SC-08-04 | P0 | U | Fixed status alone remains unresolved; build and fix notes required before Ready for Retest. | Not Run |
| FR-08-06 | M | SC-08-05 | P0 | U+D | Verification evidence required; only successful verification permits Verified/Closed. | Not Run |
| FR-08-07 | M | SC-08-06 | P0 | U+D | Reopened critical before deployment invalidates authorization atomically. | Not Run |
| FR-08-08 | M | SC-08-07 | P1 | U | Sorting and filters produce matching project-only results. | Not Run |
| FR-08-09 | E | SC-08-08 | P1 | U | Dragging to unauthorized state fails; aging calculated with defined timestamps. | Not Run |
| FR-09-01 | M | SC-09-01 | P1 | U | Each row identifies exact revision and test version or Uncovered. | Not Run |
| FR-09-02 | M | SC-09-02 | P0 | U+D | Linked but unexecuted case is designed, not executed/passed. | Not Run |
| FR-09-03 | M | SC-09-03 | P0 | U+D | Requirement with superseded linked case is marked stale; past result remains accessible. | Not Run |
| FR-09-04 | M | SC-09-04 | P0 | U+D | Cross-tenant links cannot be opened or inferred. | Not Run |
| FR-09-05 | M | SC-09-02 | P0 | U+D | 4 covered of 5 = 80%; empty scope cannot become 100%. | Not Run |
| FR-09-06 | E | SC-09-05 | P1 | U+D | Export matches filtered authorized scope and contains no confidential data from other projects. | Not Run |
| FR-10-01 | M | SC-10-01 | P1 | U+D | Names unique within project; invalid/unsafe URLs rejected; no automatic fetch by backend. | Not Run |
| FR-10-02 | M | SC-10-02 | P1 | U+D | Same project/build key cannot be registered twice; correcting notes does not change identity. | Not Run |
| FR-10-03 | M | SC-10-03 | P0 | U+D | A run requires an available build deployed to its selected environment. | Not Run |
| FR-10-04 | M | SC-10-04 | P0 | U | Fix links require same project; open defects remain open until QA verifies. | Not Run |
| FR-10-05 | M | SC-10-05 | P0 | U+D | Retired build cannot become a new candidate; pending authorization is invalidated if required environment is retired. | Not Run |
| FR-10-06 | M | SC-10-03 | P0 | U+D | Registering a build does not claim it has actually deployed; developer records availability. | Not Run |
| FR-10-07 | E | SC-10-06 | P1 | U+D | Replayed event does not create additional build; unknown project or invalid credentials rejected. | Not Run |
| FR-11-01 | M | SC-11-01 | P1 | U | Duplicate release key fails; release scope must belong to project. | Not Run |
| FR-11-02 | M | SC-11-02 | P0 | U+D | Candidate must be available in selected environment; old scope snapshot is retained. | Not Run |
| FR-11-03 | M | SC-11-02 | P0 | U+D | Other-build or wrong-environment results cannot satisfy current gate. | Not Run |
| FR-11-04 | M | SC-11-03 | P0 | U+D | Only authorized actions shown; direct invalid state-transition request rejected. | Not Run |
| FR-11-05 | M | SC-11-04 | P0 | U+D | Previous candidate decisions remain visible but unusable for the new candidate. | Not Run |
| FR-11-06 | M | SC-11-05 | P0 | U+D | No approved current evaluation: confirmation rejected. Confirmation records an external action, does not execute deployment. | Not Run |
| FR-11-07 | M | SC-11-06 | P1 | U+D | Cancelled release cannot authorize/confirm; rollback preserves original release record. | Not Run |
| FR-11-08 | M | SC-11-06 | P1 | U+D | Issues discovered after deployment are reflected in review history, not retroactively erased or marked never released. | Not Run |
| FR-11-09 | E | SC-11-07 | P0 | U+D | Callback must match authorized candidate and idempotency key; replay does not change evidence. | Not Run |
| FR-12-01 | M | SC-12-01 | P0 | U+D | Unknown metric/operator, invalid unit or threshold is rejected; published version cannot be edited in place. | Not Run |
| FR-12-02 | M | SC-12-02 | P0 | U+D | Any failed/unknown blocking rule produces Blocked; advisory failure is displayed but does not by itself block. | Not Run |
| FR-12-03 | M | SC-12-02 | P0 | U+D | Computed values follow Section 6; missing required evidence returns Unknown and blocks. | Not Run |
| FR-12-04 | M | SC-12-03 | P0 | U+D | Historical snapshot can be reopened without recomputing from today's data. | Not Run |
| FR-12-05 | M | SC-12-04 | P0 | U+D | Release dashboard shows stale/blocked until current evaluation is available; approval transaction rechecks authoritative data. | Not Run |
| FR-12-06 | M | SC-12-04 | P0 | U+D | Re-evaluation on unchanged evidence yields identical outcomes; separate evaluation records may exist. | Not Run |
| FR-12-07 | M | SC-12-05 | P0 | U+D | Attempt to change maximum open critical from 0 to 1 in protected rule is rejected. | Not Run |
| FR-12-08 | M | SC-12-06 | P0 | U+D | 94.99% fails a ≥95% rule; exact 95% passes. | Not Run |
| FR-12-09 | E | SC-12-07 | P0 | U+D | Empty groups, cycles, invalid enum and excessive complexity rejected; OR with one true leaf passes. | Not Run |
| FR-12-10 | E | SC-12-08 | P0 | U+D | Simulated eligible status cannot be used for real sign-off. | Not Run |
| FR-12-11 | E | SC-12-08 | P0 | U+D | Acknowledgement never changes protected/blocking outcomes or makes stale evidence current. | Not Run |
| FR-13-01 | M | SC-13-01 | P0 | U+D | A failed or unknown gate returns blocked reason and stores no active approval. | Not Run |
| FR-13-02 | M | SC-13-02 | P0 | U+D | Reviewer must be authorized and not candidate submitter; selected evidence fingerprint must match latest authoritative state. | Not Run |
| FR-13-03 | M | SC-13-03 | P0 | U+D | RM cannot be QA sign-off actor or candidate submitter, even with overlapping roles. | Not Run |
| FR-13-04 | M | SC-13-04 | P0 | U+D | Approval history persists; old decision cannot authorize new evidence. | Not Run |
| FR-13-05 | M | SC-13-05 | P0 | U+D | A simultaneous critical defect/release authorization cannot leave an invalid candidate marked authorized. | Not Run |
| FR-13-06 | M | SC-13-06 | P0 | U+D | Authorized → Released only after valid confirmation; no implicit deployment. | Not Run |
| FR-13-07 | M | SC-13-06 | P0 | U+D | User understands why action is unavailable; no hidden bypass through direct API. | Not Run |
| FR-13-08 | E | SC-13-07 | P1 | U+D | Expired or conflicting delegation fails; original authority and acting approver recorded. | Not Run |
| FR-14-01 | M | SC-14-01 | P1 | U | Affected cases appear with explicit reason; unrelated cases are not silently marked impacted. | Not Run |
| FR-14-02 | M | SC-14-01 | P1 | U | Updated requirement cannot receive current credit from an obsolete trace link. | Not Run |
| FR-14-03 | M | SC-14-02 | P0 | U+D | Excluded mandatory case cannot bypass protected gate; review decisions logged. | Not Run |
| FR-14-04 | M | SC-14-03 | P0 | U+D | Historical pass is visible but does not count as current candidate pass. | Not Run |
| FR-14-05 | E | SC-14-04 | P1 | U+D | Repeated/cyclic dependency does not hang or duplicate suggested cases. | Not Run |
| FR-14-06 | E | SC-14-04 | P1 | U+D | Suggested ordering is deterministic and explainable; no claim of automatic code understanding. | Not Run |
| FR-15-01 | E | SC-15-01 | P0 | U+D | Valid bounded report imports; malformed or oversized reports rejected safely; XML external entities disabled. | Not Run |
| FR-15-02 | E | SC-15-02 | P0 | U+D | Missing/ambiguous build or environment marks run unmatched, not release evidence. | Not Run |
| FR-15-03 | E | SC-15-02 | P0 | U+D | Unknown/multiple mappings are quarantined as unmapped; they do not count toward evidence. | Not Run |
| FR-15-04 | E | SC-15-03 | P0 | U+D | Identical retry returns existing run; same run key with different content conflicts. | Not Run |
| FR-15-05 | E | SC-15-04 | P0 | U+D | Duplicate import, unaccepted mapping and wrong candidate cannot inflate pass rate. | Not Run |
| FR-15-06 | E | SC-15-05 | P0 | U+D | Revoked/expired token fails; token value is shown only at creation. | Not Run |
| FR-15-07 | E | SC-15-06 | P1 | U+D | One outcome or insufficient comparable runs is not flagged; definition shown. | Not Run |
| FR-15-08 | E | SC-15-07 | P0 | U+D | Report is stored safely; uploader cannot cause remote command execution. | Not Run |
| FR-16-01 | M | SC-16-01 | P0 | U+D | Same scope produces same numbers in list/detail/report; all denominators shown. | Not Run |
| FR-16-02 | M | SC-16-01 | P0 | U+D | Changing scope refreshes charts/tables; empty data is N/A not fabricated zero-percent success. | Not Run |
| FR-16-03 | M | SC-16-02 | P1 | U+D | Export reflects scope; spreadsheet formula injection mitigated; unauthorized rows omitted. | Not Run |
| FR-16-04 | M | SC-16-03 | P0 | U | One protected failure presents Blocked even if 99% gates pass. | Not Run |
| FR-16-05 | E | SC-16-04 | P1 | U | Package references immutable snapshots; marks stale decisions clearly. | Not Run |
| FR-16-06 | E | SC-16-05 | P2 | U+D | Metric definitions/time ranges shown; small sample/empty denominators handled. | Not Run |
| FR-16-07 | E | SC-16-06 | P0 | U+D | Public API exposes only allowlisted sanitized metrics and timestamps; internal IDs, names, files and tokens excluded. | Not Run |
| FR-16-08 | E | SC-16-06 | P0 | U+D | Snapshot clearly states generation date and project release; no sample data misrepresented as actual QA. | Not Run |
| FR-17-01 | M | SC-17-01 | P1 | U+D | Intended active recipients only; repeated same event deduplicated by recipient/event key. | Not Run |
| FR-17-02 | M | SC-17-02 | P1 | U+D | Count updates correctly across pagination; unauthorized notifications unavailable. | Not Run |
| FR-17-03 | M | SC-17-03 | P1 | U+D | Same-project authorization required; comment text cannot execute scripts. | Not Run |
| FR-17-04 | M | SC-17-03 | P1 | U+D | Edited marker/history available; restricted actions audited. | Not Run |
| FR-17-05 | E | SC-17-04 | P2 | U | Nonmember mentions not notified; preferences honored for non-critical categories. | Not Run |
| FR-17-06 | E | SC-17-05 | P2 | U+D | Email unavailability does not block core workflow; failures visible, not silently retried indefinitely. | Not Run |
| FR-18-01 | M | SC-18-01 | P0 | U+D | Actor/system, target, action, tenant/project, UTC time, reason and safe before/after references stored. | Not Run |
| FR-18-02 | M | SC-18-02 | P0 | U+D | Failed mutation produces no false successful audit record; if audit insert fails, protected mutation rolls back. | Not Run |
| FR-18-03 | M | SC-18-03 | P0 | U+D | Attempts to modify history rejected; auditor from another tenant sees no events. | Not Run |
| FR-18-04 | M | SC-18-04 | P1 | U | Results scoped and stable; historical actor remains identifiable after membership removal. | Not Run |
| FR-18-05 | M | SC-18-05 | P0 | U+D | Sensitive fields do not appear in exported or displayed audit entries. | Not Run |
| FR-18-06 | E | SC-18-06 | P1 | U+D | Export includes range and generated time; checksum verification flags altered package, not a claim of tamper-proof storage. | Not Run |

### Appendix B — Business rule checklist

| BR | Rule (SRS) | Planned coverage | Lane | Status |
|---|---|---|---|---|
| BR-01 | Every tenant-owned object has organization scope, and every project-owned object has project scope. Resource authorization is checked on every operation, including bulk actions and downloads. | SC-02-04; all resource families | U+D | Not Run |
| BR-02 | Human-readable identifiers (REQ, TC, BUG, PLAN, REL) are unique within the relevant project, generated atomically and never reused. Internal IDs are opaque UUIDs. | SC-03-01, SC-06-04, SC-08-01, SC-11-01 | U+D | Not Run |
| BR-03 | Dates/times are stored in UTC, displayed using user/project timezone (default Asia/Dhaka for demo). Server time decides deadlines and actions. | SC-05-01, SC-10-03, SC-18-04 | U+D | Not Run |
| BR-04 | Historical approved revisions, attempts, decisions and evaluations are immutable. New records supersede rather than overwrite evidence. | SC-04-03, SC-06-03, SC-07-04, SC-12-03, SC-13-04 | U+D | Not Run |
| BR-05 | Archived items cannot be selected for new work; referenced records are retained. Historical display includes archive state. Pending baselines affected by material archive changes become stale. | SC-03-04, SC-04-06, SC-06-05, SC-10-05 | U+D | Not Run |
| BR-06 | The author of an approved requirement, plan or case revision cannot be its reviewer; the candidate build submitter cannot sign off/authorize; QL and RM actors must differ. Multiple roles never bypass restrictions. | SC-04-02, SC-05-02, SC-06-03, SC-13-02/03 | U+D | Not Run |
| BR-07 | Null/empty, not-run, failed, blocked, stale and skipped evidence are distinct. A test case definition is not itself an execution. | SC-07-02/03/07, SC-09-03 | U+D | Not Run |
| BR-08 | A release has one active baseline revision defining candidate build, required target test environment, approved requirement revision IDs, reviewed case version IDs, canonical slots, defect scope and policy version. Retired baselines remain historical. | SC-11-02/04 | U+D | Not Run |
| BR-09 | Material changes to relevant requirement/case links, selected case versions, results, relevant defect state/severity/priority, baseline, policy or deployment availability increment readiness revision and invalidate pending approval; comments/display-only edits do not. Evidence from another candidate is never implicitly carried forward. | SC-12-04, SC-13-04 | U+D | Not Run |
| BR-10 | A released record cannot be retroactively changed back into an unreleased state. Later issues are recorded as post-release findings or rollback; pre-release decisions remain historical. | SC-11-06 | U+D | Not Run |
| BR-11 | A critical defect is relevant if associated with release scope, current candidate, scoped requirement/module, or a project-wide critical flag. For MVP, every unresolved project critical defect is conservatively relevant unless resolved/validly rejected/merged. A release-associated critical defect cannot be waived/deferred out of evaluation. | SC-08-03/06, SC-12-02/05 | U+D | Not Run |
| BR-12 | Define canonical slot as a required planned test execution instance for exact case version, dataset key (default when unparameterized), target environment and test category. Same case may intentionally have distinct Smoke/Regression slots; duplicate attempts never add slots. Multiple cycles may reference a slot but only the frozen baseline canonical mapping counts. | SC-07-01/07 | U+D | Not Run |
| BR-13 | For each slot, use its latest accepted attempt on the current candidate and required environment. Attempts created earlier on other builds or with wrong mapping never count. Beginning an explicit retest marks the slot In Progress, supersedes its previous current outcome for gate purposes, and invalidates pending decisions; the previous attempt is retained in history. If no accepted terminal attempt exists, classify as Not Run or In Progress. | SC-07-04, SC-11-02 | U+D | Not Run |
| BR-14 | A Skipped slot is permissible for completion/exclusion from pass denominator only if non-mandatory, not a protected/required scenario, and QL explicitly approves skip reason against current candidate. Otherwise it is unresolved and stays in denominator. | SC-07-03 | U+D | Not Run |
| BR-15 | Completion = terminal accounted slots / total slots × 100; terminal accounted = Passed + Failed + Blocked + approved optional Skipped. Blocked is an accounted result but is not success. | SC-07-07, SC-12-06 | U+D | Not Run |
| BR-16 | Pass rate = Passed / (total scoped slots − approved optional Skipped) × 100. Failed, Blocked, Not Run, In Progress and unapproved skip remain in denominator. No eligible slots gives N/A, not 100%. All mandatory slots must pass irrespective of aggregate rates. | SC-07-07, SC-12-06 | U+D | Not Run |
| BR-17 | Requirement design coverage = scoped approved requirement revisions with at least one valid reviewed, current trace-linked scoped case version / all scoped approved requirements × 100. Execution coverage = requirements with ≥1 valid terminal non-skipped attempt / same denominator. Verification coverage = requirements with at least one accepted passing linked slot, all linked mandatory slots passed and all remaining linked slots passed or approved optional skipped / same denominator. Empty denominator → N/A. | SC-09-02/03, SC-16-01 | U+D | Not Run |
| BR-18 | An unresolved defect is any defect not Verified, Closed, validly Rejected or validly Duplicate of a canonical ticket. Deferred, Fixed and Ready for Retest remain unresolved. Critical cannot be Deferred. A duplicate canonical defect remains counted once; rejection/duplicate requires documented review. | SC-08-03/04/05/06 | U+D | Not Run |
| BR-19 | Gate evaluation has PASS, FAIL or UNKNOWN (missing/invalid evidence); UNKNOWN on any blocking rule blocks. Protected checks apply independently of configurable OR groups. | SC-12-02/07 | U+D | Not Run |
| BR-20 | Sign-off/authorization is evidence-bound, not merely release-bound. Each decision stores baseline revision, policy revision, evaluation ID, readiness revision/fingerprint, decision actor and time. | SC-13-02/03/04 | U+D | Not Run |
| BR-21 | Competing evidence changes and approval/deployment operations serialize against the same release readiness lock or equivalent serializable transaction; stale revision conflict returns a refresh instruction. If many relevant releases are impacted, lock in stable order and retry bounded serialization conflicts. | SC-07-04, SC-13-05 | U+D | Not Run |
| BR-22 | Repeated imports, accepted execution attempts, deployment callbacks and destructive transitions use unique idempotency keys or optimistic version checks as applicable. A conflicting replay must not mutate twice. | SC-07-04/08, SC-15-03, SC-11-05/07 | U+D | Not Run |
| BR-23 | The owner may publish real aggregate QA snapshots only after explicit review and sanitization; demo data is labeled fictional and never included in portfolio achievement metrics. | SC-16-06, E2E-13/14 | U+D | Not Run |
| BR-24 | Requests, exports, uploads and public demo quotas are bounded. When free allowances are exhausted, disable optional features or pause showcase rather than incur charges. | C7, C8; DEMO-04/08 | U+D | Not Run |
| BR-25 | Every required data change must either fully succeed or roll back, including audit on protected actions. A failure may not leave authorization marked active against changed evidence. | SC-13-05, SC-18-02 | U+D | Not Run |

### Appendix C — Non-functional requirements verification register

| NFR | Phase | Lane | Required proof | Status |
|---|---|---|---|---|
| NFR-01 | M | U+D | Scope test in each module; D direct unauthorized request/file/export/write checks. | Not Run |
| NFR-02 | M | U+D | U login expiry/revoke; D HTTPS, secure cookie/lifetime/active session enforcement. | Not Run |
| NFR-03 | M | U+D | U logout/back/revoked view and concurrent session; D rotation/reuse CSRF/Origin/CORS/headers. | Not Run |
| NFR-04 | M | U+D | U safe local rate-feedback; D bounded local limits with controlled fixture; no hosted exhaustion. | Not Run |
| NFR-05 | M | U+D | U immutable history, stale race observation; D constraints/transactions/atomic concurrency. | Not Run |
| NFR-06 | M | D | Local prescribed dataset and 5 active users; record p95 list/detail <=750ms and eval <=2s. | Not Run |
| NFR-07 | M | U+D | Warm user interactions target <=3s; report cold start separately; D timing/environment evidence. | Not Run |
| NFR-08 | M | U+D | U list/search/export limit behavior; D server request bounds and safe query/export limits. | Not Run |
| NFR-09 | M | U | Manual keyboard/focus/labels/status/contrast and axe core journeys; report limits. | Not Run |
| NFR-10 | M | U | Chromium, Firefox, WebKit; 360x800 / 768x1024 / 1440x900, record blocked engines. | Not Run |
| NFR-11 | M | U+D | U retry/stale/failure feedback/no visible duplicate; D deterministic interruption/idempotency. | Not Run |
| NFR-12 | M | D | Module boundaries, npm lockfiles, lint/type checks, unit evidence. | Not Run |
| NFR-13 | M | U+D | U stable selectors/seeds, isolated sessions; D fixture/clock abstraction and environment proof. | Not Run |
| NFR-14 | M | D | Structured diagnostic logs, safe health/error details; not manual QA server-log inspection. | Not Run |
| NFR-15 | M | D | Clean local npm setup/migration/seed, supported environment docs, no hardwired provider. | Not Run |
| NFR-16 | M | U+D | U fictional demo/private file/public report checks; D secret scan, scoped enforcement. | Not Run |
| NFR-17 | M | D | Document and execute isolated backup/restore drill, report exact outcome; no live reset. | Not Run |
| NFR-18 | M | U+D | U graceful reduced demo/optional feature absence; D no paid dependency/provision verification. | Not Run |
| NFR-19 | E | D | Local bounded import 5000/export 10000 target <=30s; record size/timing and limit tests. | Not Run |
| NFR-20 | M | D | Lockfile/npm ci and dependency scan, investigate high/critical findings and secrets. | Not Run |
| NFR-21 | M | D | Commit/build/test binding, migration review/single controlled rollout and fail prevents authorization. | Not Run |
| NFR-22 | M | U+D | U denominator/status/date/stale label and independent expected counts; D oracle exact metrics. | Not Run |

### Appendix D — Recruiter demo requirements

| DEMO | Lane | Cycle | Planned verification | Status |
|---|---|---|---|---|
| DEMO-01 | U | C0/C8 | Open seeded fictional project; count expected scope/builds/releases and labels. | Not Run |
| DEMO-02 | U+D | C8 | Two separate contexts and separate demo actors; role switching, isolation, no global shared editable account. | Not Run |
| DEMO-03 | U+D | C1/C8 | Restricted admin/invite/export/public publish/integration/role escalation denied without foreign data. | Not Run |
| DEMO-04 | U+D | C8 | Configured expiry and session cap on safe local fixtures; D clock/quota checks, no live exhaustion. | Not Run |
| DEMO-05 | U+D | C8 | Reset with confirmation only own demo; previous context inaccessible; old actual evidence unchanged. D cleanup safety. | Not Run |
| DEMO-06 | U+D | C8 | Confirmation labeled fictional, no real payment/email/deploy/remote fetch; D verify disabled connectors. | Not Run |
| DEMO-07 | U+D | C5/C8 | Approved owner evidence independent from demo edits, private data excluded. | Not Run |
| DEMO-08 | U+D | C7/C8 | Cold start/temporary unavailable/quota UI with wait/retry/fallback; D controlled fault local. | Not Run |
| DEMO-09 | U | C6/C8 | Distinct actors perform checkout fail → critical bug → RC2 → retest → sign-off → authorize → simulated confirmation. | Not Run |

### Appendix E — All 45 high-risk SRS acceptance scenarios

For U+D rows, the UI-visible portion is executed via UI and the technical claim is verified separately by the developer. D-only rows are not manual UI tests. Exact SRS references and expected acceptance retained.

| AT ID | Trace | Scenario | Expected result | Priority | Lane | Cycle | Status |
|---|---|---|---|---|---|---|---|
| AT-01 | FR-01-02/04/07 | Login, logout, refresh reuse and suspended account | Valid session only; revoked credentials rejected | P0 | U+D | C1 | Not Run |
| AT-02 | FR-02-05, BR-01 | Tenant A substitutes tenant B IDs in all visible routes and direct API | No unauthorized data read/write, search or download | P0 | U+D | C1 | Not Run |
| AT-03 | FR-02-06 | Concurrent last-admin removals | At least one active OA remains | P1 | U+D | C1 | Not Run |
| AT-04 | FR-03-04/06 | Archive project with active release or open cycle | Block archive until resolved; history preserved | P1 | U | C1 | Not Run |
| AT-05 | FR-04-03/05 | Approve revised requirement after prior execution | New revision, stale links/authorization, historical evidence intact | P0 | U+D | C2/C4 | Not Run |
| AT-06 | FR-06-03/04 | Author tries to approve own case; then another QL reviews | Self-review denied; independent review accepted | P0 | U+D | C2 | Not Run |
| AT-07 | FR-06-04, FR-07-02 | Case edited after active cycle freeze | Old steps/results unchanged, new revision requires review | P0 | U+D | C2/C3 | Not Run |
| AT-08 | FR-07-03/05 | Fail then pass on retest | Two attempts; latest accepted outcome counted once | P0 | U | C3 | Not Run |
| AT-09 | FR-07-06, BR-21/22 | Concurrent updates from two testers using same revision | Exactly one accepted current update or conflict; no duplicate slot | P0 | U+D | C3 | Not Run |
| AT-10 | FR-07-04, BR-14/16 | Mandatory skipped and optional approved/unapproved skipped | Mandatory gate fails; only approved optional excluded | P0 | U+D | C3/C4 | Not Run |
| AT-11 | FR-07-09 | Zero tests, all optional approved skips | N/A pass rate, protected gate blocked | P0 | U+D | C3/C4 | Not Run |
| AT-12 | FR-08-03/05 | New defect marked Closed by DEV; fixed but not verified | Invalid transition denied; Fixed remains unresolved | P0 | U+D | C3 | Not Run |
| AT-13 | FR-08-06/07 | Retest fails after fix, critical reopened | History and readiness reflect reopened critical | P0 | U+D | C3/C4 | Not Run |
| AT-14 | FR-08-04, BR-18 | Critical duplicate linked to lower-severity canonical defect | No reduction of critical exposure without escalation/review | P0 | U+D | C3 | Not Run |
| AT-15 | FR-09-02/05 | 4/5 designed, 3/5 executed, 2/5 verified | 80%, 60%, 40% separately displayed for constructed data | P1 | U+D | C2/C3 | Not Run |
| AT-16 | FR-10-03, FR-11-03 | Passing attempt belongs to RC1 or wrong environment | Not counted toward RC2 authorization | P0 | U+D | C3/C4 | Not Run |
| AT-17 | FR-12-08, BR-16 | Raw rate 94.99%, 95%, 95.01% | Fail, Pass, Pass respectively; no rounding bypass | P0 | U+D | C4 | Not Run |
| AT-18 | FR-12-02/07 | All optional gates pass, one protected failure | Blocked; protected policy not configurable away | P0 | U+D | C4 | Not Run |
| AT-19 | FR-12-03/04 | Required regression category has zero slots | UNKNOWN and Blocked with reason | P0 | U+D | C4 | Not Run |
| AT-20 | FR-12-01/09 | Invalid metric, empty group and nested AND/OR boundary (E) | Validation rejects malformed configuration; proper truth table | P1 | U+D | C4/C5 | Not Run |
| AT-21 | FR-13-03, BR-06 | Same person holds DEV/QL/RM roles | Candidate author and QL/RM same-person approvals denied | P0 | U+D | C4 | Not Run |
| AT-22 | FR-13-04/05 | QL approval races with new critical defect | Final committed state has no valid approval against changed evidence | P0 | U+D | C4/C6 | Not Run |
| AT-23 | FR-13-04 | New active policy after sign-off | Invalidated decision, re-evaluation with new baseline required | P0 | U+D | C4 | Not Run |
| AT-24 | FR-13-05/06 | Deployment confirmation races with candidate/defect update | Only valid ordering accepted; no stale authorization | P0 | U+D | C4/C6 | Not Run |
| AT-25 | FR-11-08, BR-10 | Defect appears after real/simulated release | Linked post-release issue; historical deployment remains | P1 | U | C4/C6 | Not Run |
| AT-26 | FR-14-01/03 | Change requirement with linked cases and unrelated modules | Explicit reasons and correct regression suggestion scope | P1 | U | C5 | Not Run |
| AT-27 | FR-15-04 (E) | Identical CI report replay then conflicting content | Dedup first replay; 409 differing payload; no inflated results | P0 | U+D | C5 | Not Run |
| AT-28 | FR-15-03/05 (E) | Unknown external test and wrong build | Unmapped/quarantined; not gate evidence | P0 | U+D | C5 | Not Run |
| AT-29 | FR-16-03 | CSV formula-leading value and unauthorized project scope | Safe text export; no foreign rows | P1 | U+D | C5 | Not Run |
| AT-30 | FR-16-07/08 (E), DEMO-07 | Publish reviewed real QA summary then edit demo | Public aggregate unchanged; no internal/user data | P0 | U+D | C5/C8 | Not Run |
| AT-31 | FR-17-01/02 | Role reassigned and event retried | One notification per intended authorized recipient; accurate unread count | P1 | U+D | C5 | Not Run |
| AT-32 | FR-18-02/03 | Protected update fails or audit write fails; try edit audit | Rollback atomic; audit immutable | P0 | U+D | C5/C6 | Not Run |
| AT-33 | DEMO-02/05 | Two recruiters edit same fictional case in separate sessions | Isolated data; reset/expiry affects only owner's demo session | P0 | U+D | C8 | Not Run |
| AT-34 | NFR-02/03 | Expired token, CSRF missing/wrong Origin | Protected request rejected, no state change | P0 | U+D | C1/C7 | Not Run |
| AT-35 | NFR-06/08 | Local volume of 1,000 cases / 5,000 attempts | Bounded paginated response; p95 measured and reported | P1 | D | C7 | Not Run |
| AT-36 | NFR-09/10 | Keyboard-only, small viewport, cross-browser critical journey | Main flows operable with accessible labels and status | P1 | U | C7 | Not Run |
| AT-37 | DEMO-08, NFR-07 | Backend asleep or temporarily unavailable | Clear wait/retry/fallback, no fake success or unhandled screen | P1 | U+D | C7/C8 | Not Run |
| AT-38 | FR-04-02/05, FR-12-05 | Requirement revision approval and evidence change around same time | Current release marked stale, earlier approval not reused | P0 | U+D | C4/C6 | Not Run |
| AT-39 | FR-06-09 (E) | Spreadsheet duplicate IDs/invalid rows | Preview errors; no invalid writes; valid confirmed rows only | P1 | U+D | C2/C5 | Not Run |
| AT-40 | FR-15-01 (E), NFR-08 | Oversized or malformed XML/JSON import | Safe rejection without processing external entities | P1 | U+D | C5/C7 | Not Run |
| AT-41 | FR-13-07, NFR-22 | Blocked release UI and CSV metric comparison | Identical scope/denominators; clear failed reason | P1 | U | C4/C5 | Not Run |
| AT-42 | FR-10-05 | Retire required candidate environment after authorization | Authorization invalidated; deployment confirmation fails | P0 | U+D | C3/C4 | Not Run |
| AT-43 | FR-01-08, DEMO-03 | Public demo tries org admin grants, invite/public publish | All privileged operations denied | P0 | U+D | C8 | Not Run |
| AT-44 | FR-18-05, NFR-14/16 | Audit/log/export includes sensitive request fields | No password/token/secret leakage | P0 | U+D | C5/C7 | Not Run |
| AT-45 | FR-13-05, BR-25 | Retry identical deployment confirmation after response lost | One deployment record and stable returned outcome | P0 | U+D | C4/C6 | Not Run |

**End of completed test plan (planning baseline only; execution pending).**
