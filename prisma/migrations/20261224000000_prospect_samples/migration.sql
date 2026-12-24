-- CreateEnum
CREATE TYPE "SampleOutcome" AS ENUM ('PENDING', 'ORDERED', 'DECLINED', 'NO_REPLY');

-- CreateEnum
CREATE TYPE "SampleMethod" AS ENUM ('IN_PERSON', 'SHIPPED');

-- CreateTable
CREATE TABLE "ProspectSample" (
    "id" TEXT NOT NULL,
    "prospectId" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "method" "SampleMethod" NOT NULL DEFAULT 'IN_PERSON',
    "cigarCount" INTEGER NOT NULL,
    "contents" TEXT,
    "costUsd" DECIMAL(10,2),
    "followUpAt" TIMESTAMP(3),
    "followUpTaskId" TEXT,
    "outcome" "SampleOutcome" NOT NULL DEFAULT 'PENDING',
    "outcomeAt" TIMESTAMP(3),
    "outcomeNotes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProspectSample_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProspectSample_followUpTaskId_key" ON "ProspectSample"("followUpTaskId");

-- CreateIndex
CREATE INDEX "ProspectSample_prospectId_sentAt_idx" ON "ProspectSample"("prospectId", "sentAt");

-- CreateIndex
CREATE INDEX "ProspectSample_outcome_followUpAt_idx" ON "ProspectSample"("outcome", "followUpAt");

-- CreateIndex
CREATE INDEX "ProspectSample_sentAt_idx" ON "ProspectSample"("sentAt");

-- AddForeignKey
ALTER TABLE "ProspectSample" ADD CONSTRAINT "ProspectSample_prospectId_fkey" FOREIGN KEY ("prospectId") REFERENCES "Prospect"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProspectSample" ADD CONSTRAINT "ProspectSample_followUpTaskId_fkey" FOREIGN KEY ("followUpTaskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProspectSample" ADD CONSTRAINT "ProspectSample_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

