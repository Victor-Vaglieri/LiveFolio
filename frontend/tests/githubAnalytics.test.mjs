import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, '..');

function readFrontend(relPath) {
  const fullPath = path.join(FRONTEND_DIR, relPath);
  assert.equal(fs.existsSync(fullPath), true, `Missing required file: ${relPath}`);
  return fs.readFileSync(fullPath, 'utf8');
}

describe('githubAnalytics module', () => {
  let analytics;

  before(async () => {
    analytics = await import('../lib/githubAnalytics.ts');
  });

  it('is self-contained with zero local cross-imports', () => {
    const src = readFrontend('lib/githubAnalytics.ts');
    assert.equal(/from\s+['"](?:@\/|\.\.?\/)/.test(src), false, 'githubAnalytics.ts must have zero local cross-imports');
    assert.equal(/import\s*\(\s*['"](?:@\/|\.\.?\/)/.test(src), false, 'githubAnalytics.ts must have zero local dynamic imports');
  });

  describe('constants and PostgreSQL query contracts', () => {
    it('exports ANALYTICS_TIMEZONE as America/Sao_Paulo', () => {
      assert.equal(analytics.ANALYTICS_TIMEZONE, 'America/Sao_Paulo');
    });

    it('defines EVENT_TIMESTAMP_SQL with ISO regex + pg_input_is_valid guards on all 3 JSON fields, timestamptz cast, and UTC fallback on created_at', () => {
      const sql = analytics.EVENT_TIMESTAMP_SQL;
      assert.equal(typeof sql, 'string');
      assert.match(sql, /COALESCE\s*\(/i);
      assert.match(sql, /CASE\s+WHEN\b/i);
      assert.ok(
        sql.includes("^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])[T ][0-9]{2}:[0-9]{2}:[0-9]{2}"),
        'EVENT_TIMESTAMP_SQL must guard timestamp strings with strict ISO regex'
      );
      assert.match(sql, /::timestamptz\b/i);

      const timestampFields = [
        "payload->>'created_at'",
        "payload->'head_commit'->>'timestamp'",
        "payload->>'pushed_at'",
      ];
      const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      for (const field of timestampFields) {
        const escapedField = escapeRegex(field);
        assert.equal(sql.includes(field), true, `EVENT_TIMESTAMP_SQL must check ${field}`);
        assert.equal(
          new RegExp(`pg_input_is_valid\\s*\\(\\s*${escapedField}\\s*,\\s*'timestamptz'\\s*\\)`, 'i').test(sql),
          true,
          `EVENT_TIMESTAMP_SQL must guard ${field} with pg_input_is_valid(..., 'timestamptz')`
        );
        const branchPattern = new RegExp(
          `CASE\\s+WHEN\\b[\\s\\S]*?${escapedField}\\s*~[\\s\\S]*?pg_input_is_valid\\s*\\(\\s*${escapedField}\\s*,\\s*'timestamptz'\\s*\\)[\\s\\S]*?THEN\\s*\\(\\s*${escapedField}\\s*\\)::timestamptz|` +
          `CASE\\s+WHEN\\b[\\s\\S]*?pg_input_is_valid\\s*\\(\\s*${escapedField}\\s*,\\s*'timestamptz'\\s*\\)[\\s\\S]*?${escapedField}\\s*~[\\s\\S]*?THEN\\s*\\(\\s*${escapedField}\\s*\\)::timestamptz`,
          'i'
        );
        assert.equal(
          branchPattern.test(sql),
          true,
          `EVENT_TIMESTAMP_SQL must combine ISO prefix regex and pg_input_is_valid for ${field} before ::timestamptz`
        );
      }

      assert.match(sql, /created_at\s+AT\s+TIME\s+ZONE\s+'UTC'/i);
      assert.equal(/created_at::text/i.test(sql), false, 'must not cast created_at::text');
    });

    it('defines COMMIT_COUNT_SQL handling top-level commits, nested payload.commits, and fallback 1', () => {
      const sql = analytics.COMMIT_COUNT_SQL;
      assert.equal(typeof sql, 'string');
      assert.match(sql, /jsonb_typeof\s*\(\s*payload->'commits'\s*\)\s*=\s*'array'/i);
      assert.match(sql, /jsonb_array_length\s*\(\s*payload->'commits'\s*\)/i);
      assert.match(sql, /jsonb_typeof\s*\(\s*payload->'payload'->'commits'\s*\)\s*=\s*'array'/i);
      assert.match(sql, /jsonb_array_length\s*\(\s*payload->'payload'->'commits'\s*\)/i);
      assert.match(sql, /\bELSE\s+1\b/i);
    });

    it('defines HOME_SUMMARY_SQL aggregating the full github_events table without LIMIT', () => {
      const sql = analytics.HOME_SUMMARY_SQL;
      assert.equal(typeof sql, 'string');
      assert.match(sql, /\bFROM\s+github_events\b/i);
      assert.equal(/\bLIMIT\b/i.test(sql), false, 'HOME_SUMMARY_SQL must not use LIMIT');
      assert.match(sql, /\btotal_events\b/);
      assert.match(sql, /COALESCE\s*\(\s*SUM\s*\(/i);
      assert.match(sql, /\btotal_commits\b/);
      assert.match(sql, /COUNT\s*\(\s*DISTINCT\s+repo\s*\)::int\s+AS\s+tracked_repos/i);
      assert.match(sql, /MAX\s*\(/i);
      assert.match(sql, /\blast_event_at\b/);
    });

    it('defines HOME_REPO_STATS_SQL aggregating all repos ordered by commit_count DESC, repo ASC without LIMIT', () => {
      const sql = analytics.HOME_REPO_STATS_SQL;
      assert.equal(typeof sql, 'string');
      assert.match(sql, /\bFROM\s+github_events\b/i);
      assert.equal(/\bLIMIT\b/i.test(sql), false, 'HOME_REPO_STATS_SQL must not use LIMIT');
      assert.match(sql, /SUM\s*\([\s\S]*\)::int\s+AS\s+commit_count/i);
      assert.match(sql, /\bGROUP\s+BY\s+repo\b/i);
      assert.match(sql, /\bORDER\s+BY\s+commit_count\s+DESC\s*,\s*repo\s+ASC\b/i);
    });

    it('defines STATS_REPO_SQL aggregating commit_count and event_count across all repos without LIMIT', () => {
      const sql = analytics.STATS_REPO_SQL;
      assert.equal(typeof sql, 'string');
      assert.match(sql, /\bFROM\s+github_events\b/i);
      assert.equal(/\bLIMIT\b/i.test(sql), false, 'STATS_REPO_SQL must not use LIMIT');
      assert.match(sql, /SUM\s*\([\s\S]*\)::int\s+AS\s+commit_count/i);
      assert.match(sql, /COUNT\s*\(\s*\*\s*\)::int\s+AS\s+event_count/i);
      assert.match(sql, /\bGROUP\s+BY\s+repo\b/i);
      assert.match(sql, /\bORDER\s+BY\s+commit_count\s+DESC\s*,\s*repo\s+ASC\b/i);
    });

    it('defines STATS_DAILY_7D_SQL bucketing and filtering the last 7 civil days in America/Sao_Paulo without LIMIT', () => {
      const sql = analytics.STATS_DAILY_7D_SQL;
      assert.equal(typeof sql, 'string');
      assert.match(sql, /\bFROM\s+github_events\b/i);
      assert.equal(/\bLIMIT\b/i.test(sql), false, 'STATS_DAILY_7D_SQL must not use LIMIT');
      assert.match(sql, /TO_CHAR\s*\([\s\S]*AT\s+TIME\s+ZONE\s+'America\/Sao_Paulo'[\s\S]*'YYYY-MM-DD'\s*\)\s+AS\s+day_key/i);
      assert.match(sql, /SUM\s*\([\s\S]*\)::int\s+AS\s+commit_count/i);
      assert.match(
        sql,
        /date_trunc\s*\(\s*'day'\s*,\s*NOW\s*\(\s*\)\s+AT\s+TIME\s+ZONE\s+'America\/Sao_Paulo'\s*\)\s*-\s*INTERVAL\s*'6 days'\s*\)\s*AT\s+TIME\s+ZONE\s+'America\/Sao_Paulo'/i
      );
      assert.match(sql, /\bGROUP\s+BY\b/i);
    });

    it('defines STATS_RECENT_STREAM_SQL selecting latest 6 events ordered by event_ts DESC, id DESC', () => {
      const sql = analytics.STATS_RECENT_STREAM_SQL;
      assert.equal(typeof sql, 'string');
      assert.match(sql, /\bFROM\s+github_events\b/i);
      assert.match(sql, /\brepo\b/);
      assert.match(sql, /\bauthor\b/);
      assert.match(sql, /\bpayload\b/);
      assert.match(sql, /\bAS\s+event_ts\b/i);
      assert.match(sql, /\bAS\s+commit_count\b/i);
      assert.match(sql, /\bORDER\s+BY\b[\s\S]*\bDESC\s*,\s*id\s+DESC\b/i);
      assert.match(sql, /\bLIMIT\s+6\b/i);
      assert.equal(/\bLIMIT\s+100\b/i.test(sql), false);
    });

    it('defines ACTIVITY_SUMMARY_SQL returning exact total_events and total_repos without LIMIT', () => {
      const sql = analytics.ACTIVITY_SUMMARY_SQL;
      assert.equal(typeof sql, 'string');
      assert.match(sql, /COUNT\s*\(\s*\*\s*\)::int\s+AS\s+total_events/i);
      assert.match(sql, /COUNT\s*\(\s*DISTINCT\s+repo\s*\)::int\s+AS\s+total_repos/i);
      assert.match(sql, /\bFROM\s+github_events\b/i);
      assert.equal(/\bLIMIT\b/i.test(sql), false);
    });

    it('defines ACTIVITY_EVENTS_SQL using CTE with per-repo ROW_NUMBER <= 10 and repo totals', () => {
      const sql = analytics.ACTIVITY_EVENTS_SQL;
      assert.equal(typeof sql, 'string');
      assert.match(sql, /\bWITH\b/i);
      assert.match(sql, /ROW_NUMBER\s*\(\s*\)\s+OVER\s*\(\s*PARTITION\s+BY\s+repo\s+ORDER\s+BY\s+event_ts\s+DESC\s*,\s*id\s+DESC\s*\)\s+AS\s+rn/i);
      assert.match(sql, /COUNT\s*\(\s*\*\s*\)\s+OVER\s*\(\s*PARTITION\s+BY\s+repo\s*\)::int\s+AS\s+repo_total_events/i);
      assert.match(sql, /MAX\s*\(\s*event_ts\s*\)\s+OVER\s*\(\s*PARTITION\s+BY\s+repo\s*\)\s+AS\s+repo_latest_ts/i);
      assert.match(sql, /\bWHERE\s+rn\s*<=\s*10\b/i);
      assert.match(sql, /\bORDER\s+BY\s+repo_latest_ts\s+DESC\s*,\s*event_ts\s+DESC\s*,\s*id\s+DESC\b/i);
      assert.equal(/\bLIMIT\s+100\b/i.test(sql), false);
    });
  });

  describe('timezone date & formatting helpers', () => {
    it('formatDateKeyInTimeZone formats YYYY-MM-DD in America/Sao_Paulo across UTC midnight boundary', () => {
      const utcAfterMidnight = new Date('2026-12-11T01:30:00Z'); // 2026-12-10 22:30 in Sao Paulo (UTC-3)
      assert.equal(analytics.formatDateKeyInTimeZone(utcAfterMidnight), '2026-12-10');
      assert.equal(analytics.formatDateKeyInTimeZone(utcAfterMidnight, 'UTC'), '2026-12-11');

      const brtMidnight = new Date('2026-12-11T03:00:00Z'); // 2026-12-11 00:00 in Sao Paulo
      assert.equal(analytics.formatDateKeyInTimeZone(brtMidnight), '2026-12-11');

      const singleDigitDate = new Date('2026-01-05T15:00:00Z');
      assert.equal(analytics.formatDateKeyInTimeZone(singleDigitDate), '2026-01-05');
    });

    it('getShortWeekdayInTimeZone returns short English weekday in target timezone', () => {
      const utcFridayBrtThursday = new Date('2026-12-11T01:30:00Z');
      assert.equal(analytics.getShortWeekdayInTimeZone(utcFridayBrtThursday), 'Thu');
      assert.equal(analytics.getShortWeekdayInTimeZone(utcFridayBrtThursday, 'UTC'), 'Fri');

      const brtFriday = new Date('2026-12-11T03:00:00Z');
      assert.equal(analytics.getShortWeekdayInTimeZone(brtFriday), 'Fri');
    });

    it('buildLast7DaysSeries returns 7 chronological entries anchored to America/Sao_Paulo civil day', () => {
      const nowAtUtcMidnightBoundary = new Date('2026-12-11T01:30:00Z'); // BRT is 2026-12-10 (Thu)
      const series = analytics.buildLast7DaysSeries(
        {
          '2026-12-04': 2,
          '2026-12-06': 5,
          '2026-12-10': 9,
          '2026-12-11': 99, // Future UTC day relative to BRT must NOT be included
        },
        nowAtUtcMidnightBoundary
      );

      assert.deepEqual(series, [
        { dateKey: '2026-12-04', day: 'Fri', count: 2 },
        { dateKey: '2026-12-05', day: 'Sat', count: 0 },
        { dateKey: '2026-12-06', day: 'Sun', count: 5 },
        { dateKey: '2026-12-07', day: 'Mon', count: 0 },
        { dateKey: '2026-12-08', day: 'Tue', count: 0 },
        { dateKey: '2026-12-09', day: 'Wed', count: 0 },
        { dateKey: '2026-12-10', day: 'Thu', count: 9 },
      ]);
    });

    it('buildLast7DaysSeries handles month boundaries, leap years, and empty counts', () => {
      const leapYearSeries = analytics.buildLast7DaysSeries({}, new Date('2024-03-01T12:00:00Z'));
      assert.equal(leapYearSeries.length, 7);
      assert.equal(leapYearSeries[0].dateKey, '2024-02-24');
      assert.equal(leapYearSeries[5].dateKey, '2024-02-29');
      assert.equal(leapYearSeries[6].dateKey, '2024-03-01');
      assert.ok(leapYearSeries.every((entry) => entry.count === 0));
    });

    it('formatEventDate formats readable en-US date in America/Sao_Paulo and returns null for invalid values', () => {
      assert.equal(analytics.formatEventDate('2026-12-11T01:30:00Z'), 'Dec 10, 2026');
      assert.equal(analytics.formatEventDate('2026-12-11T01:30:00Z', 'UTC'), 'Dec 11, 2026');
      assert.equal(analytics.formatEventDate(new Date('2026-12-11T03:00:00Z')), 'Dec 11, 2026');

      assert.equal(analytics.formatEventDate(null), null);
      assert.equal(analytics.formatEventDate(undefined), null);
      assert.equal(analytics.formatEventDate(''), null);
      assert.equal(analytics.formatEventDate('invalid-date'), null);
      assert.equal(analytics.formatEventDate(new Date('invalid')), null);
    });

    it('formatEventDayAndTime uses hourCycle h23 so midnight is 00:xx (never 24:xx) in America/Sao_Paulo', () => {
      const brtMidnight = analytics.formatEventDayAndTime('2026-12-11T03:05:00Z');
      assert.equal(brtMidnight.dayStr, 'Dec 11');
      assert.equal(brtMidnight.timeStr, '00:05');

      const brtPreviousNight = analytics.formatEventDayAndTime('2026-12-11T01:30:00Z');
      assert.equal(brtPreviousNight.dayStr, 'Dec 10');
      assert.equal(brtPreviousNight.timeStr, '22:30');

      const invalid = analytics.formatEventDayAndTime(null);
      assert.equal(typeof invalid.dayStr, 'string');
      assert.equal(typeof invalid.timeStr, 'string');
    });

    it('formatActivityTimestamp formats en-US timestamp with 2-digit day and hourCycle h23 in America/Sao_Paulo', () => {
      const brtMidnight = analytics.formatActivityTimestamp('2026-12-11T03:07:00Z');
      assert.match(brtMidnight, /Dec 11, 2026/);
      assert.match(brtMidnight, /00:07/);
      assert.equal(brtMidnight.includes('24:07'), false);

      const brtPrevDay = analytics.formatActivityTimestamp('2026-12-05T01:30:00Z');
      assert.match(brtPrevDay, /Dec 04, 2026/);
      assert.match(brtPrevDay, /22:30/);

      const invalid = analytics.formatActivityTimestamp(undefined);
      assert.equal(typeof invalid, 'string');
    });
  });

  describe('payload extraction helpers', () => {
    it('extractCommitMessage respects source precedence, extracts first line, handles short SHA and fallback', () => {
      assert.equal(
        analytics.extractCommitMessage({
          head_commit: { message: 'feat: primary\n\ndetails here' },
          payload: { commits: [{ message: 'nested' }] },
          commits: [{ message: 'top' }],
          message: 'generic',
        }),
        'feat: primary'
      );

      assert.equal(
        analytics.extractCommitMessage({
          payload: { commits: [{ message: 'fix: nested commit\nmore info' }] },
          commits: [{ message: 'top' }],
        }),
        'fix: nested commit'
      );

      assert.equal(
        analytics.extractCommitMessage({
          commits: [{ message: 'chore: direct commits array' }],
        }),
        'chore: direct commits array'
      );

      assert.equal(
        analytics.extractCommitMessage({ message: 'sync: event message' }),
        'sync: event message'
      );

      const nestedShaMsg = analytics.extractCommitMessage({ payload: { head: 'abcdef1234567890' } });
      assert.ok(nestedShaMsg.includes('abcdef1'), `Expected short SHA in "${nestedShaMsg}"`);

      const directShaMsg = analytics.extractCommitMessage({ head: '1234567890abcdef' });
      assert.ok(directShaMsg.includes('1234567'), `Expected short SHA in "${directShaMsg}"`);

      assert.equal(analytics.extractCommitMessage(null, 'System update pushed'), 'System update pushed');
      assert.equal(analytics.extractCommitMessage({}, 'System update pushed'), 'System update pushed');
      assert.ok(analytics.extractCommitMessage(undefined).length > 0);
    });

    it('extractCommitCount extracts commit count from top-level or nested commits array with fallback 1', () => {
      assert.equal(analytics.extractCommitCount({ commits: [{}, {}, {}] }), 3);
      assert.equal(analytics.extractCommitCount({ payload: { commits: [{}, {}] } }), 2);
      assert.equal(analytics.extractCommitCount({ commits: [] }), 1);
      assert.equal(analytics.extractCommitCount({ commits: 'invalid' }), 1);
      assert.equal(analytics.extractCommitCount({}), 1);
      assert.equal(analytics.extractCommitCount(null), 1);
      assert.equal(analytics.extractCommitCount(undefined), 1);
    });
  });
});

describe('Stage 4 Frontend Pages Static Audit', () => {
  it('audits frontend/app/stats/page.tsx: uses githubAnalytics helpers/SQLs, no LIMIT 100, no created_at::text, no UTC date getters, keys by dateKey', () => {
    const src = readFrontend('app/stats/page.tsx');

    const requiredSymbols = [
      'STATS_REPO_SQL',
      'STATS_DAILY_7D_SQL',
      'STATS_RECENT_STREAM_SQL',
      'HOME_SUMMARY_SQL',
      'buildLast7DaysSeries',
      'formatEventDate',
      'formatEventDayAndTime',
      'ANALYTICS_TIMEZONE',
    ];
    for (const sym of requiredSymbols) {
      assert.equal(new RegExp(`\\b${sym}\\b`).test(src), true, `stats/page.tsx must import and use ${sym}`);
    }

    assert.equal(/\bLIMIT\s+100\b/i.test(src), false, 'stats/page.tsx must not contain LIMIT 100');
    assert.equal(/created_at::text/i.test(src), false, 'stats/page.tsx must not contain created_at::text');
    assert.equal(/\bgetUTCDate\b/.test(src), false, 'stats/page.tsx must not use getUTCDate');
    assert.equal(/\bgetUTCDay\b/.test(src), false, 'stats/page.tsx must not use getUTCDay');
    assert.equal(/\bgetUTCFullYear\b/.test(src), false, 'stats/page.tsx must not use getUTCFullYear');
    assert.equal(/key=\{stat\.dateKey\}/.test(src), true, 'stats/page.tsx must key 7-day bars by stat.dateKey');
    assert.equal(/key=\{stat\.day\}/.test(src), false, 'stats/page.tsx must not key 7-day bars by stat.day');
  });

  it('audits frontend/app/activity/page.tsx: uses githubAnalytics helpers/SQLs, no LIMIT 100, no created_at::text, exposes repoTotalEvents', () => {
    const src = readFrontend('app/activity/page.tsx');

    const requiredSymbols = [
      'ACTIVITY_SUMMARY_SQL',
      'ACTIVITY_EVENTS_SQL',
      'formatActivityTimestamp',
      'extractCommitMessage',
    ];
    for (const sym of requiredSymbols) {
      assert.equal(new RegExp(`\\b${sym}\\b`).test(src), true, `activity/page.tsx must import and use ${sym}`);
    }

    assert.equal(/\brepoTotalEvents\b/.test(src), true, 'activity/page.tsx must compute/display repoTotalEvents');
    assert.equal(/\bLIMIT\s+100\b/i.test(src), false, 'activity/page.tsx must not contain LIMIT 100');
    assert.equal(/created_at::text/i.test(src), false, 'activity/page.tsx must not contain created_at::text');
  });

  it('audits frontend/app/page.tsx: uses githubAnalytics SQLs/timezone, no LIMIT 100, no "Last 100 Events" or "Sampled Commits"', () => {
    const src = readFrontend('app/page.tsx');

    const requiredSymbols = [
      'HOME_SUMMARY_SQL',
      'HOME_REPO_STATS_SQL',
      'ANALYTICS_TIMEZONE',
    ];
    for (const sym of requiredSymbols) {
      assert.equal(new RegExp(`\\b${sym}\\b`).test(src), true, `app/page.tsx must import and use ${sym}`);
    }

    assert.equal(/\bLIMIT\s+100\b/i.test(src), false, 'app/page.tsx must not contain LIMIT 100');
    assert.equal(/Last 100 Events/i.test(src), false, 'app/page.tsx must not mention "Last 100 Events"');
    assert.equal(/Sampled Commits/i.test(src), false, 'app/page.tsx must not mention "Sampled Commits"');
  });

  it('audits root .env.example: no shared literal placeholder secret and empty GITHUB_WEBHOOK_SECRET / ADMIN_SECRET', () => {
    const envExamplePath = path.resolve(FRONTEND_DIR, '..', '.env.example');
    assert.equal(fs.existsSync(envExamplePath), true, 'Root .env.example must exist');
    const content = fs.readFileSync(envExamplePath, 'utf8').replace(/\r\n/g, '\n');

    assert.equal(
      content.includes('projeto_livefolio_secret_123'),
      false,
      '.env.example must not contain literal shared secret projeto_livefolio_secret_123'
    );
    assert.equal(
      /^GITHUB_WEBHOOK_SECRET=[ \t]*$/m.test(content),
      true,
      '.env.example must define empty GITHUB_WEBHOOK_SECRET='
    );
    assert.equal(
      /^ADMIN_SECRET=[ \t]*$/m.test(content),
      true,
      '.env.example must define empty ADMIN_SECRET='
    );
  });
});
