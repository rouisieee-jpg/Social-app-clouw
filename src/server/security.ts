import crypto from 'crypto';
import type { Request, Response } from 'express';

export const OWNER_EMAIL = 'renatarodriguez0211@gmail.com';
export const SESSION_COOKIE_NAME = 'clouw_session';
export const PERSISTENT_SESSION_TTL = 60 * 60 * 24 * 90; // 90 days

let runtimeSecret = process.env.SESSION_SECRET || '';

export function setRuntimeSecret(secret: string): void {
  if (secret && !process.env.SESSION_SECRET) {
    runtimeSecret = secret;
  }
}

export function getRuntimeSecret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (!runtimeSecret) {
    runtimeSecret = crypto.randomBytes(32).toString('hex');
  }
  return runtimeSecret;
}

export function hasConfiguredRuntimeSecret(): boolean {
  return Boolean(process.env.SESSION_SECRET || runtimeSecret);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(key, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export interface SessionPayload {
  userId: number;
  uid: string;
  role: string;
  exp: number;
}

export function signToken(payload: Omit<SessionPayload, 'exp'>, ttlSeconds = PERSISTENT_SESSION_TTL): string {
  const full: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', getRuntimeSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac('sha256', getRuntimeSecret()).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed.userId !== 'number' || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function hashSha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function hmacAudit(value: string): string {
  return crypto.createHmac('sha256', getRuntimeSecret()).update(value).digest('hex');
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    if (key) result[key] = val;
  }
  return result;
}

export function setSessionCookie(req: Request, res: Response, token: string, remember: boolean): void {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    (req.headers.origin && req.headers.origin.startsWith('https://'));

  const maxAge = remember ? PERSISTENT_SESSION_TTL : 60 * 60 * 24;
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAge}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    (req.headers.origin && req.headers.origin.startsWith('https://'));

  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function validateSafeMediaUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  const trimmed = url.trim();
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/src/assets/')) {
    return !trimmed.includes('..');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeProfileLinks(input: unknown): { label: string; url: string }[] {
  if (!Array.isArray(input)) return [];
  const result: { label: string; url: string }[] = [];
  for (const item of input.slice(0, 5)) {
    if (!item || typeof item !== 'object') continue;
    const rawUrl = String((item as any).url || '').trim();
    if (!rawUrl) continue;
    const withProtocol = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    try {
      const parsed = new URL(withProtocol);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
      const rawLabel = String((item as any).label || '').trim();
      const label = (rawLabel || parsed.hostname.replace(/^www\./, '')).slice(0, 32);
      result.push({ label, url: parsed.toString().slice(0, 300) });
    } catch {
      continue;
    }
  }
  return result;
}

export function sanitizeHexColor(value: unknown, fallback = '#34D399'): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())
    ? value.trim().toUpperCase()
    : fallback;
}

export function calculateAge(dobStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dobStr)) return null;
  const dob = new Date(`${dobStr}T00:00:00Z`);
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age--;
  }
  return age;
}

const rateLimits = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateLimits.get(key);
  if (!entry || entry.resetAt <= now) {
    rateLimits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let code = 'CLOUW-';
  for (let i = 0; i < 8; i++) {
    if (i === 4) code += '-';
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

export function toPublicUser(user: any) {
  if (!user) return null;
  return {
    id: user.id,
    uid: user.uid,
    username: user.username,
    alias: user.alias,
    avatarUrl: user.avatarUrl || '',
    coverUrl: user.coverUrl || '',
    bio: user.bio || '',
    role: user.role,
    accountStatus: user.accountStatus,
    isPrivate: Boolean(user.isPrivate),
    isVerified: Boolean(user.isVerified),
    verificationBadge: user.verificationBadge || 'none',
    verificationCategory: user.verificationCategory || '',
    isOfficial: Boolean(user.isOfficial),
    isBot: Boolean(user.isBot),
    isTestAccount: Boolean(user.isTestAccount),
    allowMessagesFrom: user.allowMessagesFrom || 'everyone',
    allowNotesReplies: Boolean(user.allowNotesReplies),
    links: Array.isArray(user.links) ? user.links : [],
    closeFriendsRingColor: user.closeFriendsRingColor || '#34D399',
    profileAccentColor: user.profileAccentColor || '#8B7EC8',
    profileTheme: user.profileTheme || 'default',
    createdAt: user.createdAt,
  };
}

export function toSelfUser(user: any) {
  if (!user) return null;
  return {
    ...toPublicUser(user),
    email: user.email,
    dob: user.dob,
    approvalStatus: user.approvalStatus,
    themePreference: user.themePreference || 'auto',
    notificationPrefs: user.notificationPrefs,
    inviteCodeUsed: user.inviteCodeUsed || null,
    acceptedRulesAt: user.acceptedRulesAt || null,
  };
}
