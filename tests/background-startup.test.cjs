const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { appSource, extractFunction, loadFunctions } = require("./app-source-helper.cjs");
const { resolveEffectiveTheme } = require("../theme-policy.js");
const { gradientBaseColor } = require("../gradient-policy.js");

test("background refreshes revalidate with the origin instead of forcing a download", () => {
  const source = extractFunction("refreshBackgroundCache");

  assert.match(source, /fetchRemote\(imageUrl, \{ cache: "no-cache", signal: controller\.signal \}\)/);
});

test("startup colors use exact solid values and sanitized image hints", () => {
  const document = { body: { style: { backgroundColor: "" } } };
  const harness = loadFunctions([
    "isHexColor",
    "startupBackgroundColor",
    "applyStartupBackgroundColor"
  ], {
    document,
    resolveEffectiveTheme,
    gradientBaseColor,
    preferredColorScheme: { matches: false },
    STARTUP_BACKGROUND_LIGHT: "#dce2e9",
    STARTUP_BACKGROUND_DARK: "#101010"
  });

  harness.policy.applyStartupBackgroundColor({
    bgType: "solid",
    bgVal: "#AABBCC",
    bgColorHint: ""
  });
  assert.equal(document.body.style.backgroundColor, "#aabbcc");

  harness.policy.applyStartupBackgroundColor({
    bgType: "url",
    bgVal: "https://example.com/background.jpg",
    bgColorHint: "#123456"
  });
  assert.equal(document.body.style.backgroundColor, "#123456");

  harness.policy.applyStartupBackgroundColor({
    bgType: "url",
    bgVal: "https://example.com/background.jpg",
    bgColorHint: "not-a-color"
  });
  assert.equal(document.body.style.backgroundColor, "#dce2e9");
});

test("gradient backgrounds start on their preset's base for the effective theme", () => {
  const preferredColorScheme = { matches: false };
  const harness = loadFunctions([
    "isHexColor",
    "startupBackgroundColor"
  ], {
    resolveEffectiveTheme,
    gradientBaseColor,
    preferredColorScheme,
    STARTUP_BACKGROUND_LIGHT: "#dce2e9",
    STARTUP_BACKGROUND_DARK: "#101010"
  });
  const color = (settings) => harness.policy.startupBackgroundColor({ bgType: "default", ...settings });

  assert.equal(color({ bgVal: "", theme: "auto" }), "#e6e8ed");
  assert.equal(color({ bgVal: "", theme: "dark" }), "#141820");
  assert.equal(color({ bgVal: "ocean", theme: "light" }), "#e2ebf0");
  assert.equal(color({ bgVal: "ocean", theme: "dark" }), "#0c151c");
  assert.equal(color({ bgVal: "unknown", theme: "light" }), "#e6e8ed");
  preferredColorScheme.matches = true;
  assert.equal(color({ bgVal: "ember", theme: "auto" }), "#1c1210");
  assert.equal(color({ bgVal: "ember", theme: "light" }), "#f1e7e0");
});

test("the JS startup neutrals mirror the styles.css theme --bg values", () => {
  const stylesSource = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");

  assert.match(appSource, /STARTUP_BACKGROUND_LIGHT = "#dce2e9"/);
  assert.match(appSource, /STARTUP_BACKGROUND_DARK = "#101010"/);
  assert.match(stylesSource, /--bg:\s*#dce2e9;/);
  assert.match(stylesSource, /--bg:\s*#101010;/);
  assert.match(stylesSource, /body\s*\{[^}]*background-color:\s*var\(--bg\);/s);
});

test("image hints sample the center crop that will cover the viewport", () => {
  const pixels = new Uint8ClampedArray(32 * 32 * 4);
  for (let index = 0; index < pixels.length; index += 4) {
    pixels[index] = 32;
    pixels[index + 1] = 64;
    pixels[index + 2] = 96;
    pixels[index + 3] = 255;
  }
  let drawArguments = null;
  const context = {
    drawImage: (...args) => {
      drawArguments = args;
    },
    getImageData: () => ({ data: pixels })
  };
  const document = {
    documentElement: { clientWidth: 1600, clientHeight: 900 },
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => context
    })
  };
  const harness = loadFunctions(["deriveBackgroundColorHint"], { document });
  const image = { naturalWidth: 1600, naturalHeight: 1200 };

  assert.equal(harness.policy.deriveBackgroundColorHint(image), "#204060");
  assert.deepEqual(drawArguments.slice(1), [0, 150, 1600, 900, 0, 0, 32, 32]);
});

