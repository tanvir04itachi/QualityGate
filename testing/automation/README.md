# Independent browser automation

The source design contains 188 automation groups and 356 variants. `data/specifications.csv` and `data/variants.csv` preserve their exact inputs, priorities, roles, tags, expected values and manual case references. The implementation register in `docs/quality` records which variants have actual browser code.

Install using `npm ci` in this directory. Run `npm run typecheck` and `npm run list` for static preparation. The browser projects cover Chromium, Firefox and WebKit. Discovery expands each authored test across the three browsers.

For owner-authorized independent execution, install browsers with `npx playwright install`. Start a fresh local QA candidate. Set `QG_BASE_URL` to its frontend URL and `QG_QA_PASSWORD` from its private fixture file. Then use `npm test -- --project=chromium` or `npm test -- --grep @smoke`. Reports and traces go to ignored `testing/reports/private/independent`. Link the run, build and outcome to the workbook only after actual execution. Keep credentials, session cookies, and private browser artifacts out of Git.

