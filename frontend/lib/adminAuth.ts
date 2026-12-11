import crypto from 'node:crypto';

export const ADMIN_SESSION_COOKIE = 'livefolio_admin_session';
export const ADMIN_SESSION_TTL_SECONDS = 43200;
export const MAX_CV_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ALLOWED_SETTING_KEYS = [
  'hire_status',
  'company_name',
  'bio',
  'role',
  'featured_projects',
] as const;

export type AllowedSettingKey = (typeof ALLOWED_SETTING_KEYS)[number];

const SESSION_CONTEXT_PREFIX = 'livefolio-admin-session:';
const DEFAULT_ADMIN_NEXT_PATH = '/admin/tracking';

export function constantTimeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0 || b.length === 0) {
    return false;
  }

  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function createSessionToken(
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000)
): string {
  if (typeof secret !== 'string' || secret.length === 0) {
    throw new Error('ADMIN_SECRET is required');
  }

  const now = Math.floor(nowSec);
  const exp = now + ADMIN_SESSION_TTL_SECONDS;
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${SESSION_CONTEXT_PREFIX}${exp}`, 'utf8')
    .digest('base64url');

  return `${exp}.${sig}`;
}

export function verifySessionToken(
  token: string | null | undefined,
  secret: string | null | undefined,
  nowSec: number = Math.floor(Date.now() / 1000)
): boolean {
  if (
    typeof token !== 'string' ||
    token.length === 0 ||
    typeof secret !== 'string' ||
    secret.length === 0
  ) {
    return false;
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return false;
  }

  const [expStr, sig] = parts;
  if (!/^\d+$/.test(expStr) || !/^[A-Za-z0-9_-]+$/.test(sig)) {
    return false;
  }

  const exp = Number(expStr);
  const now = Math.floor(nowSec);
  if (
    !Number.isSafeInteger(exp) ||
    exp <= now ||
    exp > now + ADMIN_SESSION_TTL_SECONDS + 60
  ) {
    return false;
  }

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${SESSION_CONTEXT_PREFIX}${expStr}`, 'utf8')
    .digest('base64url');

  return constantTimeEqual(sig, expectedSig);
}

export function parseCookieHeader(
  cookieHeader: string | null | undefined
): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (typeof cookieHeader !== 'string' || cookieHeader.trim().length === 0) {
    return cookies;
  }

  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }

    const name = part.slice(0, eqIndex).trim();
    if (!name || name === '__proto__' || name === 'constructor' || name === 'prototype') {
      continue;
    }

    const rawValue = part.slice(eqIndex + 1).trim();
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }

  return cookies;
}

export function isAdminRequestAuthorized(
  req: Request,
  secret: string | undefined = process.env.ADMIN_SECRET,
  nowSec: number = Math.floor(Date.now() / 1000)
): boolean {
  if (typeof secret !== 'string' || secret.length === 0) {
    return false;
  }

  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.slice(0, 7).toLowerCase() === 'bearer ') {
    const bearerToken = authHeader.slice(7);
    if (constantTimeEqual(bearerToken, secret)) {
      return true;
    }
  }

  const cookies = parseCookieHeader(req.headers.get('cookie'));
  const sessionToken = cookies[ADMIN_SESSION_COOKIE];
  return verifySessionToken(sessionToken, secret, nowSec);
}

export function buildSessionCookieHeader(token: string, isProduction: boolean): string {
  const parts = [
    `${ADMIN_SESSION_COOKIE}=${token}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${ADMIN_SESSION_TTL_SECONDS}`,
  ];
  if (isProduction) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearSessionCookieHeader(isProduction: boolean): string {
  const parts = [
    `${ADMIN_SESSION_COOKIE}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    'Max-Age=0',
  ];
  if (isProduction) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function sanitizeNextPath(nextPath: string | null | undefined): string {
  if (typeof nextPath !== 'string') {
    return DEFAULT_ADMIN_NEXT_PATH;
  }

  if (/[\x00-\x1f\x7f\\]/.test(nextPath)) {
    return DEFAULT_ADMIN_NEXT_PATH;
  }

  const trimmed = nextPath.trim();
  if (
    !trimmed ||
    trimmed.startsWith('//') ||
    !trimmed.startsWith('/admin') ||
    trimmed.includes('..')
  ) {
    return DEFAULT_ADMIN_NEXT_PATH;
  }

  if (trimmed.length > 6 && trimmed[6] !== '/' && trimmed[6] !== '?') {
    return DEFAULT_ADMIN_NEXT_PATH;
  }

  try {
    const parsed = new URL(trimmed, 'http://localhost');
    if (
      parsed.origin !== 'http://localhost' ||
      (parsed.pathname !== '/admin' && !parsed.pathname.startsWith('/admin/')) ||
      parsed.pathname.includes('..')
    ) {
      return DEFAULT_ADMIN_NEXT_PATH;
    }
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return DEFAULT_ADMIN_NEXT_PATH;
  }
}

export function sanitizeDownloadFilename(filename: string | null | undefined): string {
  if (typeof filename !== 'string') {
    return 'document.pdf';
  }

  const cleaned = filename
    .replace(/[\r\n"\\/\x00-\x1f\x7f]/g, '')
    .replace(/^\.+/, '')
    .trim();

  return cleaned.length > 0 ? cleaned : 'document.pdf';
}

export function isValidPdfBuffer(buffer: Buffer | Uint8Array | null | undefined): boolean {
  if (!buffer || buffer.length < 5) {
    return false;
  }

  return (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  );
}

export function isAllowedSettingKey(key: unknown): key is AllowedSettingKey {
  return (
    typeof key === 'string' &&
    (ALLOWED_SETTING_KEYS as readonly string[]).includes(key)
  );
}
