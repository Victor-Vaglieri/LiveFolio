import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, '..');
const TEST_SECRET = 'test-admin-secret-value';

describe('adminAuth module', () => {
  let adminAuth;

  before(async () => {
    adminAuth = await import('../lib/adminAuth.ts');
  });

  it('exports required constants with exact values', () => {
    assert.equal(adminAuth.ADMIN_SESSION_COOKIE, 'livefolio_admin_session');
    assert.equal(adminAuth.ADMIN_SESSION_TTL_SECONDS, 43200);
    assert.equal(adminAuth.MAX_CV_UPLOAD_BYTES, 10 * 1024 * 1024);
    assert.deepEqual(adminAuth.ALLOWED_SETTING_KEYS, [
      'hire_status',
      'company_name',
      'bio',
      'role',
      'featured_projects',
    ]);
  });

  describe('constantTimeEqual', () => {
    it('returns true for identical non-empty strings', () => {
      assert.equal(adminAuth.constantTimeEqual(TEST_SECRET, TEST_SECRET), true);
      assert.equal(adminAuth.constantTimeEqual('a-b_c!@#123', 'a-b_c!@#123'), true);
    });

    it('returns false for empty strings', () => {
      assert.equal(adminAuth.constantTimeEqual('', ''), false);
      assert.equal(adminAuth.constantTimeEqual(TEST_SECRET, ''), false);
      assert.equal(adminAuth.constantTimeEqual('', TEST_SECRET), false);
    });

    it('returns false for mismatched strings of same or different lengths without throwing', () => {
      assert.equal(adminAuth.constantTimeEqual('secret-a', 'secret-b'), false);
      assert.equal(adminAuth.constantTimeEqual('short', 'much-longer-secret-value'), false);
      assert.equal(adminAuth.constantTimeEqual('much-longer-secret-value', 'short'), false);
    });
  });

  describe('createSessionToken & verifySessionToken', () => {
    it('creates token in <exp>.<base64url> format matching HMAC-SHA256', () => {
      const nowSec = 1700000000.8;
      const expectedExp = 1700000000 + 43200;
      const expectedSig = crypto
        .createHmac('sha256', TEST_SECRET)
        .update(`livefolio-admin-session:${expectedExp}`)
        .digest('base64url');

      const token = adminAuth.createSessionToken(TEST_SECRET, nowSec);
      assert.equal(token, `${expectedExp}.${expectedSig}`);
      assert.match(token, /^\d+\.[A-Za-z0-9_-]+$/);
    });

    it('verifies a valid non-expired token', () => {
      const nowSec = 1700000000;
      const token = adminAuth.createSessionToken(TEST_SECRET, nowSec);

      assert.equal(adminAuth.verifySessionToken(token, TEST_SECRET, nowSec), true);
      assert.equal(adminAuth.verifySessionToken(token, TEST_SECRET, nowSec + 43199), true);
    });

    it('rejects expired tokens (exp <= now)', () => {
      const nowSec = 1700000000;
      const token = adminAuth.createSessionToken(TEST_SECRET, nowSec);

      assert.equal(adminAuth.verifySessionToken(token, TEST_SECRET, nowSec + 43200), false);
      assert.equal(adminAuth.verifySessionToken(token, TEST_SECRET, nowSec + 50000), false);
    });

    it('rejects tokens with absurdly future expiration (exp > now + TTL + 60)', () => {
      const nowSec = 1700000000;
      const maxAllowedExp = nowSec + 43200 + 60;
      const maxAllowedSig = crypto
        .createHmac('sha256', TEST_SECRET)
        .update(`livefolio-admin-session:${maxAllowedExp}`)
        .digest('base64url');
      assert.equal(
        adminAuth.verifySessionToken(`${maxAllowedExp}.${maxAllowedSig}`, TEST_SECRET, nowSec),
        true
      );

      const tooFarExp = nowSec + 43200 + 61;
      const tooFarSig = crypto
        .createHmac('sha256', TEST_SECRET)
        .update(`livefolio-admin-session:${tooFarExp}`)
        .digest('base64url');
      assert.equal(
        adminAuth.verifySessionToken(`${tooFarExp}.${tooFarSig}`, TEST_SECRET, nowSec),
        false
      );
    });

    it('rejects missing, malformed, tampered, or wrong-secret tokens', () => {
      const nowSec = 1700000000;
      const token = adminAuth.createSessionToken(TEST_SECRET, nowSec);
      const [exp, sig] = token.split('.');
      const tamperedSig = (sig[0] === 'a' ? 'b' : 'a') + sig.slice(1);
      const tamperedExp = String(Number(exp) + 1);

      assert.equal(adminAuth.verifySessionToken(null, TEST_SECRET, nowSec), false);
      assert.equal(adminAuth.verifySessionToken(undefined, TEST_SECRET, nowSec), false);
      assert.equal(adminAuth.verifySessionToken('', TEST_SECRET, nowSec), false);
      assert.equal(adminAuth.verifySessionToken(token, undefined, nowSec), false);
      assert.equal(adminAuth.verifySessionToken(token, '', nowSec), false);
      assert.equal(adminAuth.verifySessionToken(token, 'wrong-secret', nowSec), false);
      assert.equal(adminAuth.verifySessionToken(`${exp}.${tamperedSig}`, TEST_SECRET, nowSec), false);
      assert.equal(adminAuth.verifySessionToken(`${tamperedExp}.${sig}`, TEST_SECRET, nowSec), false);
      assert.equal(adminAuth.verifySessionToken('invalid-no-dot', TEST_SECRET, nowSec), false);
      assert.equal(adminAuth.verifySessionToken(`${exp}.`, TEST_SECRET, nowSec), false);
      assert.equal(adminAuth.verifySessionToken(`.${sig}`, TEST_SECRET, nowSec), false);
      assert.equal(adminAuth.verifySessionToken(`${exp}.${sig}.extra`, TEST_SECRET, nowSec), false);
      assert.equal(adminAuth.verifySessionToken(`-100.${sig}`, TEST_SECRET, nowSec), false);
      assert.equal(adminAuth.verifySessionToken(`12abc.${sig}`, TEST_SECRET, nowSec), false);
      assert.equal(adminAuth.verifySessionToken(`${exp}.not+valid/base64=`, TEST_SECRET, nowSec), false);
    });
  });

  describe('parseCookieHeader', () => {
    it('returns empty object for null, undefined, or empty string', () => {
      assert.deepEqual(adminAuth.parseCookieHeader(null), {});
      assert.deepEqual(adminAuth.parseCookieHeader(undefined), {});
      assert.deepEqual(adminAuth.parseCookieHeader(''), {});
    });

    it('parses single and multiple cookies including values containing =', () => {
      const parsed = adminAuth.parseCookieHeader(
        'theme=dark; livefolio_admin_session=1700043200.abc_def-123; extra=a=b=c'
      );
      assert.equal(parsed.theme, 'dark');
      assert.equal(parsed.livefolio_admin_session, '1700043200.abc_def-123');
      assert.equal(parsed.extra, 'a=b=c');
    });
  });

  describe('isAdminRequestAuthorized', () => {
    it('authorizes valid session cookie', () => {
      const nowSec = 1700000000;
      const token = adminAuth.createSessionToken(TEST_SECRET, nowSec);
      const req = new Request('https://example.com/api/cv', {
        headers: {
          cookie: `other=1; livefolio_admin_session=${token}`,
        },
      });
      assert.equal(adminAuth.isAdminRequestAuthorized(req, TEST_SECRET, nowSec), true);
    });

    it('authorizes valid Authorization Bearer header', () => {
      const req = new Request('https://example.com/api/settings', {
        headers: {
          authorization: `Bearer ${TEST_SECRET}`,
        },
      });
      assert.equal(adminAuth.isAdminRequestAuthorized(req, TEST_SECRET), true);
    });

    it('rejects ?secret= query string and body secret', () => {
      const queryReq = new Request(
        `https://example.com/api/cv?secret=${encodeURIComponent(TEST_SECRET)}`
      );
      assert.equal(adminAuth.isAdminRequestAuthorized(queryReq, TEST_SECRET), false);

      const bodyReq = new Request('https://example.com/api/settings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: 'bio', value: 'x', secret: TEST_SECRET }),
      });
      assert.equal(adminAuth.isAdminRequestAuthorized(bodyReq, TEST_SECRET), false);
    });

    it('rejects wrong bearer, non-bearer auth, expired cookie, and missing/empty ADMIN_SECRET', () => {
      const nowSec = 1700000000;
      const validToken = adminAuth.createSessionToken(TEST_SECRET, nowSec);

      const wrongBearer = new Request('https://example.com/api/cv', {
        headers: { authorization: 'Bearer wrong-secret' },
      });
      assert.equal(adminAuth.isAdminRequestAuthorized(wrongBearer, TEST_SECRET, nowSec), false);

      const basicAuth = new Request('https://example.com/api/cv', {
        headers: { authorization: `Basic ${TEST_SECRET}` },
      });
      assert.equal(adminAuth.isAdminRequestAuthorized(basicAuth, TEST_SECRET, nowSec), false);

      const expiredCookie = new Request('https://example.com/api/cv', {
        headers: { cookie: `livefolio_admin_session=${validToken}` },
      });
      assert.equal(
        adminAuth.isAdminRequestAuthorized(expiredCookie, TEST_SECRET, nowSec + 43200),
        false
      );

      const validReq = new Request('https://example.com/api/cv', {
        headers: { authorization: `Bearer ${TEST_SECRET}` },
      });
      assert.equal(adminAuth.isAdminRequestAuthorized(validReq, '', nowSec), false);

      const prevEnv = process.env.ADMIN_SECRET;
      delete process.env.ADMIN_SECRET;
      try {
        assert.equal(adminAuth.isAdminRequestAuthorized(validReq), false);
      } finally {
        if (prevEnv !== undefined) process.env.ADMIN_SECRET = prevEnv;
      }
    });
  });

  describe('session cookie header builders', () => {
    it('builds HttpOnly SameSite=Lax cookie header and toggles Secure on isProduction', () => {
      const devHeader = adminAuth.buildSessionCookieHeader('123.sig', false);
      assert.equal(
        devHeader,
        'livefolio_admin_session=123.sig; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200'
      );
      assert.equal(devHeader.includes('Secure'), false);

      const prodHeader = adminAuth.buildSessionCookieHeader('123.sig', true);
      assert.equal(
        prodHeader,
        'livefolio_admin_session=123.sig; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200; Secure'
      );
    });

    it('builds clear session cookie header with Max-Age=0 and toggles Secure on isProduction', () => {
      const devClear = adminAuth.buildClearSessionCookieHeader(false);
      assert.match(devClear, /^livefolio_admin_session=;/);
      assert.ok(devClear.includes('Max-Age=0'));
      assert.ok(devClear.includes('HttpOnly'));
      assert.ok(devClear.includes('SameSite=Lax'));
      assert.ok(devClear.includes('Path=/'));
      assert.equal(devClear.includes('Secure'), false);

      const prodClear = adminAuth.buildClearSessionCookieHeader(true);
      assert.ok(prodClear.includes('Max-Age=0'));
      assert.ok(prodClear.includes('HttpOnly'));
      assert.ok(prodClear.includes('SameSite=Lax'));
      assert.ok(prodClear.includes('Path=/'));
      assert.ok(prodClear.includes('Secure'));
    });
  });

  describe('sanitizeNextPath', () => {
    it('allows relative /admin paths without traversal or control characters', () => {
      assert.equal(adminAuth.sanitizeNextPath('/admin'), '/admin');
      assert.equal(adminAuth.sanitizeNextPath('/admin/tracking'), '/admin/tracking');
      assert.equal(adminAuth.sanitizeNextPath('/admin/cv/manage'), '/admin/cv/manage');
      assert.equal(adminAuth.sanitizeNextPath('/admin/cv/upload?tab=1'), '/admin/cv/upload?tab=1');
    });

    it('falls back to /admin/tracking for open redirects, non-admin paths, traversal, and control chars', () => {
      const unsafeInputs = [
        null,
        undefined,
        '',
        '   ',
        'https://evil.com',
        'https://evil.com/admin',
        'http://evil.com/admin',
        '//evil.com',
        '//evil.com/admin',
        '/api/cv',
        '/',
        '/admin/../api',
        '/admin/..',
        '/admin\\evil',
        '\\admin\\tracking',
        'javascript:alert(1)',
        '/admin/tracking\r\nSet-Cookie: a=1',
        '/admin/tracking\0',
      ];
      for (const input of unsafeInputs) {
        assert.equal(adminAuth.sanitizeNextPath(input), '/admin/tracking', `failed for ${String(input)}`);
      }
    });
  });

  describe('sanitizeDownloadFilename', () => {
    it('strips header injection chars, slashes, quotes, and control chars', () => {
      assert.equal(adminAuth.sanitizeDownloadFilename('Victor_CV-2026.pdf'), 'Victor_CV-2026.pdf');
      const cleaned = adminAuth.sanitizeDownloadFilename('../../etc/passwd\r\nX-Inject: "1"\\bad\0.pdf');
      assert.equal(/[\r\n"\\/\x00-\x1f\x7f]/.test(cleaned), false);
      assert.ok(cleaned.length > 0);
    });

    it('falls back to document.pdf when null, undefined, or empty after sanitization', () => {
      assert.equal(adminAuth.sanitizeDownloadFilename(null), 'document.pdf');
      assert.equal(adminAuth.sanitizeDownloadFilename(undefined), 'document.pdf');
      assert.equal(adminAuth.sanitizeDownloadFilename(''), 'document.pdf');
      assert.equal(adminAuth.sanitizeDownloadFilename('///\\\\\r\n"'), 'document.pdf');
    });
  });

  describe('isValidPdfBuffer', () => {
    it('accepts buffers starting with %PDF- and length >= 5', () => {
      assert.equal(adminAuth.isValidPdfBuffer(Buffer.from('%PDF-')), true);
      assert.equal(adminAuth.isValidPdfBuffer(Buffer.from('%PDF-1.7\n...')), true);
    });

    it('rejects short buffers or non-PDF magic bytes', () => {
      assert.equal(adminAuth.isValidPdfBuffer(Buffer.alloc(0)), false);
      assert.equal(adminAuth.isValidPdfBuffer(Buffer.from('%PDF')), false);
      assert.equal(adminAuth.isValidPdfBuffer(Buffer.from('<html>not pdf</html>')), false);
      assert.equal(adminAuth.isValidPdfBuffer(Buffer.from(' %PDF-1.4')), false);
      assert.equal(adminAuth.isValidPdfBuffer(Buffer.from('PK\x03\x04')), false);
    });
  });

  describe('isAllowedSettingKey', () => {
    it('accepts only the 5 whitelisted keys', () => {
      for (const key of ['hire_status', 'company_name', 'bio', 'role', 'featured_projects']) {
        assert.equal(adminAuth.isAllowedSettingKey(key), true);
      }
    });

    it('rejects unknown keys and non-strings', () => {
      for (const bad of ['admin_secret', '__proto__', 'constructor', '', null, undefined, 123, {}]) {
        assert.equal(adminAuth.isAllowedSettingKey(bad), false);
      }
    });
  });
});

describe('adminSessionEdge module & Node<->Edge interoperability', () => {
  let adminAuth;
  let adminSessionEdge;

  before(async () => {
    adminAuth = await import('../lib/adminAuth.ts');
    adminSessionEdge = await import('../lib/adminSessionEdge.ts');
  });

  it('exports edge constants and avoids Node-only imports', () => {
    assert.equal(adminSessionEdge.ADMIN_SESSION_COOKIE, 'livefolio_admin_session');
    assert.equal(adminSessionEdge.ADMIN_SESSION_TTL_SECONDS, 43200);

    const edgePath = path.join(FRONTEND_DIR, 'lib', 'adminSessionEdge.ts');
    const source = fs.readFileSync(edgePath, 'utf8');
    assert.equal(/from\s+['"]node:/.test(source), false);
    assert.equal(/from\s+['"]crypto['"]/.test(source), false);
  });

  it('verifies Node-created session tokens identically in Edge Web Crypto verifier', async () => {
    const nowSec = 1700000000;
    const token = adminAuth.createSessionToken(TEST_SECRET, nowSec);

    assert.equal(await adminSessionEdge.verifySessionTokenEdge(token, TEST_SECRET, nowSec), true);
    assert.equal(
      await adminSessionEdge.verifySessionTokenEdge(token, TEST_SECRET, nowSec + 43199),
      true
    );

    // Special chars secret interop
    const utf8Secret = 's3crêt-çãõ-🚀-key';
    const utf8Token = adminAuth.createSessionToken(utf8Secret, nowSec);
    assert.equal(
      await adminSessionEdge.verifySessionTokenEdge(utf8Token, utf8Secret, nowSec),
      true
    );
  });

  it('rejects expired, future-tampered, wrong-secret, and malformed tokens in Edge verifier', async () => {
    const nowSec = 1700000000;
    const token = adminAuth.createSessionToken(TEST_SECRET, nowSec);
    const [exp, sig] = token.split('.');
    const tamperedSig = (sig[0] === 'a' ? 'b' : 'a') + sig.slice(1);

    const tooFarExp = nowSec + 43200 + 61;
    const tooFarSig = crypto
      .createHmac('sha256', TEST_SECRET)
      .update(`livefolio-admin-session:${tooFarExp}`)
      .digest('base64url');

    assert.equal(
      await adminSessionEdge.verifySessionTokenEdge(token, TEST_SECRET, nowSec + 43200),
      false
    );
    assert.equal(
      await adminSessionEdge.verifySessionTokenEdge(`${tooFarExp}.${tooFarSig}`, TEST_SECRET, nowSec),
      false
    );
    assert.equal(
      await adminSessionEdge.verifySessionTokenEdge(token, 'wrong-secret', nowSec),
      false
    );
    assert.equal(
      await adminSessionEdge.verifySessionTokenEdge(`${exp}.${tamperedSig}`, TEST_SECRET, nowSec),
      false
    );
    assert.equal(await adminSessionEdge.verifySessionTokenEdge(null, TEST_SECRET, nowSec), false);
    assert.equal(await adminSessionEdge.verifySessionTokenEdge(undefined, TEST_SECRET, nowSec), false);
    assert.equal(await adminSessionEdge.verifySessionTokenEdge('', TEST_SECRET, nowSec), false);
    assert.equal(await adminSessionEdge.verifySessionTokenEdge(token, undefined, nowSec), false);
    assert.equal(await adminSessionEdge.verifySessionTokenEdge(token, '', nowSec), false);
    assert.equal(await adminSessionEdge.verifySessionTokenEdge('invalid', TEST_SECRET, nowSec), false);
    assert.equal(await adminSessionEdge.verifySessionTokenEdge(`${exp}.`, TEST_SECRET, nowSec), false);
    assert.equal(await adminSessionEdge.verifySessionTokenEdge(`.${sig}`, TEST_SECRET, nowSec), false);
  });
});
