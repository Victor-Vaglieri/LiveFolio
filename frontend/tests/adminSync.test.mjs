import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';

const TEST_ADMIN_SECRET = 'test-admin-secret-value';

describe('adminSync module', () => {
  let adminSync;

  before(async () => {
    adminSync = await import('../lib/adminSync.ts');
  });

  it('exports MIN_SYNC_DAYS=1 and MAX_SYNC_DAYS=365', () => {
    assert.equal(adminSync.MIN_SYNC_DAYS, 1);
    assert.equal(adminSync.MAX_SYNC_DAYS, 365);
  });

  describe('parseSyncDays', () => {
    it('returns { ok: true, days: null } for undefined, null, and empty string', () => {
      assert.deepEqual(adminSync.parseSyncDays(undefined), { ok: true, days: null });
      assert.deepEqual(adminSync.parseSyncDays(null), { ok: true, days: null });
      assert.deepEqual(adminSync.parseSyncDays(''), { ok: true, days: null });
    });

    it('accepts integer numbers and integer strings between 1 and 365 inclusive', () => {
      assert.deepEqual(adminSync.parseSyncDays(1), { ok: true, days: 1 });
      assert.deepEqual(adminSync.parseSyncDays(30), { ok: true, days: 30 });
      assert.deepEqual(adminSync.parseSyncDays(365), { ok: true, days: 365 });
      assert.deepEqual(adminSync.parseSyncDays('1'), { ok: true, days: 1 });
      assert.deepEqual(adminSync.parseSyncDays('90'), { ok: true, days: 90 });
      assert.deepEqual(adminSync.parseSyncDays('365'), { ok: true, days: 365 });
    });

    it('rejects 0, negatives, > 365, decimals, and non-numeric values', () => {
      const invalidInputs = [0, '0', -1, '-5', 366, '366', 3.5, '3.5', 'abc', NaN, Infinity, true, {}];
      for (const raw of invalidInputs) {
        const res = adminSync.parseSyncDays(raw);
        assert.equal(res.ok, false, `expected ok:false for ${String(raw)}`);
        assert.equal(typeof res.error, 'string');
        assert.ok(res.error.length > 0);
      }
    });
  });

  describe('resolveBackendBaseUrl', () => {
    it('prefers LIVEFOLIO_BACKEND_URL over BACKEND_URL and strips trailing slashes', () => {
      assert.equal(
        adminSync.resolveBackendBaseUrl({
          LIVEFOLIO_BACKEND_URL: 'https://primary.example.com///',
          BACKEND_URL: 'https://fallback.example.com',
        }),
        'https://primary.example.com'
      );

      assert.equal(
        adminSync.resolveBackendBaseUrl({
          BACKEND_URL: 'http://backend.internal:8080/api/',
        }),
        'http://backend.internal:8080/api'
      );
    });

    it('returns null for missing env, non-http(s) schemes, invalid URLs, or embedded credentials', () => {
      assert.equal(adminSync.resolveBackendBaseUrl({}), null);
      assert.equal(adminSync.resolveBackendBaseUrl({ LIVEFOLIO_BACKEND_URL: '' }), null);
      assert.equal(adminSync.resolveBackendBaseUrl({ LIVEFOLIO_BACKEND_URL: 'not-a-url' }), null);
      assert.equal(
        adminSync.resolveBackendBaseUrl({ LIVEFOLIO_BACKEND_URL: 'ftp://backend.local' }),
        null
      );
      assert.equal(
        adminSync.resolveBackendBaseUrl({ LIVEFOLIO_BACKEND_URL: 'file:///etc/passwd' }),
        null
      );
      assert.equal(
        adminSync.resolveBackendBaseUrl({
          LIVEFOLIO_BACKEND_URL: 'https://user:pass@backend.local',
        }),
        null
      );
      assert.equal(
        adminSync.resolveBackendBaseUrl({
          LIVEFOLIO_BACKEND_URL: 'http://user@backend.local',
        }),
        null
      );
    });
  });

  describe('triggerBackendGitHubSync', () => {
    it('posts to /admin/sync without ?days when days is null and returns 200 payload', async () => {
      let calledUrl = null;
      let calledInit = null;

      const fetchImpl = async (url, init) => {
        calledUrl = String(url);
        calledInit = init;
        return new Response(
          JSON.stringify({ message: 'Sync completed', added: 4, updated: 2 }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      };

      const res = await adminSync.triggerBackendGitHubSync({
        backendBaseUrl: 'https://backend.example.com',
        adminSecret: TEST_ADMIN_SECRET,
        days: null,
        fetchImpl,
      });

      assert.equal(calledUrl, 'https://backend.example.com/admin/sync');
      assert.equal(calledInit.method, 'POST');
      const headers = new Headers(calledInit.headers);
      assert.equal(headers.get('authorization'), `Bearer ${TEST_ADMIN_SECRET}`);
      assert.ok(calledInit.signal instanceof AbortSignal);

      assert.deepEqual(res, {
        status: 200,
        body: { message: 'Sync completed', added: 4, updated: 2 },
      });
    });

    it('appends ?days=<n> when days is specified', async () => {
      let calledUrl = null;
      const fetchImpl = async (url) => {
        calledUrl = String(url);
        return new Response(JSON.stringify({ message: 'OK', added: 1, updated: 0 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      };

      const res = await adminSync.triggerBackendGitHubSync({
        backendBaseUrl: 'https://backend.example.com',
        adminSecret: TEST_ADMIN_SECRET,
        days: 30,
        fetchImpl,
      });

      assert.equal(calledUrl, 'https://backend.example.com/admin/sync?days=30');
      assert.equal(res.status, 200);
    });

    it('returns 504 on AbortError or TimeoutError without leaking secrets to logs', async () => {
      for (const errName of ['AbortError', 'TimeoutError']) {
        const logged = [];
        const originalError = console.error;
        console.error = (...args) => logged.push(args.map(String).join(' '));

        try {
          const res = await adminSync.triggerBackendGitHubSync({
            backendBaseUrl: 'https://backend.example.com',
            adminSecret: TEST_ADMIN_SECRET,
            days: 7,
            timeoutMs: 50,
            fetchImpl: async () => {
              const err = new Error(`Timed out using ${TEST_ADMIN_SECRET}`);
              err.name = errName;
              throw err;
            },
          });

          assert.deepEqual(res, {
            status: 504,
            body: { error: 'Backend sync timed out' },
          });
          assert.equal(logged.join('\n').includes(TEST_ADMIN_SECRET), false);
        } finally {
          console.error = originalError;
        }
      }
    });

    it('returns 502 on non-2xx backend response and sanitizes console.error (no secret or raw body)', async () => {
      const logged = [];
      const originalError = console.error;
      console.error = (...args) => logged.push(args.map(String).join(' '));

      try {
        const sensitiveBackendBody = `upstream failure token=${TEST_ADMIN_SECRET} db=postgres://u:p@h`;
        const res = await adminSync.triggerBackendGitHubSync({
          backendBaseUrl: 'https://backend.example.com',
          adminSecret: TEST_ADMIN_SECRET,
          days: null,
          fetchImpl: async () => new Response(sensitiveBackendBody, { status: 500 }),
        });

        assert.deepEqual(res, {
          status: 502,
          body: { error: 'GitHub sync failed' },
        });
        const allLogs = logged.join('\n');
        assert.equal(allLogs.includes(TEST_ADMIN_SECRET), false);
        assert.equal(allLogs.includes(sensitiveBackendBody), false);
      } finally {
        console.error = originalError;
      }
    });

    it('returns 502 on network error and sanitizes console.error (no secret or raw error message)', async () => {
      const logged = [];
      const originalError = console.error;
      console.error = (...args) => logged.push(args.map(String).join(' '));

      try {
        const sensitiveMsg = `connect ECONNREFUSED secret=${TEST_ADMIN_SECRET}`;
        const res = await adminSync.triggerBackendGitHubSync({
          backendBaseUrl: 'https://backend.example.com',
          adminSecret: TEST_ADMIN_SECRET,
          days: null,
          fetchImpl: async () => {
            throw new Error(sensitiveMsg);
          },
        });

        assert.deepEqual(res, {
          status: 502,
          body: { error: 'GitHub sync failed' },
        });
        const allLogs = logged.join('\n');
        assert.equal(allLogs.includes(TEST_ADMIN_SECRET), false);
        assert.equal(allLogs.includes(sensitiveMsg), false);
      } finally {
        console.error = originalError;
      }
    });
  });
});
