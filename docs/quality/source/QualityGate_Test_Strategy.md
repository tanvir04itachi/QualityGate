# QualityGate — Master Test Strategy

| Document control | Value |
|---|---|
| Document ID | QG-TS-001 |
| Version | 1.0 — proposed baseline |
| Date | 26 December 2026 |
| Project | QualityGate — Release Readiness & Quality Management System |
| Prepared for | Tanvir Ahmed — solo developer and SQA engineer |
| Test basis | QG-SRS-001 v1.0, UI/UX design v1.0, interactive prototype and completed application build |
| Companion | QualityGate_Test_Plan.md (QG-TP-001) |
| Status | Planned; no tests have been executed and no results are claimed |

## 1. Purpose and quality objectives

This strategy defines the system-wide quality approach, scope, test methods, coverage principles, tools, responsibilities, environments, evidence standards and release decisions. The companion test plan defines the concrete post-development testing schedule, module coverage, data, cycles and execution checklist.

QualityGate is a multi-tenant web application whose own output decides whether another software candidate is ready for release. A defect in its own gate or reporting logic could hide a Critical issue or allow stale approval to be reused. Therefore the application must be evaluated against independent expected results, not against its own readiness status alone.

| Objective | Evidence required |
|---|---|
| Valid business workflows | End-to-end actions from requirements through recorded release confirmation; permitted and forbidden transitions tested |
| Access control | Every role, tenant/project scope and actor independence verified according to SRS |
| Evidence integrity | Exact versions, immutable histories and current-candidate binding remain correct |
| Sound readiness decisions | Gate calculation and policy truth tables match an independently calculated oracle; Critical/stale/unknown evidence blocks |
| Usability and resilience | Core workflows operate across required browsers/viewports; interruption, error and recovery are understandable |
| Recruiter showcase | Isolated fictional demo with safe reset/expiry, no actual deployment or publication, graceful cold start |
| Credible portfolio | Real execution artifacts, defects with retests and known limitations; no fictional achievements passed off as real |
| Zero-cost approach | Local/CI verification within free tooling limits; no paid tooling or hosted load testing |

## 2. Test basis, scope and requirement hierarchy

Primary authority: SRS functional requirements (143 FR), business rules (25 BR), non-functional requirements (22 NFR), demo requirements (9 DEMO), and 45 high-risk acceptance scenarios (AT). Of the functional requirements, 109 are MVP (M) and 34 extended (E). All are included in the full-roadmap strategy. E remains out of the exit gate for an earlier MVP unless explicitly included in its baseline; for the full product, E is tested and accepted, formally deferred, or recorded as unimplemented, never silently treated as passed.

Secondary authority: QualityGate_UI_UX_Design.md for screen and interaction behavior. The HTML prototype demonstrates intended appearance but is simulated data, so cannot supply evidence that real authentication, data persistence or business rules work. A conflict is escalated to the product owner; approved changes update requirements, expected results and RTM before execution.

### 2.1 In scope

All 18 modules (authentication, organizations, projects, requirements, test plans, cases, execution, defects, RTM, builds/environments, releases, quality gates, approvals, regression, automation integration, analytics/reporting, notifications/collaboration, audit). Cross-module and cross-role journeys, recruiter session isolation, public sanitized aggregates, responsiveness, accessibility, reliability, business and gate calculations, and readiness for the selected zero-cost deployment.

### 2.2 Testing boundary: manual QA versus developer-side verification

This strategy deliberately distinguishes two lanes.

**Lane U — independent QA, UI-based (your primary work):** Manual black-box execution and Playwright browser automation of the completed web application, using visible screens, normal browser navigation, role-specific sessions, permitted URLs, file imports/downloads, keyboard interaction, multiple tabs/contexts, user-visible notification/audit history, and independent spreadsheet/hand calculations. Do not inspect source code, internal HTTP calls, DevTools/network panels, databases, server logs, hidden tokens, Postman, or backend internals during manual QA. For UI automation, follow the same boundary: use user-facing interactions and visible assertions, not direct backend setup calls. Test admin functions only through authorized synthetic local OA/PA accounts because those modules are in the product's SRS; public demo users never receive administrative privileges.

