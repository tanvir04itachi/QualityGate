# Release evidence

The authoritative rules are SRS §§6.1–6.6. For the implemented calculation see `backend/src/modules/readiness.ts` and `policy.ts`. The baseline identifies an exact build, environment, policy, requirement revisions and execution slot IDs. Design coverage requires a current reviewed link to an approved requirement revision. Starting a retest removes the prior terminal outcome from current calculations and keeps its version history.

Completion credits Passed, Failed, Blocked and approved optional Skipped outcomes. The pass-rate denominator includes every scoped slot except an approved optional skip. An empty denominator is unknown. A relevant unresolved Critical defect blocks release even if aggregate thresholds pass. QA sign-off, release authorization and actual deployment recording are distinct commands. The candidate submitter cannot sign off or authorize. Reopening relevant evidence invalidates pending authorization and returns the candidate to Testing.

A developer scenario exercises release readiness in `testing/api/release-journey.mjs`. The browser smoke and this fixture journey have separate ownership from the independent workbook execution ledger.

