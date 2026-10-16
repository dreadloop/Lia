const test = require("node:test");
const assert = require("node:assert/strict");
const { extractFunction } = require("./app-source-helper.cjs");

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
