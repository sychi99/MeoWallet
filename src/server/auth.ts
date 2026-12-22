import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { FinanceService } from './financeService.js';

const COOKIE_NAME = 'duitbot_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days (comfortable for mobile APK)
const RATE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_ATTEMPTS = 10;

export interface AuthSession {
  userId: number;
  spaceId: number;
}

declare global {
  namespace Express {
    interface Request {
      duitContext?: AuthSession;
    }
  }
}

interface AttemptRecord {
  count: number;
  resetAt: number;
}

const failedAttempts = new Map<string, AttemptRecord>();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordHash(input: string, stored: string): boolean {
  if (!stored) return false;
  if (stored.startsWith('scrypt:')) {
    const [, salt, hex] = stored.split(':');
    if (!salt || !hex) return false;
    const derived = crypto.scryptSync(input, salt, 64);
    const expected = Buffer.from(hex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }
  return verifyPassword(input, stored);
}

export function verifyPassword(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export function isDashboardAuthEnabled(passwordOverride?: string): boolean {
  const pwd = passwordOverride ?? process.env.DASHBOARD_PASSWORD ?? '';
  return pwd.trim().length > 0;
}

function getSigningKey(secretOverride?: string): Buffer {
  const secret =
    secretOverride?.trim() ||
    process.env.DASHBOARD_SESSION_SECRET?.trim() ||
    process.env.DASHBOARD_PASSWORD?.trim() ||
    'duitbot-default-signing-key-v2';
  return crypto.createHash('sha256').update(`duitbot-hmac-v2::${secret}`).digest();
}

export function createSessionToken(
  session: AuthSession | string,
  now = Date.now(),
  secretOverride?: string,
): string {
  // Backward-compatible signature when tests pass a password string directly
  if (typeof session === 'string') {
    const exp = now + SESSION_TTL_MS;
    const nonce = crypto.randomBytes(12).toString('hex');
    const payload = `${exp}.1.1.${nonce}`;
    const sig = crypto.createHmac('sha256', getSigningKey(session)).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }
  const exp = now + SESSION_TTL_MS;
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = `${exp}.${session.userId}.${session.spaceId}.${nonce}`;
  const sig = crypto.createHmac('sha256', getSigningKey(secretOverride)).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function decodeSessionToken(
  token: string | undefined,
  now = Date.now(),
  secretOverride?: string,
): AuthSession | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 5) return null;
  const [expStr, uidStr, sidStr, nonce, sig] = parts;
  const exp = Number(expStr);
  const userId = Number(uidStr);
  const spaceId = Number(sidStr);
  if (!Number.isFinite(exp) || exp < now || !Number.isInteger(userId) || !Number.isInteger(spaceId)) {
    return null;
  }
  const payload = `${expStr}.${uidStr}.${sidStr}.${nonce}`;
  const expected = crypto.createHmac('sha256', getSigningKey(secretOverride)).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return { userId, spaceId };
}

export function verifySessionToken(token: string | undefined, secretOverride?: string, now = Date.now()): boolean {
  return decodeSessionToken(token, now, secretOverride) !== null;
}

export function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function extractToken(req: Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[COOKIE_NAME];
}

function setSessionCookie(req: Request, res: Response, token: string) {
  const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${isSecure ? '; Secure' : ''}`,
  );
}

export function createDashboardAuth(finance: FinanceService, passwordOverride?: string) {
  const requireAuth = () => {
    // Always require multi-user auth when DASHBOARD_PASSWORD is set OR more than 1 user exists
    if (isDashboardAuthEnabled(passwordOverride)) return true;
    return finance.countUsers() > 1;
  };

  const resolveSession = (req: Request): AuthSession | null => {
    const decoded = decodeSessionToken(extractToken(req));
    if (!decoded) return null;
    // Verify user & space still exist
    const ctx = finance.findContextByUserId(decoded.userId);
    if (!ctx || ctx.spaceId !== decoded.spaceId) return null;
    return ctx;
  };

  const middleware = (req: Request, res: Response, next: NextFunction) => {
    if (
      req.path === '/health' ||
      req.path === '/app/version' ||
      req.path === '/auth/status' ||
      req.path === '/auth/login' ||
      req.path === '/auth/register' ||
      req.path === '/auth/logout' ||
      req.path === '/integrations/notification' ||
      req.path === '/integrations/summary'
    ) {
      return next();
    }

    const session = resolveSession(req);
    if (session) {
      req.duitContext = session;
      return next();
    }

    if (!requireAuth()) {
      req.duitContext = finance.getContextIds();
      return next();
    }

    return res.status(401).json({ error: 'Unauthorized', authRequired: true });
  };

  const handleStatus = (req: Request, res: Response) => {
    const enabled = requireAuth();
    const session = resolveSession(req);
    if (!enabled) {
      const def = finance.getUser();
      return res.json({
        enabled: false,
        authenticated: true,
        user: { id: def.id, username: def.username, displayName: def.displayName },
      });
    }
    if (!session) {
      return res.json({ enabled: true, authenticated: false });
    }
    const user = finance.forContext(session.userId, session.spaceId).getUser();
    return res.json({
      enabled: true,
      authenticated: true,
      user: { id: user.id, username: user.username, displayName: user.displayName },
    });
  };

  const handleRegister = (req: Request, res: Response) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const discordUserId = typeof req.body?.discordUserId === 'string' ? req.body.discordUserId.trim() : undefined;

    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      return res.status(400).json({
        error: 'Username harus 3–32 karakter (huruf kecil, angka, titik, garis bawah, atau strip).',
      });
    }
    if (!displayName || displayName.length < 2 || displayName.length > 60) {
      return res.status(400).json({ error: 'Nama tampilan minimal 2 karakter.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password minimal 6 karakter.' });
    }

    try {
      const created = finance.registerUser({ username, displayName, password, discordUserId });
      const token = createSessionToken({ userId: created.userId, spaceId: created.spaceId });
      setSessionCookie(req, res, token);
      return res.status(201).json({
        ok: true,
        token,
        user: { id: created.userId, username: created.username, displayName: created.displayName },
      });
    } catch (err) {
      return res.status(409).json({ error: (err as Error).message });
    }
  };

  const handleLogin = (req: Request, res: Response) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const rec = failedAttempts.get(ip);
    if (rec && rec.resetAt > now && rec.count >= MAX_ATTEMPTS) {
      const waitMin = Math.ceil((rec.resetAt - now) / 60_000);
      return res.status(429).json({
        error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${waitMin} menit.`,
      });
    }

    const usernameInput = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : 'admin';
    const username = usernameInput || 'admin';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    let matched = finance.authenticateUser(username, password);

    // Fallback: allow owner login with DASHBOARD_PASSWORD env directly for 'admin'
    if (!matched && username === 'admin') {
      const envPwd = (passwordOverride ?? process.env.DASHBOARD_PASSWORD ?? '').trim();
      if (envPwd && verifyPassword(password, envPwd)) {
        const ctx = finance.getContextIds();
        const u = finance.getUser();
        matched = { userId: ctx.userId, spaceId: ctx.spaceId, username: u.username, displayName: u.displayName };
      }
    }

    if (!matched) {
      const nextCount = rec && rec.resetAt > now ? rec.count + 1 : 1;
      failedAttempts.set(ip, { count: nextCount, resetAt: now + RATE_WINDOW_MS });
      return res.status(401).json({ error: 'Username atau password salah.' });
    }

    failedAttempts.delete(ip);
    const token = createSessionToken({ userId: matched.userId, spaceId: matched.spaceId }, now);
    setSessionCookie(req, res, token);
    return res.json({
      ok: true,
      token,
      user: { id: matched.userId, username: matched.username, displayName: matched.displayName },
    });
  };

  const handleLogout = (_req: Request, res: Response) => {
    res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    return res.json({ ok: true });
  };

  return { middleware, handleStatus, handleRegister, handleLogin, handleLogout, resolveSession };
}
