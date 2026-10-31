const test = require("node:test");
const assert = require("node:assert/strict");
const { extractFunction, loadFunctions } = require("./app-source-helper.cjs");

test("atlas cache keys are internal derivatives without a storage key", () => {
  const source = require("node:fs").readFileSync(require("node:path").resolve(__dirname, "../app.js"), "utf8");
  assert.match(source, /ICON_ATLAS_URL_PREFIX = "https:\/\/lia-icon-atlases\.invalid\/v1\/"/);
  assert.doesNotMatch(source, /ICON_ATLAS_(?:CACHE|METADATA)_KEY/);
  assert.match(source, /getIconResponseCache\(\)/);
});

test("atlas preload validates the exact dimensions and revokes stale work", () => {
  const source = extractFunction("loadCachedIconAtlas");
  assert.match(source, /dimensions\.width !== plan\.width/);
  assert.match(source, /dimensions\.height !== plan\.height/);
  assert.match(source, /responseCache\.delete\(requestUrl\)/);
  assert.match(source, /URL\.revokeObjectURL\(objectUrl\)/);
});

test("atlas generation revalidates source metadata and closes decoded bitmaps", () => {
  const source = extractFunction("buildIconAtlas");
  assert.match(source, /iconCacheResponseMetadataMatchesEntry/);
  assert.match(source, /createImageBitmap/);
  assert.match(source, /bitmap\.close\(\)/);
  assert.match(source, /iconAtlasFingerprint\(currentPlan\)/);
  assert.match(source, /ICON_ATLAS_MAX_BYTES/);
});

test("atlas rendering requires an explicit display size for auxiliary previews", () => {
  const source = extractFunction("applyIconToElement");
  assert.match(source, /!allowAuxiliary \|\| atlasIconSize/);
  assert.match(source, /queueIconRefresh\(imageUrl, \{ allowAuxiliary \}\)/);
});

test("profile commits consume a detached atlas only inside the guarded frame", () => {
  const source = extractFunction("commitProfileView");
  const guard = source.indexOf("if (!retainIf())");
  const replacement = source.indexOf("replaceActiveIconAtlas(iconAtlas)");
  assert.ok(guard >= 0 && replacement > guard);
  assert.match(source.slice(guard, replacement), /releaseIconAtlas\(iconAtlas\)/);
});

test('atlas fingerprint rejection releases the URL created by its successful decode', async () => {
  const revoked = [];
  let fingerprints = 0;
  const plan = { eligible: true, width: 1, height: 1, cells: [] };
  const failure = new Error('fingerprint unavailable');
  const { policy } = loadFunctions(['buildIconAtlas'], {
    state: { iconViewGeneration: 1 },
    getIconResponseCache: async () => ({ match: async () => null, put: async () => {} }),
    iconAtlasRequestUrl: () => 'atlas',
    document: { createElement: () => ({ getContext: () => ({}) }) },
    canvasToBlob: async () => ({ size: 1 }), ICON_ATLAS_CONTENT_TYPE: 'image/png', ICON_ATLAS_MAX_BYTES: 10,
    iconAtlasPlan: () => plan,
    iconAtlasFingerprint: async () => { if (++fingerprints === 2) throw failure; return 'fingerprint'; },
    Response: class {}, ICON_CACHE_BYTE_SIZE_HEADER: 'size', ICON_ATLAS_CREATED_AT_HEADER: 'time',
    decodeIconBlob: async () => 'blob:atlas', URL: { revokeObjectURL: url => revoked.push(url) }
  });
  await assert.rejects(policy.buildIconAtlas(plan, 'fingerprint', 1), failure);
  assert.deepEqual(revoked, ['blob:atlas']);
});
