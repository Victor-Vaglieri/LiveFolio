export const ANALYTICS_TIMEZONE = 'America/Sao_Paulo';

const ISO_TIMESTAMP_PREFIX_REGEX =
  '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])[T ][0-9]{2}:[0-9]{2}:[0-9]{2}';

export const EVENT_TIMESTAMP_SQL = `COALESCE(
  CASE
    WHEN payload->>'created_at' ~ '${ISO_TIMESTAMP_PREFIX_REGEX}'
      AND pg_input_is_valid(payload->>'created_at', 'timestamptz')
    THEN (payload->>'created_at')::timestamptz
  END,
  CASE
    WHEN payload->'head_commit'->>'timestamp' ~ '${ISO_TIMESTAMP_PREFIX_REGEX}'
      AND pg_input_is_valid(payload->'head_commit'->>'timestamp', 'timestamptz')
    THEN (payload->'head_commit'->>'timestamp')::timestamptz
  END,
  CASE
    WHEN payload->>'pushed_at' ~ '${ISO_TIMESTAMP_PREFIX_REGEX}'
      AND pg_input_is_valid(payload->>'pushed_at', 'timestamptz')
    THEN (payload->>'pushed_at')::timestamptz
  END,
  created_at AT TIME ZONE 'UTC'
)`;

export const COMMIT_COUNT_SQL = `CASE
  WHEN jsonb_typeof(payload->'commits') = 'array' AND jsonb_array_length(payload->'commits') > 0
    THEN jsonb_array_length(payload->'commits')
  WHEN jsonb_typeof(payload->'payload'->'commits') = 'array' AND jsonb_array_length(payload->'payload'->'commits') > 0
    THEN jsonb_array_length(payload->'payload'->'commits')
  ELSE 1
END`;

export const HOME_SUMMARY_SQL = `SELECT
  COUNT(*)::int AS total_events,
  COALESCE(SUM(${COMMIT_COUNT_SQL}), 0)::int AS total_commits,
  COUNT(DISTINCT repo)::int AS tracked_repos,
  MAX(${EVENT_TIMESTAMP_SQL}) AS last_event_at
FROM github_events`;

export const HOME_REPO_STATS_SQL = `SELECT
  repo,
  SUM(${COMMIT_COUNT_SQL})::int AS commit_count
FROM github_events
GROUP BY repo
ORDER BY commit_count DESC, repo ASC`;

export const STATS_REPO_SQL = `SELECT
  repo,
  SUM(${COMMIT_COUNT_SQL})::int AS commit_count,
  COUNT(*)::int AS event_count
FROM github_events
GROUP BY repo
ORDER BY commit_count DESC, repo ASC`;

export const STATS_DAILY_7D_SQL = `SELECT
  TO_CHAR((${EVENT_TIMESTAMP_SQL}) AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS day_key,
  SUM(${COMMIT_COUNT_SQL})::int AS commit_count
FROM github_events
WHERE (${EVENT_TIMESTAMP_SQL}) >= (date_trunc('day', NOW() AT TIME ZONE 'America/Sao_Paulo') - INTERVAL '6 days') AT TIME ZONE 'America/Sao_Paulo'
GROUP BY day_key
ORDER BY day_key ASC`;

export const STATS_RECENT_STREAM_SQL = `SELECT
  id,
  repo,
  author,
  payload,
  (${EVENT_TIMESTAMP_SQL}) AS event_ts,
  (${COMMIT_COUNT_SQL})::int AS commit_count
FROM github_events
ORDER BY event_ts DESC, id DESC
LIMIT 6`;

export const ACTIVITY_SUMMARY_SQL = `SELECT
  COUNT(*)::int AS total_events,
  COUNT(DISTINCT repo)::int AS total_repos
FROM github_events`;

export const ACTIVITY_EVENTS_SQL = `WITH normalized_events AS (
  SELECT
    id,
    repo,
    author,
    branch,
    payload,
    (${EVENT_TIMESTAMP_SQL}) AS event_ts
  FROM github_events
),
ranked_events AS (
  SELECT
    id,
    repo,
    author,
    branch,
    payload,
    event_ts,
    ROW_NUMBER() OVER (PARTITION BY repo ORDER BY event_ts DESC, id DESC) AS rn,
    COUNT(*) OVER (PARTITION BY repo)::int AS repo_total_events,
    MAX(event_ts) OVER (PARTITION BY repo) AS repo_latest_ts
  FROM normalized_events
)
SELECT
  id,
  repo,
  author,
  branch,
  payload,
  event_ts,
  repo_total_events,
  repo_latest_ts
FROM ranked_events
WHERE rn <= 10
ORDER BY repo_latest_ts DESC, event_ts DESC, id DESC`;

