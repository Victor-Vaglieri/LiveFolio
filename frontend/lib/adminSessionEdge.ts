export const ADMIN_SESSION_COOKIE = 'livefolio_admin_session';
export const ADMIN_SESSION_TTL_SECONDS = 43200;

const SESSION_CONTEXT_PREFIX = 'livefolio-admin-session:';

function decodeBase64Url(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) {
    return null;
  }

  const base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const paddingLength = (4 - (base64.length % 4)) % 4;
  const padded = base64 + '='.repeat(paddingLength);

  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export async function verifySessionTokenEdge(
  token: string | null | undefined,
  secret: string | null | undefined,
  nowSec: number = Math.floor(Date.now() / 1000)
): Promise<boolean> {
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

  const sigBytes = decodeBase64Url(sig);
  if (!sigBytes || sigBytes.length === 0) {
    return false;
  }

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    return false;
  }

  try {
    const encoder = new TextEncoder();
    const key = await subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const payloadBytes = encoder.encode(`${SESSION_CONTEXT_PREFIX}${expStr}`);
    return await subtle.verify(
      'HMAC',
      key,
      sigBytes as Uint8Array<ArrayBuffer>,
      payloadBytes
    );
  } catch {
    return false;
  }
}
