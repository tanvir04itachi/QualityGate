# Independent browser automation

The source design contains 188 automation groups and 356 variants. `data/specifications.csv` and `data/variants.csv` preserve their exact inputs, priorities, roles, tags, expected values and manual case references. The implementation register in `docs/quality` records which variants have actual browser code.

Install using `npm ci` in this directory. Run `npm run typecheck` and `npm run list` for static preparation. The browser projects cover Chromium, Firefox and WebKit. Discovery expands each authored test across the three browsers.

For developer verification, build the frontend with `npm --prefix frontend run build`, then run `node testing/automation/run-developer.mjs` from the project root. The runner creates a disposable loopback PostgreSQL database, starts its own frontend and API, and stores its reports under `testing/reports/private/developer`. It accepts Playwright arguments such as `--project=chromium --grep @smoke`. Run `python scripts/audit_browser_workbook.py` to reconcile script paths and implementation readiness with Playwright discovery.

For a focused developer run, set `QG_FIXTURE_SET` to a comma-separated list matching the selected cases. For example, use `tenants` with `--grep @scope` or `gates` with a single gate variant ID. Unset it for the full fixture set. If the test machine is running out of resources, run one Playwright worker at a time. The names are listed in `backend/test/db/browser-fixtures.ts`. Select every fixture that the chosen tests use.

The runner sets its own report and export limits, so the values in your local `backend/.env` do not change a result. The `clean` fixture adds a second installation without an owner and with low limits. Tests with several people use `as(fixture, role)` from `fixtures/people.ts`. Give a test that changes evidence its own fixture, because tests run side by side.

For owner-authorized independent execution, install browsers with `npx playwright install`. Start a fresh local QA candidate. Set `QG_BASE_URL` to its frontend URL and `QG_QA_PASSWORD` from its private fixture file. Then use `npm test -- --project=chromium` or `npm test -- --grep @smoke`. Reports and traces go to ignored `testing/reports/private/independent`. Link the run, build and outcome to the workbook only after actual execution. Keep credentials, session cookies, and private browser artifacts out of Git.

