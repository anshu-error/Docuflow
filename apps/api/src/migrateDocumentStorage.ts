import './env';
import { prisma } from '@docuflow/database';
import { uploadDocumentObject } from './storage';

const retentionCutoff = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);

type LegacyDocument = {
  id: string;
  storageKey: string;
  mimeType: string;
  content: Uint8Array;
};

async function migrateLegacyDocuments(): Promise<void> {
  const contentColumn = await prisma.$queryRaw<{ exists: boolean }[]>`
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'Document'
        AND column_name = 'content'
    ) AS "exists"
  `;
  if (!contentColumn[0]?.exists) {
    console.info('No legacy PostgreSQL document-content column remains.');
    return;
  }

  let migratedCount = 0;
  while (true) {
    const documents = await prisma.$queryRaw<LegacyDocument[]>`
      SELECT "id", "storageKey", "mimeType", "content"
      FROM "Document"
      WHERE "content" IS NOT NULL
        AND "createdAt" > ${retentionCutoff}
      ORDER BY "createdAt" ASC
      LIMIT 1
    `;
    const document = documents[0];
    if (!document) break;

    await uploadDocumentObject(document.storageKey, document.content, document.mimeType);
    await prisma.$executeRaw`
      UPDATE "Document"
      SET "content" = NULL
      WHERE "id" = ${document.id} AND "content" IS NOT NULL
    `;
    migratedCount += 1;
  }

  console.info(`Migrated ${migratedCount} legacy document(s) to B2.`);
}

void migrateLegacyDocuments()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown storage migration error.';
    console.error(`Legacy document migration failed: ${message}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
