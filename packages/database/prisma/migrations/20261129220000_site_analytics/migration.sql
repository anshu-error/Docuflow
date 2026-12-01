CREATE TABLE "SiteAnalytics" (
    "id" TEXT NOT NULL,
    "totalVisits" BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT "SiteAnalytics_pkey" PRIMARY KEY ("id")
);
