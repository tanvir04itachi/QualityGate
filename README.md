# QualityGate

QualityGate is a local release-readiness application built with Next.js, NestJS, Prisma and PostgreSQL. The development workspace supports scoped project records, test execution, defect retests, release baselines, quality gates, QA sign-off and release authorization.

## Run locally

The verified Windows setup uses PowerShell 7, Node.js 24, npm 11, PostgreSQL 18 and Python 3. No external accounts are needed. From the project root run the following commands.

```powershell
./scripts/local-db.ps1
npm --prefix backend ci
npm --prefix backend run generate
npm --prefix backend run migrate
npm --prefix backend run seed
npm --prefix frontend ci
npm --prefix testing/automation ci
npm --prefix backend run build
npm --prefix frontend run build
```

Start the API and web app in separate terminals.

```powershell
npm --prefix backend start
```

```powershell
npm --prefix frontend start
```

Open **http://localhost:3000**. Choose **Explore fictional demo** for a private, temporary sample project. Local fixture account details are in `.local/qa-accounts.txt`. The seed creates ten distinct actors. Use an unseeded database and **First-time setup** to bootstrap an owner instead. Copy the setup key from your private backend environment when using this option.

The local database helper creates a project-owned cluster at `.local/postgres` on loopback port 55438. It can restart the same cluster. It leaves the existing Windows PostgreSQL service alone. The API listens on loopback port 4000. The frontend forwards same-origin `/api/v1` requests to the API. Use `localhost:3000` consistently so the configured Origin and browser requests match. The frontend proxy target can be set before building via `frontend/.env.local`.

On another operating system, create a dedicated PostgreSQL database, copy `backend/.env.example` to `backend/.env`, and set its connection URL, exact browser origin, a random JWT secret and independent bootstrap key. Use a loopback database named `qualitygate_dev` or `qualitygate_qa` for the bundled seed. Run the same npm commands starting at the backend install. The optional seed writes its private credentials once.

## Developer verification

```powershell
npm --prefix backend test
npm --prefix backend run test:db
npm --prefix testing/automation run typecheck
npm --prefix testing/automation run list
node testing/api/release-journey.mjs
$env:QG_BROWSER_CHANNEL = 'msedge'
node testing/developer-smoke/browser.mjs
python scripts/intake.py
```

`test:db` checks the real gate evaluation against the independent O-01–O-14 oracles. It uses a disposable `qualitygate_test` database on the same local server, which it creates and migrates on first use. It refuses any non-loopback host and any database name that does not end in `_test`. Set `TEST_DATABASE_URL` to use a different disposable database. Results are in `testing/reports/developer/gate-oracles.md` and `backend-completion.md`.

For backend work, `npm --prefix backend run dev` recompiles and restarts the API on change. `npm --prefix backend run perf:volume` measures response times on a large local dataset. `./scripts/db-backup.ps1 -Drill` backs up the local database and proves the backup restores. After changing a route or form, run `npm --prefix backend run openapi`.

The API journey creates a disposable fictional workspace and exercises both blocked and authorized releases. The browser smoke signs in using all ten local fixture accounts. Set the channel to a locally installed Microsoft Edge, or install the matching Playwright Chromium and omit the environment variable. Independent manual and Playwright execution belongs to the owner.

Before a release, commit and run `node scripts/release-check.mjs`. The [hosting guide](docs/user-guides/hosting.md) lists the settings for a free host and the release order.

## Project map

| Location | Use |
| --- | --- |
| `frontend/src` | Role workspaces, administration, evidence views and record commands |
| `backend/src/modules` | Session lifecycle, project authorization, workflows, gate calculations and reports |
| `backend/prisma` | Schema, migrations and local fixture seed |
| `testing/postman` | Postman collections for each API module; see its README |
| `docs/requirements` | Original SRS, UI handoff and prototype |
| `docs/quality/source` | Original test strategy, plan and workbooks |
| `docs/implementation-progress/requirements.csv` | Requirement descriptions, acceptance criteria, mappings and implementation disposition |
| `docs/quality/qa-handoff.md` | Verification status, QA blockers and evidence locations |
| `testing/manual` | Owner execution workbook and parsed case catalog |
| `testing/automation` | Independent browser package, workbook design and variant records |
| `CHANGELOG.log` | Timestamped additions, edits and removals of project files |

Run `python scripts/changes.py "Describe the change"` to append a change-log entry after editing. The script respects Git ignore rules and compares file contents against the previous inventory. Real credentials, local databases, private execution evidence and dependency directories stay outside the log.

Review [QA handoff](docs/quality/qa-handoff.md) and [known limitations](docs/quality/known-limitations.md) for the boundary of verified functionality.

