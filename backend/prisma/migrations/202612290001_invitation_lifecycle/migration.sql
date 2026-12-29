ALTER TABLE "Ticket"
  ADD COLUMN "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN "orgId" UUID,
  ADD COLUMN "acceptedAt" TIMESTAMP(3),
  ADD COLUMN "revokedAt" TIMESTAMP(3);

ALTER TABLE "Ticket" ALTER COLUMN "id" DROP DEFAULT;

UPDATE "Ticket" AS ticket
SET "orgId" = org.id
FROM "Organization" AS org
WHERE ticket.kind = 'join' AND ticket.data->>'orgId' = org.id::text;

UPDATE "Ticket" AS ticket
SET "orgId" = membership."orgId"
FROM "Membership" AS membership
WHERE ticket.kind = 'invite' AND ticket."userId" = membership."userId"
  AND NOT EXISTS (
    SELECT 1 FROM "Membership" AS other
    WHERE other."userId" = ticket."userId" AND other."orgId" <> membership."orgId"
  );

CREATE UNIQUE INDEX "Ticket_id_key" ON "Ticket"("id");
CREATE INDEX "Ticket_orgId_expiresAt_id_idx" ON "Ticket"("orgId", "expiresAt", "id");
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_orgId_fkey"
  FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
