# Local API

Open [interactive API documentation](http://127.0.0.1:4000/api/docs) on a local development API. The frontend calls the same-origin `/api/v1` path. API hydration starts with `GET /me`. All mutation callers send the configured Origin and cookie-authenticated callers also send the session CSRF token. Refresh rotates the database credential and access cookie.

| Operation | Method and path relative to /api/v1 |
| --- | --- |
| Live / database ready | GET /health/live or /health/ready |
| Workspace entry | POST /auth/login, /auth/bootstrap or /demo/sessions |
| Role switch / demo reset | POST /demo/role or /demo/sessions/reset |
| Session lifecycle | POST /auth/refresh or /auth/logout |
| Project collection | GET or POST /projects/{id}/records/{kind} |
| Record and version history | GET /projects/{id}/records/{kind}/{recordId} |
| Transition | POST /projects/{id}/records/{kind}/{recordId}/commands |
| Release gates and traceability | GET /projects/{id}/summary?release={releaseId} |
| Regression suggestions | GET /projects/{id}/impact |
| Scoped audit | GET /projects/{id}/audit?page=1 |
| Project notifications | GET /projects/{id}/notifications |
| Export | GET /projects/{id}/reports/summary.csv?release={releaseId} |
| Record revision compare | GET /projects/{id}/records/{kind}/{recordId}/compare?from=1&to=2 |
| Project overview / dashboard | GET /projects/{id}/overview, /dashboard?release=&build=&cycle=&environment=&from=&to= |
| Traceability matrix | GET /projects/{id}/rtm (project) or ?release={releaseId} (baseline) |
| Progress and analytics | GET /projects/{id}/cycles/{cycleId}/progress, /plans/{planId}/progress, /workload, /trends, /defects/aging, /automation/flaky |
| Release compare / approvals / evaluations | GET /projects/{id}/releases/compare?a=&b=, /releases/{releaseId}/approvals, /releases/{releaseId}/evaluations, /evaluations/{evaluationId} |
| Gate simulation (stores nothing) | POST /projects/{id}/simulate |
| Exports (CSV/XLSX, checksummed, audited) | GET /projects/{id}/exports/{executions,defects,traceability,requirements,cases,audit}?format=csv or xlsx; POST /projects/{id}/exports/verify |
| Release evidence | GET /projects/{id}/releases/{releaseId}/evidence?format=pdf or xlsx |
| Case import | POST /projects/{id}/imports/cases/preview, /imports/cases/commit (Idempotency-Key) |
| Regression | GET /projects/{id}/regression/suggestions, /regression/cases/{caseId}/history; POST /projects/{id}/regression/cycles |
| Integration tokens | GET or POST /projects/{id}/integrations/tokens; POST /projects/{id}/integrations/tokens/{tokenId}/revoke; GET /projects/{id}/integrations/history |
| CI ingestion (Bearer qgt_ token, no cookies) | POST /integrations/runs, /integrations/builds, /integrations/deployments |
| Bulk execution (max 100 rows, Idempotency-Key) | POST /projects/{id}/slots/bulk |
| Cycle comparison / archive impact | GET /projects/{id}/cycles/compare?a=&b=, /projects/{id}/records/{kind}/{recordId}/impact |
| Organization settings, auditors and audit | POST /organizations/{id}/settings, /organizations/{id}/auditors; GET /organizations/{id}/audit |
| Invitations (organization admin) | GET or POST /organizations/{id}/invitations; POST /organizations/{id}/invitations/{invitationId}/revoke |
| Project role assignments (organization admin) | GET /organizations/{id}/projects/{projectId}/grants |
| Published releases / demo maintenance | GET /public/projects/{publicKey}/releases; POST /platform/demo/cleanup |
| Attachments (ATTACHMENTS_ENABLED) | GET or POST /projects/{id}/records/{kind}/{recordId}/attachments; GET /projects/{id}/attachments/{attachmentId}; POST …/remove |
| Account security | POST /auth/mfa, /me/mfa/setup, /me/mfa/enable, /me/mfa/disable, /me/mfa/recovery-codes, /me/email/verification, /auth/email/verify, /me/preferences; GET /me/sessions, /me/security-events |
| Platform administration | GET /platform/organizations, /platform/users; POST …/{id}/status |
| Portfolio / public snapshot | GET /organizations/{id}/portfolio; GET /public/projects/{publicKey}/summary (cacheable) |
| Manage public snapshots (PM, QL) | GET or POST /projects/{id}/public-snapshots; POST /projects/{id}/public-snapshots/{publicKey}/revoke |

Collections accept `q`, `page`, `limit`, `state`, `archived=false`, `sort` (created, updated, key, title, state, priority) with `order`, the assignment filter `mine`, and exact data filters such as `moduleId`, `priority`, `severity`, `assigneeId`, `buildId`, `cycleId` and `environmentId`. Create requests take `title` and validated type-specific `data`. Transition requests take `revision`, `action` and its typed inputs. Accepted attempts, deployment commands and imports require `Idempotency-Key`. Replay keys bind the caller, project and payload. A stale revision returns HTTP 409 with `currentRevision`; validation errors return HTTP 400 with `fieldErrors`. The generated contract is `docs/api/openapi.json` (`npm --prefix backend run openapi`). The frontend uses the HTTP status and user-facing message.

The common record route is the implementation mapping for the SRS feature-specific draft endpoints. The checked-in source of the field contract is `backend/src/modules/catalog.ts`. The source of action-specific checks is `workflow.service.ts`.

Invitation, role assignment and public snapshot lists accept `page` and return `{ total, items }` with up to 50 rows per page. The invitation list returns status and expiry without registration or join tokens. Reissuing a pending invitation revokes the earlier link. History includes accepted and revoked invitations processed after the invitation lifecycle migration and existing invitations that could be associated with an organization.

For requirement, plan, case and reusable-step revisions, omitted optional fields retain their values. Send an explicit `null` to remove an optional value. The previous revision keeps its original content.

