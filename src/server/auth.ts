import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

declare global {
  var _sessionFallbackSecret: string | undefined;
}

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (!globalThis._sessionFallbackSecret) {
    globalThis._sessionFallbackSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalThis._sessionFallbackSecret;
}

class AuthTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthTokenError';
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

interface SessionPayload {
  uid: string;
  email: string;
  exp: number;
}

export function signSessionToken(uid: string, email: string): string {
  const payload: SessionPayload = {
    uid,
    email,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `mt_${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    return parseAndVerifySessionToken(token);
  } catch {
    return null;
  }
}

function parseAndVerifySessionToken(token: string): SessionPayload {
  if (!token.startsWith('mt_')) {
    throw new AuthTokenError('Invalid session token format.');
  }
  const raw = token.slice(3);
  const dotIdx = raw.indexOf('.');
  if (dotIdx === -1) {
    throw new AuthTokenError('Malformed session token.');
  }
  const encoded = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    throw new AuthTokenError('Invalid session token signature. Please sign in again.');
  }
  let parsed: SessionPayload;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
  } catch {
    throw new AuthTokenError('Corrupted session token payload.');
  }
  if (!parsed.uid || !parsed.email || !parsed.exp) {
    throw new AuthTokenError('Incomplete session token.');
  }
  if (Date.now() > parsed.exp) {
    throw new AuthTokenError('Session expired. Please sign in again.');
  }
  return parsed;
}

export type DbUser = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  dbUser?: DbUser;
  authProvider?: 'session';
}

async function resolveAuthUser(authHeader?: string): Promise<{ user: DbUser; provider: 'session' } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token === 'null' || token === 'undefined') {
    return null;
  }

  const payload = parseAndVerifySessionToken(token);
  const rows = await db.select().from(users).where(eq(users.uid, payload.uid)).limit(1);
  if (rows.length === 0) {
    throw new AuthTokenError('User account for this session no longer exists. Please sign in again.');
  }
  return { user: rows[0], provider: 'session' };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const resolved = await resolveAuthUser(req.headers.authorization);
    if (!resolved) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    req.dbUser = resolved.user;
    req.authProvider = resolved.provider;
    next();
  } catch (error) {
    if (error instanceof AuthTokenError) {
      return res.status(401).json({ error: error.message });
    }
    console.error('Auth database/server error:', error);
    return res.status(500).json({ error: 'Unable to load user session. Please try again.' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  try {
    const resolved = await resolveAuthUser(req.headers.authorization);
    if (resolved) {
      req.dbUser = resolved.user;
      req.authProvider = resolved.provider;
    }
  } catch {
    // Ignore optional auth failures
  }
  next();
};

export const requireRole = (role: 'recruiter' | 'candidate') => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.dbUser) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (req.dbUser.role !== role) {
      return res.status(403).json({
        error: `Access restricted to ${role} accounts.`,
      });
    }
    next();
  };
};