**Lane D — separate developer-side technical evidence:** NestJS unit/integration tests, API contract and authorization tests, PostgreSQL constraint/transaction tests, technical session/token/cookie/CSRF/CORS checks, dependency scans, log redaction checks, controlled failure injection, k6 performance runs, CI/migration/restore validation and other non-UI SRS checks. These are required evidence where SRS acceptance cannot be proven from the UI, and may be developed/collected in a separate local developer workflow. They are not part of the manual/browser testing method. Treat lack of required technical evidence as Not Verified or Blocked, not as a UI pass. UI denial alone cannot prove backend enforcement; simulated UI sessions do not prove real security.

**Shared rule:** All testing targets are owned, explicitly authorized development/QA resources with synthetic data. No testing of third-party services, actual customer systems, payments, real emails, external production deployments, arbitrary remote URLs or live public quotas through intentional exhaustion. Test destructive actions only on disposable data in QA. Heavy/security/load tests run locally, never against shared free-tier hosting. Fallback demo screenshots or read-only walkthroughs are identified as reduced scope rather than full demo success.

### 2.3 Out of scope

Native Android/iOS/desktop clients, real billing/payment, commercial hosting SLA, paid services, running uploaded external code, actual deployment of customer software, tests against external systems not owned by the tester, optional features not committed to the current release. Public infrastructure is smoke-tested non-destructively within allowances only. These exclusions do not mean the corresponding full-roadmap E requirements are already passed.

## 3. Risk-based testing policy

Score initial risks using likelihood and impact on 1–5 scales. Risk score = likelihood × impact. These are proposed planning judgments, not measured incident rates. 20–25 = Critical test risk; 12–19 High; 6–11 Medium; 1–5 Low. Any broken tenant isolation, protected gate bypass, invalid approval, destructive irreversible data loss or real secret disclosure is P0 regardless of score. Reassess after implementation changes, failed tests and incidents.

| Risk ID | Failure mode | L | I | Score | Focus / response |
|---|---|---:|---:|---:|---|
| RK-01 | Cross-tenant project/artifact disclosure or mutation | 5 | 5 | 25 | Test every resource list/detail/search/file/export/write with authorized and foreign tenant; D direct scope checks |
| RK-02 | Stale/incorrect release approval after evidence changes | 5 | 5 | 25 | Candidate/policy/defect/result/role revocation, races; no deployment with stale decision |
| RK-03 | Wrong gate formula, threshold rounding, missing data treated as pass | 5 | 5 | 25 | Exact independent oracle, boundary and truth-table suites; D exact arithmetic |
| RK-04 | Multi-role user self-approves own build/case/requirement | 4 | 5 | 20 | Identity distinct from role, own work, QL/RM actor separation, revocation |
| RK-05 | Test attempt or approved revision overwritten/lost | 4 | 5 | 20 | Immutable version/attempt history; archived references; restore/reload |
| RK-06 | Critical defect incorrectly counted resolved/fixed/duplicate/deferred | 4 | 5 | 20 | Full defect states, independent verified retest, critical downgrade and canonical duplicate |
| RK-07 | Duplicate imports, retries or concurrent updates inflate counts | 4 | 5 | 20 | Multi-context, repeated actions, D idempotency and transaction proof |
| RK-08 | Wrong build/environment/case version provides current evidence | 4 | 5 | 20 | RC1 vs RC2, QA vs Staging, frozen slot and policy snapshots |
| RK-09 | Demo session crosses tenant or modifies owner evidence | 4 | 5 | 20 | Two isolated demos, role changes, reset/expiry, unauthorized administration |
| RK-10 | Public report leaks confidential data or false demo metrics | 4 | 5 | 20 | Allowlisted snapshots, revoke, independent sanitized validation |
| RK-11 | Protected change commits without correct audit/invalidation | 4 | 5 | 20 | Compare observable history; D transaction/failure injection |
| RK-12 | Auth/session/invitation/reset bypass or revoked session works | 4 | 5 | 20 | Valid/invalid/expired states, cross-context logout/suspension; D token/CSRF checks |
| RK-13 | Unsafe import, upload, export or rendered text | 3 | 5 | 15 | Safe fixture validation, harmless literal text and inert exports; D parser checks |
| RK-14 | Coverage/report inconsistency across scope or history | 4 | 4 | 16 | Calculate manually; compare views/exports, exact denominator |
| RK-15 | Incorrect archive/workflow transition breaks linked scope | 4 | 4 | 16 | State-transition tests and archival references |
| RK-16 | Free-tier cold start, quota, pause or temporary unavailability | 4 | 3 | 12 | Clear error/wait/retry, static fallback; no incur-charge behavior |
| RK-17 | Accessibility/mobile/browser incompatibility | 3 | 4 | 12 | Keyboard navigation, focus, status text, responsive/cross-browser paths |
| RK-18 | Missing/duplicated notifications or comments | 3 | 3 | 9 | Recipients, deduplication, unread; history on archived artifact |
| RK-19 | Supply chain, migrations or storage failure | 3 | 5 | 15 | D reviewed dependencies, independent build/restore, failed rollout stops |
| RK-20 | QualityGate's own faulty reporting hides its self-test failures | 4 | 5 | 20 | Preserve independent cases/results/reports outside QualityGate, reconcile before publication |

