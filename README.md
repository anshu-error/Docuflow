# DocuFlow

A PDF workspace starter built with pnpm and Turborepo.

## Included

- `apps/web`: React + Vite workspace, authentication screens, PDF tool interfaces and account dashboard.
- `apps/api`: Express API for email/password authentication, private document records, downloads and sharing.
- `apps/worker`: background-worker scaffold.
- `packages/database`: Prisma schema for PostgreSQL users, sessions, folders and documents.
- `packages/validators` and `packages/types`: shared validation schemas and TypeScript types.

## Requirements

- Node.js 20+
- pnpm 10+
- PostgreSQL

## Local setup

1. Copy `.env.example` to `.env`.
2. Set `DATABASE_URL` to a PostgreSQL database you can access.
3. Install packages and generate the Prisma client:

   ```bash
   pnpm install
   pnpm --filter @docuflow/database db:generate
   pnpm --filter @docuflow/database db:migrate
   ```

4. Start the API and web app in separate terminals:

   ```bash
   pnpm --filter @docuflow/api dev
   pnpm --filter @docuflow/web dev
   ```

The API listens on `http://localhost:4000`; Vite normally uses `http://localhost:5173`. The browser sends the API's HttpOnly session cookie with credentialed requests. `WEB_ORIGIN` and `VITE_API_URL` in `.env` control the allowed web origin and API address.

## API overview

- `POST /api/auth/signup`, `POST /api/auth/signin`, `POST /api/auth/signout`, `GET /api/auth/me`
- `POST /api/auth/forgot-password` sends a single-use password reset link; `POST /api/auth/reset-password` changes the password and revokes existing sessions.
- PDF tools process files in the browser. The API does not receive source files for processing.
- `POST /api/documents/processed` accepts a validated finished PDF or ZIP output and saves it to the signed-in user's library.
- `GET /api/documents`, `GET /api/dashboard`, `GET /api/documents/:id/download`, `DELETE /api/documents/:id`
- `POST /api/documents/:id/share` creates a public download link; `GET /api/share/:token` serves it until expiry.
- `GET /health` checks API liveness; `GET /health/ready` also checks the database.

All PDF tools run on the user's device in the browser: merge, compress, split, extract, page reordering, image-to-PDF and PDF-to-PNG/JPG archive export. Source files are never sent to the API. Signed-in users can save the finished PDF or ZIP output to a private Backblaze B2 bucket through its S3-compatible API; PostgreSQL stores document metadata and the B2 object key. Guest outputs stay in the browser for download. Tool inputs are limited to six files, 12 MB per file and 40 MB total; split supports up to 100 pages and PDF-to-image supports up to 40 pages. Each account has a 50 MB total storage limit and saved documents are deleted after three days. Authenticated users can create public download links that expire within three days and never outlive the document's retention deadline. Compression uses Ghostscript WebAssembly, which downloads on first use.

The browser compression engine includes Ghostscript under AGPL-3.0-or-later. Before public deployment, comply with that license and include the bundled third-party notices and corresponding source, or obtain a commercial license. The dependency's license and notices are in `apps/web/node_modules/@wasm-zoo/ghostscript/`.

Configure `B2_BUCKET`, `B2_ENDPOINT`, `B2_REGION`, `B2_KEY_ID` and `B2_APP_KEY` in the ignored root `.env`. For an existing database with PDFs in the legacy `Document.content` column, run `pnpm --filter @docuflow/api storage:migrate` to copy active documents to B2 before applying the migration that removes that column.

Password reset email uses the Resend HTTPS API. Set `RESEND_API_KEY` and `RESEND_FROM` in the root `.env`; `RESEND_FROM` must use a sender address on a verified Resend domain. Set `WEB_APP_URL` to the public frontend URL when it differs from the first `WEB_ORIGIN`. Reset links expire after 30 minutes. The API returns a configuration error for every reset request until the Resend key and sender are configured.

## Deployment notes

Use HTTPS and automated database migrations before deployment; do not expose the development API publicly without production controls. The Ghostscript WebAssembly dependency has a large first-use download (about 12 MB compressed); configure static hosting/CDN compression and caching for `.wasm` assets.
