# Known limitations

These are developer-identified items, open for owner review. Being listed here does not count as independent QA evidence.

| ID | Area | Limitation | Affected IDs | Proposed resolution |
| --- | --- | --- | --- | --- |
| KL-01 | RTM status | **Resolved (developer, 2026-12-26).** A current requirement whose only linked case versions are superseded now reports **Stale** (FR-09-03, SRS §6.5). The O-08 oracle test asserts it. | BR-17, FR-09-*, O-08, O-14 | Awaiting owner confirmation of the visible status change. |
| KL-02 | Requirement tracker | The Backend and Database columns were reconciled against the SRS for all FR and BR rows on 2026-12-27. The Frontend column is still unreconciled. | All | Reconcile the Frontend column during UI work. |
| KL-03 | Dependencies | `npm audit --omit=dev` reports advisories in the Prisma 6 toolchain chain (@prisma/config, deepmerge-ts, effect, prisma). The fix requires a Prisma major upgrade. | All | Plan a Prisma upgrade as a separate change. |
| KL-04 | Requirement tracker | Rows marked Implemented with verification Pending are built but have no dedicated developer assertion. See `testing/reports/developer/backend-completion.md`. | FR, BR, AT | Add targeted Lane D checks, P0 rows first. |
| KL-05 | Stakeholder access | SRS §4.2 gives ST read access to detailed records, while §4.1 and the UI handoff limit ST to summaries and reports. The API follows the stricter reading. | FR-02-05, ST rows of §4.2 | Owner decision. |
