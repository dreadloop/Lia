const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");
const appSource = fs.readFileSync(path.join(root, "app.js"), "utf8");
const htmlSource = fs.readFileSync(path.join(root, "newtab.html"), "utf8");
const stylesSource = fs.readFileSync(path.join(root, "styles.css"), "utf8");

test("onboarding offers setup, configuration restore, defaults, and explicit privacy choices", () => {
  assert.match(htmlSource, /id="startOnboardingButton"[^>]*>Set up Lia</);
  assert.match(htmlSource, /class="onboarding-logo" src="icon128\.png"/);
  assert.match(htmlSource, />Welcome to Lia</);
  assert.match(htmlSource, /id="importOnboardingButton"[^>]*>Import configuration</);
  assert.match(htmlSource, /id="useOnboardingDefaultsButton"[^>]*>Start with defaults</);
  assert.match(htmlSource, /id="localOnboardingButton"[^>]*>Keep Lia local</);
  assert.match(htmlSource, /id="connectedOnboardingButton"[^>]*>Enable online features</);
});

test("setup and the later dialog name the same services for online features", () => {
  const list = (start) => {
    const from = htmlSource.indexOf(start);
    assert.notEqual(from, -1, start);
    return [...htmlSource.slice(from, htmlSource.indexOf("</ul>", from)).matchAll(/<li>(.*?)<\/li>/g)].map(([, text]) => text);
  };
  const setup = list('id="onboardingConnectedStep"');
  assert.equal(setup.length, 3);
  assert.deepEqual(setup, list('id="connectedFeaturesDialog"'));
  assert.match(htmlSource, /If you keep Lia local, [^<]*Search works only with Browser default\./);
});

test("onboarding is installation-local and existing profile indexes suppress an upgrade interruption", () => {
  assert.match(appSource, /const ONBOARDING_STATUS_KEY = "liaOnboardingStatus:v1"/);
  assert.match(appSource, /const hasStoredProfileIndex = base\[PROFILES_INDEX_KEY\] !== undefined/);
  assert.match(
    appSource,
    /state\.shouldShowOnboarding = state\.onboardingStatus === ONBOARDING_IN_PROGRESS[\s\S]*!hasStoredProfileIndex/
  );
  const transferRegion = appSource.slice(
    appSource.indexOf("function createConfigExport"),
    appSource.indexOf("function safeFileName")
  );
  assert.doesNotMatch(transferRegion, /ONBOARDING_STATUS_KEY|onboardingStatus/);
});

test("accent fills share one color in both themes and carry white text", () => {
  assert.match(stylesSource, /--accent: #7f3bfe;/);
  assert.match(stylesSource, /--accent-fill: #7f3bfe;/);
  assert.equal(stylesSource.match(/--accent-fill:/g).length, 1, "both themes share one fill");
  assert.equal(stylesSource.match(/--accent: #9d82fe;/g).length, 2);
  assert.match(stylesSource, /\.text-button\.primary \{[^}]*background: var\(--accent-fill\);[^}]*color: #fff;/);
  assert.match(stylesSource, /\.switch input:checked \+ \.slider \{[^}]*var\(--accent-fill\)/);
  for (const thumb of ["-webkit-slider-thumb", "-moz-range-thumb"]) {
    assert.match(stylesSource, new RegExp(`\\.settings-range::${thumb} \\{[^}]*background: var\\(--accent-fill\\);`));
  }
});

test("a fresh default profile has no shortcuts", async () => {
  const vm = require("node:vm");
  const start = appSource.indexOf("async function ensureDefaultProfile()");
  const end = appSource.indexOf("function updateProfilesVisibility", start);
  let saved;
  let writes = 0;
  const state = { profiles: [] };
  const context = vm.createContext({
    state, crypto: { randomUUID: () => "default-profile" },
    createDefaultSettings: () => ({ columns: 11, rows: 7 }),
    createDefaultSearchWidget: () => ({ enabled: true }),
    createDefaultNotesWidget: () => ({ enabled: false, text: "" }),
    saveAllProfileRecords: async records => { writes += 1; saved = records; },
    normalizeTilePositions: tiles => tiles,
    renderProfilesMenu() {}
  });
  await vm.runInContext(appSource.slice(start, end) + "ensureDefaultProfile()", context);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].tiles.length, 0);
  assert.equal(state.tiles.length, 0);
  const existingTiles = [{ id: "existing-shortcut" }];
  state.profiles = [{ id: "existing" }];
  state.tiles = existingTiles;
  await vm.runInContext("ensureDefaultProfile()", context);
  assert.equal(writes, 1);
  assert.equal(state.tiles, existingTiles);
});
