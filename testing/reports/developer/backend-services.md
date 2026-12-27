# Lane D — backend services evidence (2026-12-26)

Developer verification only. This is **not** independent (Lane U) QA evidence. It does not change any manual or browser execution state.

Build: uncommitted working tree, 2026-12-26. Local PostgreSQL 18 (project cluster, loopback 55438). Disposable database `qualitygate_test` for the database suites.

## Commands and results

| Command | Result |
| --- | --- |
| `npm --prefix backend run build` | Pass |
| `npm --prefix backend test` | 3 suites, 28 tests passed |
| `npm --prefix backend run test:db` | 2 suites, 41 tests passed (36 gate oracles + 5 service checks) |
| `node testing/api/release-journey.mjs` (API on 127.0.0.1:4000) | PASS, 66 HTTP responses |
| `node testing/api/backend-surface.mjs` (same API) | PASS, 42 HTTP responses |

## What each check asserts

**`backend/test/formats.spec.ts` (unit)**
- TOTP: RFC 6238 Appendix B SHA-1 vectors (T = 59, 1111111109, 1111111111, 1234567890, 2000000000), ±1 step of drift, and rejection outside the window.
- CSV: cells starting with `=`, `+`, `-`, `@`, tab or CR are prefixed with `'`. Every cell is quoted. The bounded parser round-trips data and rejects excess rows and unterminated quotes.
- XLSX: round-trips cells and keeps formula-looking text as text. Rejected: an entry declared above 8 MB, an entry whose inflated size exceeds the limit, encrypted entries, non-archives, and DOCTYPE/entities.

**`backend/test/db/services.db.spec.ts` (database)**
- Integration tokens:
  - The `qgt_` value appears only in the create response; the database stores a hash and the list omits it.
  - A replayed run returns the same record, and a run without a candidate is `Unmatched`.
  - A reused run identity with different contents is refused.
  - Using a token outside its scope fails. Revoked, expired and unknown tokens fail.
  - Accepted and rejected calls appear in the integration history.
  - A token cannot carry a scope its creator's role lacks.
- CI builds: a replayed build reference returns the existing build (`replayed: true`); conflicting metadata is refused.
- Regression suggestions:
  - Explicit reasons for a revised requirement, a dependency (depth 1) and the same module.
  - A requirement dependency cycle terminates, and no case is suggested twice.
  - An unrelated case is not suggested.
  - Ordering and scores are fixed (24, 12, 1) and repeat exactly on a second run.
- Case import:
  - Preview writes nothing and reports valid, duplicate and invalid rows.
  - A commit with an invalid row creates nothing.
  - `duplicates: create` is applied explicitly, and a replayed idempotency key creates nothing further.
  - Unknown columns are refused.
- Attachments:
  - PNG content is accepted and path segments in names are neutralized. A spoofed content type and a disallowed extension are refused.
  - Downloads return identical bytes with `nosniff`. Members of another project cannot download.
  - Soft removal hides the file, and attach and detach are both audited.

**`backend/test/db/gate-oracles.db.spec.ts`**
- O-08 now also asserts that a current requirement whose only linked case version is superseded has RTM status `Stale` (KL-01 resolved).

**`testing/api/backend-surface.mjs` (HTTP, demo workspace)**
- Responses and shapes checked for: overview, dashboard, RTM, trends, defect aging (bucket sum equals row count), flaky, workload, approvals, evaluations, notification count and the `impact` compatibility route.
- RTM coverage denominator equals the approved requirement count, and every row status is one of the SRS §6.5 statuses.
- List `sort=key` returns keys in order, and the `priority` filter returns only matching rows.
- Simulation returns `simulated: true`, fails QG-02 at 90 %, and writes no audit event.
- Exports:
  - The CSV starts with a BOM and quoted header, and its `x-content-sha256` header matches the bytes.
  - `exports/verify` accepts that checksum and rejects an unknown one.
  - The XLSX export is a ZIP, and the release evidence is a PDF.
  - Each export appears in the audit history as `export`.
- Case import preview counts (1 valid, 1 duplicate, 1 invalid); a commit with the invalid row is refused, and a clean commit creates one case.
- Regression suggestions repeat identically, and every suggestion carries a reason.
- A demo workspace cannot create an integration token (403).

Some steps in `backend-surface.mjs` only run when the seed contains the data they need: cycle and plan progress, release compare, and revision compare. They are not counted as evidence below.

## Not covered by these checks

Several of these were covered on 2026-12-27; see `backend-controls.md`.

- Cross-tenant export isolation.
- Rejection of self or circular requirement dependencies.
- A defect created from a failed attempt inheriting its references.
- Mandatory-case exclusion in regression cycle creation.
- CI deployment confirmation.
- MFA challenge expiry and single-use recovery codes.
- The append-only audit triggers.
- Public snapshot caching.
- The frontend.

Tracker rows for these remain Pending or Partial.
