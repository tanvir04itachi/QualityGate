# Known limitations

These are developer-identified items, open for owner review. Being listed here does not count as independent QA evidence.

| ID | Area | Limitation | Affected IDs | Proposed resolution |
| --- | --- | --- | --- | --- |
| KL-01 | RTM status | **Resolved (developer, 2026-12-26).** A current requirement whose only linked case versions are superseded now reports **Stale** (FR-09-03, SRS §6.5). The O-08 oracle test asserts it. | BR-17, FR-09-*, O-08, O-14 | Awaiting owner confirmation of the visible status change. |
| KL-02 | Requirement tracker | The developer pass on 2026-12-29 verified the six functional requirements previously marked Partial in the Frontend column. Rows for business rules, nonfunctional requirements, demo, acceptance and end-to-end evidence still have pending dispositions. | BR, NFR, DEMO, AT, E2E | Reconcile remaining evidence with the requirement tracker. |
| KL-03 | Dependencies | `npm audit --omit=dev` reports advisories in the Prisma 6 toolchain chain (@prisma/config, deepmerge-ts, effect, prisma). The fix requires a Prisma major upgrade. | All | Plan a Prisma upgrade as a separate change. |
| KL-04 | Verification scope | Developer evidence now covers bootstrap, archiving, bulk assignment, defect board transitions, regression dependencies and flaky results. The full workbook fixture matrix, complete AT-36 keyboard and compatibility acceptance, and the P2 rows marked Pending still need verification. | BR, AT, E2E | Use the readiness and implementation registers to track the outstanding scenarios. |
| KL-05 | Stakeholder access | SRS §4.2 gives ST read access to detailed records, while §4.1 and the UI handoff limit ST to summaries and reports. The API follows the stricter reading. | FR-02-05, ST rows of §4.2 | Owner decision. |
| KL-06 | Automation evidence | **Resolved (developer, 2026-12-28).** An unmapped result can no longer be accepted. AE and QL can create a mapping from the run or on the Automation mappings screen, and then accept the result. | FR-15-03, AT-28, E2E-11 | Awaiting owner confirmation. |
| KL-07 | Notifications | **Resolved (owner decision, 2026-12-28).** QL and RM get an invalidation notice only when an evidence change withdraws a current evaluation or approval. Other changes still raise the readiness revision and stay in the release history, without a notice. | FR-17-01, FR-12-05 | None. |
