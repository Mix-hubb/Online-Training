// Auth middleware: cookie JWT -> req.user. The user is loaded from the DB on EVERY request,
// so a ban or role change takes effect at once (spec section 4: banned users are rejected on every request).
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { AppError } from '../lib/errors.js';

export const SESSION_COOKIE = 'ot_session';
const SESSION_DAYS = 7;

export function signSession(userId: string): string {
  // `at` is in ms (iat only has seconds), so a session made right after a password change is told apart from older ones.
  return jwt.sign({ sub: userId, at: Date.now() }, config.JWT_SECRET, { expiresIn: `${SESSION_DAYS}d` });
}

export function setSessionCookie(res: Response, userId: string) {
  res.cookie(SESSION_COOKIE, signSession(userId), {
    httpOnly: true,
    secure: config.isProd,
    sameSite: config.isProd ? 'none' : 'lax',
    domain: config.COOKIE_DOMAIN || undefined,
    maxAge: SESSION_DAYS * 24 * 3600 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: config.isProd ? 'none' : 'lax',
    domain: config.COOKIE_DOMAIN || undefined,
    path: '/',
  });
}

function readToken(req: Request): string | null {
  const c = req.cookies?.[SESSION_COOKIE];
  if (c) return c;
  const h = req.headers.authorization;
  if (h?.startsWith('Bearer ')) return h.slice(7);
  return null;
}

async function loadUser(req: Request) {
  const token = readToken(req);
  if (!token) return null;
  try {
    const payload = jwt.verify(token, config.JWT_SECRET) as { sub?: string; iat?: number; at?: number };
    if (!payload.sub) return null;
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    const issuedAt = payload.at ?? (payload.iat ?? 0) * 1000;
    if (user?.sessionsValidFrom && issuedAt < user.sessionsValidFrom.getTime()) return null;
    return user;
  } catch {
    return null;
  }
}

/** Paths a user with mustChangePassword may still call. */
const MUST_CHANGE_ALLOWED = new Set(['/auth/me', '/auth/change-password', '/auth/logout']);

/** Sets req.user when a valid, not-banned session exists. Never fails. */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const user = await loadUser(req);
  if (user && user.status !== 'BANNED') req.user = user;
  next();
}

/** Like requireAuth, but a visitor without a session passes as a guest (req.user stays empty). */
export const guestOrAuth = (req: Request, _res: Response, next: NextFunction) => admit(req, next, true);
export const requireAuth = (req: Request, _res: Response, next: NextFunction) => admit(req, next, false);

async function admit(req: Request, next: NextFunction, guestOk: boolean) {
  try {
    const user = await loadUser(req);
    if (!user) {
      if (guestOk) return next();
      throw new AppError('UNAUTHENTICATED', 401);
    }
    if (user.status === 'BANNED') throw new AppError('BANNED', 403);
    if (user.mustChangePassword && !MUST_CHANGE_ALLOWED.has(req.originalUrl.split('?')[0])) {
      throw new AppError('MUST_CHANGE_PASSWORD', 403);
    }
    req.user = user;
    next();
  } catch (e) {
    next(e);
  }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.role !== 'ADMIN') return next(new AppError('FORBIDDEN', 403));
  next();
}

/** Learning routes: partners only see their portal. */
export function requireLearner(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.role === 'PARTNER') return next(new AppError('FORBIDDEN', 403));
  next();
}

export function me(req: Request) {
  if (!req.user) throw new AppError('UNAUTHENTICATED', 401);
  return req.user;
}
