-- Tobacco license and resale certificate uploads from the public order form.

-- AlterTable
ALTER TABLE "OrderRequest" ADD COLUMN     "deviceHash" TEXT;

-- CreateTable
CREATE TABLE "RetailerDocument" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "prospectId" TEXT,
    "deviceHash" TEXT,
    "storagePath" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RetailerDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RetailerDocument_prospectId_kind_idx" ON "RetailerDocument"("prospectId", "kind");

-- CreateIndex
CREATE INDEX "RetailerDocument_deviceHash_kind_idx" ON "RetailerDocument"("deviceHash", "kind");

-- CreateIndex
CREATE INDEX "RetailerDocument_createdAt_idx" ON "RetailerDocument"("createdAt");
