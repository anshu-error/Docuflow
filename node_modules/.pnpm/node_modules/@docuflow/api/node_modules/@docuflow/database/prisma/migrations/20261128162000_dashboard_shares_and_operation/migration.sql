ALTER TABLE "Document" ADD COLUMN "operation" TEXT;

CREATE INDEX "Document_createdAt_idx" ON "Document"("createdAt");

CREATE TABLE "DocumentShare" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DocumentShare_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DocumentShare_tokenHash_key" ON "DocumentShare"("tokenHash");
CREATE INDEX "DocumentShare_documentId_expiresAt_idx" ON "DocumentShare"("documentId", "expiresAt");
CREATE INDEX "DocumentShare_expiresAt_idx" ON "DocumentShare"("expiresAt");

ALTER TABLE "DocumentShare"
ADD CONSTRAINT "DocumentShare_documentId_fkey"
FOREIGN KEY ("documentId") REFERENCES "Document"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
