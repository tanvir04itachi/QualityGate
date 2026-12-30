# Known limitations

These are developer-identified items, open for owner review. Being listed here does not count as independent QA evidence.

| ID | Area | Limitation | Affected IDs | Proposed resolution |
| --- | --- | --- | --- | --- |
| KL-01 | RTM status | **Resolved (developer, 2026-12-26).** A current requirement whose only linked case versions are superseded now reports **Stale** (FR-09-03, SRS §6.5). The O-08 oracle test asserts it. | BR-17, FR-09-*, O-08, O-14 | Awaiting owner confirmation of the visible status change. |
| KL-02 | Requirement tracker | The developer pass on 2026-12-30 records 246 of 259 entries as Passed, 10 as Partial and three as Pending. Every functional requirement is Passed. | BR-23, NFR-02, NFR-07–10, NFR-13, NFR-15, NFR-17, NFR-21, DEMO-07, DEMO-08, E2E-01 | Most remaining rows need hosting, a manual check or an owner step. |
| KL-03 | Dependencies | **Resolved (developer, 2026-12-30).** Overrides in `backend/package.json` select fixed versions of deepmerge-ts and effect. `npm audit` reports no advisories in the three packages. Prisma stays on 6.19.3. | NFR-20 | Remove the overrides when Prisma ships fixed versions itself. |
| KL-04 | Verification scope | A keyboard-only release journey (AT-36), demo limits, interruptions and the cross-role journeys now have developer evidence. Of 356 workbook variants, 36 have complete browser scripts, 57 are partial and 263 have none. | AUT-QG variants | Continue in priority order from the implementation register. |
| KL-05 | Stakeholder access | SRS §4.2 gives ST read access to detailed records, while §4.1 and the UI handoff limit ST to summaries and reports. The API follows the stricter reading. | FR-02-05, ST rows of §4.2 | Owner decision. |
| KL-06 | Automation evidence | **Resolved (developer, 2026-12-28).** An unmapped result can no longer be accepted. AE and QL can create a mapping from the run or on the Automation mappings screen, and then accept the result. | FR-15-03, AT-28, E2E-11 | Awaiting owner confirmation. |
| KL-07 | Notifications | **Resolved (owner decision, 2026-12-28).** QL and RM get an invalidation notice only when an evidence change withdraws a current evaluation or approval. Other changes still raise the readiness revision and stay in the release history, without a notice. | FR-17-01, FR-12-05 | None. |
| KL-08 | Approval history | **Resolved (developer, 2026-12-30).** Decision history keeps the original name after a project grant is removed. The name is available only to project readers and only for people recorded in that project. | AUT-QG-13-004-V04 | Awaiting owner confirmation. |
| KL-09 | Release draft workflow | **Resolved (developer, 2026-12-30).** The Draft form accepts approved requirements and keeps their exact revisions as planned scope. The baseline is still selected and frozen separately. | FR-11-01, AUT-QG-11-001-V01 | Awaiting owner confirmation. |
| KL-10 | Mobile requirement drawer | **Resolved (developer, 2026-12-30).** Long unbroken titles wrap in the heading, table and version comparison at 360 × 800 in Chromium, Firefox and WebKit. | AUT-QG-04-005-V02 | Awaiting owner confirmation. |
