# Known limitations

These are developer-identified items, open for owner review. Being listed here does not count as independent QA evidence.

| ID | Area | Limitation | Affected IDs | Proposed resolution |
| --- | --- | --- | --- | --- |
| KL-01 | RTM status | **Resolved (developer, 2026-12-26).** A current requirement whose only linked case versions are superseded now reports **Stale** (FR-09-03, SRS §6.5). The O-08 oracle test asserts it. | BR-17, FR-09-*, O-08, O-14 | Awaiting owner confirmation of the visible status change. |
| KL-02 | Requirement tracker | The Backend and Database columns were reconciled against the SRS for all FR and BR rows on 2026-12-27. The Frontend column is still unreconciled. | All | Reconcile the Frontend column during UI work. |
| KL-03 | Dependencies | `npm audit --omit=dev` reports advisories in the Prisma 6 toolchain chain (@prisma/config, deepmerge-ts, effect, prisma). The fix requires a Prisma major upgrade. | All | Plan a Prisma upgrade as a separate change. |
| KL-04 | Requirement tracker | P0 and P1 rows have developer assertions (`testing/reports/developer/backend-p0.md`, `backend-p1.md`). Partial rows still need a browser check. AT-36 and the P2 rows marked Pending have none. | FR, BR, AT | Check the Partial rows in the browser, then cover the P2 rows. |
| KL-05 | Stakeholder access | SRS §4.2 gives ST read access to detailed records, while §4.1 and the UI handoff limit ST to summaries and reports. The API follows the stricter reading. | FR-02-05, ST rows of §4.2 | Owner decision. |
| KL-06 | Automation evidence | **Resolved (developer, 2026-12-28).** An unmapped result can no longer be accepted. AE and QL can create a mapping from the run or on the Automation mappings screen, and then accept the result. | FR-15-03, AT-28, E2E-11 | Awaiting owner confirmation. |
| KL-07 | Notifications | **Resolved (owner decision, 2026-12-28).** QL and RM get an invalidation notice only when an evidence change withdraws a current evaluation or approval. Other changes still raise the readiness revision and stay in the release history, without a notice. | FR-17-01, FR-12-05 | None. |
