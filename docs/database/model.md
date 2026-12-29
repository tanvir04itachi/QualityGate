# Persistence and local operations

```mermaid
erDiagram
 User ||--o{ Session : opens
 User ||--o{ Ticket : receives
 Organization o|--o{ Ticket : scopes
 User ||--o{ Membership : holds
 Organization ||--o{ Membership : contains
 Organization ||--o{ Project : owns
 Project ||--o{ Grant : authorizes
 User ||--o{ Grant : receives
 Project ||--o{ Item : scopes
 Item ||--|{ Version : preserves
 Item ||--o{ Link : connects
 Project ||--o{ Event : audits
 User ||--o{ Notice : receives
```

The Prisma schema and SQL migrations define keys and indexes. Items carry a typed workflow identity, a scoped human key, revision, author, state and validated domain fields. Version rows capture the exact content at a command boundary. Trace links reference specific source and target revisions and use composite project foreign keys. Release baselines name the selected requirements and canonical slots. Each slot binds a case version, dataset, category, build and environment. JSON identifiers used in these snapshots are checked by the command service.

Invitation tickets use an organization foreign key and a separate public-facing management ID. The API records acceptance or revocation in the same transaction as its audit event. The invitation list derives expiry from the stored deadline. The ticket hash stays private.

Apply committed migrations with `npm --prefix backend run migrate`. For a restore drill, create a second empty disposable database and restore a local custom-format `pg_dump` there using `pg_restore`. Point a separate API instance to that database before checking the restored historical versions. Preserve the previous cluster for rollback. To start with clean QA fixtures use a new database and an isolated checkout so the existing private fixture file and evidence remain available.

