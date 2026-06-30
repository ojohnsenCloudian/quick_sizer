/*
  Warnings:

  - Added the required column `editCode` to the `Config` table without a default value. This is not possible if the table is not empty.
  - Added the required column `shareCode` to the `Config` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updatedAt` to the `Config` table without a default value. This is not possible if the table is not empty.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Config" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "token" TEXT NOT NULL,
    "shareCode" TEXT NOT NULL,
    "editCode" TEXT NOT NULL,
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Config" ("createdAt", "driveSize", "driveSizeUnit", "drivesPerNode", "ecK", "ecM", "id", "nodes", "notes", "policyType", "rfCopiesDc1", "rfCopiesDc2", "token") SELECT "createdAt", "driveSize", "driveSizeUnit", "drivesPerNode", "ecK", "ecM", "id", "nodes", "notes", "policyType", "rfCopiesDc1", "rfCopiesDc2", "token" FROM "Config";
DROP TABLE "Config";
ALTER TABLE "new_Config" RENAME TO "Config";
CREATE UNIQUE INDEX "Config_token_key" ON "Config"("token");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