Priority execution: security/tenant/approval/gate invariants first (P0); core functional/role/state workflows next (P1); non-blocking presentation and optional functionality (P2/P3) after critical coverage. Never drop necessary edge cases just to hit the illustrative 630 scenario count.

## 4. Test levels and ownership

One individual may execute multiple responsibilities, but label them accurately. Separate test identity accounts prove business-level separation-of-duty, not independent human reviewers. Do not imply a real multi-person team performed QA.

| Level | Lane | Owner role in this portfolio | Scope and proof |
|---|---|---|---|
| Static requirement review | Shared | Owner as PM/QA | SRS ambiguity log, acceptance and traceability, no code review for manual QA |
| Unit | D | Developer | Rules, exact metrics, state transitions, validation; independent Jest report |
| Component | D | Frontend developer | Forms, status controls and error rendering; component test report |
| Integration/contract | D | Developer | Auth/DTO/API, transaction/isolation, audit/idempotency; test reports |
| System functional | U | QA | Module UI, real persisted behavior after reload, negative and edge coverage |
| End-to-end | U | QA/automation engineer | RC1 fail → fix RC2 → retest → QA sign-off → RM authorize → confirmation |
| Regression | U + D | QA + developer | Focused changed-module and impacted journeys; full protected invariant suite |
| Non-functional | U + D | QA (observable), developer (technical) | Browser/keyboard, UI responsiveness; local k6, security and recovery technical proof |
| UAT / release acceptance | U + D evidence | Owner, using distinct seeded role identities | Core journey, risks, actual evidence, final honest Go/No-Go |

## 5. Test types and techniques

| Type/technique | Application and examples | Evidence |
|---|---|---|
| Positive functional | Correct invite/login, reviewed revision, valid cycle, valid release confirmation | Expected visible outcome and history |
| Negative functional | Missing fields, invalid transition, wrong role, wrong candidate and invalid import | Clear error/no unauthorized state change |
| Equivalence partitioning | Valid/invalid roles, states, file types, mapped/unmapped results, eligible/noneligible builds | Representative partitions and reason |
| Boundary value analysis | Password 11/12/13 and 127/128/129, date ranges, thresholds 94.99/95/95.01, policy depth 4/5/6, leaf 49/50/51 | Boundary expected values and unchanged history |
| Decision table | Protected + blocking/advisory, PASS/FAIL/UNKNOWN, AND/OR, mandatory skips, role overlap | Independent expected truth table, every relevant condition combination |
| State transition | Defect, project, case/revision, plan, cycle, build and release state machines | Allowed edge coverage, disallowed edge/role checks; history |
| Role, permission, isolation | OA metadata only; project-scoped roles; read-only auditor/stakeholder; mixed-role self-approval; separate tenant | Use separately signed-in browser contexts, direct bookmarked UI route only; D full object authorization |
| End-to-end | Requirements → cases → evidence → gates → decisions → post-release history | Exact release identity and candidate in every step |
| Integration through UI | Link requirement/case, fail attempt linked defect, scope/status changes propagate to report, notifications and audit | Before/after visible state |
| Concurrent/recovery | Two browser contexts with same revision, stale decisions, duplicate submit, refresh/re-enter after interruption | Observed final consistent history; D deterministic synchronized race proof |
| Exploratory | Charters: unauthorized navigation; stale evidence; repeated operations; accessibility; missing data | Session notes, observations, bugs and uncovered areas |
| UI/UX | Prototype/design comparison, tab order, loading/error/empty, disabled/reason, contextual labels | Screen capture and clear discrepancy |
| Accessibility | Keyboard, visible focus, name/labels, dialogs, contrast and relying on text; axe automated checks | Manual checks and axe evidence, no blanket compliance claim |
| Compatibility | Chromium, Firefox, WebKit; desktop/tablet/mobile viewports | Browser/version, viewport, actual result |
| Visual regression | Selected stable component/critical-page screenshot comparison with masking dynamic dates/IDs | Approved baseline/diff; semantic assertions first |
| Performance | Observed user wait on UI, controlled local performance suite (D) | Warm vs cold separated; environment, sample sizes, p95 technical only |
| Security/privacy | Benign local UI input, role scope, public aggregate redaction, private files; D technical enforcement | Sanitized evidence; no secrets or unauthorized systems |
| Reliability/backup | Browser refresh, session expiration, retry; D controlled restoration and migration | No duplicate effects; independent restore evidence |
| Regression | Re-run critical and changed functionality after fixes; test related modules | Fresh build/candidate and immutable attempt history |

