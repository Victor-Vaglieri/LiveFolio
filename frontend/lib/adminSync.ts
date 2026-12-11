export const MIN_SYNC_DAYS = 1;
export const MAX_SYNC_DAYS = 365;

export type ParseSyncDaysResult =
  | { ok: true; days: number | null }
  | { ok: false; error: string };

export interface TriggerBackendGitHubSyncOptions {
  backendBaseUrl: string;
  adminSecret: string;
  days?: number | null;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface TriggerBackendGitHubSyncResult {
  status: number;
  body: Record<string, unknown>;
}

export function parseSyncDays(raw: unknown): ParseSyncDaysResult {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, days: null };
  }

  let parsed: number;
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw)) {
      return { ok: false, error: 'days must be an integer between 1 and 365' };
    }
    parsed = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed === '') {
      return { ok: true, days: null };
    }
    if (!/^\d+$/.test(trimmed)) {
      return { ok: false, error: 'days must be an integer between 1 and 365' };
    }
    parsed = Number(trimmed);
  } else {
    return { ok: false, error: 'days must be an integer between 1 and 365' };
  }

  if (!Number.isSafeInteger(parsed) || parsed < MIN_SYNC_DAYS || parsed > MAX_SYNC_DAYS) {
    return { ok: false, error: 'days must be an integer between 1 and 365' };
  }

  return { ok: true, days: parsed };
}

export function resolveBackendBaseUrl(
  env: Record<string, string | undefined> = process.env
): string | null {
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
    return `${parsed.origin}${path}`;
  } catch {
    return null;
  }
}

export async function triggerBackendGitHubSync(
  options: TriggerBackendGitHubSyncOptions
): Promise<TriggerBackendGitHubSyncResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 60000;
  const baseUrl = options.backendBaseUrl.replace(/\/+$/, '');
  const url =
    options.days !== undefined && options.days !== null
      ? `${baseUrl}/admin/sync?days=${encodeURIComponent(String(options.days))}`
      : `${baseUrl}/admin/sync`;

  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.adminSecret}`,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      console.error('[ADMIN SYNC] Backend returned non-OK status:', response.status);
      return {
        status: 502,
        body: { error: 'GitHub sync failed' },
      };
    }

    const data = await response.json().catch(() => ({}));
    const body =
      data && typeof data === 'object' && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : { message: 'Sync completed' };

    return {
      status: 200,
      body,
    };
  } catch (err: unknown) {
    const errName = err instanceof Error ? err.name : 'UnknownError';
    console.error('[ADMIN SYNC] Sync request failed:', errName);

    if (errName === 'AbortError' || errName === 'TimeoutError') {
      return {
        status: 504,
        body: { error: 'Backend sync timed out' },
      };
    }

    return {
      status: 502,
      body: { error: 'GitHub sync failed' },
    };
  }
}