export interface DailySeriesPoint {
  dateKey: string;
  day: string;
  count: number;
}

function toValidDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

export function formatDateKeyInTimeZone(
  value: Date | string | number,
  timeZone: string = ANALYTICS_TIMEZONE
): string {
  const date = toValidDate(value);
  if (!date) return '';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((part) => part.type === 'year')?.value ?? '';
  const month = parts.find((part) => part.type === 'month')?.value ?? '';
  const day = parts.find((part) => part.type === 'day')?.value ?? '';
  return `${year}-${month}-${day}`;
}

export function getShortWeekdayInTimeZone(
  value: Date | string | number,
  timeZone: string = ANALYTICS_TIMEZONE
): string {
  const date = toValidDate(value);
  if (!date) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
  }).format(date);
}

export function buildLast7DaysSeries(
  dailyCountsByDateKey: Record<string, number>,
  referenceDate: Date = new Date(),
  timeZone: string = ANALYTICS_TIMEZONE
): DailySeriesPoint[] {
  const todayKey = formatDateKeyInTimeZone(referenceDate, timeZone);
  const [yearStr, monthStr, dayStr] = todayKey.split('-');
  const y = Number.parseInt(yearStr, 10);
  const m = Number.parseInt(monthStr, 10);
  const d = Number.parseInt(dayStr, 10);

  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return [];
  }

  const series: DailySeriesPoint[] = [];
  for (let i = 0; i < 7; i += 1) {
    const noonUtc = new Date(Date.UTC(y, m - 1, d - (6 - i), 12, 0, 0));
    const dateKey = formatDateKeyInTimeZone(noonUtc, 'UTC');
    const day = getShortWeekdayInTimeZone(noonUtc, 'UTC');
    const rawCount = dailyCountsByDateKey[dateKey];
    const count = typeof rawCount === 'number' && Number.isFinite(rawCount) ? rawCount : 0;
    series.push({ dateKey, day, count });
  }
  return series;
}

export function formatEventDate(
  value: Date | string | number | null | undefined,
  timeZone: string = ANALYTICS_TIMEZONE
): string | null {
  const date = toValidDate(value);
  if (!date) return null;
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export function formatEventDayAndTime(
  value: Date | string | number | null | undefined,
  timeZone: string = ANALYTICS_TIMEZONE
): { dayStr: string; timeStr: string } {
  const date = toValidDate(value);
  if (!date) {
    return { dayStr: 'Unavailable', timeStr: '--:--' };
  }

  const dayStr = new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
  }).format(date);

  const timeStr = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);

  return { dayStr, timeStr };
}

export function formatActivityTimestamp(
  value: Date | string | number | null | undefined,
  timeZone: string = ANALYTICS_TIMEZONE
): string {
  const date = toValidDate(value);
  if (!date) return 'Unavailable';
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

function extractFirstLine(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const firstLine = value.split(/\r?\n/)[0].trim();
  return firstLine.length > 0 ? firstLine : null;
}

export function extractCommitMessage(
  payload: unknown,
  fallback = 'Initial commit or system event'
): string {
  if (!payload || typeof payload !== 'object') {
    return fallback;
  }

  const p = payload as Record<string, unknown>;
  const headCommit = p.head_commit as Record<string, unknown> | undefined;
  const nestedPayload = p.payload as Record<string, unknown> | undefined;
  const nestedCommits = Array.isArray(nestedPayload?.commits)
    ? (nestedPayload.commits as Array<Record<string, unknown>>)
    : undefined;
  const directCommits = Array.isArray(p.commits)
    ? (p.commits as Array<Record<string, unknown>>)
    : undefined;

  const message =
    extractFirstLine(headCommit?.message) ??
    extractFirstLine(nestedCommits?.[0]?.message) ??
    extractFirstLine(directCommits?.[0]?.message) ??
    extractFirstLine(p.message);

  if (message) {
    return message;
  }

  if (typeof nestedPayload?.head === 'string' && nestedPayload.head.trim().length > 0) {
    return `Push: ${nestedPayload.head.trim().substring(0, 7)}`;
  }

  if (typeof p.head === 'string' && p.head.trim().length > 0) {
    return `Push: ${p.head.trim().substring(0, 7)}`;
  }

  return fallback;
}

export function extractCommitCount(payload: unknown): number {
  if (!payload || typeof payload !== 'object') {
    return 1;
  }

  const p = payload as Record<string, unknown>;
  if (Array.isArray(p.commits) && p.commits.length > 0) {
    return p.commits.length;
  }

  const nested = p.payload;
  if (nested && typeof nested === 'object') {
    const nestedCommits = (nested as Record<string, unknown>).commits;
    if (Array.isArray(nestedCommits) && nestedCommits.length > 0) {
      return nestedCommits.length;
    }
  }

  return 1;
}
