import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(FRONTEND_DIR, '..');

function stripYamlComments(content) {
  return content
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, ''))
    .filter((line) => line.trim().length > 0)
    .join('\n');
}

describe('Stage 5 CI & Lint Configuration Contract', () => {
  it('verifies frontend/.eslintrc.json exists, is valid JSON, and includes next/core-web-vitals in extends', () => {
    const eslintPath = path.join(FRONTEND_DIR, '.eslintrc.json');
    assert.equal(fs.existsSync(eslintPath), true, 'Missing required file: frontend/.eslintrc.json');

    const raw = fs.readFileSync(eslintPath, 'utf8');
    let parsed;
    assert.doesNotThrow(() => {
      parsed = JSON.parse(raw);
    }, 'frontend/.eslintrc.json must be valid JSON');

    assert.equal(typeof parsed, 'object', 'frontend/.eslintrc.json must parse to a JSON object');
    assert.notEqual(parsed, null, 'frontend/.eslintrc.json must not be null');

    const extendsField = parsed.extends;
    const hasCoreWebVitals =
      extendsField === 'next/core-web-vitals' ||
      (Array.isArray(extendsField) && extendsField.includes('next/core-web-vitals'));

    assert.equal(
      hasCoreWebVitals,
      true,
      'frontend/.eslintrc.json must include "next/core-web-vitals" in extends'
    );
  });

  it('verifies .github/workflows/ci.yml runs full frontend and backend CI checks with read-only permissions and no secrets', () => {
    const ciPath = path.join(REPO_ROOT, '.github/workflows/ci.yml');
    assert.equal(fs.existsSync(ciPath), true, 'Missing required file: .github/workflows/ci.yml');

    const activeYaml = stripYamlComments(fs.readFileSync(ciPath, 'utf8'));

    assert.match(activeYaml, /^\s*permissions\s*:/m, 'ci.yml must declare permissions');
    assert.match(activeYaml, /^\s*contents\s*:\s*read\s*$/m, 'ci.yml permissions must include contents: read');
    assert.equal(/:\s*write\b/i.test(activeYaml), false, 'ci.yml must not declare any write permissions');
    assert.equal(activeYaml.includes('secrets.'), false, 'ci.yml must not reference secrets.');

    assert.match(activeYaml, /node-version\s*:\s*['"]?24['"]?/, 'ci.yml must configure node-version 24');
    assert.match(activeYaml, /^\s*working-directory\s*:\s*frontend\s*$/m, 'ci.yml must set working-directory: frontend');
    assert.equal(activeYaml.includes('npm ci'), true, 'ci.yml must run npm ci');
    assert.equal(activeYaml.includes('npm run lint'), true, 'ci.yml must run npm run lint');
    assert.equal(activeYaml.includes('npx tsc --noEmit'), true, 'ci.yml must run npx tsc --noEmit');
    assert.equal(activeYaml.includes('node --test tests/*.test.mjs'), true, 'ci.yml must run node --test tests/*.test.mjs');
    assert.equal(activeYaml.includes('npm run build'), true, 'ci.yml must run npm run build');

    assert.match(activeYaml, /^\s*working-directory\s*:\s*java-backend\s*$/m, 'ci.yml must set working-directory: java-backend');
    assert.match(activeYaml, /java-version\s*:\s*['"]?21['"]?/, 'ci.yml must configure Java 21');
    assert.match(activeYaml, /\bmvn\b[^\r\n]*\btest\b/, 'ci.yml must run mvn test');
    assert.equal(
      activeYaml.includes('!GithubEventRepositoryTest'),
      false,
      'ci.yml must not exclude GithubEventRepositoryTest'
    );
    assert.equal(activeYaml.includes('-DskipTests'), false, 'ci.yml must not use -DskipTests');
  });
});
