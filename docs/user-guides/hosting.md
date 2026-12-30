# Hosting setup

Nothing is hosted yet. The owner decides when and where to deploy. This page lists the settings a host needs, using the free providers named in SRS §11.1. Check each provider's current allowance and terms before signing up. Do not enable a paid plan or an automatic upgrade (DEC-10).

Any host that runs Node.js 24 and PostgreSQL works. The code contains no provider address.

## Database (for example Neon)

1. Create an empty PostgreSQL database for this application only.
2. Copy its TLS connection string. Use the direct connection for migrations. Prisma migrations need a session, which a transaction pooler does not give.

## API (for example Render)

| Setting | Value |
| --- | --- |
| Root folder | `backend` |
| Build | `npm ci --include=dev && npm run generate && npm run build` |
| Start | `npm run start:prod` |
| Health check | `/api/v1/health/ready` |

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | The database connection string |
| `APP_ORIGIN` | The exact web address, starting with `https://`. The API does not start without https. |
| `HOST` | `0.0.0.0`, so that the provider can reach the process |
| `PORT` | Set by most providers. Otherwise 4000. |
| `TRUST_PROXY` | `true` behind the provider's proxy, so that limits count the visitor's address |
| `JWT_SECRET`, `BOOTSTRAP_KEY`, `DATA_ENCRYPTION_KEY` | Three different random values of at least 32 characters |
| `ATTACHMENTS_ENABLED` | `false`, unless the host keeps files between restarts |
| `EMAIL_ENABLED` | `false`. The current mail client is meant for a local test mailbox. |

`backend/.env.example` lists the optional limits. Keep the demo limits low on a free plan.

## Web app (for example Vercel)

| Setting | Value |
| --- | --- |
| Root folder | `frontend` |
| Install and build | `npm ci`, `npm run build` |
| `API_ORIGIN` | The address of the API, without a path. It is read when the app is built. |

The browser only talks to the web address. Requests under `/api/v1` are passed on to the API, so the session cookies stay on one site.

## Release order

1. Commit the change and run `node scripts/release-check.mjs`. It refuses uncommitted files, tries the migrations on an empty local database and records the result for that commit under `.local/release-checks`.
2. Back up the hosted database with the provider's own tool.
3. Run `npm run migrate` once from `backend`, with `DATABASE_URL` set to the direct connection. Stop if it fails. Never use `prisma db push` or `migrate reset` here.
4. Deploy the API, and then the web app, from the same commit.
5. Open `/api/v1/health/ready`. It answers 503 while a migration is missing or has failed. Do not authorize or announce the deployment before it answers `ready`.
6. Create the owner account with the bootstrap key, and then remove `BOOTSTRAP_KEY` from the host.

## Free plan behavior

- A free API may sleep. The web app shows a waiting or unavailable message with a retry button.
- No Redis, worker or scheduler is needed. Expired demos are removed when somebody opens a new one.
- When an allowance runs out, pause the demo. Do not upgrade.