## 6. Coverage strategy and RTM

All 143 FR, 25 BR, 22 NFR, 9 DEMO and 45 AT IDs belong in the independent RTM. One case can cover multiple requirements; each requirement must have sufficient positive, negative, boundary, role, lifecycle and integration coverage for its risk; mere 1:1 mapping is a minimum, not adequate depth by itself.

Maintain two distinct traceability views:

- **Requirement coverage planning**: requirements mapped to scenario IDs and applicable test-case IDs. A mapped but unexecuted case is not a pass.
- **QA release acceptance**: exact application commit/build, environment, case version, execution latest accepted outcome, defect link, evidence link, lane and reviewer decision.

Proposed independent RTM columns:

| Req ID | Phase | Module | Risk | Scenario IDs | TC IDs | Lane U/D | Design status | Last executed build | Last accepted status | Evidence path | Linked defects | Review/notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|

For all selected mandatory M and scheduled E IDs, require actual evidence and an explicit outcome; do not count deferred E as passed, “N/A” without rationale, an untested gate, or a simulator output. For capabilities requiring both lanes, the UI check and technical proof are both tracked; the combined requirement cannot be fully verified if one required part is missing.

Test status taxonomy (independent execution ledger): Not Run, In Progress, Passed, Failed, Blocked, Skipped. An external “Not Applicable” disposition is allowed only at requirement-scope review with documented reason and owner decision; it must not falsely satisfy a protected gate. Rejected/archived cases are design states, not execution outcomes. Pass only when observed results match all applicable expected behavior. A failed step remains failed even when a later step works. Re-execute as new attempt after fix.

## 7. Independent expected-result oracle for quality metrics

The system under test is never the source of expected numbers. Use an external spreadsheet or hand calculation from the frozen slot list and independently recorded outcomes. Compare dashboard, RTM, gate evaluation, attempt history and CSV/report under the same exact candidate, environment, policy version and filters.

### 7.1 Business metric formulas — from BR-12–BR-19

- A canonical slot is a planned instance for exact case version, dataset, environment and category. Deduplicate canonical mapping. Latest accepted attempt for current candidate/environment only; an explicit retest marks In Progress and replaces the earlier current outcome for gate purposes while preserving the historical attempt.
- Completion (%) = (Passed + Failed + Blocked + QL-approved optional Skipped) / total canonical slots × 100. Blocked counts as accounted, not success.
- Pass rate (%) = Passed / (total scoped slots − QL-approved optional Skipped) × 100. Failed, Blocked, Not Run, In Progress and unapproved skip remain in denominator. No eligible slots ⇒ N/A, objective gate UNKNOWN/blocked. A mandatory skip always fails mandatory protection.
- Requirement design coverage = count of scoped approved requirement revisions with ≥1 valid reviewed current trace-linked scoped case / total scoped approved requirements.
- Execution coverage = count with ≥1 valid terminal non-skipped attempt / total scoped approved requirements.
- Verification coverage = count with ≥1 accepted passing linked slot, all linked mandatory slots passed, and other linked slots passed or approved optional skipped / same denominator.
- Empty coverage denominator ⇒ N/A, not 100%.
- Open Critical defect counts distinct relevant unresolved project defects conservatively under MVP. Fixed, Ready for Retest, Deferred and Reopened remain unresolved; verified/closed/validly rejected/validly duplicate do not count directly (canonical still counts once). Critical cannot be deferred or waived. Compare the linked release scope and policy rules.
- Use exact raw fractions/decimal arithmetic; format rounded display percentages separately. Never treat a displayed rounded rate as the gate input.
- Category gates restrict canonical slots to relevant Smoke/Regression/automation category; configured blocking category with no scope yields UNKNOWN.

