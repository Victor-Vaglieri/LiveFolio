import crypto from 'node:crypto';

export const DEFAULT_STREAM_KEY = 'github_events_stream';
export const DEFAULT_STREAM_MAX_LEN = 1000;

export interface RedisStreamClient {
  connect(): Promise<unknown>;
  xadd(...args: string[]): Promise<unknown>;
  quit(): Promise<unknown>;
  disconnect(): unknown;
}

export interface EnqueuePushEntry {
  redisUrl: string;
  streamKey: string;
  maxLen: number;
  payload: string;
  deliveryId: string;
  receivedAt: string;
  createClient?: (redisUrl: string, options: Record<string, unknown>) => RedisStreamClient;
}

export interface HandleGitHubWebhookOptions {
  env?: Record<string, string | undefined>;
  enqueue?: (entry: EnqueuePushEntry) => Promise<void>;
  fetchImpl?: typeof fetch;
  wakeTimeoutMs?: number;
}

export interface WebhookProxyResult {
  status: number;
  body: Record<string, unknown>;
}

export function validateGitHubSignature(
  payload: string,
  signatureHeader: string | null | undefined,
  secret: string | null | undefined
): boolean {
  if (
    typeof payload !== 'string' ||
    typeof signatureHeader !== 'string' ||
    typeof secret !== 'string' ||
    secret.length === 0
  ) {
    return false;
  }

  if (!signatureHeader.startsWith('sha256=')) {
    return false;
  }

  const providedHex = signatureHeader.slice('sha256='.length);
  if (!/^[0-9a-f]{64}$/i.test(providedHex)) {
    return false;
  }

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(payload, 'utf8')
    .digest('hex');

  return crypto.timingSafeEqual(
    Buffer.from(providedHex.toLowerCase(), 'utf8'),
    Buffer.from(expectedHex, 'utf8')
  );
}

export function resolveStreamConfig(
  env: Record<string, string | undefined> = process.env
): { streamKey: string; maxLen: number } {
  const streamKey = env.LIVEFOLIO_REDIS_STREAM_KEY?.trim() || DEFAULT_STREAM_KEY;
  const rawMaxLen = env.LIVEFOLIO_REDIS_STREAM_MAX_LEN?.trim();

  let maxLen = DEFAULT_STREAM_MAX_LEN;
  if (rawMaxLen && /^[1-9]\d*$/.test(rawMaxLen)) {
    const parsed = Number(rawMaxLen);
    if (Number.isSafeInteger(parsed) && parsed > 0) {
      maxLen = parsed;
    }
  }

  return { streamKey, maxLen };
}

export async function enqueuePushToRedisStream(entry: EnqueuePushEntry): Promise<void> {
  const clientOptions = {
    connectTimeout: 5000,
    commandTimeout: 5000,
    maxRetriesPerRequest: 1,
    lazyConnect: true,
  };

  let client: RedisStreamClient;
  if (entry.createClient) {
    client = entry.createClient(entry.redisUrl, clientOptions);
  } else {
    const { default: Redis } = await import('ioredis');
    client = new Redis(entry.redisUrl, clientOptions);
  }

  try {
    await client.connect();
    await client.xadd(
      entry.streamKey,
      'MAXLEN',
      '~',
      String(entry.maxLen),
      '*',
      'payload',
      entry.payload,
      'received_at',
      entry.receivedAt,
      'event_type',
      'push',
      'delivery_id',
      entry.deliveryId
    );
  } finally {
    await client.quit().catch(() => {
      client.disconnect();
    });
  }
}

function resolveWakeHealthUrl(env: Record<string, string | undefined>): string | null {
  const candidate = env.LIVEFOLIO_BACKEND_URL?.trim() || env.BACKEND_URL?.trim();
  if (!candidate) {
    return null;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    const path = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${path}/health`;
  } catch {
    return null;
  }
}

export async function handleGitHubWebhookProxy(
  req: Request,
  options?: HandleGitHubWebhookOptions
): Promise<WebhookProxyResult> {
  const env = options?.env ?? process.env;
  const payload = await req.text();
  const signatureHeader = req.headers.get('x-hub-signature-256');
  const eventType = req.headers.get('x-github-event') || '';
  const deliveryId = req.headers.get('x-github-delivery') || crypto.randomUUID();

  if (!validateGitHubSignature(payload, signatureHeader, env.GITHUB_WEBHOOK_SECRET)) {
    return { status: 401, body: { error: 'Invalid signature' } };
  }

  if (eventType === 'ping') {
    return { status: 200, body: { status: 'Pong' } };
  }

  if (eventType !== 'push') {
    return { status: 202, body: { status: 'Event ignored' } };
  }

  const redisUrl = env.REDIS_URL?.trim();
  if (!redisUrl) {
    console.error('[WEBHOOK PROXY] Missing REDIS_URL configuration');
    return { status: 500, body: { error: 'Internal server error' } };
  }

  const { streamKey, maxLen } = resolveStreamConfig(env);
  const receivedAt = new Date().toISOString();
  const enqueue = options?.enqueue ?? enqueuePushToRedisStream;

  try {
    await enqueue({
      redisUrl,
      streamKey,
      maxLen,
      payload,
      deliveryId,
      receivedAt,
    });
  } catch (err: unknown) {
    const errName = err instanceof Error ? err.name : 'UnknownError';
    console.error('[WEBHOOK PROXY] Failed to enqueue push event:', errName);
    return { status: 500, body: { error: 'Internal server error' } };
  }

  const wakeUrl = resolveWakeHealthUrl(env);
  if (wakeUrl) {
    const fetchImpl = options?.fetchImpl ?? fetch;
    const wakeTimeoutMs = options?.wakeTimeoutMs ?? 1500;
    try {
      await fetchImpl(wakeUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(wakeTimeoutMs),
      });
    } catch {
      // Best-effort wake-up failure does not block webhook acknowledgement
    }
  }

  return {
    status: 202,
    body: { status: 'Event received and pushed to stream' },
  };
}
