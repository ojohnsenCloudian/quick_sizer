-- AlterTable
ALTER TABLE "PageView" ADD COLUMN "device" TEXT;
ALTER TABLE "PageView" ADD COLUMN "referrer" TEXT;
ALTER TABLE "PageView" ADD COLUMN "sessionId" TEXT;
ALTER TABLE "PageView" ADD COLUMN "visitorId" TEXT;

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "visitorId" TEXT,
    "sessionId" TEXT,
    "key" TEXT,
    "meta" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "Event_name_createdAt_idx" ON "Event"("name", "createdAt");

-- CreateIndex
CREATE INDEX "Event_createdAt_idx" ON "Event"("createdAt");

-- CreateIndex
CREATE INDEX "Event_visitorId_idx" ON "Event"("visitorId");

-- CreateIndex
CREATE UNIQUE INDEX "Event_sessionId_name_key_key" ON "Event"("sessionId", "name", "key");

-- CreateIndex
CREATE INDEX "PageView_visitorId_idx" ON "PageView"("visitorId");