### 7.2 Worked oracle fixtures

| Fixture | Known slots / requirement counts | Expected metric / readiness |
|---|---|---|
| O-01 Mixed | Total 100; 94 pass, 2 fail, 1 blocked, 1 not run, 2 approved optional skipped | Completion 99%; pass rate 94/98 = 95.92% display; completion gate fails; other protected evaluated separately |
| O-02 No eligible | 0 slots; or all 3 optional approved skipped | Pass rate N/A; PG-02 fails; completion N/A with zero total or 100% when three accounted optional skips |
| O-03 Unapproved skip | 10 slots, 9 Passed, 1 optional Skipped not approved | Completion 90%; pass rate 90%; approval not satisfied |
| O-04 Approved skip | Same 10 slots after eligible QL approves 1 optional skip | Completion 100%; 9/9 = 100% pass; other gates must still pass |
| O-05 Mandatory skip | 10 slots, 9 Passed, 1 mandatory Skipped | Completion/pass rate 90%; PG-03 fails regardless of aggregate |
| O-06 Raw threshold | 9,499/10,000, 9,500/10,000, 9,501/10,000 accepted pass | 94.99% fails, exactly 95% passes, 95.01% passes at threshold 95% (use D fixtures, not 10,000 manual clicks) |
| O-07 Rounded display | 1,899/1,999 = 94.997498…% | Display may round to 95.00%; raw value below 95%, fail rule |
| O-08 Coverage | Five approved scoped requirements, four valid designed, three executed, two verified (construct independent links) | 80/60/40% respectively; stale linked case cannot count as current |
| O-09 Retest | RC1 pass, RC2 no run; then RC2 fail and later pass; explicit new retest started | RC1 ignored, RC2 latest accepted only, In Progress replaces previous current pass; history retained |
| O-10 Critical | All slots pass, one relevant Critical Fixed not Verified | PG-04 fails; no authorization, irrespective of percentage |
| O-11 Duplicates | Two attempts for one canonical slot, one Critical duplicate canonical ticket with valid escalated canonical severity | One slot, one canonical unresolved defect; no inflation |
| O-12 Defect boundary | 0/1 relevant unresolved Critical and 1/2/3 open P0/P1 | Protected Critical passes only at 0; configurable <=2 high-priority passes 1/2; fails 3 |
| O-13 Smoke/regression | Required regression has zero slots | UNKNOWN blocks configured blocking gate; not 100% |
| O-14 Scope | Requirement revision and case version changed after all tests passed | RTM Stale, baseline/evaluation outdated, old decisions invalidated; old evidence remains historical |

Exact gate comparison should be checked with deterministic D fixtures where generating enough slots in UI would be wasteful. UI simulator is hypothetical and cannot prove actual authorization; exercise real accepted evidence too.

### 7.3 Gate/approval decision table

