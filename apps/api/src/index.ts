import './env';
import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import multer from 'multer';
import { PDFDocument } from 'pdf-lib';
import { z } from 'zod';
import { prisma } from '@docuflow/database';
import {
  clearSessionCookie,
  createSessionToken,
  hashPassword,
  hashSessionToken,
  readSessionToken,
  requireAuth,
  sessionDurationMs,
  setSessionCookie,
  verifyPassword,
} from './auth';
import { asyncHandler, HttpError } from './http';
import { isPasswordResetEmailConfigured, sendPasswordResetEmail } from './email';
import { isPdfOperation, type PdfOperation, type ProcessedFile } from './pdf';
import { createDocumentDownloadUrl, deleteDocumentObject, uploadDocumentObject } from './storage';

const app = express();
const port = Number(process.env.PORT ?? 4000);
const allowedOrigins = (process.env.WEB_ORIGIN ?? 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)
  .map((origin) => {
    try {
      return new URL(origin).origin;
    } catch {
      throw new Error('WEB_ORIGIN must contain valid absolute origins.');
    }
  });
const adminEmails = new Set((process.env.ADMIN_EMAILS ?? '')
  .split(',')
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean));
const storageLimitBytes = 50n * 1024n * 1024n;
const backblazeStorageLimitBytes = 10n * 1024n * 1024n * 1024n;
const documentRetentionMs = 3 * 24 * 60 * 60 * 1000;
const shareLifetimeMs = documentRetentionMs;
const passwordResetLifetimeMs = 30 * 60 * 1000;
const documentCleanupIntervalMs = 5 * 60 * 1000;
type StoredDocumentRecord = {
  id: string;
  name: string;
  mimeType: string;
  fileSize: bigint;
  pageCount: number | null;
  operation: string | null;
  createdAt: Date;
};
const uploadProcessedOutput = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 1, fields: 1, fieldSize: 64 },
});
const processedOutputMetadata: Record<PdfOperation, { name: string; mimeType: string }> = {
  merge: { name: 'merged.pdf', mimeType: 'application/pdf' },
  compress: { name: 'compressed.pdf', mimeType: 'application/pdf' },
  split: { name: 'split-pages.zip', mimeType: 'application/zip' },
  extract: { name: 'extracted-pages.pdf', mimeType: 'application/pdf' },
  organize: { name: 'organized.pdf', mimeType: 'application/pdf' },
  'image-to-pdf': { name: 'images.pdf', mimeType: 'application/pdf' },
  'pdf-to-image': { name: 'pdf-pages.zip', mimeType: 'application/zip' },
};

const signUpSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
  password: z.string().min(10).max(128),
});

const signInSchema = z.object({
  email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
  password: z.string().min(1).max(128),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
});

const resetPasswordSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  password: z.string().min(10).max(128),
});

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_request, response) => response.status(429).json({ error: 'Too many authentication attempts. Try again later.' }),
});

const processingRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_request, response) => response.status(429).json({ error: 'Processing limit reached. Try again later.' }),
});

const passwordResetRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_request, response) => response.status(429).json({ error: 'Too many password reset attempts. Try again later.' }),
});

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) callback(null, true);
    else callback(new HttpError(403, 'This origin is not allowed.'));
  },
  credentials: true,
  exposedHeaders: ['Content-Disposition'],
}));
app.use(express.json({ limit: '32kb' }));
app.use((request, _response, next) => {
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method);
  const origin = request.get('origin');
  if (isMutation && origin && !allowedOrigins.includes(origin)) {
    next(new HttpError(403, 'This origin is not allowed.'));
    return;
  }
  next();
});

function getUserId(request: express.Request): string {
  if (!request.userId) throw new HttpError(401, 'Sign in to continue.');
  return request.userId;
}

const requireAdmin = asyncHandler(async (request, response, next) => {
  const user = await prisma.user.findUnique({
    where: { id: getUserId(request) },
    select: { email: true },
  });
  if (!user || !adminEmails.has(user.email.toLowerCase())) {
    response.status(403).json({ error: 'Administrator access is required.' });
    return;
  }
  next();
});

function serializeUser(user: { id: string; email: string; name: string | null; createdAt: Date }) {
  return { id: user.id, email: user.email, name: user.name, createdAt: user.createdAt.toISOString() };
}

