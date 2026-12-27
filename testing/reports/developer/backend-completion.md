# Lane D — backend completion evidence (2026-12-27)

Developer verification only. This is **not** independent (Lane U) QA evidence and changes no manual or browser execution state.

Build: uncommitted working tree, 2026-12-27. Local PostgreSQL 18. Migration `202612270001_sessions_org_audit` applied to the local development and test databases; no schema drift.

## Results

| Check | Result |
| --- | --- |
| Backend typecheck, lint, build | Pass |
| `npm --prefix backend test` | 28 tests passed |
| `npm --prefix backend run test:db` | 6 suites, 91 tests passed |
| `release-journey.mjs`, `backend-surface.mjs`, `session-boundaries.mjs` | PASS (66 and 42 responses, plus session boundaries) |
| `npm --prefix backend run openapi:check` | Contract current |
| `scripts/db-backup.ps1 -Drill` | Restored 20 tables with matching row counts |
| Frontend typecheck | Pass |

## Volume measurement (NFR-06, AT-35)

`npm --prefix backend run perf:volume`: 1,000 cases, 5,000 executed slots, 300 defects, 200 requirements, 5 concurrent users. Intel i5-8265U, 12 GB, Node 24.16. Warm, local only.

| Call | p95 | Target |
| --- | ---: | ---: |
| Case list / execution list / defect search | 53 / 51 / 35 ms | 750 ms |
| Case detail | 21 ms | 750 ms |
| Gate summary | 780 ms | 2,000 ms |
| Release dashboard | 1,172 ms | 2,000 ms |
| Project RTM | 523 ms | 2,000 ms |
| Gate evaluation command | 1,195 ms | 2,000 ms |

## Built

- Bulk results and assignment with per-row outcomes, cycle comparison, and an impact preview before archiving (FR-07-10, FR-04-07).
- Refresh-credential reuse revokes the session family (NFR-03). Per-session and per-account rate limits (NFR-04). Structured request logs (NFR-14).
- Organization audit, appointed organization auditors and organization rename (FR-18, §4.2).
- Bounded removal of expired demo workspaces; all other history stays append-only (DEMO-05).
- Public release list, field-level validation errors, and the current revision on a stale write (§8).
- Evidence package with distribution, defects, limitations and stale marking; RTM and audit exports state their context and range (FR-16-05, FR-09-06, FR-18-06).
- Mappings flagged when their case is revised (FR-06-10). Project settings for default dataset and defect evidence are applied (FR-03-07).
- Generated OpenAPI contract, checked with `npm --prefix backend run openapi:check`.

## Defects found and fixed

- Gate evaluation failed with a 500 at 5,000 slots.
- A release baseline accepted at most 500 slots; the limit is now 5,000.
- `npm run dev` started an API without working dependency injection.
- A cycle could start empty or with superseded case versions.
- A Verified or Closed defect could not be reopened from a failure on a later build.
- A deferred, rejected or duplicate defect could be reconsidered without a reason.
- Attachments could be added to a read-only project, without a per-record limit.
- A requirement change did not notify testers about the affected cases.

## Not verified here

- Requirements marked Implemented with verification Pending in the tracker: built, but without a dedicated developer assertion.
- Email delivery through a real SMTP server, and hosted deployment.
- A 10,000-row export timing.
- Browser behaviour (Lane U).