| Protected gates | Other blocking rules | Advisory | Current evaluation | QL/RM relationship | Expected |
|---|---|---|---|---|---|
| PASS | PASS | PASS | Current | Not signed | Eligible objective, QA review permitted; not Authorized |
| PASS | PASS | FAIL | Current | Not signed | Eligible objective; show advisory risk only; acknowledgement does not approve |
| FAIL | PASS | PASS | Current | Any | Blocked; no sign-off/authorization |
| UNKNOWN | PASS | PASS | Current | Any | Blocked; explain missing/invalid protected evidence |
| PASS | FAIL | Any | Current | Any | Blocked |
| PASS | UNKNOWN | Any | Current | Any | Blocked |
| PASS | PASS | Any | Stale/absent | Any | Not eligible for authorization; refresh/re-evaluate |
| PASS | PASS | Any | Current | QL valid, RM same identity or build submitter | Authorization rejected |
| PASS | PASS | Any | Current | Distinct valid QL/RM; no deployment confirmed | Authorized only; not Released |
| PASS | PASS | Any | Current | Distinct valid decisions and confirmed candidate | Released record once; no actual deployment is triggered by UI |
| Previously passed | Evidence materially changes | Any | Stale | Prior approval active previously | Invalidated with reason, return pre-release phase to Testing; no stale confirmation |
| Released | Later post-release issue | Any | Historical | Prior decisions | Historical release remains recorded, link issue or rollback, no retroactive erasure |

Extended groups: AND all PASS => PASS; any FAIL => FAIL; otherwise UNKNOWN. OR any PASS => PASS; all FAIL => FAIL; otherwise UNKNOWN. Protected rules AND outside configurable OR. Reject empty/mixed blocking/advisory groups, protected-in-OR, unsupported metric/operator, invalid percentages/counts, cycles, depth >5 or >50 leaves. Use pairwise grouping plus all distinct truth-table outcomes; do not omit protected-rule combinations.

## 8. Environments, tools and cost controls

| Environment | Purpose | Data/actions |
|---|---|---|
| Local QA | Primary system and UI automation | Dedicated synthetic tenant/database prepared by developer; controlled reset; full U coverage |
| Local technical/CI | Isolated D evidence | Separate test DB, clocks, controlled faults, local no-cost tools, reports; no live data |
| Optional staging | Production-like acceptance | Only if no-cost and explicitly authorized; separate synthetic scope |
| Live showcase | Limited smoke after authorized deployment | Read/limited isolated demo mutations; no load/security stress, no real publication or admin edits without approval |
| Independent evidence store | External truth | Local project docs/reports and controlled Git artifacts, no secrets or actual user data |

Tools: browser Chrome/Edge/Firefox/Safari-equivalent WebKit through Playwright; Playwright TypeScript using npm, semantic locators, page objects/fixtures and isolated browser contexts; external CSV/spreadsheet (free compatible tool) for cases/oracle; screenshots, traces and Playwright HTML/JUnit reports; axe-core for accessibility checks. D tools per SRS may include Jest, Supertest, dedicated PostgreSQL/Testcontainers if available, Postman/Newman, k6 local and dependency scanning — these are separate developer-side runs only. Do not acquire paid accounts, enable paid tier upgrades or intentionally exhaust provider quotas. Recheck service terms/usage before authorized deployment. No claim of availability guarantees.

## 9. Test data and account governance

Use fabricated descriptive IDs and a reserved example domain, not real personal or customer data. Owner prepares through legitimate seeded fixture/normal application workflows. QA uses the UI; developer prepares technical fixtures in separate test environment. Keep credentials in local secrets configuration/password manager; no passwords/tokens in cases/screenshots/logs/CSV/reports. Define known fixture version in every run.

- Two fully isolated organizations A/B with overlapping human-readable keys, separate projects, same-name cases to detect data leaks. Active, revoked, suspended, archived and no-membership contexts.
- Distinct seeded users PA/OA/PM/DEV/QA/AE/QL/RM/ST/AU, a second QL, second tester, second OA for last-admin tests, a mixed-role DEV+QL+RM identity, and a same-user role difference between projects. Record real permission scope; no real multi-person team claim.
- Build RC1, fixed RC2, unavailable RC3, QA and Staging environments, previous released candidate, active and retired settings. Multiple approved and draft revisions, linked/unlinked cases, mandatory/optional slots, old and current attempts, multiple defect states.
- 5 approved requirement coverage fixture, 10-slot optional/mandatory fixture, 100-slot mixed fixture, deterministic large metric fixtures for D; regression dependencies, valid/malformed reports, duplicate and wrong candidate mappings; no hostile payloads on shared hosts.
- Two recruiter demo contexts, reset confirmation, expiration using a test clock (D), public snapshot with approved synthetic aggregate; never mix actual QualityGate testing evidence with demo Storefront evidence.
- Apply UI test data cleanup through permitted archiving/restart of disposable tenant, not hard deletion of actual evidence. Test runs must be reproducible without relying on a previous case's mutations. Shared multi-role workflow uses a dedicated fixture per release; record prerequisites. No production DB reset.

