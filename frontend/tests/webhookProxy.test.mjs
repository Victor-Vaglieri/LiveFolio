import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const TEST_WEBHOOK_SECRET = 'test-webhook-secret-value';
const TEST_REDIS_URL = 'redis://:super-secret-redis-pass@redis.internal:6379';

function signPayload(payload, secret = TEST_WEBHOOK_SECRET) {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
}

describe('webhookProxy module', () => {
  let webhookProxy;

  before(async () => {
    webhookProxy = await import('../lib/webhookProxy.ts');
  });

  it('exports default stream constants', () => {
    assert.equal(webhookProxy.DEFAULT_STREAM_KEY, 'github_events_stream');
    assert.equal(webhookProxy.DEFAULT_STREAM_MAX_LEN, 1000);
  });

  describe('validateGitHubSignature', () => {
    it('validates UTF-8 HMAC-SHA256 sha256=<hex> signatures', () => {
      const payload = JSON.stringify({ ref: 'refs/heads/main', msg: 'olá 🚀' });
      const sig = signPayload(payload, TEST_WEBHOOK_SECRET);
      assert.equal(webhookProxy.validateGitHubSignature(payload, sig, TEST_WEBHOOK_SECRET), true);
    });

    it('rejects missing secret, null/empty signature, missing prefix, wrong length, or tampered payload', () => {
      const payload = '{"ref":"refs/heads/main"}';
      const sig = signPayload(payload, TEST_WEBHOOK_SECRET);
      const rawHex = sig.slice('sha256='.length);
      const flipped = 'sha256=' + (rawHex[0] === '0' ? '1' : '0') + rawHex.slice(1);

      assert.equal(webhookProxy.validateGitHubSignature(payload, sig, undefined), false);
      assert.equal(webhookProxy.validateGitHubSignature(payload, sig, ''), false);
      assert.equal(webhookProxy.validateGitHubSignature(payload, null, TEST_WEBHOOK_SECRET), false);
      assert.equal(webhookProxy.validateGitHubSignature(payload, undefined, TEST_WEBHOOK_SECRET), false);
      assert.equal(webhookProxy.validateGitHubSignature(payload, '', TEST_WEBHOOK_SECRET), false);
      assert.equal(webhookProxy.validateGitHubSignature(payload, rawHex, TEST_WEBHOOK_SECRET), false);
      assert.equal(webhookProxy.validateGitHubSignature(payload, `sha1=${rawHex}`, TEST_WEBHOOK_SECRET), false);
      assert.equal(webhookProxy.validateGitHubSignature(payload, 'sha256=deadbeef', TEST_WEBHOOK_SECRET), false);
      assert.equal(webhookProxy.validateGitHubSignature(payload, flipped, TEST_WEBHOOK_SECRET), false);
      assert.equal(
        webhookProxy.validateGitHubSignature(payload + ' ', sig, TEST_WEBHOOK_SECRET),
        false
      );
    });
  });

  describe('resolveStreamConfig', () => {
    it('returns defaults when env vars are unset', () => {
      assert.deepEqual(webhookProxy.resolveStreamConfig({}), {
        streamKey: 'github_events_stream',
        maxLen: 1000,
      });
    });

    it('uses configured stream key and positive integer maxLen, falling back to 1000 for invalid maxLen', () => {
      assert.deepEqual(
        webhookProxy.resolveStreamConfig({
          LIVEFOLIO_REDIS_STREAM_KEY: 'custom_stream',
          LIVEFOLIO_REDIS_STREAM_MAX_LEN: '2500',
        }),
        { streamKey: 'custom_stream', maxLen: 2500 }
      );

      for (const badMax of ['0', '-10', 'abc', '12.5', '']) {
        assert.deepEqual(
          webhookProxy.resolveStreamConfig({
            LIVEFOLIO_REDIS_STREAM_KEY: 'custom_stream',
            LIVEFOLIO_REDIS_STREAM_MAX_LEN: badMax,
          }),
          { streamKey: 'custom_stream', maxLen: 1000 }
        );
      }
    });
  });

  describe('enqueuePushToRedisStream', () => {
    it('connects, executes xadd with expected arguments, and quits in finally', async () => {
      const calls = [];
      const mockClient = {
        async connect() {
          calls.push(['connect']);
        },
        async xadd(...args) {
          calls.push(['xadd', ...args]);
          return '1700000000000-0';
        },
        async quit() {
          calls.push(['quit']);
        },
        disconnect() {
          calls.push(['disconnect']);
        },
      };

      await webhookProxy.enqueuePushToRedisStream({
        redisUrl: TEST_REDIS_URL,
        streamKey: 'github_events_stream',
        maxLen: 1000,
        payload: '{"test":true}',
        deliveryId: 'deliv-1',
        receivedAt: '2026-01-01T00:00:00.000Z',
        createClient: (url) => {
          assert.equal(url, TEST_REDIS_URL);
          return mockClient;
        },
      });

      assert.deepEqual(calls, [
        ['connect'],
        [
          'xadd',
          'github_events_stream',
          'MAXLEN',
          '~',
          '1000',
          '*',
          'payload',
          '{"test":true}',
          'received_at',
          '2026-01-01T00:00:00.000Z',
          'event_type',
          'push',
          'delivery_id',
          'deliv-1',
        ],
        ['quit'],
      ]);
    });

    it('closes client via quit (or disconnect fallback) in finally when xadd fails', async () => {
      let quitCalled = false;
      let disconnectCalled = false;

      await assert.rejects(
        () =>
          webhookProxy.enqueuePushToRedisStream({
            redisUrl: TEST_REDIS_URL,
            streamKey: 'github_events_stream',
            maxLen: 1000,
            payload: '{}',
            deliveryId: 'deliv-err',
            receivedAt: '2026-01-01T00:00:00.000Z',
            createClient: () => ({
              async connect() {},
              async xadd() {
                throw new Error('READONLY You cannot write against a read only replica');
              },
              async quit() {
                quitCalled = true;
                throw new Error('quit failed');
              },
              disconnect() {
                disconnectCalled = true;
              },
            }),
          }),
        /READONLY/
      );

      assert.equal(quitCalled, true);
      assert.equal(disconnectCalled, true);
    });
  });

  describe('handleGitHubWebhookProxy', () => {
    it('validates signature first and returns 401 without enqueuing or waking backend', async () => {
      let enqueued = false;
      let fetched = false;

      const req = new Request('https://example.com/api/webhooks/github', {
        method: 'POST',
        headers: {
          'x-github-event': 'push',
          'x-hub-signature-256': 'sha256=0000000000000000000000000000000000000000000000000000000000000000',
        },
        body: '{"ref":"refs/heads/main"}',
      });

      const res = await webhookProxy.handleGitHubWebhookProxy(req, {
        env: {
          GITHUB_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
          REDIS_URL: TEST_REDIS_URL,
          LIVEFOLIO_BACKEND_URL: 'https://backend.example.com',
        },
        enqueue: async () => {
          enqueued = true;
        },
        fetchImpl: async () => {
          fetched = true;
          return new Response('ok');
        },
      });

      assert.deepEqual(res, { status: 401, body: { error: 'Invalid signature' } });
      assert.equal(enqueued, false);
      assert.equal(fetched, false);
    });

    it('returns 401 when GITHUB_WEBHOOK_SECRET is missing', async () => {
      const payload = '{"zen":"keep it logically awesome"}';
      const req = new Request('https://example.com/api/webhooks/github', {
        method: 'POST',
        headers: {
          'x-github-event': 'ping',
          'x-hub-signature-256': signPayload(payload, TEST_WEBHOOK_SECRET),
        },
        body: payload,
      });

      const res = await webhookProxy.handleGitHubWebhookProxy(req, {
        env: { REDIS_URL: TEST_REDIS_URL },
      });

      assert.deepEqual(res, { status: 401, body: { error: 'Invalid signature' } });
    });

    it('returns 200 Pong on ping event without enqueue or wake-up', async () => {
      let enqueued = false;
      let fetched = false;
      const payload = '{"zen":"Keep it logically awesome."}';

      const req = new Request('https://example.com/api/webhooks/github', {
        method: 'POST',
        headers: {
          'x-github-event': 'ping',
          'x-hub-signature-256': signPayload(payload),
        },
        body: payload,
      });

      const res = await webhookProxy.handleGitHubWebhookProxy(req, {
        env: {
          GITHUB_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
          REDIS_URL: TEST_REDIS_URL,
          LIVEFOLIO_BACKEND_URL: 'https://backend.example.com',
        },
        enqueue: async () => {
          enqueued = true;
        },
        fetchImpl: async () => {
          fetched = true;
          return new Response('ok');
        },
      });

      assert.deepEqual(res, { status: 200, body: { status: 'Pong' } });
      assert.equal(enqueued, false);
      assert.equal(fetched, false);
    });

    it('returns 202 Event ignored on non-push events without enqueue or wake-up', async () => {
      let enqueued = false;
      let fetched = false;
      const payload = '{"action":"opened"}';

      const req = new Request('https://example.com/api/webhooks/github', {
        method: 'POST',
        headers: {
          'x-github-event': 'issues',
          'x-hub-signature-256': signPayload(payload),
        },
        body: payload,
      });

      const res = await webhookProxy.handleGitHubWebhookProxy(req, {
        env: {
          GITHUB_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
          REDIS_URL: TEST_REDIS_URL,
          LIVEFOLIO_BACKEND_URL: 'https://backend.example.com',
        },
        enqueue: async () => {
          enqueued = true;
        },
        fetchImpl: async () => {
          fetched = true;
          return new Response('ok');
        },
      });

      assert.deepEqual(res, { status: 202, body: { status: 'Event ignored' } });
      assert.equal(enqueued, false);
      assert.equal(fetched, false);
    });

    it('enqueues push event, wakes valid backend /health, and returns 202', async () => {
      let capturedEntry = null;
      let wakeUrl = null;
      let wakeInit = null;
      const payload = '{"ref":"refs/heads/main","after":"abc123"}';

      const req = new Request('https://example.com/api/webhooks/github', {
        method: 'POST',
        headers: {
          'x-github-event': 'push',
          'x-github-delivery': 'delivery-xyz-789',
          'x-hub-signature-256': signPayload(payload),
        },
        body: payload,
      });

      const res = await webhookProxy.handleGitHubWebhookProxy(req, {
        env: {
          GITHUB_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
          REDIS_URL: TEST_REDIS_URL,
          LIVEFOLIO_BACKEND_URL: 'https://backend.example.com/',
          LIVEFOLIO_REDIS_STREAM_KEY: 'custom_gh_stream',
          LIVEFOLIO_REDIS_STREAM_MAX_LEN: '500',
        },
        enqueue: async (entry) => {
          capturedEntry = entry;
        },
        fetchImpl: async (url, init) => {
          wakeUrl = String(url);
          wakeInit = init;
          return new Response('ok', { status: 200 });
        },
        wakeTimeoutMs: 750,
      });

      assert.deepEqual(res, {
        status: 202,
        body: { status: 'Event received and pushed to stream' },
      });
      assert.equal(capturedEntry.streamKey, 'custom_gh_stream');
      assert.equal(capturedEntry.maxLen, 500);
      assert.equal(capturedEntry.payload, payload);
      assert.equal(capturedEntry.deliveryId, 'delivery-xyz-789');
      assert.ok(Date.parse(capturedEntry.receivedAt) > 0);
      assert.equal(wakeUrl, 'https://backend.example.com/health');
      assert.ok(wakeInit.signal instanceof AbortSignal);
    });

    it('still returns 202 when best-effort backend /health wake-up fails or times out', async () => {
      const payload = '{"ref":"refs/heads/main"}';
      const req = new Request('https://example.com/api/webhooks/github', {
        method: 'POST',
        headers: {
          'x-github-event': 'push',
          'x-github-delivery': 'deliv-wake-fail',
          'x-hub-signature-256': signPayload(payload),
        },
        body: payload,
      });

      const res = await webhookProxy.handleGitHubWebhookProxy(req, {
        env: {
          GITHUB_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
          REDIS_URL: TEST_REDIS_URL,
          BACKEND_URL: 'http://backend.local:8080',
        },
        enqueue: async () => {},
        fetchImpl: async () => {
          throw new Error('AbortError: wake timeout');
        },
      });

      assert.deepEqual(res, {
        status: 202,
        body: { status: 'Event received and pushed to stream' },
      });
    });

    it('skips wake-up when backend URL is invalid or contains embedded credentials', async () => {
      let fetched = false;
      const payload = '{"ref":"refs/heads/main"}';
      const req = new Request('https://example.com/api/webhooks/github', {
        method: 'POST',
        headers: {
          'x-github-event': 'push',
          'x-github-delivery': 'deliv-creds',
          'x-hub-signature-256': signPayload(payload),
        },
        body: payload,
      });

      const res = await webhookProxy.handleGitHubWebhookProxy(req, {
        env: {
          GITHUB_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
          REDIS_URL: TEST_REDIS_URL,
          LIVEFOLIO_BACKEND_URL: 'https://user:pass@backend.example.com',
        },
        enqueue: async () => {},
        fetchImpl: async () => {
          fetched = true;
          return new Response('ok');
        },
      });

      assert.equal(res.status, 202);
      assert.equal(fetched, false);
    });

    it('returns 500 when REDIS_URL is missing and does not leak secrets', async () => {
      let fetched = false;
      const logged = [];
      const originalError = console.error;
      console.error = (...args) => logged.push(args.map(String).join(' '));

      try {
        const payload = '{"ref":"refs/heads/main","secret_hint":"do-not-log-payload"}';
        const sig = signPayload(payload);
        const req = new Request('https://example.com/api/webhooks/github', {
          method: 'POST',
          headers: {
            'x-github-event': 'push',
            'x-github-delivery': 'deliv-no-redis',
            'x-hub-signature-256': sig,
          },
          body: payload,
        });

        const res = await webhookProxy.handleGitHubWebhookProxy(req, {
          env: {
            GITHUB_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
            LIVEFOLIO_BACKEND_URL: 'https://backend.example.com',
          },
          fetchImpl: async () => {
            fetched = true;
            return new Response('ok');
          },
        });

        assert.deepEqual(res, { status: 500, body: { error: 'Internal server error' } });
        assert.equal(fetched, false);
        const allLogs = logged.join('\n');
        assert.equal(allLogs.includes(TEST_WEBHOOK_SECRET), false);
        assert.equal(allLogs.includes(sig), false);
        assert.equal(allLogs.includes('do-not-log-payload'), false);
      } finally {
        console.error = originalError;
      }
    });

    it('returns 500 on enqueue error without calling wake-up or leaking REDIS_URL/secret/signature/payload', async () => {
      let fetched = false;
      const logged = [];
      const originalError = console.error;
      console.error = (...args) => logged.push(args.map(String).join(' '));

      try {
        const payload = '{"ref":"refs/heads/main","private_payload_marker":"xyz-payload"}';
        const sig = signPayload(payload);
        const req = new Request('https://example.com/api/webhooks/github', {
          method: 'POST',
          headers: {
            'x-github-event': 'push',
            'x-github-delivery': 'deliv-enq-fail',
            'x-hub-signature-256': sig,
          },
          body: payload,
        });

        const res = await webhookProxy.handleGitHubWebhookProxy(req, {
          env: {
            GITHUB_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
            REDIS_URL: TEST_REDIS_URL,
            LIVEFOLIO_BACKEND_URL: 'https://backend.example.com',
          },
          enqueue: async () => {
            throw new Error(
              `Redis failed url=${TEST_REDIS_URL} secret=${TEST_WEBHOOK_SECRET} sig=${sig} body=${payload}`
            );
          },
          fetchImpl: async () => {
            fetched = true;
            return new Response('ok');
          },
        });

        assert.deepEqual(res, { status: 500, body: { error: 'Internal server error' } });
        assert.equal(fetched, false);

        const allLogs = logged.join('\n');
        assert.equal(allLogs.includes('super-secret-redis-pass'), false);
        assert.equal(allLogs.includes(TEST_REDIS_URL), false);
        assert.equal(allLogs.includes(TEST_WEBHOOK_SECRET), false);
        assert.equal(allLogs.includes(sig), false);
        assert.equal(allLogs.includes('xyz-payload'), false);
      } finally {
        console.error = originalError;
      }
    });
  });
});
