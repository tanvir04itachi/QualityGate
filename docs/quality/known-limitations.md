# Known limitations

These are developer-identified items, open for owner review. Being listed here does not count as independent QA evidence.

| ID | Area | Limitation | Affected IDs | Proposed resolution |
| --- | --- | --- | --- | --- |
| KL-01 | RTM status | **Resolved (developer, 2026-12-26).** A current requirement whose only linked case versions are superseded now reports **Stale** (FR-09-03, SRS §6.5). The O-08 oracle test asserts it. | BR-17, FR-09-*, O-08, O-14 | Awaiting owner confirmation of the visible status change. |
| KL-02 | Requirement tracker | The Backend and Database columns were reconciled against the SRS for all FR and BR rows on 2026-12-27. The Frontend column is still unreconciled. | All | Reconcile the Frontend column during UI work. |
| KL-03 | Dependencies | `npm audit --omit=dev` reports advisories in the Prisma 6 toolchain chain (@prisma/config, deepmerge-ts, effect, prisma). The fix requires a Prisma major upgrade. | All | Plan a Prisma upgrade as a separate change. |
| KL-04 | Requirement tracker | P0 rows now have dedicated developer assertions (`testing/reports/developer/backend-p0.md`). P1 and P2 rows marked Implemented with verification Pending are built but have none. | FR, BR, AT | Add targeted Lane D checks for the P1 rows. |
| KL-05 | Stakeholder access | SRS §4.2 gives ST read access to detailed records, while §4.1 and the UI handoff limit ST to summaries and reports. The API follows the stricter reading. | FR-02-05, ST rows of §4.2 | Owner decision. |
| KL-06 | Automation evidence | An AE or QL can attach an unmapped result to an automation slot by hand. FR-15-03 says unmapped results do not count. The screens have no form for creating a mapping, so blocking this now would leave no way to accept such a result in the UI. A result mapped to a different case is refused. | FR-15-03, AT-28, E2E-11 | Owner decision. Add a mapping form before blocking. |