## 10. Automation strategy

Automate stable, repeated, high-value user journeys first. Target 150–250 focused end-to-end UI scenarios for the complete roadmap as an estimate; they are a subset of scenario families, not an additional mandatory count. Start with 15–25 critical smoke/role/gate journeys, grow by risk and defect history. Do not automate every one-off exploratory test.

Use Playwright + TypeScript + npm, folder structure: testing/automation/tests/{smoke,roles,modules,release,regression,compatibility}; page objects by feature, fixtures for synthetic identities and UI setup, data separate, shared assertions for status/denominators/histories. Use resilient role/label/semantic locators; stable test IDs where necessary; avoid positional selectors, fixed sleeps, arbitrary retries and hardcoded provider URLs. Use independent contexts for roles and tenants. Reuse fixtures/page objects but do not share mutable test data across parallel workers; serialize race suites deliberately within one controlled scenario.

Scripted UI tests only exercise visible workflows and assert observable outcomes. When fixture setup through UI is excessively expensive, request pre-seeded test data from developer; do not silently use direct API/database operations in UI automation. D tests use separate fixtures and projects.

Run priority P0 smoke each candidate build, affected feature tags on change, P0/P1 release gates on all candidate builds, full planned suite at release milestones. Run browser compatibility on critical user paths, not every permutation of all test cases. Retest flaky failures with evidence; no repeated retry until green. A flaky test is not accepted product evidence until explained/repaired. Preserve primary failure output, traces, actual screenshots and run IDs; redact secrets and preserve original reports independent of QualityGate.

Example script names (proposed, align to actual repository): npm run test:smoke, test:release, test:regression, test:cross-browser, test:accessibility. Local npm package lockfiles and reproducible README. CI may execute affected and P0 tests within free allowance; if quota unavailable run locally and retain reports. CI should fail independently for required checks even if QualityGate import is unavailable.

## 11. Defect management and test reporting

### 11.1 Defect classification

Severity describes product impact; priority describes urgency, not the same field.

| Severity (SRS) | Example |
|---|---|
| Critical | Cross-tenant disclosure, stale authorization, protected gate bypass, data corruption or loss of core release evidence |
| Major | Main module workflow fails with no acceptable workaround, wrong report count, invalid role action |
| Minor | Non-core functional/usability issue with safe workaround |
| Trivial | Cosmetic typo or small alignment issue with no functional effect |

| Priority | Triage intent |
|---|---|
| P0 | Release-blocking immediate attention |
| P1 | High, address before release unless within gate allowance and documented risk review |
| P2 | Normal scheduled correction |
| P3 | Lower priority, track explicitly |

Any unresolved relevant Critical blocks even if mislabeled P2/P3. Severity downgrade or Critical rejection requires the SRS's independent review; do not hide risk by reclassifying. No Critical deferred. SRS high-priority metric counts both P0 and P1. There is an additional acceptance requirement that all P0 test scenarios pass; an unresolved P0 product issue cannot be waived simply because the threshold allows two P0/P1 defects.

### 11.2 Reporting and evidence

Use independent case fields: TC ID | Module | Test Scenario | Preconditions | Test Steps | Test Data | Expected Result | Actual Result | Priority | Type | Status. Add requirement/build/environment/role/execution date/evidence and linked bug fields in the test ledger or RTM. Never pre-fill Actual Result as passed.

Defect record: ID, title, environment/candidate, actual application commit and build, role/context, preconditions, exact reproducible user steps, data ID, expected, actual, severity, priority, reproduction frequency, screenshot/video or exported safe evidence, related FR/BR/TC, assigned owner, fixed-in build, retest status/history. Use independent external defect log at least until the tested module is verified. Then optionally link actual reports to QualityGate itself, do not recast fictional sample defects as defects found while testing QualityGate.

Defect workflow follows SRS (New → Triaged → Assigned → In Progress → Fixed → Ready for Retest → Verified → Closed; Reopened/Rejected/Duplicate/Deferred only per rules). Weekly/daily triage based on risk and available time. Reproduce on exact build; retest on fixed candidate, and run impacted regression. Preserve failure history rather than editing old result.

