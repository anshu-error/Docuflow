# DocuFlow architecture

- `web` is the public site and authenticated document workspace. It uses credentialed requests to the API.
- `api` owns password authentication, database authorization, document metadata and PDF operations.
- `database` owns the Prisma schema and PostgreSQL client.
- `worker` is reserved for asynchronous PDF jobs; processing currently runs synchronously in the API.
- `validators` and `types` contain reusable validation schemas and TypeScript types.

Guest operations process uploads in memory and return output directly without storing guest files. Signed-in document bytes are stored in a private Backblaze B2 bucket using its S3-compatible API; PostgreSQL stores metadata, ownership, usage and object keys. Each account has a 50 MB storage quota, and saved documents are deleted after three days. Dashboard queries and private document operations are scoped to the authenticated owner. Public sharing uses high-entropy tokens stored as hashes; each link expires within three days and cannot outlive its document's retention deadline.

Administrators are existing accounts whose normalized email addresses appear in the API's comma-separated `ADMIN_EMAILS` environment variable. The admin sign-in and analytics endpoints check this allowlist server-side; analytics report total accounts, active sessions, saved documents, total stored bytes and daily signups for the previous seven days. The browser requests a short-lived signed B2 download URL through the authenticated API before navigating to the file, so downloads do not rely on sending the session cookie during cross-origin navigation.

The admin analytics dashboard shows a 10 GB Backblaze B2 capacity chart based on the total size of documents tracked in DocuFlow, plus an approximate site-visit count (one per application load). Site visits are incremented through the API and persisted in PostgreSQL. Apply pending production schema changes with `pnpm --filter @docuflow/database exec prisma migrate deploy` before deploying API code that uses them.
