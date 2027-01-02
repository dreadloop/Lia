const test = require("node:test");
const assert = require("node:assert/strict");
const urlPolicy = require("../url-policy.js");
const searchPolicy = require("../search-policy.js");
const widgetLayoutPolicy = require("../widget-layout-policy.js");
const labelColorPolicy = require("../label-color-policy.js");
const glassPolicy = require("../glass-policy.js");
const themePolicy = require("../theme-policy.js");
const gradientPolicy = require("../gradient-policy.js");
const { sanitizeTileMonogram } = require("../fallback-icon-policy.js");
const { loadFunctions } = require("./app-source-helper.cjs");

const DEFAULT_SETTINGS = Object.freeze({
  showLabels: true,
  columns: 12,
  rows: 6,
  bgType: "default",
  bgVal: "",
  bgColorHint: "",
  bgTexture: "none",
  defaultBgTexture: "none",
  iconSize: 64,
  labelSize: 12,
  theme: themePolicy.DEFAULT_THEME,
  glassMode: glassPolicy.DEFAULT_GLASS_MODE,
  labelColorMode: "auto",
  labelCustomColor: "",
  labelCustomColorSet: false
});

// An HTTPS URL exactly `length` characters long.
function urlOfLength(length) {
  return `https://example.com/${"a".repeat(length - "https://example.com/".length)}`;
}

