-- CreateTable
CREATE TABLE "competitor" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competitor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competitor_snapshot" (
    "id" TEXT NOT NULL,
    "competitorId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "offers" JSONB NOT NULL DEFAULT '[]',
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competitor_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market_report" (
    "id" TEXT NOT NULL,
    "topics" JSONB NOT NULL DEFAULT '[]',
    "conclusions" TEXT[],
    "ideas" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_report_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "competitor_url_key" ON "competitor"("url");

-- CreateIndex
CREATE INDEX "competitor_snapshot_competitorId_fetchedAt_idx" ON "competitor_snapshot"("competitorId", "fetchedAt");

-- AddForeignKey
ALTER TABLE "competitor_snapshot" ADD CONSTRAINT "competitor_snapshot_competitorId_fkey" FOREIGN KEY ("competitorId") REFERENCES "competitor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

