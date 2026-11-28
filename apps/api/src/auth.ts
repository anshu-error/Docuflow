import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { prisma } from '@docuflow/database';
import { asyncHandler } from './http';

export const sessionCookieName = 'docuflow_session';
export const sessionDurationMs = 7 * 24 * 60 * 60 * 1000;

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

function deriveKey(password: string, salt: Buffer, length: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, length, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await deriveKey(password, salt, 64);
  return `${salt.toString('hex')}:${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [saltHex, hashHex] = storedHash.split(':');
  if (!saltHex || !hashHex || !/^[a-f\d]+$/i.test(saltHex) || !/^[a-f\d]+$/i.test(hashHex)) return false;
  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(hashHex, 'hex');
  if (expected.length !== 64) return false;
  const actual = await deriveKey(password, salt, expected.length);
  return timingSafeEqual(actual, expected);
}

export function createSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function readSessionToken(request: Request): string | null {
  const cookie = request.headers.cookie?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${sessionCookieName}=`));
  return cookie?.slice(sessionCookieName.length + 1) || null;
}

export function setSessionCookie(response: Response, token: string): void {
  const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);
  response.cookie(sessionCookieName, token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    path: '/',
    maxAge: sessionDurationMs,
  });
}

export function clearSessionCookie(response: Response): void {
  const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);
  response.clearCookie(sessionCookieName, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    path: '/',
  });
}

async function findSessionUserId(request: Request): Promise<string | null> {
  const token = readSessionToken(request);
  if (!token) return null;

  const session = await prisma.authSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    select: { userId: true, expiresAt: true },
  });
  if (!session || session.expiresAt <= new Date()) return null;
  return session.userId;
}

export const optionalAuth = asyncHandler(async (request: Request, response: Response, next: NextFunction) => {
  if (!readSessionToken(request)) {
    next();
    return;
  }
  const userId = await findSessionUserId(request);
  if (!userId) {
    clearSessionCookie(response);
    next();
    return;
  }
  request.userId = userId;
  next();
});

export const requireAuth = asyncHandler(async (request: Request, response: Response, next: NextFunction) => {
  const userId = await findSessionUserId(request);
  if (!userId) {
    response.status(401).json({ error: 'Sign in to continue.' });
    return;
  }
  request.userId = userId;
  next();
});
