const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appSource = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");

function extractFunction(name) {
  const start = appSource.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Expected app.js to define ${name}`);
  const parametersStart = appSource.indexOf("(", start);
  let parameterDepth = 0;
  let bodyStart = -1;
  for (let index = parametersStart; index < appSource.length; index += 1) {
    if (appSource[index] === "(") parameterDepth += 1;
    if (appSource[index] === ")") {
      parameterDepth -= 1;
      if (parameterDepth === 0) {
        bodyStart = appSource.indexOf("{", index + 1);
        break;
      }
    }
  }
  assert.notEqual(bodyStart, -1, `Could not find the body of ${name}`);
  let depth = 0;
  for (let index = bodyStart; index < appSource.length; index += 1) {
    if (appSource[index] === "{") depth += 1;
    if (appSource[index] === "}") depth -= 1;
    if (depth === 0) return appSource.slice(start, index + 1);
  }
  throw new Error(`Could not extract ${name}`);
}

test("remote icons use the shared source and stored ceilings", () => {
  const source = extractFunction("refreshIconCache");

  assert.match(
    source,
    /contentLength > MAX_ICON_SOURCE_BYTES/
  );
  assert.match(
    source,
    /readLimitedImageBlob\([\s\S]*MAX_ICON_SOURCE_BYTES/
  );
  assert.match(
    source,
    /normalizeIconBlob\([\s\S]*MAX_STORED_ICON_BYTES/
  );
  assert.match(source, /\[ICON_CACHE_BYTE_SIZE_HEADER\]: String\(blob\.size\)/);
});

test("uploaded icons use the shared source and stored ceilings", () => {
  const source = extractFunction("normalizeUploadedIcon");

  assert.match(
    source,
    /file\.size > MAX_ICON_SOURCE_BYTES/
  );
  assert.match(
    source,
    /normalizeIconBlob\([\s\S]*MAX_STORED_ICON_BYTES/
  );
});

test("cache maintenance protects active and staged views and avoids active writes", () => {
  const source = extractFunction("trimRemoteIconCache");

  assert.match(source, /visibleRemoteIconUrls\(\)/);
  assert.match(source, /\.\.\.state\.stagedIconViewUrls/);
  assert.match(source, /excludedUrls: state\.activeIconRequests\.keys\(\)/);
  assert.match(source, /maxEntries: MAX_ICON_CACHE_ENTRIES/);
  assert.match(source, /maxBytes: MAX_ICON_CACHE_BYTES/);
});

test("cache reconciliation repairs stale byte metadata without racing a refresh", () => {
  const source = extractFunction("reconcileIconCacheEntry");

  assert.match(source, /state\.activeIconRequests\.has\(request\.url\)/);
  assert.match(source, /iconCacheResponseMetadataMatchesEntry\(request\.url, response, existing\)/);
  assert.match(source, /\[ICON_CACHE_BYTE_SIZE_HEADER\]: String\(blob\.size\)/);
});

test("cache reconciliation runs in bounded batches off the hot path", () => {
  const source = extractFunction("reconcileIconCache");

  assert.match(source, /ICON_RECONCILE_BATCH_SIZE/);
  assert.match(source, /Promise\.allSettled\(batch\.map/);
});

test("cache maintenance coalesces bursts and reuses the reference scan", () => {
  const scheduleSource = extractFunction("scheduleIconCacheMaintenance");
  const trimSource = extractFunction("trimRemoteIconCache");

  assert.match(scheduleSource, /clearTimeout\(state\.iconCacheMaintenanceTimer\)/);
  assert.match(scheduleSource, /ICON_CACHE_MAINTENANCE_DEBOUNCE_MS/);
  assert.match(scheduleSource, /\.then\(\(referencedUrls\) => trimRemoteIconCache\(referencedUrls\)\)/);
  assert.match(trimSource, /referencedUrls = null/);
  assert.match(trimSource, /referencedUrls \|\| await referencedRemoteIconUrls\(\)/);
});

test("preloadIconUrl reuses validated blobs and never overrides a newer entry", () => {
  const source = extractFunction("processCachedIconBlob");

  assert.match(source, /imageNeedsNormalization\(/);
  assert.match(source, /await normalizeIconBlob\(/);
  assert.match(source, /: cachedBlob;/);
  assert.match(source, /state\.iconCache\[url\] !== entry/);
});

test("preloadIconUrl keeps stored limits and revokes rejected object URLs", () => {
  const source = extractFunction("processCachedIconBlob");

  assert.match(source, /cachedBlob\.size > MAX_STORED_ICON_BYTES/);
  assert.match(source, /SUPPORTED_ICON_TYPES\.has\(cachedBlob\.type\)/);
  assert.match(source, /isSupportedStaticIconBytes\(bytes, cachedBlob\.type\)/);
  assert.match(source, /URL\.revokeObjectURL\(objectUrl\)/);
  assert.match(source, /queueIconRefresh\(url, \{ allowAuxiliary \}\)/);
});

test("preloadIconUrl trusts self-written static entries but re-scans untrusted ones", () => {
  const source = extractFunction("processCachedIconBlob");

  assert.match(source, /trustedStatic = entry\.static === true/);
  assert.match(
    source,
    /\(!trustedStatic && !isSupportedStaticIconBytes\(bytes, cachedBlob\.type\)\)/
  );
  assert.match(source, /imageNeedsNormalization\(/);
});

test("icon cache write sites record the validated-static verdict", () => {
  const refresh = extractFunction("refreshIconCache");
  const migrate = extractFunction("migrateLegacyIconCache");
  const reconcile = extractFunction("reconcileIconCacheEntry");
  const preload = extractFunction("processCachedIconBlob");
  const save = extractFunction("scheduleIconCacheSave");

  assert.match(refresh, /static: true/);
  assert.match(migrate, /static: true/);
  assert.match(reconcile, /static: true/);
  assert.match(preload, /entry\.static = true/);
  assert.match(save, /entry\.static === true/);
});

test("icon refreshes revalidate with the origin instead of forcing a download", () => {
  const source = extractFunction("refreshIconCache");

  assert.match(source, /fetch\(imageUrl, \{ cache: "no-cache", signal: controller\.signal \}\)/);
});
