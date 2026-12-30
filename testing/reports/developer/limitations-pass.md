# Lane D developer verification · known limitations pass · 2026-12-30

Candidate: uncommitted working tree based on `fdad95f`. Windows, production Next.js build, compiled NestJS API, disposable loopback PostgreSQL. The owner's independent QA results remain **Not Run**.

## Defects found and fixed

| Reference | Defect | Fix |
| --- | --- | --- |
| BR-22, NFR-11 | Saving again after a lost response stored a second record. | The web client reuses the idempotency key while the outcome of a change is unknown. |
| NFR-03, DEMO-02 | A late refusal for the previous demo role renewed the new session. Changing role again quickly could then fail with a conflict or sign the visitor out. | The client waits for a role change under way, and only repeats the request when the session has already changed. The API answers 401 instead of 409 when the session is gone. |
| NFR-03 | Web pages had no security headers, so another site could frame a decision screen. | Pages send framing, form target, content type and referrer rules. |
| NFR-04 | Uploads had no stricter limit than other requests. | 30 uploads a minute per session. |
| DEMO-06 | The demo deployment dialog did not say that it was fictional. | The dialog says that no real deployment takes place. |
| KL-03, NFR-20 | Four high advisories in the Prisma 6 toolchain. | Overrides select fixed `deepmerge-ts` and `effect` versions. Prisma stays on 6.19.3. |

The first four were reproduced by a failing test before the fix.

## Checks

| Check | Result |
| --- | --- |
| Backend, frontend and automation typecheck, backend and frontend lint, builds, OpenAPI check | Passed |
| Backend unit tests | 31 passed |
| Database suites | 245 of 245 passed in one run |
| Browser suite, `workbook-af6d932a6b` | 435 of 438 checks passed: Chromium 146 of 146, Firefox 146 of 146, WebKit 143 of 146. The three WebKit failures passed after fixes. |
| `npm audit`, including development packages | No advisories in the three packages |
| Clean setup by the README steps | A copy of the project was installed, migrated, seeded, built and started with its own database cluster. A demo opened. |
| Secret scan of project files | No local secret values or known key formats found |
| Export time | 10,000 rows took under one second as CSV and as XLSX |

### Failures in the full browser run

- **DEMO-01 (WebKit).** The visitor was signed out during a role change. This was the second half of the session defect above. It is now fixed and has its own test, which fails without the fix.
- **AUT-QG-04-002-V02 and AT-36 (WebKit).** Both timed out while recording a trace of several windows. Without tracing the first took 10 seconds instead of 60. Both specs now keep screenshots only.

The web client and three specs changed after the full run. The demo, interruption and keyboard specs then passed in the three browsers (`workbook-e6928fc682`, 36 of 36), the new race test in Chromium and WebKit (`workbook-af8a9068c9`, `workbook-91a74c9c3b`), and the review test in WebKit (`workbook-691fab475b`). The whole suite was not repeated on the final build.

## Notes

- An earlier database run in this pass timed out on two volume tests. The shared test database held 1.2 million rows from earlier runs. Each run now creates its own database and removes it afterwards.
- Local `backend/.env` files made before this change may still set `EXPORT_MAX_ROWS` below the SRS limit of 10,000.

## Not verified

- Hosted HTTPS, response times and cold starts (NFR-02, NFR-07), and a real mailbox.
- Assistive technology and visual review by a person (NFR-09, NFR-10).
- A deployment stopped by a failed migration (NFR-21), and the owner's portfolio evidence (BR-23, DEMO-07, DEMO-08).
- 263 workbook variants have no browser script.
