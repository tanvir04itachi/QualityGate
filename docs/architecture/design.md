# Application architecture

```mermaid
flowchart LR
    B[Browser] -->|Same-origin cookie and CSRF header| W[Next.js App Router]
    W -->|Local HTTP proxy| A[NestJS REST API]
    A --> S[Session and scoped role checks]
    S --> C[Workflow command service]
    C -->|Project lock and transaction| P[(PostgreSQL)]
    S --> R[Scoped reports and RTM]
    R --> P
```

The HTTP API resolves the actor from an expiring signed token and database session. Each project command checks active organization membership and project grants again. Cross-record lookups include the same project ID. Platform operations and organization administration have separate entry points.

A project row lock serializes record allocation, evidence mutation and release commands within a project. A command appends a version and audit event in its transaction. The same transaction records affected pending-release invalidation. The server recomputes protected gate rules before a release decision. Exact references, actor, time and baseline stay in historical versions. Independent QA workbooks are stored outside the product database.

