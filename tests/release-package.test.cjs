const assert = require('node:assert/strict');
const { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const test = require('node:test');

const {
  RUNTIME_FILES,
  collectPageReferences,
  validateArchiveEntries,
  validateReleaseInputs,
  verifyArchiveMatchesSource
} = require('../scripts/package-release.cjs');

const ROOT = resolve(__dirname, '..');

test('release metadata and every packaged runtime reference are valid', () => {
  const result = validateReleaseInputs(ROOT);
  assert.equal(result.manifest.version, JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version);
  assert.equal(result.archiveName, `lia-${result.manifest.version}.zip`);
  assert.deepEqual(collectPageReferences(readFileSync(join(ROOT, 'newtab.html'), 'utf8')), [
    'styles.css',
    'cache-policy.js',
    'image-policy.js',
    'transfer-policy.js',
    'url-policy.js',
    'widget-layout-policy.js',
    'search-policy.js',
    'label-color-policy.js',
    'theme-policy.js',
    'glass-policy.js',
    'state-transaction.js',
    'connected-features-policy.js',
    'app.js'
  ]);
});

test('archive inspection accepts only the exact runtime allowlist', () => {
  assert.deepEqual(validateArchiveEntries([...RUNTIME_FILES].reverse()), RUNTIME_FILES);
  assert.throws(
    () => validateArchiveEntries([...RUNTIME_FILES, 'README.md']),
    /unexpected: README\.md/
  );
  assert.throws(
    () => validateArchiveEntries(RUNTIME_FILES.filter((file) => file !== 'manifest.json')),
    /missing: manifest\.json/
  );
  assert.throws(
    () => validateArchiveEntries([...RUNTIME_FILES.slice(1), '../manifest.json']),
    /invalid or nested path/
  );
});

test('release validation rejects version drift', () => {
  const directory = mkdtempSync(join(tmpdir(), 'lia-version-test-'));
  try {
    for (const file of RUNTIME_FILES) {
      writeFileSync(join(directory, file), readFileSync(join(ROOT, file)));
    }
    writeFileSync(join(directory, 'package.json'), JSON.stringify({ version: '1.0.1' }));
    writeFileSync(join(directory, 'package-lock.json'), JSON.stringify({
      version: '1.0.0',
      packages: { '': { version: '1.0.0' } }
    }));
    assert.throws(() => validateReleaseInputs(directory), /versions must match/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('release verification rejects an archive after its source changes', () => {
  const directory = mkdtempSync(join(tmpdir(), 'lia-parity-test-'));
  const source = join(directory, 'source');
  mkdirSync(source);
  try {
    for (const file of RUNTIME_FILES) writeFileSync(join(source, file), readFileSync(join(ROOT, file)));
    const archive = join(directory, 'lia.zip');
    const zipped = spawnSync('zip', ['-X', '-q', archive, ...RUNTIME_FILES], { cwd: source });
    assert.equal(zipped.status, 0);
    assert.deepEqual(verifyArchiveMatchesSource(archive, source), RUNTIME_FILES);
    writeFileSync(join(source, 'app.js'), `${readFileSync(join(source, 'app.js'), 'utf8')}\n// changed\n`);
    assert.throws(() => verifyArchiveMatchesSource(archive, source), /app\.js/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});


test('release validation rejects symlinked runtime inputs', () => {
  const directory = mkdtempSync(join(tmpdir(), 'lia-symlink-test-'));
  try {
    for (const file of [...RUNTIME_FILES, 'package.json', 'package-lock.json']) {
      writeFileSync(join(directory, file), readFileSync(join(ROOT, file)));
    }
    rmSync(join(directory, 'app.js'));
    symlinkSync(join(ROOT, 'app.js'), join(directory, 'app.js'));
    assert.throws(() => validateReleaseInputs(directory), /app\.js/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