function serializeDocument(document: {
  id: string;
  name: string;
  mimeType: string;
  fileSize: bigint;
  pageCount: number | null;
  operation: string | null;
  createdAt: Date;
}) {
  return {
    id: document.id,
    name: document.name,
    mimeType: document.mimeType,
    fileSize: document.fileSize.toString(),
    pageCount: document.pageCount,
    operation: document.operation,
    createdAt: document.createdAt.toISOString(),
    downloadUrl: `/api/documents/${document.id}/download`,
  };
}

async function saveProcessedDocument(
  userId: string,
  result: ProcessedFile,
  operation: PdfOperation,
): Promise<StoredDocumentRecord> {
  await deleteExpiredDocuments();
  const outputBytes = BigInt(result.buffer.length);
  const storageKey = `${userId}/${randomUUID()}`;
  await uploadDocumentObject(storageKey, result.buffer, result.mimeType);
  try {
    return await prisma.$transaction(async (transaction) => {
      const lockedUser = await transaction.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE
      `;
      if (lockedUser.length === 0) throw new HttpError(401, 'Sign in to continue.');

      const usage = await transaction.document.aggregate({
        where: { userId },
        _sum: { fileSize: true },
      });
      const usedBytes = usage._sum.fileSize ?? 0n;
      if (usedBytes + outputBytes > storageLimitBytes) {
        throw new HttpError(413, 'Your 50 MB storage limit would be exceeded. Delete a PDF and try again.');
      }

      return transaction.document.create({
        data: {
          name: result.name,
          storageKey,
          content: null,
          mimeType: result.mimeType,
          fileSize: outputBytes,
          pageCount: result.pageCount,
          operation,
          userId,
        },
        select: { id: true, name: true, mimeType: true, fileSize: true, pageCount: true, operation: true, createdAt: true },
      });
    });
  } catch (error) {
    try {
      await deleteDocumentObject(storageKey);
    } catch (cleanupError) {
      const message = cleanupError instanceof Error ? cleanupError.message : 'Unknown B2 cleanup error.';
      console.error(`Failed to remove B2 object after document save failed (${storageKey}): ${message}`);
    }
    throw error;
  }
}

async function sendStoredDocument(
  response: express.Response,
  document: { name: string; mimeType: string; storageKey: string; content: Uint8Array | null },
): Promise<void> {
  if (document.content !== null) {
    response
      .set({
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      .type(document.mimeType)
      .attachment(document.name)
      .send(Buffer.from(document.content));
    return;
  }

  const downloadUrl = await createDocumentDownloadUrl(
    document.storageKey,
    document.name,
    document.mimeType,
  );
  response
    .set({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    .redirect(302, downloadUrl);
}

async function createSession(userId: string, response: express.Response): Promise<void> {
  const token = createSessionToken();
  await prisma.authSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await prisma.authSession.create({
    data: {
      userId,
      tokenHash: hashSessionToken(token),
      expiresAt: new Date(Date.now() + sessionDurationMs),
    },
  });
  setSessionCookie(response, token);
}

async function deleteExpiredDocuments(): Promise<void> {
  const cutoff = new Date(Date.now() - documentRetentionMs);
  let deletedCount = 0;
  while (true) {
    const document = await prisma.document.findFirst({
      where: { createdAt: { lte: cutoff } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, storageKey: true },
    });
    if (!document) break;
    await deleteDocumentObject(document.storageKey);
    const deleted = await prisma.document.deleteMany({
      where: { id: document.id, createdAt: { lte: cutoff } },
    });
    deletedCount += deleted.count;
  }
  if (deletedCount > 0) {
    console.info(`Deleted ${deletedCount} expired document(s) and their stored objects.`);
  }
}

app.get('/', (_request, response) => {
  response.json({ status: 'ok', service: 'docuflow-api' });
});

app.get('/health/ready', asyncHandler(async (_request, response) => {
  await prisma.$queryRaw`SELECT 1`;
  response.json({ status: 'ready', database: 'connected' });
}));

app.post('/api/auth/signup', authRateLimit, asyncHandler(async (request, response) => {
  const parsed = signUpSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Enter valid account details.' });
    return;
  }

  const { name, email, password } = parsed.data;
  const passwordHash = await hashPassword(password);
  try {
    const token = createSessionToken();
    const user = await prisma.$transaction(async (transaction) => {
      const createdUser = await transaction.user.create({
        data: { name, email, passwordHash },
        select: { id: true, name: true, email: true, createdAt: true },
      });
      await transaction.authSession.create({
        data: {
          userId: createdUser.id,
          tokenHash: hashSessionToken(token),
          expiresAt: new Date(Date.now() + sessionDurationMs),
        },
      });
      return createdUser;
    });
    setSessionCookie(response, token);
    response.status(201).json({ user: serializeUser(user) });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      response.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    throw error;
  }
}));

app.post('/api/auth/signin', authRateLimit, asyncHandler(async (request, response) => {
  const parsed = signInSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: 'Enter a valid email address and password.' });
    return;
  }

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  const validPassword = await verifyPassword(
    parsed.data.password,
    user?.passwordHash ?? `${'00'.repeat(16)}:${'00'.repeat(64)}`,
  );
  if (!user || !validPassword) {
    response.status(401).json({ error: 'Email or password is incorrect.' });
    return;
  }

  await createSession(user.id, response);
  response.json({ user: serializeUser(user) });
}));

app.post('/api/admin/signin', authRateLimit, asyncHandler(async (request, response) => {
  const parsed = signInSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: 'Enter a valid email address and password.' });
    return;
  }

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  const validPassword = await verifyPassword(
    parsed.data.password,
    user?.passwordHash ?? `${'00'.repeat(16)}:${'00'.repeat(64)}`,
  );
  if (!user || !validPassword || !adminEmails.has(user.email.toLowerCase())) {
    response.status(401).json({ error: 'Administrator email or password is incorrect.' });
    return;
  }

  await createSession(user.id, response);
  response.json({ user: serializeUser(user) });
}));

app.post('/api/auth/forgot-password', passwordResetRateLimit, asyncHandler(async (request, response) => {
  const parsed = forgotPasswordSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  if (!isPasswordResetEmailConfigured()) {
    throw new HttpError(503, 'Password reset email is not configured. Set RESEND_API_KEY and RESEND_FROM.');
  }

  const user = await prisma.user.findUnique({
    where: { email: parsed.data.email },
    select: { id: true, email: true },
  });
  if (user) {
    const recentToken = await prisma.passwordResetToken.findFirst({
      where: { userId: user.id, createdAt: { gte: new Date(Date.now() - 15 * 60 * 1000) } },
      select: { id: true },
    });
    if (!recentToken) {
      const token = createSessionToken();
      const tokenHash = hashSessionToken(token);
      const expiresAt = new Date(Date.now() + passwordResetLifetimeMs);
      const configuredWebUrl = process.env.WEB_APP_URL?.trim() ||
        (process.env.WEB_ORIGIN ?? 'http://localhost:5173').split(',')[0].trim();
      const resetUrl = new URL(configuredWebUrl);
      if (resetUrl.protocol !== 'https:' && resetUrl.hostname !== 'localhost' && resetUrl.hostname !== '127.0.0.1') {
        throw new HttpError(500, 'WEB_APP_URL must use HTTPS outside local development.');
      }
      resetUrl.searchParams.set('reset-token', token);

      await prisma.$transaction(async (transaction) => {
        await transaction.passwordResetToken.deleteMany({ where: { userId: user.id } });
        await transaction.passwordResetToken.create({
          data: { tokenHash, userId: user.id, expiresAt },
        });
      });

      try {
        await sendPasswordResetEmail(user.email, resetUrl.toString());
      } catch (error) {
        await prisma.passwordResetToken.deleteMany({ where: { tokenHash } });
        const code = typeof error === 'object' && error !== null && 'code' in error &&
          typeof error.code === 'string' && /^[A-Z0-9_]{1,32}$/.test(error.code)
          ? error.code
          : error instanceof Error
            ? error.message.replace(/[\r\n]/g, ' ').slice(0, 120)
            : 'UNKNOWN';
        console.error(`Password reset email delivery failed (${code}).`);
      }
    }
  }

  response.status(202).json({
    message: 'If an account exists for that email, reset instructions may arrive shortly. Check your spam folder.',
  });
}));

app.post('/api/auth/reset-password', passwordResetRateLimit, asyncHandler(async (request, response) => {
  const parsed = resetPasswordSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: 'Enter a valid reset link and a password of at least 10 characters.' });
    return;
  }

  const tokenHash = hashSessionToken(parsed.data.token);
  const passwordHash = await hashPassword(parsed.data.password);
  const now = new Date();
  await prisma.$transaction(async (transaction) => {
    const resetToken = await transaction.passwordResetToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, expiresAt: true, usedAt: true },
    });
    if (!resetToken || resetToken.usedAt || resetToken.expiresAt <= now) {
      throw new HttpError(400, 'This reset link is invalid or expired.');
    }

    const claimed = await transaction.passwordResetToken.updateMany({
      where: { id: resetToken.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (claimed.count !== 1) throw new HttpError(400, 'This reset link is invalid or expired.');

    await transaction.user.update({
      where: { id: resetToken.userId },
      data: { passwordHash },
    });
    await transaction.authSession.deleteMany({ where: { userId: resetToken.userId } });
    await transaction.passwordResetToken.deleteMany({ where: { userId: resetToken.userId } });
  });

  response.json({ message: 'Password has been reset. Sign in with your new password.' });
}));

app.post('/api/auth/signout', asyncHandler(async (request, response) => {
  const token = readSessionToken(request);
  if (token) {
    await prisma.authSession.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
  }
  clearSessionCookie(response);
  response.status(204).end();
}));

app.get('/api/auth/me', requireAuth, asyncHandler(async (request, response) => {
  const user = await prisma.user.findUnique({
    where: { id: getUserId(request) },
    select: { id: true, name: true, email: true, createdAt: true },
  });
  if (!user) {
    clearSessionCookie(response);
    response.status(401).json({ error: 'Your account is no longer available.' });
    return;
  }
  response.json({ user: serializeUser(user) });
}));

app.get('/api/documents', requireAuth, asyncHandler(async (request, response) => {
  await deleteExpiredDocuments();
  const documents = await prisma.document.findMany({
    where: { userId: getUserId(request) },
    orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, mimeType: true, fileSize: true, pageCount: true, operation: true, createdAt: true },
  });
  response.json({ documents: documents.map(serializeDocument) });
}));

app.get('/api/dashboard', requireAuth, asyncHandler(async (request, response) => {
  const userId = getUserId(request);
  await deleteExpiredDocuments();

  const today = new Date();
  const firstDay = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 6));
  const dayKeys = Array.from({ length: 7 }, (_, index) =>
    new Date(firstDay.getTime() + index * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  );
  const [documents, storage, creations] = await Promise.all([
    prisma.document.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, name: true, mimeType: true, fileSize: true, pageCount: true, operation: true, createdAt: true },
    }),
    prisma.document.aggregate({ where: { userId }, _sum: { fileSize: true } }),
    prisma.document.findMany({
      where: { userId, createdAt: { gte: firstDay } },
      select: { createdAt: true },
    }),
  ]);
  const dailyCounts = new Map(dayKeys.map((day) => [day, 0]));
  for (const creation of creations) {
    const day = creation.createdAt.toISOString().slice(0, 10);
    dailyCounts.set(day, (dailyCounts.get(day) ?? 0) + 1);
  }

  response.json({
    recentDocuments: documents.map(serializeDocument),
    storageUsedBytes: (storage._sum.fileSize ?? 0n).toString(),
    storageLimitBytes: storageLimitBytes.toString(),
    weeklyCreated: dayKeys.map((date) => ({ date, count: dailyCounts.get(date) ?? 0 })),
  });
}));

app.post('/api/analytics/visit', asyncHandler(async (_request, response) => {
  await prisma.siteAnalytics.upsert({
    where: { id: 'global' },
    create: { id: 'global', totalVisits: 1n },
    update: { totalVisits: { increment: 1n } },
  });
  response.status(204).end();
}));

app.get('/api/admin/analytics', requireAuth, requireAdmin, asyncHandler(async (_request, response) => {
  const today = new Date();
  const firstDay = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 6));
  const dayKeys = Array.from({ length: 7 }, (_, index) =>
    new Date(firstDay.getTime() + index * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  );
  const [totalUsers, totalDocuments, storage, activeSessions, recentUsers, siteAnalytics] = await Promise.all([
    prisma.user.count(),
    prisma.document.count(),
    prisma.document.aggregate({ _sum: { fileSize: true } }),
    prisma.authSession.count({ where: { expiresAt: { gt: today } } }),
    prisma.user.findMany({
      where: { createdAt: { gte: firstDay } },
      select: { createdAt: true },
    }),
    prisma.siteAnalytics.findUnique({
      where: { id: 'global' },
      select: { totalVisits: true },
    }),
  ]);
  const dailySignups = new Map(dayKeys.map((day) => [day, 0]));
  for (const user of recentUsers) {
    const day = user.createdAt.toISOString().slice(0, 10);
    dailySignups.set(day, (dailySignups.get(day) ?? 0) + 1);
  }

  response.json({
    totalUsers,
    totalDocuments,
    totalStorageBytes: (storage._sum.fileSize ?? 0n).toString(),
    backblazeStorageLimitBytes: backblazeStorageLimitBytes.toString(),
    totalVisits: (siteAnalytics?.totalVisits ?? 0n).toString(),
    activeSessions,
    weeklySignups: dayKeys.map((date) => ({ date, count: dailySignups.get(date) ?? 0 })),
  });
}));

app.post('/api/process/:operation', (_request, response) => {
  response.status(410).json({
    error: 'PDF processing now runs locally in the browser. Only finished outputs can be uploaded to your library.',
  });
});

app.post(
  '/api/documents/processed',
  requireAuth,
  processingRateLimit,
  uploadProcessedOutput.single('file'),
  asyncHandler(async (request, response) => {
    const file = request.file;
    const operationValue = typeof request.body.operation === 'string' ? request.body.operation : '';
    if (!isPdfOperation(operationValue)) throw new HttpError(400, 'This document operation is not supported.');
    const operation = operationValue;
    const metadata = processedOutputMetadata[operation];
    if (!file || file.originalname !== metadata.name || file.mimetype !== metadata.mimeType) {
      throw new HttpError(422, 'The processed output does not match the selected operation.');
    }

    let pageCount: number | null = null;
    if (metadata.mimeType === 'application/pdf') {
      if (!file.buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
        throw new HttpError(422, 'The processed output is not a readable PDF.');
      }
      try {
        pageCount = (await PDFDocument.load(file.buffer)).getPageCount();
      } catch {
        throw new HttpError(422, 'The processed output is not a readable PDF.');
      }
      if (pageCount < 1 || pageCount > 1000) {
        throw new HttpError(400, 'Processed PDFs must contain between 1 and 1,000 pages.');
      }
    } else if (!file.buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
      throw new HttpError(422, 'The processed output is not a readable ZIP archive.');
    }

    const document = await saveProcessedDocument(getUserId(request), {
      buffer: file.buffer,
      name: metadata.name,
      mimeType: metadata.mimeType,
      pageCount,
    }, operation);
    response.status(201).json({ document: serializeDocument(document) });
  }),
);

app.post('/api/documents/:id/share', requireAuth, asyncHandler(async (request, response) => {
  const id = z.string().uuid().safeParse(request.params.id);
  if (!id.success) throw new HttpError(400, 'Invalid document ID.');
  await deleteExpiredDocuments();
  const document = await prisma.document.findFirst({
    where: { id: id.data, userId: getUserId(request) },
    select: { id: true, storageKey: true, createdAt: true },
  });
  if (!document) throw new HttpError(404, 'Document not found.');

  const token = createSessionToken();
  const now = Date.now();
  const documentExpiresAt = document.createdAt.getTime() + documentRetentionMs;
  if (documentExpiresAt <= now) throw new HttpError(410, 'This document is at the end of its retention period.');
  const expiresAt = new Date(Math.min(now + shareLifetimeMs, documentExpiresAt));
  const share = await prisma.documentShare.create({
    data: {
      tokenHash: hashSessionToken(token),
      documentId: document.id,
      expiresAt,
    },
    select: { expiresAt: true },
  });
  response.status(201).json({
    downloadUrl: `/api/share/${token}`,
    expiresAt: share.expiresAt.toISOString(),
  });
}));

app.get('/api/share/:token', asyncHandler(async (request, response) => {
  const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/).safeParse(request.params.token);
  if (!token.success) throw new HttpError(404, 'Share link not found or expired.');
  await deleteExpiredDocuments();
  const share = await prisma.documentShare.findUnique({
    where: { tokenHash: hashSessionToken(token.data) },
    select: {
      expiresAt: true,
      document: { select: { name: true, mimeType: true, storageKey: true, content: true } },
    },
  });
  if (!share) throw new HttpError(404, 'Share link not found or expired.');
  if (share.expiresAt <= new Date()) throw new HttpError(410, 'This share link has expired.');
  await sendStoredDocument(response, share.document);
}));

app.get('/api/documents/:id/download', requireAuth, asyncHandler(async (request, response) => {
  const id = z.string().uuid().safeParse(request.params.id);
  if (!id.success) throw new HttpError(400, 'Invalid document ID.');
  await deleteExpiredDocuments();
  const document = await prisma.document.findFirst({
    where: { id: id.data, userId: getUserId(request) },
    select: { name: true, mimeType: true, storageKey: true, content: true },
  });
  if (!document) throw new HttpError(404, 'Document not found.');
  await sendStoredDocument(response, document);
}));

app.get('/api/documents/:id/download-url', requireAuth, asyncHandler(async (request, response) => {
  const id = z.string().uuid().safeParse(request.params.id);
  if (!id.success) throw new HttpError(400, 'Invalid document ID.');
  await deleteExpiredDocuments();
  const document = await prisma.document.findFirst({
    where: { id: id.data, userId: getUserId(request) },
    select: { name: true, mimeType: true, storageKey: true },
  });
  if (!document) throw new HttpError(404, 'Document not found.');

  const downloadUrl = await createDocumentDownloadUrl(
    document.storageKey,
    document.name,
    document.mimeType,
  );
  response.set('Cache-Control', 'private, no-store').json({ downloadUrl });
}));

app.delete('/api/documents/:id', requireAuth, asyncHandler(async (request, response) => {
  const id = z.string().uuid().safeParse(request.params.id);
  if (!id.success) throw new HttpError(400, 'Invalid document ID.');
  const userId = getUserId(request);
  const document = await prisma.document.findFirst({
    where: { id: id.data, userId },
    select: { id: true, storageKey: true },
  });
  if (!document) throw new HttpError(404, 'Document not found.');

  await deleteDocumentObject(document.storageKey);
  await prisma.document.delete({ where: { id: document.id } });
  response.status(204).end();
}));

app.use((_request, response) => {
  response.status(404).json({ error: 'Route not found.' });
});

app.use((error: unknown, _request: express.Request, response: express.Response, next: express.NextFunction) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  if (error instanceof multer.MulterError) {
    const status = error.code === 'LIMIT_FILE_SIZE' || error.code === 'LIMIT_FILE_COUNT' ? 413 : 400;
    response.status(status).json({ error: 'The upload is too large or contains too many fields.' });
    return;
  }
  if (error instanceof HttpError) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  if (typeof error === 'object' && error !== null && 'status' in error &&
      typeof error.status === 'number' && error.status >= 400 && error.status < 500) {
    response.status(error.status).json({
      error: error.status === 413 ? 'Request body is too large.' : 'The request could not be parsed.',
    });
    return;
  }

  console.error('Unhandled API error:', error);
  response.status(500).json({ error: 'An unexpected server error occurred.' });
});

const server = app.listen(port, () => {
  console.log(`DocuFlow API listening on http://localhost:${port}`);
});

const documentCleanupTimer = setInterval(() => {
  void deleteExpiredDocuments().catch((error: unknown) => {
    console.error('Expired document cleanup failed:', error);
  });
}, documentCleanupIntervalMs);
documentCleanupTimer.unref();
void deleteExpiredDocuments().catch((error: unknown) => {
  console.error('Expired document cleanup failed:', error);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    clearInterval(documentCleanupTimer);
    server.close(() => {
      void prisma.$disconnect().then(() => process.exit(0));
    });
  });
}
