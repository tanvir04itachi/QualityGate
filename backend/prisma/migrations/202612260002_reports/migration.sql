-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "publicReports" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "description" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "platform" TEXT NOT NULL DEFAULT 'Web';

-- CreateTable
CREATE TABLE "PublicSnapshot" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "publicKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked" BOOLEAN NOT NULL DEFAULT false,
    "metrics" JSONB NOT NULL,

    CONSTRAINT "PublicSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemoQuota" (
    "bucket" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DemoQuota_pkey" PRIMARY KEY ("bucket")
);

-- CreateIndex
CREATE UNIQUE INDEX "PublicSnapshot_publicKey_key" ON "PublicSnapshot"("publicKey");

-- CreateIndex
CREATE INDEX "PublicSnapshot_projectId_revoked_idx" ON "PublicSnapshot"("projectId", "revoked");
