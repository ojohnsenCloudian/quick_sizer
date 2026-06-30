-- CreateTable
CREATE TABLE "Config" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "token" TEXT NOT NULL,
    "notes" TEXT,
    "nodes" INTEGER NOT NULL,
    "drivesPerNode" INTEGER NOT NULL,
    "driveSize" REAL NOT NULL,
    "driveSizeUnit" TEXT NOT NULL,
    "policyType" TEXT NOT NULL,
    "rfCopiesDc1" INTEGER,
    "rfCopiesDc2" INTEGER,
    "ecK" INTEGER,
    "ecM" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "Config_token_key" ON "Config"("token");
