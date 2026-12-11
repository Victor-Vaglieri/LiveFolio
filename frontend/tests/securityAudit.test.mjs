import { describe, it } from 'node:test';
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

describe('Stage 3 Security & Architecture Static Audit', () => {
  it('verifies frontend/middleware.ts protects /admin/:path* using Edge session verification', () => {
    const src = readFrontend('middleware.ts');
    assert.match(src, /\/admin\/:path\*/);
    assert.match(src, /verifySessionTokenEdge/);
    assert.match(src, /ADMIN_SESSION_COOKIE/);
    assert.match(src, /\/admin\/login/);
    assert.equal(/searchParams\.get\(['"]secret['"]\)/.test(src), false);
    assert.equal(/\?secret=/.test(src), false);
  });

  it('verifies admin login page and /api/admin/session route', () => {
    const loginPage = readFrontend('app/admin/login/page.tsx');
    assert.match(loginPage, /\/api\/admin\/session/);

    const sessionRoute = readFrontend('app/api/admin/session/route.ts');
    assert.match(sessionRoute, /export\s+async\s+function\s+POST\b/);
    assert.match(sessionRoute, /export\s+async\s+function\s+DELETE\b/);
    assert.match(sessionRoute, /constantTimeEqual/);
    assert.match(sessionRoute, /createSessionToken/);
    assert.match(sessionRoute, /buildSessionCookieHeader/);
    assert.match(sessionRoute, /buildClearSessionCookieHeader/);
    assert.equal(/===\s*adminSecret|!==\s*adminSecret/.test(sessionRoute), false);
  });

  it('verifies /api/admin/sync route and GitHubSyncControl integration', () => {
    const syncRoute = readFrontend('app/api/admin/sync/route.ts');
    assert.match(syncRoute, /export\s+async\s+function\s+POST\b/);
    assert.match(syncRoute, /isAdminRequestAuthorized/);
    assert.match(syncRoute, /parseSyncDays/);
    assert.match(syncRoute, /resolveBackendBaseUrl/);
    assert.match(syncRoute, /triggerBackendGitHubSync/);
    assert.equal(/error\.message/.test(syncRoute), false);

    const syncControl = readFrontend('components/GitHubSyncControl.tsx');
    assert.match(syncControl, /\/api\/admin\/sync/);
    assert.equal(/\?secret=/.test(syncControl), false);

    const trackingPage = readFrontend('app/admin/tracking/page.tsx');
    assert.match(trackingPage, /GitHubSyncControl/);
  });

  it('verifies /api/webhooks/github/route.ts delegates to webhookProxy with force-dynamic', () => {
    const webhookRoute = readFrontend('app/api/webhooks/github/route.ts');
    assert.match(webhookRoute, /export\s+const\s+dynamic\s*=\s*['"]force-dynamic['"]/);
    assert.match(webhookRoute, /export\s+async\s+function\s+POST\b/);
    assert.match(webhookRoute, /handleGitHubWebhookProxy/);
    assert.match(webhookRoute, /@\/lib\/webhookProxy/);
  });

  const protectedApiRoutes = [
    'app/api/settings/route.ts',
    'app/api/skills/route.ts',
    'app/api/cv/route.ts',
    'app/api/cv/match/route.ts',
    'app/api/cv/upload/route.ts',
    'app/api/cv/[id]/route.ts',
    'app/api/cv/[id]/download/route.ts',
    'app/api/cv/[id]/tags/route.ts',
  ];

  for (const routePath of protectedApiRoutes) {
    it(`audits ${routePath}: uses isAdminRequestAuthorized, no ?secret=, no ===/!== secret, no error.message leak`, () => {
      const src = readFrontend(routePath);
      assert.match(src, /isAdminRequestAuthorized/);
      assert.equal(/searchParams\.get\(['"]secret['"]\)/.test(src), false);
      assert.equal(/\?secret=/.test(src), false);
      assert.equal(/secret\s*[!=]==\s*\w*secret|\w*secret\s*[!=]==\s*secret/i.test(src), false);
      assert.equal(/error\.message|err\.message/.test(src), false);
    });
  }

  it('audits route-specific hardening in download, upload, and settings', () => {
    const downloadRoute = readFrontend('app/api/cv/[id]/download/route.ts');
    assert.match(downloadRoute, /sanitizeDownloadFilename/);
    assert.match(downloadRoute, /X-Content-Type-Options/i);
    assert.match(downloadRoute, /nosniff/i);
    assert.match(downloadRoute, /Cache-Control/i);
    assert.match(downloadRoute, /private,\s*no-store/i);

    const uploadRoute = readFrontend('app/api/cv/upload/route.ts');
    assert.match(uploadRoute, /MAX_CV_UPLOAD_BYTES/);
    assert.match(uploadRoute, /isValidPdfBuffer/);

    const settingsRoute = readFrontend('app/api/settings/route.ts');
    assert.match(settingsRoute, /isAllowedSettingKey/);
  });

  it('audits server admin layout and pages: server-side cookie auth, no secret exposure, no raw error.message', () => {
    const cvLayout = readFrontend('app/admin/cv/layout.tsx');
    assert.equal(/^\s*['"]use client['"]/.test(cvLayout), false, 'cv/layout.tsx must be a Server Component');
    assert.match(cvLayout, /cookies\(/);
    assert.match(cvLayout, /verifySessionToken/);
    assert.equal(/\?secret=/.test(cvLayout), false);

    const cvPage = readFrontend('app/admin/cv/page.tsx');
    assert.match(cvPage, /cookies\(/);
    assert.match(cvPage, /verifySessionToken/);
    assert.equal(/searchParams\??\.secret/.test(cvPage), false);
    assert.equal(/\?secret=/.test(cvPage), false);

    const trackingPage = readFrontend('app/admin/tracking/page.tsx');
    assert.match(trackingPage, /cookies\(/);
    assert.match(trackingPage, /verifySessionToken/);
    assert.equal(/searchParams\??\.secret/.test(trackingPage), false);
    assert.equal(/\?secret=/.test(trackingPage), false);
    assert.equal(/secret=\{/.test(trackingPage), false);
    assert.equal(/error\.message/.test(trackingPage), false);
  });

  const clientAdminFiles = [
    'components/CVAdminNav.tsx',
    'components/StatusManager.tsx',
    'app/admin/cv/manage/page.tsx',
    'app/admin/cv/match/page.tsx',
    'app/admin/cv/skills/page.tsx',
    'app/admin/cv/upload/page.tsx',
  ];

  for (const filePath of clientAdminFiles) {
    it(`audits client admin file ${filePath}: zero ?secret=, searchParams secret, or secret in payloads`, () => {
      const src = readFrontend(filePath);
      assert.equal(/\?secret=/.test(src), false);
      assert.equal(/searchParams\.get\(['"]secret['"]\)/.test(src), false);
      assert.equal(/formData\.append\(['"]secret['"]/.test(src), false);
      assert.equal(/JSON\.stringify\(\{[^}]*\bsecret\b/.test(src), false);
      if (filePath === 'components/StatusManager.tsx') {
        assert.equal(/\bsecret\s*:\s*string/.test(src), false);
      }
    });
  }
});
