#!/usr/bin/env node

const { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, lstatSync, utimesSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const ROOT = resolve(__dirname, '..');
const STABLE_TIME = new Date('1980-01-01T00:00:00.000Z');
const RUNTIME_FILES = Object.freeze([
  'app.js',
  'background.js',
  'cache-policy.js',
  'connected-features-policy.js',
  'glass-policy.js',
  'globe.svg',
  'icon16.png',
  'icon32.png',
  'icon48.png',
  'icon128.png',
  'image-policy.js',
  'label-color-policy.js',
  'manifest.json',
  'newtab.html',
  'search-policy.js',
  'state-transaction.js',
  'styles.css',
  'theme-policy.js',
  'transfer-policy.js',
  'url-policy.js',
  'widget-layout-policy.js'
].sort());

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function collectPageReferences(html) {
  return [...html.matchAll(/<(?:script|link)\b[^>]+?(?:src|href)=["']([^"']+)["']/gi)]
    .map((match) => match[1])
    .filter((reference) => !/^(?:[a-z]+:|#)/i.test(reference));
}

function validateReleaseInputs(root = ROOT) {
  const manifest = readJson(join(root, 'manifest.json'));
  const packageJson = readJson(join(root, 'package.json'));
  const packageLock = readJson(join(root, 'package-lock.json'));

  if (!/^\d+(?:\.\d+){0,3}$/.test(manifest.version)) {
    throw new Error(`Invalid Chrome extension version: ${manifest.version}`);
  }
  if (packageJson.version !== manifest.version || packageLock.version !== manifest.version ||
      packageLock.packages?.['']?.version !== manifest.version) {
    throw new Error('manifest.json, package.json, and package-lock.json versions must match');
  }

  for (const file of RUNTIME_FILES) {
    if (!lstatSync(join(root, file)).isFile()) {
      throw new Error(`Missing runtime file: ${file}`);
    }
  }

  const references = new Set([
    manifest.chrome_url_overrides?.newtab,
    manifest.background?.service_worker,
    ...Object.values(manifest.icons || {}),
    ...collectPageReferences(readFileSync(join(root, manifest.chrome_url_overrides.newtab), 'utf8'))
  ].filter(Boolean));
  for (const reference of references) {
    if (!RUNTIME_FILES.includes(reference)) {
      throw new Error(`Referenced runtime file is not allowlisted: ${reference}`);
    }
  }

  return { manifest, archiveName: `lia-${manifest.version}.zip` };
}

function validateArchiveEntries(entries) {
  const normalized = entries.filter(Boolean).sort();
  if (normalized.some((entry) => entry.startsWith('/') || entry.includes('..') || entry.endsWith('/'))) {
    throw new Error('Archive contains an invalid or nested path');
  }
  if (normalized.length !== RUNTIME_FILES.length ||
      normalized.some((entry, index) => entry !== RUNTIME_FILES[index])) {
    const unexpected = normalized.filter((entry) => !RUNTIME_FILES.includes(entry));
    const missing = RUNTIME_FILES.filter((entry) => !normalized.includes(entry));
    throw new Error(`Archive contents do not match allowlist (unexpected: ${unexpected.join(', ') || 'none'}; missing: ${missing.join(', ') || 'none'})`);
  }
  return normalized;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} failed: ${(result.stderr || result.stdout).trim()}`);
  }
  return result.stdout;
}

function inspectArchive(archivePath) {
  run('unzip', ['-tqq', archivePath]);
  const entries = run('unzip', ['-Z1', archivePath]).split(/\r?\n/);
  return validateArchiveEntries(entries);
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function verifyArchiveMatchesSource(archivePath, root = ROOT) {
  const entries = inspectArchive(archivePath);
  for (const file of entries) {
    const archived = spawnSync('unzip', ['-p', archivePath, file]);
    if (archived.error) throw archived.error;
    if (archived.status !== 0) throw new Error(`Unable to read ${file} from archive`);
    if (sha256(archived.stdout) !== sha256(readFileSync(join(root, file)))) {
      throw new Error(`Archive entry does not match current source: ${file}`);
    }
  }
  return entries;
}

function buildRelease(root = ROOT) {
  const { archiveName } = validateReleaseInputs(root);
  const dist = join(root, 'dist');
  const archivePath = join(dist, archiveName);
  const temporaryRoot = mkdtempSync(join(tmpdir(), 'lia-release-'));
  const staging = join(temporaryRoot, 'package');

  mkdirSync(staging);
  mkdirSync(dist, { recursive: true });
  rmSync(archivePath, { force: true });
  try {
    for (const file of RUNTIME_FILES) {
      const destination = join(staging, file);
      copyFileSync(join(root, file), destination);
      utimesSync(destination, STABLE_TIME, STABLE_TIME);
    }
    run('zip', ['-X', '-q', archivePath, ...RUNTIME_FILES], { cwd: staging });
    inspectArchive(archivePath);
  } finally {
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
  return archivePath;
}

function defaultArchivePath(root = ROOT) {
  const { archiveName } = validateReleaseInputs(root);
  return join(root, 'dist', archiveName);
}

if (require.main === module) {
  try {
    const verifyOnly = process.argv.slice(2).includes('--verify');
    const archivePath = verifyOnly ? defaultArchivePath() : buildRelease();
    const entries = verifyOnly
      ? verifyArchiveMatchesSource(archivePath)
      : inspectArchive(archivePath);
    console.log(`${verifyOnly ? 'Verified' : 'Created'} ${archivePath}`);
    console.log(`Runtime files: ${entries.length}`);
    console.log('Still required before submission: hosted privacy policy, store screenshots and promo tile, dashboard declarations, and manual packaged-extension smoke test.');
  } catch (error) {
    console.error(`Release packaging failed: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = {
  RUNTIME_FILES,
  collectPageReferences,
  validateArchiveEntries,
  validateReleaseInputs,
  verifyArchiveMatchesSource
};
