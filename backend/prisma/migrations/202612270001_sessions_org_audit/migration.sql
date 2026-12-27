-- NFR-03: refresh-token families, so reuse of a rotated credential revokes the whole family.
ALTER TABLE "Session" ADD COLUMN "familyId" UUID;
UPDATE "Session" SET "familyId" = "id";
ALTER TABLE "Session" ALTER COLUMN "familyId" SET NOT NULL;
CREATE INDEX "Session_familyId_idx" ON "Session"("familyId");

CREATE TABLE "UsedRefresh" (
    "hash" TEXT NOT NULL,
    "familyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "usedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UsedRefresh_pkey" PRIMARY KEY ("hash")
);
CREATE INDEX "UsedRefresh_userId_expiresAt_idx" ON "UsedRefresh"("userId", "expiresAt");
ALTER TABLE "UsedRefresh" ADD CONSTRAINT "UsedRefresh_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- FR-18-01/04: organization-level audit history.
CREATE TABLE "OrgEvent" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "reason" TEXT,
    "detail" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrgEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OrgEvent_orgId_createdAt_idx" ON "OrgEvent"("orgId", "createdAt");
ALTER TABLE "OrgEvent" ADD CONSTRAINT "OrgEvent_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OrgEvent" ADD CONSTRAINT "OrgEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "Item_projectId_kind_state_idx" ON "Item"("projectId", "kind", "state");

-- DEMO-05: history stays append-only. The single exception is deleting rows that belong to a
-- fictional demo organization that has already expired; updates are always rejected.
CREATE OR REPLACE FUNCTION qg_project_demo_expired(project UUID) RETURNS boolean AS $$
  SELECT EXISTS (
    SELECT 1 FROM "Project" p JOIN "Organization" o ON o."id" = p."orgId"
    WHERE p."id" = project AND o."demoExpiresAt" < (now() AT TIME ZONE 'UTC')
  );
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION qg_reject_event_change() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND qg_project_demo_expired(OLD."projectId") THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'History rows are append-only' USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION qg_reject_version_change() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND qg_project_demo_expired((SELECT "projectId" FROM "Item" WHERE "id" = OLD."itemId")) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'History rows are append-only' USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION qg_reject_security_change() RETURNS trigger AS $$
BEGIN
  -- Demo identities have no password and belong only to their own expired demo organization.
  IF TG_OP = 'DELETE'
    AND EXISTS (SELECT 1 FROM "User" u WHERE u."id" = OLD."userId" AND u."passwordHash" IS NULL)
    AND EXISTS (SELECT 1 FROM "Membership" m WHERE m."userId" = OLD."userId")
    AND NOT EXISTS (
      SELECT 1 FROM "Membership" m JOIN "Organization" o ON o."id" = m."orgId"
      WHERE m."userId" = OLD."userId" AND (o."demoExpiresAt" IS NULL OR o."demoExpiresAt" >= (now() AT TIME ZONE 'UTC'))
    )
  THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'History rows are append-only' USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER "Event_append_only" ON "Event";
CREATE TRIGGER "Event_append_only" BEFORE UPDATE OR DELETE ON "Event" FOR EACH ROW EXECUTE FUNCTION qg_reject_event_change();
DROP TRIGGER "Version_append_only" ON "Version";
CREATE TRIGGER "Version_append_only" BEFORE UPDATE OR DELETE ON "Version" FOR EACH ROW EXECUTE FUNCTION qg_reject_version_change();
DROP TRIGGER "SecurityEvent_append_only" ON "SecurityEvent";
CREATE TRIGGER "SecurityEvent_append_only" BEFORE UPDATE OR DELETE ON "SecurityEvent" FOR EACH ROW EXECUTE FUNCTION qg_reject_security_change();
CREATE TRIGGER "OrgEvent_append_only" BEFORE UPDATE OR DELETE ON "OrgEvent" FOR EACH ROW EXECUTE FUNCTION qg_reject_history_change();