function createHarness() {
  let nextId = 0;
  return loadFunctions([
    "recoverStoredProfiles",
    "storedProfilesMatch",
    "storedProfileMatches",
    "sanitizeStoredProfile", "unnamedMarker",
    "sanitizeStoredTiles",
    "findStoredTilePosition",
    "trimRecoveredProfilesToStorageLimit",
    "sanitizeSettings",
    "isHexColor",
    "isStoredTileShape",
    "isProfileAssetRef",
    "normalizeUrl",
    "parseUrl",
    "titleFromUrl",
    "isHttpUrl",
    "rememberedIconUrl",
    "sanitizeTileLastImageUrl",
    "clampInteger",
    "clamp",
    "positionKey",
    "profilesStorageBytes",
    "utf8ByteLength"
  ], {
    sanitizeTileMonogram,
    crypto: {
      randomUUID: () => `recovered-${++nextId}`
    },
    Blob,
    URL,
    DEFAULT_SETTINGS,
    BACKGROUND_TYPES: new Set(["default", "solid", "url", "upload"]),
    BACKGROUND_TEXTURES: new Set(["none", "grid", "dots", "hstripes", "vstripes", "diagonal", "diamonds", "triangles", "rings", "starfield"]),
    DEFAULT_LABEL_COLOR_MODE: labelColorPolicy.DEFAULT_LABEL_COLOR_MODE,
    DEFAULT_LABEL_CUSTOM_COLOR: labelColorPolicy.DEFAULT_LABEL_CUSTOM_COLOR,
    sanitizeLabelColorMode: labelColorPolicy.sanitizeLabelColorMode,
    sanitizeLabelCustomColor: labelColorPolicy.sanitizeLabelCustomColor,
    DEFAULT_THEME: themePolicy.DEFAULT_THEME,
    sanitizeTheme: themePolicy.sanitizeTheme,
    sanitizeGlassMode: glassPolicy.sanitizeGlassMode,
    sanitizeGradientId: gradientPolicy.sanitizeGradientId,
    ICON_SIZE_MIN: 50,
    ICON_SIZE_MAX: 200,
    MAX_URL_LENGTH: urlPolicy.MAX_URL_LENGTH,
    MAX_SHORTCUT_TITLE_LENGTH: 48,
    MAX_STORED_ID_LENGTH: 128,
    MAX_PROFILES: 5,
    MAX_PROFILES_STORAGE_BYTES: 40_000_000,
    MAX_TOTAL_UPLOADED_ASSET_BYTES: 75_000_000,
    PROFILE_ASSET_REF_PREFIX: "lia-asset:v1:",
    normalizeShortcutUrl: urlPolicy.normalizeShortcutUrl,
    isSupportedShortcutUrl: (value) => urlPolicy.isSupportedShortcutUrl(value, urlPolicy.MAX_URL_LENGTH),
    isSafeImageDataUrl: () => false,
    isSafeTileImageDataUrl: () => false,
    isValidTileImage: (value) => value === ""
      || (typeof value === "string" && /^https?:\/\//.test(value)),
    dataUrlDecodedByteSize: () => -1,
    normalizeSearchLayout: searchPolicy.normalizeSearchLayout,
    searchCellKeys: searchPolicy.searchCellKeys,
    normalizeNotesLayout: widgetLayoutPolicy.normalizeNotesLayout,
    notesCellKeys: widgetLayoutPolicy.notesCellKeys,
    sanitizeNotesWidget: widgetLayoutPolicy.sanitizeNotesWidget,
    DEFAULT_SEARCH_WIDGET_WIDTH: searchPolicy.DEFAULT_SEARCH_WIDGET_WIDTH,
    DEFAULT_NOTES_WIDGET_WIDTH: widgetLayoutPolicy.DEFAULT_NOTES_WIDGET_WIDTH,
    DEFAULT_NOTES_WIDGET_HEIGHT: widgetLayoutPolicy.DEFAULT_NOTES_WIDGET_HEIGHT
  });
}

test("records without widget sizes keep 5×1 and 3×3 without a repair", () => {
  const { policy } = createHarness();
  const raw = {
    id: "profile", name: "Default", settings: { ...DEFAULT_SETTINGS }, tiles: [],
    searchWidget: { enabled: true, mode: "search", engine: "duckduckgo", chatbot: "chatgpt", x: 3, y: 2 },
    notesWidget: { enabled: true, text: "", colorMode: "default", customColor: "#f2e4b8", x: 0, y: 3 }
  };
  const result = policy.recoverStoredProfiles([raw], "profile");
  const profile = result.profiles[0];
  assert.equal(profile.searchWidget.width, 5);
  assert.deepEqual([profile.notesWidget.width, profile.notesWidget.height], [3, 3]);
  // Settings repair is unrelated; this checks only that missing sizes match.
  const stored = { ...raw, settings: profile.settings };
  assert.equal(policy.storedProfileMatches(stored, profile), true);

  const resized = policy.recoverStoredProfiles([{
    ...raw,
    searchWidget: { ...raw.searchWidget, x: 0, width: 40 },
    notesWidget: { ...raw.notesWidget, width: 1, height: 4 }
  }], "profile").profiles[0];
  assert.equal(resized.searchWidget.width, DEFAULT_SETTINGS.columns);
  assert.deepEqual([resized.notesWidget.width, resized.notesWidget.height], [2, 4]);
  assert.equal(policy.storedProfileMatches({ ...stored, searchWidget: { ...raw.searchWidget, width: 6 } }, profile), false);
});

test("records without a Notes text size keep the default without a repair", () => {
  const { policy } = createHarness();
  const raw = {
    id: "profile", name: "Default", settings: { ...DEFAULT_SETTINGS }, tiles: [],
    searchWidget: { enabled: true, mode: "search", engine: "duckduckgo", chatbot: "chatgpt", x: 3, y: 2, width: 5 },
    notesWidget: { enabled: true, text: "", colorMode: "default", customColor: "#f2e4b8", x: 0, y: 3, width: 3, height: 3 }
  };
  const profile = policy.recoverStoredProfiles([raw], "profile").profiles[0];
  assert.equal(profile.notesWidget.textSize, "default");
  const stored = { ...raw, settings: profile.settings };
  assert.equal(policy.storedProfileMatches(stored, profile), true);
  const large = policy.recoverStoredProfiles([{ ...raw, notesWidget: { ...raw.notesWidget, textSize: "large" } }], "profile").profiles[0];
  assert.equal(large.notesWidget.textSize, "large");
  assert.equal(policy.storedProfileMatches(stored, large), false);
  assert.equal(policy.storedProfileMatches({ ...stored, notesWidget: { ...raw.notesWidget, textSize: "huge" } }, profile), false);
});

test("recovery retains monogram choices, repairs unsafe colors, and detects color-only changes", () => {
  const { policy } = createHarness();
  const original = { id: "mono", title: "Garden", url: "https://garden.example/", image: "https://icons.example/a.png", x: 0, y: 0 };
  const result = policy.recoverStoredProfiles([{
    id: "profile", name: "Default", settings: { ...DEFAULT_SETTINGS },
    tiles: [
      { ...original, iconMode: "monogram", monogramColor: "#ABCDEF" },
      { ...original, id: "fallback", x: 1, monogramColor: "#123456" },
      { ...original, id: "unsafe", x: 2, iconMode: {}, monogramColor: "url(bad)" }
    ]
  }], "profile");
  const profile = result.profiles[0];
  assert.equal(profile.tiles[0].image, "");
  assert.equal(profile.tiles[0].iconMode, "monogram");
  assert.equal(profile.tiles[0].monogramColor, "#abcdef");
  assert.equal(profile.tiles[1].image, original.image);
  assert.equal(profile.tiles[1].monogramColor, "#123456");
  assert.equal(profile.tiles[2].iconMode, "");
  assert.equal(profile.tiles[2].monogramColor, "");
  assert.equal(policy.storedProfileMatches(profile, profile), true);
  assert.equal(policy.storedProfileMatches({ ...profile, tiles: profile.tiles.map((tile, index) => index ? tile : { ...tile, monogramColor: "#000000" }) }, profile), false);
});

test("recovery keeps a custom monogram character and fill, repairs bad ones, and detects changes", () => {
  const { policy } = createHarness();
  const original = { id: "char", title: "Bank", url: "https://bank.example/", image: "", iconMode: "monogram", x: 0, y: 0 };
  const stored = {
    id: "profile", name: "Default", settings: { ...DEFAULT_SETTINGS },
    tiles: [
      { ...original, monogramText: "🏦", monogramFill: false },
      { ...original, id: "legacy", x: 1 },
      { ...original, id: "unsafe", x: 2, monogramText: "bank", monogramFill: "off" }
    ]
  };
  const profile = policy.recoverStoredProfiles([stored], "profile").profiles[0];
  assert.equal(profile.tiles[0].monogramText, "🏦");
  assert.equal(profile.tiles[0].monogramFill, false);
  // Records saved before these fields existed stay as they are.
  assert.equal("monogramText" in profile.tiles[1], false);
  assert.equal("monogramFill" in profile.tiles[1], false);
  assert.equal(profile.tiles[2].monogramText, "ba");
  assert.equal(profile.tiles[2].monogramFill, true);
  assert.equal(policy.storedProfileMatches(profile, profile), true);
  // The repaired record differs from what is stored, so it is written back once.
  assert.equal(policy.storedProfileMatches(stored, profile), false);
  for (const change of [{ monogramText: "C" }, { monogramFill: true }]) {
    assert.equal(policy.storedProfileMatches({ ...profile, tiles: profile.tiles.map((tile, index) => index ? tile : { ...tile, ...change }) }, profile), false);
  }
});

test("recovery keeps a valid remembered icon URL and drops an unsafe one", () => {
  const { policy } = createHarness();
  const original = { id: "kept", title: "Garden", url: "https://garden.example/", image: "", x: 0, y: 0 };
  const remembered = "https://icons.example/garden.png";
  const result = policy.recoverStoredProfiles([{
    id: "profile", name: "Default", settings: { ...DEFAULT_SETTINGS },
    tiles: [
      { ...original, iconMode: "monogram", lastImageUrl: remembered },
      { ...original, id: "script", x: 1, lastImageUrl: "javascript:alert(1)" },
      { ...original, id: "long", x: 2, lastImageUrl: `https://icons.example/${"a".repeat(urlPolicy.MAX_URL_LENGTH)}` },
      { ...original, id: "object", x: 3, lastImageUrl: {} }
    ]
  }], "profile");
  const [kept, ...dropped] = result.profiles[0].tiles;
  assert.equal(kept.lastImageUrl, remembered);
  for (const tile of dropped) assert.equal(Object.hasOwn(tile, "lastImageUrl"), false);
  const profile = result.profiles[0];
  assert.equal(policy.storedProfileMatches(profile, profile), true);
  assert.equal(policy.storedProfileMatches({
    ...profile, tiles: profile.tiles.map((tile, index) => index ? tile : { ...tile, lastImageUrl: "https://icons.example/other.png" })
  }, profile), false);
});

test("discarded monogram images cannot consume the recovery budget for uploaded icons", () => {
  const context = createHarness();
  context.isSafeTileImageDataUrl = () => true;
  context.dataUrlDecodedByteSize = () => 4;
  const image = "data:image/png;base64,AQIDBA==";
  const tile = { id: "mono", title: "Garden", url: "https://garden.example/", image, x: 0, y: 0 };
  const budget = { remaining: 4 };
  const result = context.policy.sanitizeStoredTiles([
    { ...tile, iconMode: "monogram" }, { ...tile, id: "upload", x: 1 }
  ], DEFAULT_SETTINGS, budget);
  assert.equal(result[0].image, "");
  assert.equal(result[1].image, image);
  assert.equal(budget.remaining, 0);
});

test("stored profile recovery keeps valid data while repairing unsafe and conflicting records", () => {
  const harness = createHarness();
  const recovered = harness.policy.recoverStoredProfiles([
    {
      id: "profile-1",
      name: "  Personal profile with a deliberately overlong name  ",
      settings: {
        columns: 2,
        rows: 2,
        bgType: "url",
        bgVal: "javascript:alert(1)",
        bgColorHint: "#abcdef",
        iconSize: 999
      },
      tiles: [
        {
          id: "tile-1",
          title: "Example",
          url: "https://example.com/",
          image: "",
          x: 0,
          y: 0
        },
        {
          id: "tile-1",
          title: "",
          url: "https://second.example/",
          image: "",
          x: 0,
          y: 0
        },
        {
          id: "unsafe",
          title: "Unsafe",
          url: "javascript:alert(1)",
          image: "",
          x: 1,
          y: 0
        }
      ]
    },
    {
      id: "profile-1",
      name: "",
      settings: { columns: 1, rows: 1 },
      tiles: []
    }
  ], "missing-profile");

  assert.equal(recovered.repaired, true);
  assert.equal(recovered.profiles.length, 2);
  assert.equal(recovered.activeProfileId, "profile-1");

  const [first, second] = recovered.profiles;
  assert.equal(first.name.length, 32);
  assert.equal(first.settings.bgType, "url");
  assert.equal(first.settings.bgVal, "");
  assert.equal(first.settings.bgColorHint, "");
  assert.equal(first.settings.iconSize, 200);
  assert.equal(first.settings.theme, "auto");
  assert.equal(first.settings.labelColorMode, "auto");
  assert.equal(first.settings.labelCustomColor, "");
  assert.equal(first.settings.labelCustomColorSet, false);
  assert.equal(first.tiles.length, 2);
  assert.equal(first.tiles[0].url, "https://example.com/");
  assert.equal(first.tiles[1].id, "recovered-1");
  assert.deepEqual(
    JSON.parse(JSON.stringify(first.tiles.map(({ x, y }) => ({ x, y })))),
    [{ x: 0, y: 0 }, { x: 1, y: 0 }]
  );
  assert.equal(second.id, "recovered-2");
  assert.equal(second.name, "Profile 2");
});

test("profile recovery retains only bounded image startup colors", () => {
  const harness = createHarness();
  const valid = harness.policy.sanitizeSettings({
    bgType: "url",
    bgVal: "https://example.com/background.jpg",
    bgColorHint: "#A1B2C3"
  });
  const malformed = harness.policy.sanitizeSettings({
    bgType: "upload",
    bgVal: "lia-asset:v1:background:100",
    bgColorHint: "color(display-p3 1 0 0)"
  });

  assert.equal(valid.bgColorHint, "#a1b2c3");
  assert.equal(malformed.bgColorHint, "");
});

test("sanitizeSettings preserves a valid background URL draft and migrates legacy URL profiles", () => {
  const harness = createHarness();

  const preserved = harness.policy.sanitizeSettings({
    bgType: "solid",
    bgVal: "#101820",
    lastBgUrl: "https://example.com/wallpaper.jpg"
  });
  assert.equal(preserved.lastBgUrl, "https://example.com/wallpaper.jpg");

  const migrated = harness.policy.sanitizeSettings({
    bgType: "url",
    bgVal: "https://example.com/legacy.jpg"
  });
  assert.equal(migrated.lastBgUrl, "https://example.com/legacy.jpg");

  const clearedByEmpty = harness.policy.sanitizeSettings({
    bgType: "solid",
    bgVal: "#ffcc00",
    lastBgUrl: ""
  });
  assert.equal(clearedByEmpty.lastBgUrl, "");

  const rejected = harness.policy.sanitizeSettings({
    bgType: "solid",
    bgVal: "#ffcc00",
    lastBgUrl: "javascript:alert(1)"
  });
  assert.equal(rejected.lastBgUrl, "");

  const longest = urlOfLength(urlPolicy.MAX_URL_LENGTH);
  const overlong = urlOfLength(urlPolicy.MAX_URL_LENGTH + 1);
  assert.equal(harness.policy.sanitizeSettings({ bgType: "solid", bgVal: "#ffcc00", lastBgUrl: longest }).lastBgUrl === longest, true);
  assert.equal(harness.policy.sanitizeSettings({ bgType: "solid", bgVal: "#ffcc00", lastBgUrl: overlong }).lastBgUrl, "");
  assert.equal(harness.policy.sanitizeSettings({ bgType: "url", bgVal: longest }).bgVal === longest, true);
  assert.equal(harness.policy.sanitizeSettings({ bgType: "url", bgVal: overlong }).bgVal === overlong, false);
});

test("stored shortcut and remembered icon URLs are kept up to the URL limit", () => {
  const { policy } = createHarness();
  const longest = urlOfLength(urlPolicy.MAX_URL_LENGTH);
  const overlong = urlOfLength(urlPolicy.MAX_URL_LENGTH + 1);
  const tile = { title: "Long", iconMode: "image", y: 0 };
  const result = policy.recoverStoredProfiles([{
    id: "profile", name: "Default", settings: { ...DEFAULT_SETTINGS },
    tiles: [
      { ...tile, id: "url", x: 0, url: longest, image: "" },
      { ...tile, id: "long-url", x: 1, url: overlong, image: "" },
      { ...tile, id: "remembered", x: 2, url: "https://c.example/", image: "", lastImageUrl: longest },
      { ...tile, id: "long-remembered", x: 3, url: "https://d.example/", image: "", lastImageUrl: overlong }
    ]
  }], "profile");
  const tiles = Object.fromEntries(result.profiles[0].tiles.map((entry) => [entry.id, entry]));
  assert.equal(tiles.url.url === longest, true);
  assert.equal(tiles["long-url"], undefined);
  assert.equal(tiles.remembered.lastImageUrl === longest, true);
  assert.equal(Object.hasOwn(tiles["long-remembered"], "lastImageUrl"), false);
});

test("sanitizeSettings keeps a known Style and resets a malformed one", () => {
  const { policy } = createHarness();
  assert.equal(policy.sanitizeSettings({ glassMode: "glass" }).glassMode, "glass");
  for (const glassMode of ["frosted", 2, null]) {
    assert.equal(policy.sanitizeSettings({ glassMode }).glassMode, "opaque");
  }
});

test("sanitizeSettings backfills a missing retained solid color without overriding an explicit one", () => {
  const { policy } = createHarness();

  const legacySolid = policy.sanitizeSettings({
    bgType: "solid",
    bgVal: "#123456"
  });
  assert.equal(legacySolid.lastSolidColor, "#123456");

  const explicit = policy.sanitizeSettings({
    bgType: "solid",
    bgVal: "#123456",
    lastSolidColor: "#ABCDEF"
  });
  assert.equal(explicit.lastSolidColor, "#abcdef");

  const malformed = policy.sanitizeSettings({
    bgType: "solid",
    bgVal: "not-a-color",
    lastSolidColor: "also-invalid"
  });
  assert.equal(malformed.lastSolidColor, "");
});

test("HTTP URL validation parses complete URLs instead of trusting their prefix", () => {
  const { policy } = createHarness();

  assert.equal(policy.isHttpUrl("https://example.com/background.jpg#crop"), true);
  assert.equal(policy.isHttpUrl("HTTP://EXAMPLE.COM/background.jpg"), true);
  assert.equal(policy.isHttpUrl("http://localhost:8080/image.png"), true);
  assert.equal(policy.isHttpUrl("http://"), false);
  assert.equal(policy.isHttpUrl("https://"), false);
  assert.equal(policy.isHttpUrl("http://?"), false);
  assert.equal(policy.isHttpUrl("//example.com/image.png"), false);
  assert.equal(policy.isHttpUrl("javascript:alert(1)"), false);
  assert.equal(policy.isHttpUrl(null), false);
});

test("profile recovery clears malformed prefixed background URLs", () => {
  const { policy } = createHarness();

  for (const bgVal of ["http://", "https://", "http://?"]) {
    const settings = policy.sanitizeSettings({ bgType: "url", bgVal, lastBgUrl: bgVal });
    assert.equal(settings.bgVal, "");
    assert.equal(settings.lastBgUrl, "");
  }
});

test("profile recovery keeps valid label colors and repairs malformed values", () => {
  const harness = createHarness();
  const valid = harness.policy.sanitizeSettings({
    labelColorMode: "custom",
    labelCustomColor: "#A1B2C3",
    labelCustomColorSet: true
  });
  const malformed = harness.policy.sanitizeSettings({
    labelColorMode: "rainbow",
    labelCustomColor: "red"
  });

  assert.equal(valid.labelColorMode, "custom");
  assert.equal(valid.labelCustomColor, "#a1b2c3");
  assert.equal(valid.labelCustomColorSet, true);
  assert.equal(malformed.labelColorMode, "auto");
  assert.equal(malformed.labelCustomColor, "");
  assert.equal(malformed.labelCustomColorSet, false);
});

test("profiles from the initial label-color implementation treat its preset as unset", () => {
  const harness = createHarness();
  const settings = harness.policy.sanitizeSettings({
    labelColorMode: "custom",
    labelCustomColor: "#1b1f28"
  });

  assert.equal(settings.labelColorMode, "auto");
  assert.equal(settings.labelCustomColor, "");
  assert.equal(settings.labelCustomColorSet, false);
});

test("profile recovery remains bounded to five profiles", () => {
  const harness = createHarness();
  const rawProfiles = Array.from({ length: 8 }, (_, index) => ({
    id: `profile-${index}`,
    name: `Profile ${index}`,
    settings: { ...DEFAULT_SETTINGS },
    tiles: []
  }));

  const recovered = harness.policy.recoverStoredProfiles(rawProfiles, "profile-7");

  assert.equal(recovered.profiles.length, 5);
  assert.equal(recovered.activeProfileId, "profile-0");
  assert.equal(recovered.repaired, true);
});

test("profile recovery preserves safe custom providers and clears unsafe templates", () => {
  const harness = createHarness();
  const baseWidget = {
    enabled: true,
    mode: "search",
    engine: "duckduckgo",
    chatbot: "chatgpt",
    customSearchName: "",
    customSearchUrl: "",
    customChatbotName: "",
    customChatbotUrl: "",
    x: 3,
    y: 2
  };
  const recovered = harness.policy.recoverStoredProfiles([
    {
      id: "safe",
      name: "Safe",
      settings: { ...DEFAULT_SETTINGS },
      tiles: [],
      searchWidget: {
        ...baseWidget,
        engine: "custom",
        customSearchName: "Private Finder",
        customSearchUrl: "https://search.private-finder.example/?q=%s"
      }
    },
    {
      id: "unsafe",
      name: "Unsafe",
      settings: { ...DEFAULT_SETTINGS },
      tiles: [],
      searchWidget: {
        ...baseWidget,
        chatbot: "custom",
        customChatbotName: "Unsafe",
        customChatbotUrl: "javascript:alert(1)?q=%s"
      }
    }
  ], "safe");

  assert.equal(recovered.profiles[0].searchWidget.engine, "custom");
  assert.equal(
    recovered.profiles[0].searchWidget.customSearchUrl,
    "https://search.private-finder.example/?q=%s"
  );
  assert.equal(recovered.profiles[1].searchWidget.chatbot, "chatgpt");
  assert.equal(recovered.profiles[1].searchWidget.customChatbotName, "");
  assert.equal(recovered.profiles[1].searchWidget.customChatbotUrl, "");
});

test("profile recovery adds default-off Notes and separates it from Search", () => {
  const harness = createHarness();
  const searchWidget = {
    enabled: true,
    mode: "search",
    engine: "duckduckgo",
    chatbot: "chatgpt",
    customSearchName: "",
    customSearchUrl: "",
    customChatbotName: "",
    customChatbotUrl: "",
    x: 3,
    y: 2
  };
  const recovered = harness.policy.recoverStoredProfiles([
    {
      id: "legacy",
      name: "Legacy",
      settings: { ...DEFAULT_SETTINGS },
      tiles: [],
      searchWidget
    },
    {
      id: "overlap",
      name: "Overlap",
      settings: { ...DEFAULT_SETTINGS },
      tiles: [],
      searchWidget,
      notesWidget: {
        enabled: true,
        text: "  preserved\ntext  ",
        colorMode: "custom",
        customColor: "#204060",
        x: 3,
        y: 2
      }
    }
  ], "legacy");

  assert.deepEqual(
    JSON.parse(JSON.stringify(recovered.profiles[0].notesWidget)),
    widgetLayoutPolicy.createDefaultNotesWidget(DEFAULT_SETTINGS)
  );
  const repaired = recovered.profiles[1];
  assert.equal(repaired.notesWidget.enabled, true);
  assert.equal(repaired.notesWidget.text, "  preserved\ntext  ");
  assert.equal(repaired.notesWidget.customColor, "#204060");
  assert.equal(
    [...widgetLayoutPolicy.notesCellKeys(repaired.notesWidget)]
      .some((key) => searchPolicy.searchCellKeys(repaired.searchWidget).has(key)),
    false
  );
});

test("utf8ByteLength matches the Blob UTF-8 size used for metadata limits", () => {
  const { policy } = createHarness();
  const samples = [
    "",
    "abc",
    "café résumé",
    "日本語テキスト",
    "🌍🚀🌟",
    "a\u0000b",
    "mixed 日本 🚀 text",
    JSON.stringify({ name: "héllo", tiles: [] })
  ];
  for (const sample of samples) {
    assert.equal(
      policy.utf8ByteLength(sample),
      new Blob([sample]).size,
      `length mismatch for ${JSON.stringify(sample)}`
    );
  }
  assert.equal(
    policy.profilesStorageBytes([{ id: "p", name: "日本語" }]),
    new Blob([JSON.stringify([{ id: "p", name: "日本語" }])]).size
  );
});

test('remote background URLs are canonical before CSS presentation', () => {
  const { policy } = createHarness();
  const result = policy.sanitizeSettings({
    bgType: 'url', bgVal: 'https://EXAMPLE.test/a\nb c.png',
    lastBgUrl: 'https://EXAMPLE.test/d\te f.png'
  });
  assert.equal(result.bgVal, 'https://example.test/ab%20c.png');
  assert.equal(result.lastBgUrl, 'https://example.test/de%20f.png');
});

test("background patterns remain independent and legacy records retain their appearance", () => {
  const { policy } = createHarness();
  for (const bgType of ["default", "solid", "url", "upload"]) {
    const legacy = policy.sanitizeSettings({ bgType, bgTexture: "dots" });
    assert.equal(legacy.bgTexture, "dots");
    assert.equal(legacy.defaultBgTexture, "dots");
    const separate = policy.sanitizeSettings({ ...legacy, defaultBgTexture: "grid" });
    assert.equal(separate.bgTexture, "dots");
    assert.equal(separate.defaultBgTexture, "grid");
    assert.equal(policy.sanitizeSettings(separate).defaultBgTexture, "grid");
  }
  assert.equal(policy.sanitizeSettings({ bgTexture: "dots", defaultBgTexture: "none" }).defaultBgTexture, "none");
  assert.equal(policy.sanitizeSettings({ bgTexture: "dots", defaultBgTexture: "invalid" }).defaultBgTexture, "none");
  assert.equal(policy.sanitizeSettings({ bgTexture: "invalid" }).bgTexture, "none");
  assert.equal(policy.sanitizeSettings({}).defaultBgTexture, "none");
});


test("gradient presets persist on the original type and remember the last choice", () => {
  const { policy } = createHarness();
  // Records from before presets keep the original artwork.
  const legacy = policy.sanitizeSettings({ bgType: "default", bgVal: "" });
  assert.equal(legacy.bgVal, "");
  assert.equal(legacy.lastGradient, "");

  const preset = policy.sanitizeSettings({ bgType: "default", bgVal: "sorbet" });
  assert.equal(preset.bgVal, "sorbet");
  assert.equal(preset.lastGradient, "sorbet");
  assert.equal(policy.sanitizeSettings(preset).bgVal, "sorbet");

  for (const bgVal of ["unknown", "#123456", "https://example.com/bg.jpg", 7]) {
    assert.equal(policy.sanitizeSettings({ bgType: "default", bgVal }).bgVal, "");
  }

  const solid = policy.sanitizeSettings({ bgType: "solid", bgVal: "#123456", lastGradient: "ember" });
  assert.equal(solid.bgVal, "#123456");
  assert.equal(solid.lastGradient, "ember");
  assert.equal(policy.sanitizeSettings({ bgType: "solid", bgVal: "#123456" }).lastGradient, "");
  assert.equal(policy.sanitizeSettings({ bgType: "url", lastGradient: "bogus" }).lastGradient, "");
  // A preset ID is not a valid value for any other background type.
  assert.equal(policy.sanitizeSettings({ bgType: "solid", bgVal: "ocean" }).bgVal, "");
});


test("removed Plaid patterns sanitize to None for both background types", () => {
  const { policy } = createHarness();
  const legacy = policy.sanitizeSettings({ bgType: "solid", bgTexture: "plaid" });
  assert.equal(legacy.bgTexture, "none");
  assert.equal(legacy.defaultBgTexture, "none");
  const separate = policy.sanitizeSettings({ bgTexture: "grid", defaultBgTexture: "plaid" });
  assert.equal(separate.bgTexture, "grid");
  assert.equal(separate.defaultBgTexture, "none");
});
