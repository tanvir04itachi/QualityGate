# Implementation decisions

Use the proposed DEC-01 through DEC-18 defaults in the original SRS §14 as the working baseline. They remain available for owner review. The current architecture uses one repository, three independently locked npm packages, one NestJS application and PostgreSQL. Cookie sessions pass through a same-origin Next.js rewrite. The local API listens on loopback.

The project uses versioned domain records and scoped links to share immutable history and optimistic concurrency across modules. Gate decisions and technical evidence use the same project lock. External deployment is a manual record. Private file storage and external delivery require a verified zero-cost choice before enabling them.