test("a matching preloaded image exposes its label hint before the atomic render", () => {
  const state = {
    settings: {
      bgType: "url",
      bgVal: "https://example.com/background.jpg#fragment",
      bgColorHint: ""
    },
    preloadedBackground: {
      cacheKey: "https://example.com/background.jpg",
      colorHint: "#123456"
    }
  };
  const harness = loadFunctions([
    "backgroundCacheKey",
    "preloadedBackgroundColorHint"
  ], { state, URL });

  assert.equal(harness.policy.preloadedBackgroundColorHint(), "#123456");
  state.preloadedBackground.cacheKey = "https://example.com/other.jpg";
  assert.equal(harness.policy.preloadedBackgroundColorHint(), "");
});

test("a failed background cache metadata write logs instead of surfacing the storage alert", async () => {
  const timers = new Map();
  let timerId = 0;
  const warned = [];
  const state = {
    backgroundCacheSaveTimer: 0,
    cacheMetadataBaselines: {},
    backgroundCache: { "https://a.example/bg.jpg": { cachedAt: 1, byteSize: 10 } }
  };
  const { mergeCacheMetadata } = require("../cache-policy.js");
  const harness = loadFunctions([
    "scheduleBackgroundCacheSave", "saveCacheMetadata", "syncCacheMetadata", "cacheMetadataKind", "currentBackgroundIdentities",
    "withCacheMetadataLock", "recordCacheMetadataBaseline", "storageValueFingerprint"
  ], {
    state, mergeCacheMetadata,
    ICON_CACHE_KEY: "liaIconCacheMetadata:v2",
    BACKGROUND_CACHE_KEY: "liaBackgroundCacheMetadata:v2",
    BACKGROUND_DERIVATIVE_CACHE_KEY: "liaBackgroundDerivativeMetadata:v1",
    setTimeout: (fn) => {
      timerId += 1;
      timers.set(timerId, fn);
      return timerId;
    },
    clearTimeout: (id) => {
      timers.delete(id);
    },
    storageGet: async () => null,
    storageSet: () => Promise.reject(new Error("boom")),
    isValidBackgroundCacheEntry: () => true,
    backgroundSourceIdentity: () => "",
    console: {
      warn: (message, error) => {
        warned.push([message, error]);
      }
    }
  });

  harness.policy.scheduleBackgroundCacheSave();
  timers.get(1)();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(warned.length, 1);
  assert.equal(warned[0][0], "Failed to persist background cache metadata");
  assert.equal(warned[0][1].message, "boom");
});

test("derived image hints do not enter live profile state before persistence", async () => {
  let resolveWrite;
  let labelColorApplications = 0;
  const write = new Promise((resolve) => {
    resolveWrite = resolve;
  });
  const state = {
    activeProfileId: "profile-1",
    activeProfile: {
      id: "profile-1",
      settings: {
        bgType: "url",
        bgVal: "https://example.com/background.jpg",
        bgColorHint: ""
      }
    },
    settings: {
      bgType: "url",
      bgVal: "https://example.com/background.jpg",
      bgColorHint: ""
    }
  };
  const harness = loadFunctions(["persistBackgroundColorHint"], {
    state,
    enqueueActiveProfileSave: (operation) => operation(),
    sanitizeSettings: (settings) => ({ ...settings }),
    assertActiveProfileWithinStorageLimit: () => {},
    saveProfileRecord: () => write,
    applyLabelColor: () => {
      labelColorApplications += 1;
    }
  });

  const persistence = harness.policy.persistBackgroundColorHint(
    "#123456",
    "url",
    "https://example.com/background.jpg"
  );
  await Promise.resolve();
  assert.equal(state.settings.bgColorHint, "");
  assert.equal(state.activeProfile.settings.bgColorHint, "");
  assert.equal(labelColorApplications, 0);

  resolveWrite();
  await persistence;
  assert.equal(state.settings.bgColorHint, "#123456");
  assert.equal(state.activeProfile.settings.bgColorHint, "#123456");
  assert.equal(labelColorApplications, 1);
});

for (const bgType of ["upload", "url"]) {
  test(`a cached ${bgType} derivative keeps the profile's validated background color hint`, async () => {
    const bgVal = bgType === "upload" ? "lia-asset:v1:test:8" : "https://example.test/source.png";
    const state = { backgroundPreloadRequestId: 0, backgroundCache: { [bgVal]: {} } };
    const { policy } = loadFunctions(["preloadActiveBackground"], {
      state, releasePreloadedBackground() {},
      isProfileAssetRef: () => true, backgroundSourceIdentity: () => `${bgType}:${bgVal}`,
      backgroundCacheKey: value => value, currentBackgroundDerivativeRequirement: () => ({}),
      readBackgroundDerivative: async () => ({ objectUrl: "blob:derivative", colorHint: "" })
    });
    await policy.preloadActiveBackground({ bgType, bgVal, bgColorHint: "#123456" });
    assert.equal(state.preloadedBackground.colorHint, "#123456");
    assert.equal(state.preloadedBackground.objectUrl, "blob:derivative");
  });
}