Test execution reporting: planned/executed/accounted/passed/failed/blocked/skipped/not run, denominators and dates, per module/candidate/environment, requirement coverage, P0 status, high risks and unresolved defects, U/D missing evidence and limitations. No metrics without independent source. Store protected original artifacts outside production/public demo.

## 12. Suspension, resumption and acceptance

Suspend affected tests when any critical access/authorization defect occurs, authentication/build/seed inaccessible, data corruption or environment misconfiguration risks further changes, the same blocker invalidates dependent testing, unknown requirements prevent valid expectation, or free-tier usage nears limit. Isolate test run, record evidence, classify blocked descendants and notify owner/developer. Do not continue unsafe data mutations. Resume with verified fixed candidate, known fixture, smoke passed, affected requirements/RTM updated; run blocked cases plus impacted regression. If only one module is blocked, unrelated safe cases may continue with explicit boundary.

Entry: approved baseline/reviewed SRS, scope M vs scheduled E, testable registered application build and actual commit, QA environment available and isolated, role accounts/data fixtures ready, acceptance criteria and dependencies confirmed, independent ledger initialized, known limitations recorded.

Exit for a **full-product release** (M plus all scheduled E; disclose any E not delivered):

- Every scheduled FR and applicable BR/NFR/DEMO/AT mapped to accepted planned tests, and verified in appropriate lane.
- All P0 acceptance scenarios executed and passed. No unresolved Critical defects; fix unresolved P0 risks, even if risk count threshold allows <=2 P0/P1 noncritical issues.
- 100% of required slots accounted per agreed definitions, >=95% pass rate and 100% mandatory slots passed, <=2 relevant open P0/P1 only if noncritical and approved risk review; no protected rule UNKNOWN/FAIL or stale evaluation. Blocked or skipped mandatory slots cannot be treated as accepted.
- All negative tenant isolation, actor separation, exact candidate/approval invalidation and concurrency invariants verified. Technical evidence for atomicity, token/CSRF, migration, idempotency, dependency scan and safe failure is available.
- Core E2E release path, historical evidence, browser/device coverage, and demo isolation verified; hosted smoke only if authorized and available.
- Actual independent test summary, defects, evidence, build/commit and limitations available; real public data sanitized and owner-approved.
- Required sign-off/authorization through distinct seeded actor identities for simulated product workflow. Owner records independent real-world Go/No-Go for the personal portfolio. Do not imply that simulated approvals are performed by separate humans.

No-Go if any of the above fails. A limited read-only showcase can be approved by owner only with clearly disclosed limitations, not labeled full-ready. No protected gate waiver; advisory risk acknowledgement only. A demo availability limitation is not the same as functional pass or production SLA.

## 13. Deliverables and traceability between documents

| Artifact | Purpose |
|---|---|
| This strategy | Defines approach and governance |
| Companion test plan | Detailed execution scope, modules, cycles, data, gates, estimates |
| Requirement clarification log | DEC decisions and expectation changes |
| Test scenario inventory and detailed manual test cases | Risk-based cases/test IDs, actual result initially Not Run |
| Independent RTM | FR/BR/NFR/DEMO/AT to test cases and evidence |
| Independent execution report | Real status, build, environment, timestamps, evidence |
| Bug reports and retest records | Reproducible faults with fix verification |
| Automation suite and original reports | Playwright and developer-side evidence separately |
| Non-functional evidence | Accessibility/compatibility, local technical reports, limitations |
| Release acceptance report | Go/No-Go, risks, candidate, evidence and role decisions |
| Sanitized portfolio case study | Actual measured work only; screenshots and links, no fabricated counts |

The 630 manual scenario count and 150–250 automation targets are planning estimates from the SRS, not obligations to pad counts or completed results. Planned scenario families may expand with traceability/risk findings.

## 14. Maintenance and version control

Re-review after every SRS/business-rule change, new module, policy default change, hosting capability change, or major defect. Keep document version, scope, risk register and RTM in sync. Track deferred items with reason, owner, intended release and resolution criteria. Preserve approved historical evidence and test reports per project retention decision. Do not expose test credentials or internal evidence to public reports.

**End of master test strategy.**
