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
  'bulk-add-policy.js',
  'cache-policy.js',
  'connected-features-policy.js',
  'fallback-icon-policy.js',
  'glass-policy.js',
  'gradient-policy.js',
  'gradient-renderer.js',
  'icon16.png',
  'icon32.png',
  'icon48.png',
  'icon128.png',
  'image-policy.js',
  'keyboard-help-policy.js',
  'label-color-policy.js',
  'link-drop-policy.js',
  'LICENSE',
  'manifest.json',
  'remote-fetch.js',
  'new-shortcut-policy.js',
  'newtab.html',
  'search-policy.js',
  'shortcut-copy-policy.js',
  'state-transaction.js',
  'styles.css',
  'theme-policy.js',
  'tile-selection-policy.js',
  'grid-keyboard-policy.js',
  'title-policy.js',
  'tour-policy.js',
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

function collectWorkerReferences(source) {
  const references = [];
  // Skip comments and string contents so examples are not mistaken for calls.
  const tokens = /\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`|\bimportScripts\b/g;
  const trivia = /(?:\s|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/)*/y;
  const skipTrivia = (offset) => {
    trivia.lastIndex = offset;
    trivia.exec(source);
    return trivia.lastIndex;
  };
  let token;
  while ((token = tokens.exec(source))) {
    if (token[0] !== 'importScripts') continue;
    let offset = skipTrivia(tokens.lastIndex);
    if (source[offset] !== '(') continue;
    offset = skipTrivia(offset + 1);
    const argument = /(?:"([^"\\\r\n]*)"|'([^'\\\r\n]*)')/y;
    while (source[offset] !== ')') {
      argument.lastIndex = offset;
      const match = argument.exec(source);
      if (!match) throw new Error('Worker importScripts dependencies must use literal file names');
      references.push(match[1] ?? match[2]);
      offset = skipTrivia(argument.lastIndex);
      if (source[offset] === ')') break;
      if (source[offset] !== ',') {
        throw new Error('Worker importScripts dependencies must use literal file names');
      }
      offset = skipTrivia(offset + 1);
    }
    tokens.lastIndex = offset + 1;
  }
  return references;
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

  const workers = new Set([manifest.background?.service_worker].filter(Boolean));
  for (const worker of workers) {
    if (!RUNTIME_FILES.includes(worker)) {
      throw new Error(`Referenced runtime file is not allowlisted: ${worker}`);
    }
    for (const reference of collectWorkerReferences(readFileSync(join(root, worker), 'utf8'))) {
      references.add(reference);
      workers.add(reference);
    }
  }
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
  validateArchiveMetadata(readFileSync(archivePath));
  const entries = run('unzip', ['-Z1', archivePath]).split(/\r?\n/);
  return validateArchiveEntries(entries);
}

function validateArchiveMetadata(archive) {
  // Extra fields can carry local user/group IDs and timestamps even when
  // filenames and file contents are safe. Check local headers too: inspecting
  // only the central directory would miss metadata attached to those headers.
  let end = -1;
  for (let offset = archive.length - 22; offset >= Math.max(0, archive.length - 65_557); offset--) {
    if (archive.readUInt32LE(offset) === 0x06054b50 &&
        offset + 22 + archive.readUInt16LE(offset + 20) === archive.length) {
      end = offset;
      break;
    }
  }
  if (end < 0) throw new Error('Archive has no valid end record');
  if (archive.readUInt16LE(end + 20) !== 0) throw new Error('Archive contains a comment');
  const count = archive.readUInt16LE(end + 10);
  const directorySize = archive.readUInt32LE(end + 12);
  let offset = archive.readUInt32LE(end + 16);
  if (offset + directorySize !== end) throw new Error('Archive has an unsupported directory layout');
  for (let index = 0; index < count; index++) {
    if (offset + 46 > end || archive.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('Archive has an invalid directory entry');
    }
    const nameLength = archive.readUInt16LE(offset + 28);
    const extraLength = archive.readUInt16LE(offset + 30);
    const commentLength = archive.readUInt16LE(offset + 32);
    if (extraLength !== 0 || commentLength !== 0) {
      throw new Error('Archive entry contains extra metadata or a comment');
    }
    const localOffset = archive.readUInt32LE(offset + 42);
    if (localOffset + 30 > offset || archive.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error('Archive has an invalid local header');
    }
    if (archive.readUInt16LE(localOffset + 28) !== 0) {
      throw new Error('Archive local header contains extra metadata');
    }
    offset += 46 + nameLength;
  }
  if (offset !== end) throw new Error('Archive directory contains unexpected data');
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
    console.log(`Packaged files: ${entries.length}`);
  } catch (error) {
    console.error(`Release packaging failed: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = {
  RUNTIME_FILES,
  collectPageReferences,
  collectWorkerReferences,
  validateArchiveMetadata,
  validateArchiveEntries,
  validateReleaseInputs,
  verifyArchiveMatchesSource
};
