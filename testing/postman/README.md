# Postman API tests

One collection per module, in `collections/`. Each collection prepares its own data, so you can run any module on its own. Together they call every route of the API, with checks for correct results and for refused requests. A run of every module fails if a route in `docs/api/openapi.json` has no request.

| Collection | Covers |
| --- | --- |
| 01 Health | Availability and security headers |
| 02 Authentication | Sign-in, demo sessions, role switching, renewal, sign-out |
| 03 Account security | Email verification, two-step sign-in, sessions, password |
| 04 Organization and members | Invitations, roles, administrators, handing over a defect, auditors, recovery |
| 05 Platform administration | Organizations, accounts, demo cleanup |
| 06 Projects and modules | Settings, modules, milestones, project states, portfolio |
| 07 Requirements | Lifecycle, idempotency, revisions, dependencies |
| 08 Test plans | Scope, risk, approval, completion |
| 09 Test cases | Folders, shared steps, custom fields, review, links |
| 10 Case import | CSV preview and commit |
| 11 Builds and environments | Registration, deployment, retirement |
| 12 Test execution | Cycles, results, retests, skips, bulk recording |
| 13 Defects | Triage, fix, retest, reopening, critical dispositions |
| 14 Releases and gates | Policy, baseline, gates, sign-off, deployment, delegation |
| 15 Automation results | Mappings, JUnit, Playwright and QualityGate JSON |
| 16 Integrations | Tokens and machine endpoints |
| 17 Dashboards and traceability | Dashboards, RTM, progress, gate simulator |
| 18 Regression | Suggestions, decisions, regression cycles |
| 19 Reports and exports | CSV, Excel, PDF, checksums |
| 20 Attachments | Upload checks, download, removal |
| 21 Comments and notifications | Comments, mentions, inbox |
| 22 Audit | History, filters, access |
| 23 Public reports | Publishing, public reading, revocation |

## Run every module from the command line

Install Newman once with `npm install -g newman`. Then, from the project root:

```powershell
./scripts/local-db.ps1
npm --prefix backend run build
node testing/postman/run.mjs
```

The script starts its own API on port 4100 with a separate database, `qualitygate_postman`, which it rebuilds on every run. The development database is not touched.

To run some modules only, add part of their file names: `node testing/postman/run.mjs 13 releases`.

To test an API that is already running, use `node testing/postman/run.mjs --url http://127.0.0.1:4000/api/v1 13`. Name one or a few modules, because the normal sign-in limits apply.

## Run in the Postman app

1. Start the API with `npm --prefix backend start`.
2. In Postman, choose **Import** and select the `collections` folder and `QualityGate-local.postman_environment.json`.
3. Select the **QualityGate · Local** environment.
4. Open a collection and choose **Run**. Keep the requests in order, because later requests use records created by earlier ones.

Collections 03, 04, 05, 06, 16, 20 and 23 sign in as the platform administrator. For these, copy the password from `.local/qa-accounts.txt` into the **current value** of `qaPassword`. Do not save it in the environment file.

## Good to know

- Most collections open a fictional demo workspace. If you already have a demo session, it is **reset** at the start.
- The administrator collections create a new organization named `Postman · …` on every run and leave it in the database.
- Sign-in allows 10 attempts per account in 15 minutes. If you get a 429 response, wait and run again.
- Attachments need `ATTACHMENTS_ENABLED=true` in `backend/.env`. The email check needs `EMAIL_ENABLED=false`.
- These are developer checks (Lane D). They do not change the manual or browser test results.
