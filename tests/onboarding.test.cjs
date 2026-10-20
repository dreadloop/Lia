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

test("quick setup persists its profile and global choices before committing live state", () => {
  const start = appSource.indexOf("async function applyOnboardingSetup");
  const end = appSource.indexOf("async function chooseOnboardingConnection", start);
  const source = appSource.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(source, /await persistProfileStorage\(\{/);
  assert.match(source, /\[HOT_PROFILE_RECORD_KEY\]: nextProfile/);
  assert.match(source, /\[PROFILES_ENABLED_KEY\]: profilesEnabled/);
  assert.ok(source.indexOf("await persistProfileStorage") < source.indexOf("state.activeProfile = nextProfile"));
});

test("onboarding polish keeps the flow reversible, concise, and consistent", () => {
  assert.match(htmlSource, /id="backOnboardingButton"[^>]*>Back<\/button>/);
  assert.match(htmlSource, /id="backConnectedOnboardingButton"[^>]*>Back<\/button>/);
  assert.match(htmlSource, /id="backReadyOnboardingButton"[^>]*>Back<\/button>/);
  assert.match(htmlSource, /Search the web or prompt a chatbot/);
  assert.match(htmlSource, /A local notepad for this profile/);
  assert.match(htmlSource, /Create multiple shortcut layouts with different settings</);
  assert.doesNotMatch(htmlSource, /onboarding-eyebrow|>Quick start<|>All set</);
  assert.match(htmlSource, /You can change these settings later\./);
  assert.match(htmlSource, /class="onboarding-heading onboarding-heading--welcome"/);
  assert.match(htmlSource, /class="onboarding-ready-heading"[\s\S]*onboardingReadyTitle[\s\S]*onboarding-mark--ready/);
  assert.match(stylesSource, /\.onboarding-heading--welcome[\s\S]*text-align: center/);
  assert.match(stylesSource, /\.onboarding-ready-heading[\s\S]*grid-template-columns: minmax\(0, 1fr\) auto/);
  assert.match(htmlSource, /Drag shortcuts to move them\. Drag widgets by their three-dot button\./);
  assert.match(htmlSource, /Change the background, grid, icons, and labels in Settings\./);
  assert.doesNotMatch(htmlSource, /Add my first shortcut|Your privacy/);
  assert.match(stylesSource, /--accent: #7f3bfe;/);
  assert.match(stylesSource, /--accent-fill: #7f3bfe;/);
  assert.equal(stylesSource.match(/--accent-fill:/g).length, 1, "both themes share one fill");
  assert.equal(stylesSource.match(/--accent: #9d82fe;/g).length, 2);
  assert.match(stylesSource, /\.text-button\.primary \{[^}]*background: var\(--accent-fill\);[^}]*color: #fff;/);
  assert.match(stylesSource, /\.switch input:checked \+ \.slider \{[^}]*var\(--accent-fill\)/);
  for (const thumb of ["-webkit-slider-thumb", "-moz-range-thumb"]) {
    assert.match(stylesSource, new RegExp(`\\.settings-range::${thumb} \\{[^}]*background: var\\(--accent-fill\\);`));
  }
  assert.match(stylesSource, /button:focus-visible[\s\S]*outline: 2px solid var\(--accent\)/);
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

test("setup previews remain draft-only until the atomic persistence succeeds", () => {
  const preview = appSource.slice(
    appSource.indexOf("function applyOnboardingPreviewPresentation"),
    appSource.indexOf("function restoreCommittedOnboardingPresentation")
  );
  assert.doesNotMatch(preview, /state\.(settings|tiles|searchWidget|notesWidget|profilesEnabled)\s*=/);
  assert.match(appSource, /function discardOnboardingDraft[\s\S]*restoreCommittedOnboardingPresentation\(\)/);
  assert.match(appSource, /catch \(error\) \{[\s\S]*restoreCommittedOnboardingPresentation\(\)[\s\S]*Lia could not save these choices/);
});

test("onboarding keeps initial focus off its buttons", () => {
  assert.doesNotMatch(htmlSource, /id="onboardingDialog"[^>]*tabindex/);
  const start = appSource.indexOf("function showOnboardingStep");
  const end = appSource.indexOf("function createOnboardingDraft", start);
  assert.ok(start >= 0 && end > start);
  const source = appSource.slice(start, end);
  assert.match(source, /const dialogWasOpen = onboardingDialog\.open/);
  assert.match(source, /if \(!dialogWasOpen\) onboardingDialog\.showModal\(\)/);
  assert.match(source, /if \(!dialogWasOpen\) \{[\s\S]*\.blur\(\)/);
  assert.doesNotMatch(source, /onboardingDialog\.focus/);
  assert.ok(
    source.includes('next.querySelector("button:not([disabled]), input:not([disabled])")?.focus({ preventScroll: true });')
  );
});

test("onboarding completion is persisted separately from connected-feature consent", () => {
  assert.match(
    appSource,
    /async function finishOnboarding[\s\S]*await storageSet\(ONBOARDING_STATUS_KEY, ONBOARDING_COMPLETED\)/
  );
  assert.match(
    appSource,
    /async function chooseOnboardingConnection[\s\S]*setConnectedFeaturesConsent\(consent/
  );
});
