const assert = require('node:assert/strict');
const { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const test = require('node:test');
const { readSource: read } = require('./app-source-helper.cjs');

const {
  RUNTIME_FILES,
  collectPageReferences,
  collectWorkerReferences,
  validateArchiveMetadata,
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
    'remote-fetch.js',
    'url-policy.js',
    'title-policy.js',
    'widget-layout-policy.js',
    'search-policy.js',
    'label-color-policy.js',
    'gradient-policy.js',
    'gradient-renderer.js',
    'theme-policy.js',
    'glass-policy.js',
    'fallback-icon-policy.js',
    'state-transaction.js',
    'connected-features-policy.js',
    'link-drop-policy.js',
    'tile-selection-policy.js',
    'grid-keyboard-policy.js',
    'shortcut-copy-policy.js',
    'new-shortcut-policy.js',
    'keyboard-help-policy.js',
    'tour-policy.js',
    'bulk-add-policy.js',
    'app.js'
  ]);
});

test('worker references include literal imports and ignore comments and strings', () => {
  assert.deepEqual(collectWorkerReferences(`
    // importScripts("comment.js");
    /* importScripts("another-comment.js"); */
    const example = 'importScripts("example.js")';
    importScripts /* static dependencies */ (
      "url-policy.js", // first dependency
      'image-policy.js',
    );
    importScripts();
  `), ['url-policy.js', 'image-policy.js']);
  assert.throws(() => collectWorkerReferences('importScripts(scriptName);'), /literal file names/);
  assert.throws(() => collectWorkerReferences('importScripts("url-" + "policy.js");'), /literal file names/);
});

test('release validation rejects unlisted worker dependencies, including transitive imports', () => {
  const directory = mkdtempSync(join(tmpdir(), 'lia-worker-test-'));
  try {
    for (const file of [...RUNTIME_FILES, 'package.json', 'package-lock.json']) {
      writeFileSync(join(directory, file), readFileSync(join(ROOT, file)));
    }
    writeFileSync(join(directory, 'background.js'), 'importScripts("missing-policy.js");');
    assert.throws(() => validateReleaseInputs(directory), /not allowlisted: missing-policy\.js/);
    writeFileSync(join(directory, 'background.js'), 'importScripts("https://example.com/remote.js");');
    assert.throws(() => validateReleaseInputs(directory), /not allowlisted: https:/);
    writeFileSync(join(directory, 'background.js'), 'importScripts("url-policy.js");');
    writeFileSync(join(directory, 'url-policy.js'), 'importScripts("missing-nested.js");');
    assert.throws(() => validateReleaseInputs(directory), /not allowlisted: missing-nested\.js/);
    writeFileSync(join(directory, 'url-policy.js'), 'importScripts("background.js");');
    assert.equal(validateReleaseInputs(directory).manifest.version, '1.2.0');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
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

function metadataFixture() {
  // A single empty entry is enough to test both ZIP metadata locations without
  // depending on an external archiver's default extra fields.
  const local = Buffer.alloc(31);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(1, 26);
  local[30] = 97;
  const directory = Buffer.alloc(47);
  directory.writeUInt32LE(0x02014b50, 0);
  directory.writeUInt16LE(1, 28);
  directory[46] = 97;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, directory, end]);
}

test('archive metadata rejects comments and both locations for extra fields', () => {
  const valid = metadataFixture();
  assert.doesNotThrow(() => validateArchiveMetadata(valid));

  const archiveComment = Buffer.concat([valid, Buffer.from('private metadata')]);
  archiveComment.writeUInt16LE(16, valid.length - 2);
  assert.throws(() => validateArchiveMetadata(archiveComment), /contains a comment/);

  const entryComment = Buffer.from(valid);
  entryComment.writeUInt16LE(1, 31 + 32);
  assert.throws(() => validateArchiveMetadata(entryComment), /extra metadata or a comment/);

  const centralExtra = Buffer.from(valid);
  centralExtra.writeUInt16LE(1, 31 + 30);
  assert.throws(() => validateArchiveMetadata(centralExtra), /extra metadata or a comment/);

  const localExtra = Buffer.from(valid);
  localExtra.writeUInt16LE(1, 28);
  assert.throws(() => validateArchiveMetadata(localExtra), /local header contains extra metadata/);
});

test('archive metadata rejects incomplete and inconsistent directory layouts', () => {
  assert.throws(() => validateArchiveMetadata(Buffer.alloc(10)), /no valid end record/);
  const unexpectedData = metadataFixture();
  unexpectedData.writeUInt16LE(0, unexpectedData.length - 12);
  assert.throws(() => validateArchiveMetadata(unexpectedData), /unexpected data/);
  const invalidLocalHeader = metadataFixture();
  invalidLocalHeader.writeUInt32LE(0, 0);
  assert.throws(() => validateArchiveMetadata(invalidLocalHeader), /invalid local header/);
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
    const archivedLicense = spawnSync('unzip', ['-p', archive, 'LICENSE'], { encoding: 'utf8' });
    assert.equal(archivedLicense.status, 0);
    assert.equal(archivedLicense.stdout, readFileSync(join(ROOT, 'LICENSE'), 'utf8'));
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

test("syntax gate covers packaged JavaScript and release scripts", () => {
  const packageJson = JSON.parse(read("package.json"));
  assert.match(packageJson.scripts["test:all"], /test:syntax/);
  const checker = read("scripts/check-syntax.cjs");
  assert.match(checker, /RUNTIME_FILES/);
  assert.match(checker, /readdirSync\(__dirname\)/);
});
