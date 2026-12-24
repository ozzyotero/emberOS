-- CreateTable
CREATE TABLE "PlaceListing" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "street" TEXT,
    "city" TEXT,
    "state" TEXT,
    "postcode" TEXT,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "phone" TEXT,
    "website" TEXT,
    "email" TEXT,
    "instagram" TEXT,
    "facebook" TEXT,
    "confidence" DOUBLE PRECISION,
    "datasets" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "release" TEXT NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlaceListing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Territory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "covers" TEXT,
    "states" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "minLat" DOUBLE PRECISION NOT NULL,
    "maxLat" DOUBLE PRECISION NOT NULL,
    "minLng" DOUBLE PRECISION NOT NULL,
    "maxLng" DOUBLE PRECISION NOT NULL,
    "cities" JSONB,
    "status" TEXT NOT NULL DEFAULT 'SEARCHING',
    "lastSearchedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Territory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerritoryCandidate" (
    "id" TEXT NOT NULL,
    "territoryId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "listingId" TEXT,
    "dedupeKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "relevance" TEXT NOT NULL,
    "category" TEXT,
    "street" TEXT,
    "city" TEXT,
    "state" TEXT,
    "postcode" TEXT,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "phone" TEXT,
    "website" TEXT,
    "email" TEXT,
    "instagram" TEXT,
    "facebook" TEXT,
    "sourceUrl" TEXT,
    "note" TEXT,
    "match" TEXT NOT NULL DEFAULT 'NEW',
    "matchReason" TEXT,
    "matchedProspectId" TEXT,
    "matchedCustomerId" TEXT,
    "decision" TEXT NOT NULL DEFAULT 'PENDING',
    "prospectId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TerritoryCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerritoryJob" (
    "id" TEXT NOT NULL,
    "territoryId" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "found" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerritoryJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlaceListing_state_idx" ON "PlaceListing"("state");

-- CreateIndex
CREATE INDEX "PlaceListing_lat_lng_idx" ON "PlaceListing"("lat", "lng");

-- CreateIndex
CREATE INDEX "Territory_createdAt_idx" ON "Territory"("createdAt");

-- CreateIndex
CREATE INDEX "TerritoryCandidate_territoryId_decision_match_idx" ON "TerritoryCandidate"("territoryId", "decision", "match");

-- CreateIndex
CREATE UNIQUE INDEX "TerritoryCandidate_territoryId_dedupeKey_key" ON "TerritoryCandidate"("territoryId", "dedupeKey");

-- CreateIndex
CREATE INDEX "TerritoryJob_status_createdAt_idx" ON "TerritoryJob"("status", "createdAt");

-- CreateIndex
CREATE INDEX "TerritoryJob_territoryId_idx" ON "TerritoryJob"("territoryId");

-- AddForeignKey
ALTER TABLE "Territory" ADD CONSTRAINT "Territory_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerritoryCandidate" ADD CONSTRAINT "TerritoryCandidate_territoryId_fkey" FOREIGN KEY ("territoryId") REFERENCES "Territory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerritoryJob" ADD CONSTRAINT "TerritoryJob_territoryId_fkey" FOREIGN KEY ("territoryId") REFERENCES "Territory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

