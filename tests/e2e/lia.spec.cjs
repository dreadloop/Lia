const { test, expect, seedShortcutFixtures } = require("./fixtures.cjs");

// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

test("fresh-install onboarding supports quick setup, privacy choice, and a clean return", async ({ context, extensionId }) => {
  const page = context.pages()[0] || await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/newtab.html`);
  await page.locator("#controlBar:not(.is-loading)").waitFor();

  const onboarding = page.locator("#onboardingDialog");
  await expect(onboarding).toBeVisible();
  await expect(page.getByRole("heading", { name: "Welcome to Lia" })).toBeVisible();
  await page.locator("#startOnboardingButton").click();
  await expect(page.getByRole("heading", { name: "Customize Lia" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Search engine", exact: true })).toBeVisible();
  const engine = page.locator("#onboardingSearchEngineSelect");
  await expect(engine).toHaveValue("duckduckgo");
  await expect(engine.locator("option")).toHaveText([
    "DuckDuckGo", "Google", "Brave Search", "Bing", "Startpage", "Kagi", "Yandex"
  ]);
  await page.locator("#onboardingSearchToggle").focus();
  await page.keyboard.press("Tab");
  await expect(engine).toBeFocused();
  await engine.selectOption("google");
  await page.locator(".onboarding-segmented label").filter({ hasText: "Dark" }).click();
  await page.locator(".onboarding-segmented label").filter({ hasText: "Glass" }).click();
  await page.locator(".onboarding-option").filter({ hasText: "Search the web" }).click();
  await expect(engine).toBeHidden();
  await page.locator(".onboarding-option").filter({ hasText: "Search the web" }).click();
  await expect(engine).toBeVisible();
  await expect(engine).toHaveValue("google");
  await page.locator(".onboarding-option").filter({ hasText: "Search the web" }).click();
  await page.locator(".onboarding-option").filter({ hasText: "Notes" }).click();
  await page.locator(".onboarding-option").filter({ hasText: "Profiles" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("data-glass", "glass");
  await expect(page.locator("#searchWidget")).toBeHidden();
  await expect(page.locator("#notesWidget")).toBeVisible();
  await expect(page.locator("#profilesContainer")).toBeVisible();
  const uncommitted = await readActiveProfile(page);
  expect(uncommitted.settings.theme).toBe("auto");
  expect(uncommitted.settings.glassMode).toBe("opaque");
  expect(uncommitted.searchWidget.enabled).toBe(true);
  expect(uncommitted.searchWidget.engine).toBe("duckduckgo");
  expect(uncommitted.notesWidget.enabled).toBe(false);
  await page.locator("#backOnboardingButton").click();
  await expect(page.getByRole("heading", { name: "Welcome to Lia" })).toBeVisible();
  await page.locator("#startOnboardingButton").click();
  await expect(page.locator('input[name="onboardingTheme"][value="dark"]')).toBeChecked();
  await expect(page.locator('input[name="onboardingGlass"][value="glass"]')).toBeChecked();
  await expect(page.locator("#onboardingSearchToggle")).not.toBeChecked();
  await expect(engine).toBeHidden();
  await expect(engine).toHaveValue("google");
  await expect(page.locator("#onboardingNotesToggle")).toBeChecked();
  await expect(page.locator("#onboardingProfilesToggle")).toBeChecked();
  await page.locator("#onboardingSetupStep").getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Online features" })).toBeVisible();
  const savedSetup = await page.evaluate(async () => {
    const active = await chrome.storage.local.get("liaActiveProfileId:v1");
    const profileId = active["liaActiveProfileId:v1"];
    const profile = await chrome.storage.local.get(`liaProfile:v2:${profileId}`);
    const globals = await chrome.storage.local.get("liaProfilesEnabled:v1");
    return {
      profile: profile[`liaProfile:v2:${profileId}`],
      profilesEnabled: globals["liaProfilesEnabled:v1"]
    };
  });
  expect(savedSetup.profile.settings.theme).toBe("dark");
  expect(savedSetup.profile.settings.glassMode).toBe("glass");
  expect(savedSetup.profile.searchWidget.enabled).toBe(false);
  expect(savedSetup.profile.searchWidget.engine).toBe("google");
  expect(savedSetup.profile.notesWidget.enabled).toBe(true);
  expect(savedSetup.profilesEnabled).toBe(true);

  await page.locator("#backConnectedOnboardingButton").click();
  await expect(page.getByRole("heading", { name: "Customize Lia" })).toBeVisible();
  await expect(engine).toHaveValue("google");
  await page.locator("#onboardingSetupStep").getByRole("button", { name: "Continue" }).click();
  await page.locator("#localOnboardingButton").click();
  await expect(page.getByRole("heading", { name: "Lia is ready" })).toBeVisible();
  await expect(page.locator("#onboardingReadyMessage")).toBeVisible();
  await expect(page.locator("#onboardingReadyMessage")).toHaveText("Search, chat, and remote image downloads are off. You can enable online features in Settings.");
  await page.locator("#backReadyOnboardingButton").click();
  await expect(page.getByRole("heading", { name: "Online features" })).toBeVisible();
  await page.locator("#localOnboardingButton").click();
  await page.locator("#finishOnboardingButton").click();
  await expect(onboarding).toBeHidden();
  await expect.poll(() => page.evaluate(async () => {
    const values = await chrome.storage.local.get([
      "liaOnboardingStatus:v1",
      "liaConnectedFeaturesConsent:v1"
    ]);
    return [values["liaOnboardingStatus:v1"], values["liaConnectedFeaturesConsent:v1"]];
  })).toEqual(["completed", "declined"]);

  await page.reload();
  await page.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(onboarding).toBeHidden();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("data-glass", "glass");
  await expect(page.locator("#connectedFeaturesDialog")).toBeHidden();
  expect((await readActiveProfile(page)).searchWidget.engine).toBe("google");
});

test("saved shortcut icons wait for online-feature acceptance", async ({ context, extensionId }) => {
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64"
  );
  const requestedDomains = [];
  await context.route(/^https:\/\/www\.google\.com\/s2\/favicons\?/, async (route) => {
    requestedDomains.push(new URL(route.request().url()).searchParams.get("domain"));
    await route.fulfill({ status: 200, contentType: "image/png", body: png });
  });

  const page = context.pages()[0] || await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/newtab.html`);
  await page.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(page.locator("#onboardingDialog")).toBeVisible();
  await seedShortcutFixtures(page);
  // An absence assertion needs time to observe deferred icon work after the
  // startup sentinel. A zero-valued poll would pass before that work could run.
  await page.waitForTimeout(500);
  expect(requestedDomains).toHaveLength(0);

  await page.locator("#useOnboardingDefaultsButton").click();
  await expect(page.getByRole("heading", { name: "Online features" })).toBeVisible();
  await page.waitForTimeout(500);
  expect(requestedDomains).toHaveLength(0);
  await page.locator("#connectedOnboardingButton").click();
  await expect(page.getByRole("heading", { name: "Lia is ready" })).toBeVisible();
  await expect(page.locator("#onboardingReadyMessage")).toBeHidden();
  await expect.poll(() => [...new Set(requestedDomains)].sort()).toEqual([
    "github.com", "www.google.com", "www.reddit.com",
    "www.wikipedia.org", "www.youtube.com"
  ]);
});

test("a service-worker pending add is routed, persisted, and acknowledged", async ({ liaPage }) => {
  const profileId = await liaPage.evaluate(async () => (
    await chrome.storage.local.get("liaActiveProfileId:v1")
  )["liaActiveProfileId:v1"]);
  await liaPage.evaluate(async ({ profileId }) => {
    await chrome.storage.local.set({
      "liaPendingAddRequests:v1": [{
        id: "e2e-context-request",
        title: "Context menu page",
        url: "https://context-menu.test/page",
        profileId
      }]
    });
  }, { profileId });

  await expect(liaPage.getByText("Context menu page", { exact: true })).toBeVisible();
  await expect.poll(() => liaPage.evaluate(async () => (
    await chrome.storage.local.get("liaPendingAddRequests:v1")
  )["liaPendingAddRequests:v1"])).toEqual([]);
  const profile = await readActiveProfile(liaPage);
  expect(profile.tiles.some((tile) => tile.pendingAddRequestId === "e2e-context-request")).toBe(true);
});

test('pending context-menu additions drain immediately after an overlapping configuration import', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const previousId = state.activeProfileId;
    const incoming = structuredClone(state.activeProfile);
    incoming.id = crypto.randomUUID();
    incoming.tiles = [];
    const config = {
      profiles: [incoming], activeProfileId: incoming.id, profilesEnabled: false,
      controlBarPosition: state.controlBarPosition, autoHideControlBar: false,
      profileKeyboardShortcutsEnabled: true
    };
    const original = externalizeProfilesAssets;
    let release, entered;
    const gate = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    externalizeProfilesAssets = async (...args) => { entered(); await gate; return original(...args); };
    try {
      const importing = applyImportedConfig(config);
      await started;
      await storageSet(PENDING_ADD_REQUESTS_KEY, [{
        id: 'import-overlap-request', profileId: previousId,
        title: 'Queued during import', url: 'https://import-overlap.test/'
      }]);
      const draining = processPendingAddRequests();
      release();
      await Promise.all([importing, draining]);
      const stored = await storageGet(profileRecordKey(incoming.id));
      return {
        pending: await storageGet(PENDING_ADD_REQUESTS_KEY),
        ids: stored.tiles.map(tile => tile.pendingAddRequestId),
        activeId: state.activeProfileId, importedId: incoming.id
      };
    } finally { externalizeProfilesAssets = original; }
  });
  expect(result.pending).toEqual([]);
  expect(result.ids).toEqual(['import-overlap-request']);
  expect(result.activeId).toBe(result.importedId);
  await expect(liaPage.getByText('Queued during import', { exact: true })).toBeVisible();
});

test('a context-menu conflict retries with fresh storage and acknowledges once', async ({ liaPage, context }) => {
  const second = await context.newPage();
  await second.goto(liaPage.url());
  await second.locator('#controlBar:not(.is-loading)').waitFor();
  await second.evaluate(() => { storageChangeProcessing = new Promise(resolve => { globalThis.releaseChanges = resolve; }); });
  await liaPage.evaluate(async () => {
    const originalRead = storageGetItems;
    let paused = false;
    storageGetItems = async keys => {
      const stored = await originalRead(keys);
      if (!paused && keys.length === 2 && keys.includes(PROFILES_INDEX_KEY) && keys.includes(ACTIVE_PROFILE_KEY)) {
        paused = true;
        globalThis.readPaused = true;
        await new Promise(resolve => { globalThis.releaseRead = resolve; });
      }
      return stored;
    };
    await storageSet(PENDING_ADD_REQUESTS_KEY, [{ id: 'conflict-retry', profileId: state.activeProfileId,
      url: 'https://queued.example.invalid', title: 'Queued addition' }]);
    globalThis.drainOutcome = processPendingAddRequests().then(() => 'saved', error => error.name);
  });
  await liaPage.waitForFunction(() => globalThis.readPaused);
  await second.evaluate(() => saveTiles(state.tiles.map((tile, index) => index ? tile : { ...tile, title: 'External longer title' })));
  const result = await liaPage.evaluate(async () => {
    releaseRead();
    const outcome = await drainOutcome;
    const stored = await storageGet(profileRecordKey(state.activeProfileId));
    const pending = await storageGet(PENDING_ADD_REQUESTS_KEY);
    return { outcome, title: stored.tiles[0].title,
      additions: stored.tiles.filter(tile => tile.pendingAddRequestId === 'conflict-retry').length, pending: pending.length };
  });
  await second.evaluate(() => releaseChanges());
  expect(result).toEqual({ outcome: 'saved', title: 'External longer title', additions: 1, pending: 0 });
});

test("a queued batch including Unicode titles survives reload without overlaps", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    await storageSet(PENDING_ADD_REQUESTS_KEY, [0, 1, 2].map(index => ({
      id: `batch-${index}`, profileId: state.activeProfileId,
      url: `https://batch.test/${index}`, title: '😀'.repeat(30)
    })));
    await processPendingAddRequests();
  });
  await liaPage.reload();
  await expect(liaPage.locator('.tile')).toHaveCount(8);
  const profile = await readActiveProfile(liaPage);
  expect(profile.tiles.filter(tile => tile.pendingAddRequestId?.startsWith('batch-'))).toHaveLength(3);
  expect(new Set(profile.tiles.map(tile => `${tile.x}:${tile.y}`)).size).toBe(8);
});

test("an eligible cached-icon view builds and atomically reuses a disposable atlas", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    const values = await chrome.storage.local.get([
      "liaActiveProfileId:v1",
      "liaHotProfileRecord:v1",
      "liaProfilesIndex:v3"
    ]);
    const profileId = values["liaActiveProfileId:v1"];
    const profile = values["liaHotProfileRecord:v1"];
    profile.searchWidget.enabled = false;
    profile.notesWidget.enabled = false;
    profile.tiles = Array.from({ length: 16 }, (_, index) => ({
      id: `atlas-tile-${index}`,
      title: `Atlas ${index}`,
      url: `https://example.invalid/${index}`,
      image: `https://lia-e2e.invalid/atlas-${index}.png`,
      x: index % 8,
      y: Math.floor(index / 8)
    }));
    const cache = await caches.open("lia-icons-v2");
    const metadata = {};
    for (let index = 0; index < profile.tiles.length; index += 1) {
      const canvas = document.createElement("canvas");
      canvas.width = 128;
      canvas.height = 128;
      const context = canvas.getContext("2d");
      context.fillStyle = `hsl(${index * 31} 70% 45%)`;
      context.fillRect(0, 0, 128, 128);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      const imageUrl = profile.tiles[index].image;
      await cache.put(imageUrl, new Response(blob, { headers: {
        "content-type": "image/png",
        "x-lia-byte-size": String(blob.size)
      }}));
      metadata[imageUrl] = {
        cachedAt: Date.now() + index,
        byteSize: blob.size,
        contentType: "image/png",
        static: true
      };
    }
    const metadataBytes = new TextEncoder().encode(JSON.stringify(profile)).length;
    const index = values["liaProfilesIndex:v3"].map((entry) => (
      entry.id === profileId ? { ...entry, metadataBytes } : entry
    ));
    await chrome.storage.local.set({
      [`liaProfile:v2:${profileId}`]: profile,
      "liaHotProfileRecord:v1": profile,
      "liaProfilesIndex:v3": index,
      "liaIconCacheMetadata:v2": metadata
    });
  });

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect.poll(() => liaPage.evaluate(async () => (
    (await (await caches.open("lia-icons-v2")).keys())
      .filter((request) => request.url.startsWith("https://lia-icon-atlases.invalid/"))
      .length
  )), { timeout: 10_000 }).toBe(1);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  const atlasState = await liaPage.evaluate(() => {
    const icons = [...document.querySelectorAll(".tile .icon-art")];
    return {
      active: Boolean(state.activeIconAtlas?.objectUrl),
      fingerprints: [...new Set(icons.map((icon) => icon.dataset.iconAtlasFingerprint))],
      images: [...new Set(icons.map((icon) => icon.style.backgroundImage))],
      positions: [...new Set(icons.map((icon) => icon.style.backgroundPosition))]
    };
  });
  expect(atlasState.active).toBe(true);
  expect(atlasState.fingerprints).toHaveLength(1);
  expect(atlasState.fingerprints[0]).toMatch(/^[a-f\d]{64}$/);
  expect(atlasState.images).toHaveLength(1);
  expect(atlasState.positions).toHaveLength(16);

  await liaPage.evaluate(async () => {
    const cache = await caches.open("lia-icons-v2");
    const atlasRequest = (await cache.keys()).find((request) => (
      request.url.startsWith("https://lia-icon-atlases.invalid/")
    ));
    await cache.put(atlasRequest, new Response("not an atlas", {
      headers: { "content-type": "text/plain" }
    }));
  });
  await liaPage.addInitScript(() => {
    globalThis.requestIdleCallback = () => 1;
  });
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  const fallbackState = await liaPage.evaluate(async () => ({
    active: Boolean(state.activeIconAtlas?.objectUrl),
    sourceIcons: [...document.querySelectorAll(".tile .icon-art")]
      .filter((icon) => icon.style.backgroundImage.startsWith('url("blob:')).length,
    atlasEntries: (await (await caches.open("lia-icons-v2")).keys())
      .filter((request) => request.url.startsWith("https://lia-icon-atlases.invalid/")).length
  }));
  expect(fallbackState).toEqual({ active: false, sourceIcons: 16, atlasEntries: 0 });
});

test("first-run consent supports local-only use and later affirmative enablement", async ({ liaPage }) => {
  await liaPage.evaluate(() => chrome.storage.local.remove("liaConnectedFeaturesConsent:v1"));
  await liaPage.reload();
  const consentDialog = liaPage.locator("#connectedFeaturesDialog");
  await expect(consentDialog).toBeVisible();
  await liaPage.locator("#declineConnectedFeaturesButton").click();
  await expect(consentDialog).toBeHidden();
  await expect.poll(() => liaPage.evaluate(() => new Promise((resolve) => {
    chrome.storage.local.get("liaConnectedFeaturesConsent:v1", (items) => {
      resolve(items["liaConnectedFeaturesConsent:v1"]);
    });
  }))).toBe("declined");

  await liaPage.locator("#settingsButton").click();
  const toggle = liaPage.locator("#connectedFeaturesToggle");
  await liaPage.locator("#settingsMenu").evaluate((menu) => { menu.scrollTop = menu.scrollHeight; });
  await expect(toggle).not.toBeChecked();
  await toggle.locator("..").click();
  await expect(consentDialog).toBeVisible();
  await expect(toggle).not.toBeChecked();
  await liaPage.locator("#acceptConnectedFeaturesButton").click();
  await expect(consentDialog).toBeHidden();
  await expect(toggle).toBeChecked();
});

async function revealControls(page) {
  const controlBar = page.locator("#controlBar");
  // Closing a dialog clears is-revealed even when the bar stays visible.
  if (!await controlBar.evaluate((bar) => bar.classList.contains("is-auto-hiding"))) {
    await expect(controlBar).toBeVisible();
    return;
  }
  const viewport = page.viewportSize() || { width: 1280, height: 720 };
  const position = await page.locator("#controlBar").getAttribute("data-position") || "right";
  const points = {
    top: [Math.round(viewport.width / 2), 1],
    right: [viewport.width - 1, Math.round(viewport.height / 2)],
    bottom: [Math.round(viewport.width / 2), viewport.height - 1],
    left: [1, Math.round(viewport.height / 2)]
  };
  await page.mouse.move(...points[position]);
  await expect(controlBar).toHaveClass(/is-revealed/);
}

async function addShortcut(page, url, title) {
  await revealControls(page);
  await page.locator("#addTileButton").click();
  await page.locator("#urlPromptInput").fill(url);
  await page.getByRole("button", { name: /Next/ }).click();
  await expect(page.locator("#tileDialog")).toHaveAttribute("open", "");
  await expect(page.locator("#dialogTitle")).toHaveText("Add shortcut");
  await expect(page.locator("#saveTileButton")).toHaveText("Add");
  await page.locator("#tileTitle").fill(title);
  await page.locator("#saveTileButton").click();
  await expect(page.locator("#tileDialog")).not.toHaveAttribute("open", "");
}

async function openShortcutEditor(page, url) {
  await revealControls(page);
  await page.locator("#addTileButton").click();
  await page.locator("#urlPromptInput").fill(url);
  await page.getByRole("button", { name: /Next/ }).click();
  await expect(page.locator("#tileDialog")).toHaveAttribute("open", "");
}

async function readActiveProfile(page) {
  return page.evaluate(async () => {
    const active = await chrome.storage.local.get("liaActiveProfileId:v1");
    const profileId = active["liaActiveProfileId:v1"];
    const recordKey = `liaProfile:v2:${profileId}`;
    const record = await chrome.storage.local.get(recordKey);
    return record[recordKey];
  });
}

async function expectKeyboardLandmarksInOrder(page) {
  await expect.poll(() => page.locator("#grid").evaluate((grid) => {
    const children = [...grid.children];
    const searchIndex = children.indexOf(document.querySelector("#searchWidget"));
    const notesIndex = children.indexOf(document.querySelector("#notesWidget"));
    const controlIndex = children.indexOf(document.querySelector("#controlBar"));
    const shortcutIndex = children.indexOf(document.querySelector("#shortcutList"));
    return searchIndex >= 0
      && searchIndex < notesIndex
      && notesIndex < controlIndex
      && controlIndex < shortcutIndex;
  })).toBe(true);
}

test.describe("fresh installation", () => {
  test.use({ seedShortcuts: false });
  test("a fresh install renders the complete default profile", async ({ liaPage }) => {
    await expect(liaPage.locator(".tile")).toHaveCount(0);
    await expect(liaPage.locator("#searchWidget")).toBeVisible();
    await expect(liaPage.locator("#searchInput")).toHaveAttribute(
      "placeholder",
      "Search with DuckDuckGo"
    );
    await expect(liaPage.locator("#searchModeButton")).toHaveAttribute("aria-pressed", "true");
    await expect(liaPage.locator("#chatModeButton")).toHaveAttribute("aria-pressed", "false");
    await expect(liaPage.locator("#showSearchWidgetToggle")).toBeChecked();
    await expect(liaPage.locator("#showNotesWidgetToggle")).not.toBeChecked();
    await expect(liaPage.locator("#notesWidget")).toBeHidden();
    await expect(liaPage.locator("#profilesContainer")).toBeHidden();
    await expect(liaPage.locator("#autoHideControlBarToggle")).not.toBeChecked();
    await expect(liaPage.locator("#profileKeyboardShortcutsToggle")).toBeChecked();
    await expect(liaPage.locator("#controlBar")).not.toHaveClass(/is-auto-hiding/);
    await expect(liaPage.locator("#controlBar")).toHaveAttribute("data-position", "right");
    await expect(liaPage.locator("html")).toHaveAttribute("data-glass", "opaque");
    await liaPage.locator("#settingsButton").click();
    await expect(liaPage.getByRole("heading", { name: "Profile settings" })).toBeVisible();
    await expect(liaPage.getByRole("heading", { name: "System settings" })).toBeVisible();
    await expect(liaPage.getByRole("heading", { name: "Appearance" })).toBeVisible();
    await expect(liaPage.getByRole("heading", { name: "Layout" })).toBeVisible();
    await expect(liaPage.locator("#labelColorModeSelect")).toHaveValue("auto");
    await expect(liaPage.locator("#labelCustomColorOptions")).toBeHidden();
    await expect(liaPage.locator("#settingsMenu").getByText("Customize Lia", { exact: true })).toHaveCount(0);
    await expect(liaPage.locator(".theme-options")).toBeVisible();
    await expect(liaPage.locator(".glass-mode-options")).toBeVisible();
    await expect(liaPage.locator(".control-bar-position-options")).toBeVisible();
    const inlineGeometry = await liaPage.evaluate(() => [
      ".theme",
      ".glass-mode",
      ".control-bar-position"
    ].map((selector) => {
      const group = document.querySelector(selector);
      const label = group.querySelector(".settings-segmented-label").getBoundingClientRect();
      const options = group.querySelector(".settings-segmented > div").getBoundingClientRect();
      return {
        label: { left: label.left, right: label.right, top: label.top, bottom: label.bottom },
        options: { left: options.left, right: options.right, top: options.top, bottom: options.bottom }
      };
    }));
    for (const { label, options } of inlineGeometry) {
      expect(label.right).toBeLessThanOrEqual(options.left);
      expect(Math.abs(label.top - options.top)).toBeLessThan(34);
    }
    await expect(liaPage.getByRole("radio", { name: "Right" })).toBeChecked();
    await expect(liaPage.getByRole("radio", { name: "Opaque", exact: true })).toBeChecked();
    await expect(liaPage.getByRole("radio", { name: "Auto", exact: true })).toBeChecked();
    await expect(liaPage.locator("html")).toHaveAttribute("data-theme", "auto");
  });

});

test("Notes enables from Widgets, autosaves locally, and retains reversible colors", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "light" });
  await liaPage.locator("#widgetsButton").click();
  await expect(liaPage.getByRole("heading", { name: "Widgets" })).toBeVisible();
  await liaPage.locator(".settings-row").filter({ hasText: "Notes" }).locator("label.switch").click();
  await expect(liaPage.locator("#notesWidget")).toBeVisible();
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(238, 241, 244)");

  await liaPage.locator("#notesInput").fill("First line\nSecond line");
  await expect.poll(async () => (await readActiveProfile(liaPage)).notesWidget.text).toBe("First line\nSecond line");
  await liaPage.keyboard.press("/");
  await expect(liaPage.locator("#notesInput")).toHaveValue("First line\nSecond line/");

  await liaPage.locator("#notesConfigButton").click();
  await expect(liaPage.locator("#notesCustomColorField")).toBeHidden();
  await liaPage.getByRole("radio", { name: "Custom", exact: true }).check();
  await expect(liaPage.locator("#notesCustomColorField")).toBeVisible();
  await liaPage.locator("#notesCustomColorInput").evaluate((input) => {
    input.value = "#204060";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(32, 64, 96)");
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("color", "rgb(242, 242, 242)");

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#notesInput")).toHaveValue("First line\nSecond line/");
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(32, 64, 96)");

  await liaPage.locator("#notesConfigButton").click();
  await liaPage.getByRole("radio", { name: "Auto", exact: true }).check();
  await expect(liaPage.locator("#notesCustomColorField")).toBeHidden();
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(238, 241, 244)");
  await expect.poll(async () => (await readActiveProfile(liaPage)).notesWidget).toMatchObject({
    colorMode: "default",
    customColor: "#204060"
  });
  await liaPage.emulateMedia({ colorScheme: "dark" });
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(32, 32, 32)");
  await liaPage.emulateMedia({ colorScheme: "light" });
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(238, 241, 244)");
});

test("shortcut title autofill reads the bounded user-requested page", async ({ liaPage }) => {
  const url = "https://title-autofill.test/page";
  await liaPage.route(url, (route) => route.fulfill({
    status: 200,
    contentType: "text/html; charset=utf-8",
    body: "<!doctype html><title>Fetched page title</title>"
  }));

  await openShortcutEditor(liaPage, url);
  await expect(liaPage.locator("#tileTitle")).toHaveValue("Fetched page title");
  await expect(liaPage.locator("#titleAutofillStatus")).toBeHidden();
  expect(await liaPage.evaluate(() => chrome.runtime.getManifest().permissions)).toEqual([
    "storage",
    "contextMenus",
    "unlimitedStorage"
  ]);
});

test("shortcut title autofill reads a title behind large inline scripts", async ({ liaPage }) => {
  const url = "https://late-title-autofill.test/page";
  const scripts = `<script>${"x".repeat(1_000_000)}</script>`;
  await liaPage.route(url, (route) => route.fulfill({
    status: 200,
    contentType: "text/html; charset=utf-8",
    body: `<!doctype html><head>${scripts}<title>Late page title</title></head>`
  }));

  await openShortcutEditor(liaPage, url);
  await expect(liaPage.locator("#tileTitle")).toHaveValue("Late page title");
});

test("shortcut title autofill stops reading at the response limit", async ({ liaPage }) => {
  const url = "https://oversized-title-autofill.test/page";
  const scripts = `<script>${"x".repeat(2_100_000)}</script>`;
  let served = false;
  await liaPage.route(url, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: `<!doctype html><head>${scripts}<title>Unreachable title</title></head>`
    });
    served = true;
  });

  await openShortcutEditor(liaPage, url);
  await expect.poll(() => served).toBe(true);
  await expect(liaPage.locator("#titleAutofillStatus")).toBeHidden();
  await expect(liaPage.locator("#tileTitle")).not.toHaveValue("Unreachable title");
});

test("shortcut title autofill never overwrites a user edit", async ({ liaPage }) => {
  const url = "https://slow-title-autofill.test/page";
  let releaseFetch;
  const fetchReleased = new Promise(resolve => { releaseFetch = resolve; });
  let releaseResponse;
  const responseReleased = new Promise((resolve) => { releaseResponse = resolve; });
  await liaPage.route(url, async (route) => {
    await fetchReleased;
    await route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><title>Late fetched title</title>"
    }).catch(() => {});
    releaseResponse();
  });

  try {
    await openShortcutEditor(liaPage, url);
    await liaPage.locator("#tileTitle").fill("My title");
    await expect(liaPage.locator("#titleAutofillStatus")).toBeHidden();
  } finally {
    releaseFetch();
  }
  await responseReleased;
  await expect(liaPage.locator("#tileTitle")).toHaveValue("My title");
});

test("closing the shortcut editor cancels title autofill", async ({ liaPage }) => {
  const url = "https://cancel-title-autofill.test/page";
  let releaseFetch;
  const fetchReleased = new Promise(resolve => { releaseFetch = resolve; });
  let requestStarted;
  const fetchStarted = new Promise(resolve => { requestStarted = resolve; });
  await liaPage.route(url, async (route) => {
    requestStarted();
    await fetchReleased;
    await route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><title>Cancelled title</title>"
    }).catch(() => {});
  });

  try {
    await openShortcutEditor(liaPage, url);
    await fetchStarted;
    await liaPage.getByRole("button", { name: "Close", exact: true }).click();
    await expect(liaPage.locator("#tileDialog")).not.toHaveAttribute("open", "");
    await expect(liaPage.locator("#titleAutofillStatus")).toBeHidden();
  } finally {
    releaseFetch();
  }
});

test("URL prompt padding stays open after required-field validation", async ({ liaPage }) => {
  await liaPage.evaluate(() => openUrlPrompt());
  const modal = liaPage.locator("#urlPromptDialog");
  await modal.getByRole("button", { name: "Next", exact: true }).click();
  expect(await liaPage.locator("#urlPromptInput").evaluate(input => input.validity.valueMissing)).toBe(true);
  const bounds = await modal.boundingBox();
  await liaPage.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height - 8);
  await expect(modal).toBeVisible();
  await liaPage.mouse.click(bounds.x - 20, bounds.y + bounds.height / 2);
  await expect(modal).toBeHidden();
});

test("URL fields fade the edge that hides scrolled text", async ({ liaPage }) => {
  await liaPage.evaluate(() => openUrlPrompt());
  const input = liaPage.locator("#urlPromptInput");
  const fades = () => input.evaluate(element => {
    const style = getComputedStyle(element);
    return [style.getPropertyValue("--scroll-fade-start"), style.getPropertyValue("--scroll-fade-end")];
  });
  await input.fill("short.example");
  await expect.poll(fades).toEqual(["0px", "0px"]);
  // Typing leaves the caret at the end, so the hidden text is at the start.
  await input.fill(`https://example.com/${"long-path-segment/".repeat(6)}icon.png`);
  await expect.poll(fades).toEqual(["24px", "0px"]);
  await input.press("Home");
  await expect.poll(fades).toEqual(["0px", "24px"]);
});

test("segmented settings stack without clipping in a narrow flyout", async ({ liaPage }) => {
  await liaPage.setViewportSize({ width: 360, height: 720 });
  await liaPage.locator("#settingsButton").click();

  const geometry = await liaPage.evaluate(() => {
    const rect = (selector) => {
      const element = document.querySelector(selector);
      const { left, right, top, bottom, width, height } = element.getBoundingClientRect();
      return { left, right, top, bottom, width, height };
    };
    const selectors = [".theme", ".glass-mode", ".control-bar-position"];
    return {
      menu: rect("#settingsMenu"),
      viewportWidth: window.innerWidth,
      groups: selectors.map((selector) => {
        const group = document.querySelector(selector);
        const label = group.querySelector(".settings-segmented-label").getBoundingClientRect();
        const options = group.querySelector(".settings-segmented > div").getBoundingClientRect();
        return {
          group: rect(selector),
          label: { top: label.top, bottom: label.bottom },
          options: { top: options.top, bottom: options.bottom, width: options.width },
          optionWidths: [...group.querySelectorAll("label")].map((label) => label.getBoundingClientRect().width)
        };
      })
    };
  });

  expect(geometry.menu.left).toBeGreaterThanOrEqual(0);
  expect(geometry.menu.right).toBeLessThanOrEqual(geometry.viewportWidth);
  for (const { group, label, options, optionWidths } of geometry.groups) {
    expect(group.left).toBeGreaterThanOrEqual(geometry.menu.left);
    expect(group.right).toBeLessThanOrEqual(geometry.menu.right);
    expect(label.bottom).toBeLessThanOrEqual(options.top);
    expect(options.width).toBeGreaterThan(0);
    expect(optionWidths.every((width) => width > 0)).toBe(true);
    expect(optionWidths.every((width) => Math.abs(width - optionWidths[0]) < 0.1)).toBe(true);
  }
});

test("control flyouts leave their buttons usable in narrow and zoomed layouts", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#enableProfilesToggle").locator("..").click();
  await expect(liaPage.locator("#profilesContainer")).toBeVisible();
  await liaPage.locator("#settingsButton").click();

  for (const position of ["right", "left", "top", "bottom"]) {
    await liaPage.setViewportSize({ width: 1280, height: 900 });
    await liaPage.locator("#settingsButton").click();
    await liaPage.locator(`input[name="controlBarPosition"][value="${position}"]`).locator("..").click();
    await expect(liaPage.locator("#controlBar")).toHaveAttribute("data-position", position);
    await liaPage.locator("#settingsButton").click();

    // A 500px native window at 125% and 150% zoom has these CSS widths.
    for (const viewport of [{ width: 400, height: 565 }, { width: 333, height: 470 }]) {
      await liaPage.setViewportSize(viewport);
      for (const [buttonId, menuId] of [
        ["settingsButton", "settingsMenu"],
        ["widgetsButton", "widgetsMenu"],
        ["profilesButton", "profilesMenu"]
      ]) {
        await liaPage.locator(`#${buttonId}`).click();
        const geometry = await liaPage.evaluate(({ buttonId, menuId }) => {
          const button = document.getElementById(buttonId);
          const rect = button.getBoundingClientRect();
          const menu = document.getElementById(menuId).getBoundingClientRect();
          const bar = document.getElementById("controlBar").getBoundingClientRect();
          const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          return {
            reachable: hit === button || button.contains(hit),
            insideViewport: menu.left >= 0 && menu.top >= 0
              && menu.right <= innerWidth + 0.5 && menu.bottom <= innerHeight + 0.5,
            separated: menu.right <= bar.left || menu.left >= bar.right
              || menu.bottom <= bar.top || menu.top >= bar.bottom
          };
        }, { buttonId, menuId });
        expect(geometry).toEqual({ reachable: true, insideViewport: true, separated: true });
        if (menuId === "settingsMenu") {
          await liaPage.locator("#importExportButton").scrollIntoViewIfNeeded();
          await expect(liaPage.locator("#importExportButton")).toBeInViewport();
        }
        await liaPage.locator(`#${buttonId}`).click();
        await expect(liaPage.locator(`#${menuId}`)).toBeHidden();
      }
    }
  }

  await liaPage.locator("#settingsButton").click();
  await liaPage.setViewportSize({ width: 1280, height: 900 });
  await expect.poll(() => liaPage.locator("#settingsMenu").evaluate(element =>
    element.getBoundingClientRect().width
  )).toBe(420);
  await liaPage.keyboard.press("Escape");
  await expect(liaPage.locator("#settingsMenu")).toBeHidden();
  await expect(liaPage.locator("#settingsButton")).toBeFocused();
});

test("keyboard landmarks stay ordered across additions, undo, and profile switches", async ({ liaPage }) => {
  await expectKeyboardLandmarksInOrder(liaPage);
  await addShortcut(liaPage, "semantic-order.test", "Semantic order shortcut");
  await expectKeyboardLandmarksInOrder(liaPage);

  await liaPage.locator(".tile")
    .filter({ hasText: "Semantic order shortcut" })
    .locator(".tile-edit")
    .click();
  await liaPage.locator("#deleteTileButton").click();
  await liaPage.locator("#shortcutUndoButton").click();
  await expectKeyboardLandmarksInOrder(liaPage);

  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Enable profiles" })
    .locator("label.switch")
    .click();
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#profilesButton").click();
  await liaPage.locator("#addProfileButton").click();
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
  await addShortcut(liaPage, "profile-order.test", "Profile order shortcut");
  await expectKeyboardLandmarksInOrder(liaPage);

  await liaPage.keyboard.press("Alt+Digit1");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Default");
  await expectKeyboardLandmarksInOrder(liaPage);
});

test("Tab follows search, controls, and spatial shortcut reading order", async ({ liaPage }) => {
  await liaPage.evaluate(() => document.activeElement?.blur());

  await liaPage.keyboard.press("Tab");
  await expect(liaPage.locator("#searchInput")).toBeFocused();
  await liaPage.keyboard.press("Tab");
  await expect(liaPage.locator("#searchModeButton")).toBeFocused();
  await liaPage.keyboard.press("Tab");
  await expect(liaPage.locator("#chatModeButton")).toBeFocused();
  await liaPage.keyboard.press("Tab");
  await expect(liaPage.locator("#searchConfigButton")).toBeFocused();
  await liaPage.keyboard.press("Tab");
  await expect(liaPage.locator("#addTileButton")).toBeFocused();
  await liaPage.keyboard.press("Tab");
  await expect(liaPage.locator("#widgetsButton")).toBeFocused();
  await liaPage.keyboard.press("Tab");
  await expect(liaPage.locator("#settingsButton")).toBeFocused();

  const shortcutOrder = await liaPage.locator("#shortcutList .tile").evaluateAll((tiles) => ({
    dom: tiles.map((tile) => tile.querySelector(".tile-title").textContent),
    visual: [...tiles]
      .sort((left, right) => {
        const a = left.getBoundingClientRect();
        const b = right.getBoundingClientRect();
        return a.top - b.top || a.left - b.left;
      })
      .map((tile) => tile.querySelector(".tile-title").textContent)
  }));
  expect(shortcutOrder.dom).toEqual(shortcutOrder.visual);
  const firstTile = liaPage.locator("#shortcutList .tile").first();
  await liaPage.keyboard.press("Tab");
  await expect(firstTile.locator(".tile-link")).toBeFocused();
  await liaPage.keyboard.press("Tab");
  await expect(firstTile.locator(".tile-edit")).toBeFocused();

  await firstTile.locator(".tile-link").focus();
  await liaPage.keyboard.press("Shift+Tab");
  await expect(liaPage.locator("#settingsButton")).toBeFocused();
  await liaPage.keyboard.press("Shift+Tab");
  await expect(liaPage.locator("#widgetsButton")).toBeFocused();
  await liaPage.keyboard.press("Shift+Tab");
  await expect(liaPage.locator("#addTileButton")).toBeFocused();
  await liaPage.keyboard.press("Shift+Tab");
  await expect(liaPage.locator("#searchConfigButton")).toBeFocused();
});

test("slash safely focuses only the visible search input from the idle page", async ({ liaPage }) => {
  await liaPage.evaluate(() => document.activeElement?.blur());
  await liaPage.keyboard.press("/");
  await expect(liaPage.locator("#searchInput")).toBeFocused();
  await expect(liaPage.locator("#searchInput")).toHaveValue("");

  await liaPage.keyboard.type("/");
  await expect(liaPage.locator("#searchInput")).toHaveValue("/");

  await liaPage.locator("#searchInput").blur();
  await liaPage.locator("#settingsButton").click();
  await liaPage.keyboard.press("/");
  await expect(liaPage.locator("#searchInput")).not.toBeFocused();

  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ has: liaPage.locator("#showSearchWidgetLabel") })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#searchWidget")).toBeHidden();
  await liaPage.locator("#widgetsButton").click();
  await liaPage.keyboard.press("/");
  await expect(liaPage.locator("#searchInput")).not.toBeFocused();
});

test("hidden search starts at the auto-hiding control bar and supports an empty grid", async ({ liaPage }) => {
  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ has: liaPage.locator("#showSearchWidgetLabel") })
    .locator("label.switch")
    .click();
  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Auto-hide control bar" })
    .locator("label.switch")
    .click();
  await liaPage.locator("#settingsButton").click();
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget.enabled).toBe(false);

  for (let remaining = 5; remaining > 0; remaining -= 1) {
    await liaPage.locator("#shortcutList .tile").first().locator(".tile-edit").click();
    await liaPage.locator("#deleteTileButton").click();
    await expect(liaPage.locator("#shortcutList .tile")).toHaveCount(remaining - 1);
  }
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#searchWidget")).toBeHidden();
  await expect(liaPage.locator("#shortcutList .tile")).toHaveCount(0);
  await expect(liaPage.locator("#controlBar")).toHaveClass(/is-auto-hiding/);

  await liaPage.evaluate(() => document.activeElement?.blur());
  await liaPage.keyboard.press("Tab");
  await expect(liaPage.locator("#addTileButton")).toBeFocused();
  await expect(liaPage.locator("#controlBar")).toHaveClass(/is-revealed/);
  await liaPage.keyboard.press("Tab");
  await expect(liaPage.locator("#widgetsButton")).toBeFocused();
});

test("the search bar's end fade stops short of its clear button", async ({ liaPage }) => {
  const input = liaPage.locator("#searchInput");
  const inset = () => input.evaluate(element => getComputedStyle(element).getPropertyValue("--fade-inset-end"));
  const fadeEnd = () => input.evaluate(element => getComputedStyle(element).getPropertyValue("--scroll-fade-end"));
  await input.fill(`a long draft ${"that keeps going ".repeat(6)}`);
  await input.press("Home");
  await input.blur();
  // Chrome keeps the hidden clear button's space while a draft exists.
  await expect.poll(inset).toBe("26px");
  await expect.poll(fadeEnd).toBe("24px");
  await input.fill("");
  await expect.poll(inset).toBe("0px");
});

test("an incomplete v3 index is recovered into the current baseline", async ({
    context,
    extensionId,
    liaPage
  }) => {
    const worker = context.serviceWorkers()[0];
    await liaPage.goto("about:blank");
    await worker.evaluate(async () => {
      const activeKey = "liaActiveProfileId:v1";
      const activeId = (await chrome.storage.local.get(activeKey))[activeKey];
      const recordKey = `liaProfile:v2:${activeId}`;
      const profile = (await chrome.storage.local.get(recordKey))[recordKey];
      await chrome.storage.local.clear();
      await chrome.storage.local.set({
        [activeKey]: activeId,
        [recordKey]: profile,
        "liaProfilesIndex:v3": [{ id: activeId, name: profile.name }]
      });
    });

    await liaPage.goto(`chrome-extension://${extensionId}/newtab.html`);
    await liaPage.locator("#controlBar:not(.is-loading)").waitFor();

    const recovered = await liaPage.evaluate(async () => {
      const activeKey = "liaActiveProfileId:v1";
      const activeId = (await chrome.storage.local.get(activeKey))[activeKey];
      const recordKey = `liaProfile:v2:${activeId}`;
      const stored = await chrome.storage.local.get([recordKey, "liaProfilesIndex:v3"]);
      return {
        theme: stored[recordKey].settings.theme,
        index: stored["liaProfilesIndex:v3"]
      };
    });
    expect(recovered.theme).toBeTruthy();
    expect(recovered.index).toHaveLength(1);
    expect(recovered.index[0].metadataBytes).toBeGreaterThan(0);
    expect(Array.isArray(recovered.index[0].assetRefs)).toBe(true);
  });

test("light mode renders the low-glare canvas and slate surfaces", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "light" });
  // The body carries the Default gradient's base for the effective theme.

  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(230, 232, 237)");
  await expect(liaPage.locator("#settingsButton")).toHaveCSS(
    "background-color",
    "rgb(250, 251, 252)"
  );
  await expect(liaPage.locator(".tile-title").first()).toHaveCSS("color", "rgb(37, 43, 52)");
  await expect(liaPage.locator("#controlBar")).toHaveCSS(
    "background-color",
    "rgb(238, 241, 244)"
  );
});

test("dark mode renders distinct neutral charcoal canvas and elevated glass", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "dark" });

  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(20, 24, 32)");
  await expect(liaPage.locator("#settingsButton")).toHaveCSS(
    "background-color",
    "rgb(44, 44, 44)"
  );
  await expect(liaPage.locator("#controlBar")).toHaveCSS(
    "background-color",
    "rgb(32, 32, 32)"
  );
  await expect(liaPage.locator(".search-widget-form")).toHaveCSS(
    "background-color",
    "rgb(32, 32, 32)"
  );

  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.locator("#settingsMenu")).toHaveCSS(
    "background-color",
    "rgb(32, 32, 32)"
  );
});

test("label colors resolve against backgrounds and retain a custom profile color", async ({
  liaPage
}) => {
  const tileTitle = liaPage.locator(".tile-title").first();
  await liaPage.locator("#settingsButton").click();

  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await liaPage.locator("#bgColorInput").fill("#101010");
  await expect.poll(() => tileTitle.evaluate((element) => getComputedStyle(element).color))
    .toBe("rgb(242, 242, 242)");

  await liaPage.locator("#labelColorModeSelect").selectOption("custom");
  await expect(liaPage.locator("#labelCustomColorOptions")).toBeVisible();
  await expect(liaPage.locator("#labelCustomColorInput")).toHaveValue("#f2f2f2");
  await expect(tileTitle).toHaveCSS("color", "rgb(242, 242, 242)");
  await liaPage.locator("#labelCustomColorInput").fill("#336699");
  await expect.poll(() => tileTitle.evaluate((element) => getComputedStyle(element).color))
    .toBe("rgb(51, 102, 153)");
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings).toMatchObject({
    labelColorMode: "custom",
    labelCustomColor: "#336699",
    labelCustomColorSet: true
  });

  await liaPage.locator("#labelColorModeSelect").selectOption("white");
  await expect(liaPage.locator("#labelCustomColorOptions")).toBeHidden();
  await liaPage.locator("#labelColorModeSelect").selectOption("custom");
  await expect(liaPage.locator("#labelCustomColorInput")).toHaveValue("#336699");

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(tileTitle).toHaveCSS("color", "rgb(51, 102, 153)");
  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.locator("#labelColorModeSelect")).toHaveValue("custom");
  await expect(liaPage.locator("#labelCustomColorInput")).toHaveValue("#336699");
});

async function expectColorInputToggles(input) {
  const pickerOpen = () => input.evaluate((element) => element.matches(":open"));
  await input.click();
  await expect.poll(pickerOpen).toBe(true);
  await input.click();
  await expect.poll(pickerOpen).toBe(false);
  // Closing the picker keeps the input in place and focused.
  await expect(input).toBeFocused();
  await input.click();
  await expect.poll(pickerOpen).toBe(true);
  await input.click();
  await expect.poll(pickerOpen).toBe(false);
}

test("pressing an open Settings or Notes color picker again dismisses it", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await expectColorInputToggles(liaPage.locator("#bgColorInput"));
  await liaPage.locator("#labelColorModeSelect").selectOption("custom");
  await expectColorInputToggles(liaPage.locator("#labelCustomColorInput"));
  await liaPage.keyboard.press("Escape");

  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator(".settings-row").filter({ hasText: "Notes" }).locator("label.switch").click();
  await liaPage.keyboard.press("Escape");
  await liaPage.locator("#notesConfigButton").click();
  await liaPage.locator("#notesConfigDialog").getByRole("radio", { name: "Custom", exact: true }).check();
  await expectColorInputToggles(liaPage.locator("#notesCustomColorInput"));
});

test("search submission replaces the Lia tab without opening another tab", async ({
  liaPage
}) => {
  await liaPage.route("https://duckduckgo.com/**", (route) => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><title>Search destination</title>"
  }));
  const pagesBeforeSubmission = liaPage.context().pages().length;

  await liaPage.locator("#searchInput").fill("Lia current tab");
  await Promise.all([
    liaPage.waitForURL("https://duckduckgo.com/?q=Lia%20current%20tab"),
    liaPage.locator("#searchInput").press("Enter")
  ]);

  expect(liaPage.context().pages()).toHaveLength(pagesBeforeSubmission);
  await expect(liaPage).toHaveTitle("Search destination");
});

test("search and chat settings survive removal and restoration", async ({ liaPage }) => {
  await liaPage.locator("#searchConfigButton").click();
  await expect(liaPage.locator("#searchConfigDialog")).toHaveAttribute("open", "");
  await expect(liaPage.locator("#chatbotLoginNote")).toBeHidden();
  await liaPage.locator("#searchEngineSelect").selectOption("brave");
  await liaPage.locator("#chatbotSelect").selectOption("claude");
  await expect(liaPage.locator("#chatbotLoginNote")).toHaveText(
    "Sign in to Claude to use it."
  );
  await expect(liaPage.locator("#chatbotLoginNote")).toBeVisible();
  await expect(liaPage.locator("#searchOpenCurrent")).toHaveCount(0);
  await expect(liaPage.locator("#searchOpenNew")).toHaveCount(0);
  await liaPage.locator("#saveSearchConfigButton").click();
  await expect(liaPage.locator("#searchConfigDialog")).not.toHaveAttribute("open", "");
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Search with Brave Search"
  );

  await liaPage.locator("#searchInput").fill("Keep this draft");
  await liaPage.locator("#chatModeButton").click();
  await expect(liaPage.locator("#searchInput")).toBeFocused();
  await liaPage.keyboard.type(" while switching");
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Chat with Claude"
  );
  await expect(liaPage.locator("#searchInput")).toHaveValue("Keep this draft while switching");
  await expect(liaPage.locator("#searchModeButton")).toHaveAttribute("aria-pressed", "false");
  await expect(liaPage.locator("#chatModeButton")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget).toMatchObject({
    mode: "chat",
    engine: "brave",
    chatbot: "claude"
  });

  await liaPage.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ has: liaPage.locator("#showSearchWidgetLabel") })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#searchWidget")).toBeHidden();

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#searchWidget")).toBeHidden();
  await expect(liaPage.locator("#showSearchWidgetToggle")).not.toBeChecked();

  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ has: liaPage.locator("#showSearchWidgetLabel") })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#searchWidget")).toBeVisible();
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Chat with Claude"
  );

  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator("#searchConfigButton").click();
  await expect(liaPage.locator("#searchEngineSelect")).toHaveValue("brave");
  await expect(liaPage.locator("#chatbotSelect")).toHaveValue("claude");
  await expect(liaPage.locator("#chatbotLoginNote")).toBeVisible();
});

test("active mode icons open a persistent, keyboard-accessible provider switcher", async ({
  liaPage
}) => {
  const providerMenu = liaPage.locator("#searchProviderMenu");
  const searchButton = liaPage.locator("#searchModeButton");
  const chatButton = liaPage.locator("#chatModeButton");

  await liaPage.locator("#searchInput").fill("Keep this draft");
  await searchButton.click();
  await expect(providerMenu).toBeVisible();
  await expect(searchButton).toHaveAttribute("aria-expanded", "true");
  await expect(providerMenu.getByRole("menuitemradio")).toHaveCount(7);
  await expect(providerMenu.getByRole("menuitemradio", { name: "DuckDuckGo" }))
    .toHaveAttribute("aria-checked", "true");

  await searchButton.click();
  await expect(providerMenu).toBeHidden();
  await expect(liaPage.locator("#searchInput")).toBeFocused();
  await searchButton.click();
  await expect(providerMenu).toBeVisible();

  await providerMenu.getByRole("menuitemradio", { name: "Brave Search" }).click();
  await expect(providerMenu).toBeHidden();
  await expect(liaPage.locator("#searchInput")).toBeFocused();
  await expect(liaPage.locator("#searchInput")).toHaveValue("Keep this draft");
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Search with Brave Search"
  );
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget.engine)
    .toBe("brave");

  await chatButton.click();
  await expect(providerMenu).toBeHidden();
  await expect(liaPage.locator("#searchInput")).toHaveValue("Keep this draft");
  await chatButton.click();
  await expect(providerMenu).toBeVisible();
  await expect(providerMenu.getByRole("menuitemradio")).toHaveCount(4);
  await expect(providerMenu.getByRole("menuitemradio", { name: "ChatGPT" })).toBeFocused();
  await liaPage.keyboard.press("ArrowDown");
  await expect(providerMenu.getByRole("menuitemradio", { name: "Claude" })).toBeFocused();
  await liaPage.keyboard.press("Escape");
  await expect(providerMenu).toBeHidden();
  await expect(chatButton).toBeFocused();

  await chatButton.click();
  await providerMenu.getByRole("menuitemradio", { name: "Perplexity" }).click();
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget).toMatchObject({
    mode: "chat",
    engine: "brave",
    chatbot: "perplexity"
  });

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Chat with Perplexity"
  );
});

test("panning keeps the quick-provider menu attached to its trigger", async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const input = settingsElement("columnsInput");
    input.value = "25";
    await updateGridDimension("columns", input);
    boardWrap.scrollLeft = 0;
    openSearchProviderMenu("search");
    const before = parseFloat(searchProviderMenu.style.left);
    boardWrap.scrollLeft = 100;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { moved: parseFloat(searchProviderMenu.style.left) !== before,
      open: !searchProviderMenu.hidden, scroll: boardWrap.scrollLeft };
  });
  expect(result.scroll).toBeGreaterThan(0);
  expect(result.open).toBe(true);
  expect(result.moved).toBe(true);
});

test("search and chat provider menus open at the same place under the mode switch", async ({ liaPage }) => {
  const menu = liaPage.locator("#searchProviderMenu");
  const menuLeft = () => menu.evaluate((element) => parseFloat(element.style.left));
  const switchLeft = await liaPage.locator(".search-widget-mode-switch")
    .evaluate((element) => element.getBoundingClientRect().left);

  await liaPage.locator("#searchModeButton").click();
  await expect(menu).toBeVisible();
  const searchLeft = await menuLeft();
  await liaPage.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  await liaPage.locator("#chatModeButton").click();
  await expect(liaPage.locator("#chatModeButton")).toHaveAttribute("aria-pressed", "true");
  await liaPage.locator("#chatModeButton").click();
  await expect(menu).toBeVisible();
  const chatLeft = await menuLeft();

  expect(searchLeft).toBeCloseTo(switchLeft, 1);
  expect(chatLeft).toBeCloseTo(searchLeft, 1);
});

test("chat provider changes only after the settings are confirmed", async ({
  liaPage
}) => {
  await liaPage.locator("#searchConfigButton").click();
  await liaPage.locator("#chatbotSelect").selectOption("grok");
  await expect(liaPage.locator("#chatbotLoginNote")).toHaveText(
    "Sign in to Grok to use it."
  );
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget.chatbot).toBe(
    "chatgpt"
  );
  await liaPage.locator("#saveSearchConfigButton").click();
  await liaPage.locator("#chatModeButton").click();
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Chat with Grok"
  );
});

test("custom search and chatbot URLs are validated, named, and retained", async ({
  liaPage
}) => {
  await liaPage.locator("#searchConfigButton").click();
  await liaPage.locator("#searchEngineSelect").selectOption("custom");
  await expect(liaPage.locator("#customSearchFields")).toBeVisible();
  await expect(liaPage.locator("#customChatbotFields")).toBeHidden();

  await liaPage.locator("#customSearchUrl").fill("http://search.private-finder.com/?q=%s");
  await liaPage.locator("#saveSearchConfigButton").click();
  await expect(liaPage.locator("#searchConfigDialog")).toHaveAttribute("open", "");
  await expect(liaPage.locator("#customSearchUrl")).toHaveJSProperty(
    "validationMessage",
    "Enter a valid HTTPS URL."
  );

  await liaPage.locator("#customSearchUrl").fill("https://search.private-finder.com/?q=%s");
  await expect(liaPage.locator("#customSearchName")).toHaveValue("Private Finder");
  await liaPage.locator("#chatbotSelect").selectOption("custom");
  await expect(liaPage.locator("#customChatbotFields")).toBeVisible();
  await liaPage.locator("#customChatbotUrl").fill("https://assistant.example/chat?q=%s");
  await expect(liaPage.locator("#customChatbotName")).toHaveValue("Assistant");
  await liaPage.locator("#customChatbotName").fill("My Assistant");
  await liaPage.locator("#saveSearchConfigButton").click();

  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Search with Private Finder"
  );
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget).toMatchObject({
    engine: "custom",
    chatbot: "custom",
    customSearchName: "Private Finder",
    customSearchUrl: "https://search.private-finder.com/?q=%s",
    customChatbotName: "My Assistant",
    customChatbotUrl: "https://assistant.example/chat?q=%s"
  });

  await liaPage.locator("#searchModeButton").click();
  await expect(liaPage.getByRole("menuitemradio", { name: "Private Finder" }))
    .toHaveAttribute("aria-checked", "true");
  await liaPage.keyboard.press("Escape");

  await liaPage.locator("#chatModeButton").click();
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Chat with My Assistant"
  );
  await liaPage.locator("#chatModeButton").click();
  await expect(liaPage.getByRole("menuitemradio", { name: "My Assistant" }))
    .toHaveAttribute("aria-checked", "true");
  await liaPage.keyboard.press("Escape");

  await liaPage.locator("#searchConfigButton").click();
  await liaPage.locator("#searchEngineSelect").selectOption("duckduckgo");
  await liaPage.locator("#chatbotSelect").selectOption("chatgpt");
  await liaPage.locator("#saveSearchConfigButton").click();
  await liaPage.locator("#searchConfigButton").click();
  await liaPage.locator("#searchEngineSelect").selectOption("custom");
  await expect(liaPage.locator("#customSearchUrl")).toHaveValue(
    "https://search.private-finder.com/?q=%s"
  );
  await liaPage.locator("#chatbotSelect").selectOption("custom");
  await expect(liaPage.locator("#customChatbotName")).toHaveValue("My Assistant");
});

test("reset restores search mode and both provider defaults", async ({ liaPage }) => {
  await liaPage.locator("#chatModeButton").click();
  await liaPage.locator("#searchConfigButton").click();
  await liaPage.locator("#searchEngineSelect").selectOption("brave");
  await liaPage.locator("#chatbotSelect").selectOption("claude");
  await expect(liaPage.locator("#chatbotLoginNote")).toBeVisible();
  await liaPage.locator("#resetSearchConfigButton").click();
  await expect(liaPage.locator("#searchEngineSelect")).toHaveValue("duckduckgo");
  await expect(liaPage.locator("#chatbotSelect")).toHaveValue("chatgpt");
  await expect(liaPage.locator("#chatbotLoginNote")).toBeHidden();
  await liaPage.locator("#saveSearchConfigButton").click();

  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Search with DuckDuckGo"
  );
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget).toMatchObject({
    mode: "search",
    engine: "duckduckgo",
    chatbot: "chatgpt"
  });
});

for (const widget of ["Search", "Notes"]) {
  test(`Escape cannot dismiss ${widget} settings while they save`, async ({ liaPage }) => {
    const lower = widget.toLowerCase();
    await liaPage.evaluate(widget => {
      const pause = original => async (...args) => {
        await new Promise(resolve => { globalThis.releaseConfigSave = resolve; });
        return original(...args);
      };
      if (widget === "Search") {
        persistSearchLayout = pause(persistSearchLayout);
        openSearchConfigDialog();
        searchConfigForm.requestSubmit();
      } else {
        persistWidgetLayout = pause(persistWidgetLayout);
        openNotesConfigDialog();
        notesConfigForm.requestSubmit();
      }
    }, widget);
    await liaPage.waitForFunction(() => typeof globalThis.releaseConfigSave === "function");
    const modal = liaPage.locator(`#${lower}ConfigDialog`);
    await liaPage.keyboard.press("Escape");
    await expect(modal).toBeVisible();
    await liaPage.evaluate(() => releaseConfigSave());
    await expect(modal).toBeHidden();
  });
}

test("moving search relocates covered shortcuts into its previous cells", async ({ liaPage }) => {
  await addShortcut(liaPage, "one.test", "One");
  await addShortcut(liaPage, "two.test", "Two");
  await addShortcut(liaPage, "three.test", "Three");

  const searchBox = await liaPage.locator("#searchWidget").boundingBox();
  const configBox = await liaPage.locator("#searchConfigButton").boundingBox();
  const firstTileBox = await liaPage.locator(".tile").filter({ hasText: "One" }).boundingBox();
  if (!searchBox || !configBox || !firstTileBox) throw new Error("Expected visible grid items");
  const deltaX = firstTileBox.x - searchBox.x;
  const deltaY = firstTileBox.y - searchBox.y;
  const startX = configBox.x + configBox.width / 2;
  const startY = configBox.y + configBox.height / 2;

  await liaPage.mouse.move(startX, startY);
  await liaPage.mouse.down();
  await liaPage.mouse.move(startX + deltaX, startY + deltaY, { steps: 8 });
  await liaPage.mouse.up();

  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget).toMatchObject({
    enabled: true,
    x: 0,
    y: 0
  });
  const profile = await readActiveProfile(liaPage);
  const positions = profile.tiles.map(({ x, y }) => `${x}:${y}`).sort();
  expect(positions).toEqual([
    "3:2", "3:3", "4:2", "4:3", "5:2", "5:3", "6:3", "7:3"
  ]);
});

test("shortcut changes persist across reloads", async ({ liaPage }) => {
  await addShortcut(liaPage, "example.test", "Testing example");
  await expect(liaPage.locator(".tile")).toHaveCount(6);
  await expect(liaPage.getByText("Testing example", { exact: true })).toBeVisible();

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator(".tile")).toHaveCount(6);

  const tile = liaPage.locator(".tile").filter({ hasText: "Testing example" });
  await tile.locator(".tile-edit").click();
  await expect(liaPage.locator("#dialogTitle")).toHaveText("Shortcut details");
  await expect(liaPage.locator("#saveTileButton")).toHaveText("Save");
  await liaPage.locator("#tileTitle").fill("Renamed example");
  await liaPage.locator("#saveTileButton").click();
  await expect(liaPage.getByText("Renamed example", { exact: true })).toBeVisible();

  await liaPage.locator(".tile").filter({ hasText: "Renamed example" }).locator(".tile-edit").click();
  await liaPage.locator("#deleteTileButton").click();
  await expect(liaPage.locator(".tile")).toHaveCount(5);
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeVisible();
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText('Deleted "Renamed example"');
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden({ timeout: 7_000 });

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator(".tile")).toHaveCount(5);
});

test("remote icon previews show result glyphs and retain the current icon on failure", async ({
  context,
  liaPage
}) => {
  const iconUrl = "https://icons.test/shortcut.png";
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64"
  );
  let failRequests = false;
  let requestCount = 0;
  await context.route(iconUrl, async (route) => {
    requestCount += 1;
    if (failRequests) {
      await route.abort();
      return;
    }
    await route.fulfill({ status: 200, contentType: "image/png", body: png });
  });

  await liaPage.locator(".tile").filter({ hasText: "Wikipedia" }).locator(".tile-edit").click();
  const preview = liaPage.locator("#dialogIconPreview");
  const action = liaPage.locator("#dialogIconActionButton");
  await expect(action).toBeEnabled();
  await expect(action).toHaveAttribute("aria-label", "Change monogram color");
  await liaPage.getByRole("radio", { name: "Image URL" }).click();
  await liaPage.locator("#tileImage").fill(iconUrl);
  await expect.poll(() => requestCount).toBe(1);
  await expect(preview).toHaveAttribute("data-refresh-state", "idle");
  await expect(action).toBeEnabled();
  await expect(action).toHaveAttribute("aria-label", "Refresh icon");
  await expect.poll(() => preview.evaluate((element) => element.style.backgroundImage))
    .toContain("blob:");

  const retainedBackground = await preview.evaluate((element) => element.style.backgroundImage);
  failRequests = true;
  await action.click();
  await expect(preview).toHaveAttribute("data-refresh-state", "failed");
  // The progress and result overlay still covers the whole preview.
  const overlayGeometry = await preview.evaluate((element) => {
    const overlay = element.querySelector(".dialog-icon-refresh-overlay");
    const previewRect = element.getBoundingClientRect();
    const overlayRect = overlay.getBoundingClientRect();
    return {
      preview: [previewRect.x, previewRect.y, previewRect.width, previewRect.height],
      overlay: [overlayRect.x, overlayRect.y, overlayRect.width, overlayRect.height]
    };
  });
  expect(overlayGeometry.overlay).toEqual(overlayGeometry.preview);
  await expect(preview.locator(".dialog-icon-refresh-overlay")).toHaveCSS("opacity", "1");
  await expect(action).toHaveAttribute("aria-disabled", "true");
  await expect(liaPage.locator("#iconRefreshStatus")).toHaveText("Icon refresh failed. Try again.");
  await expect.poll(() => preview.evaluate((element) => element.style.backgroundImage))
    .toBe(retainedBackground);

  await expect(preview).toHaveAttribute("data-refresh-state", "idle", { timeout: 3_000 });
  failRequests = false;
  await action.click();
  await expect.poll(() => requestCount).toBe(3);
  await expect(liaPage.locator("#iconRefreshStatus")).toHaveText("Icon refreshed.");
  await expect(preview).toHaveAttribute("data-refresh-state", "successful");
  await expect(preview).toHaveAttribute("data-refresh-state", "idle", { timeout: 3_000 });

  await liaPage.getByRole("radio", { name: "Upload" }).click();
  await expect(action).toBeDisabled();
  await expect(preview).toHaveAttribute("data-refresh-state", "unavailable");
});

test("editor preview debounces keystrokes and fetches only the stabilized URL", async ({
  context,
  liaPage
}) => {
  const partialUrl = "https://icons.test/partial.png";
  const secondUrl = "https://icons.test/second.png";
  const finalUrl = "https://icons.test/shortcut.png";
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64"
  );
  const counts = { [partialUrl]: 0, [secondUrl]: 0, [finalUrl]: 0 };
  for (const url of Object.keys(counts)) {
    await context.route(url, async (route) => {
      counts[url] += 1;
      await route.fulfill({ status: 200, contentType: "image/png", body: png });
    });
  }

  await liaPage.locator(".tile").filter({ hasText: "Wikipedia" }).locator(".tile-edit").click();
  const preview = liaPage.locator("#dialogIconPreview");
  await liaPage.getByRole("radio", { name: "Image URL" }).click();

  const tileImage = liaPage.locator("#tileImage");
  await tileImage.fill(partialUrl);
  await tileImage.fill(secondUrl);
  await tileImage.fill(finalUrl);

  await expect.poll(() => counts[finalUrl]).toBe(1);
  expect(counts[partialUrl]).toBe(0);
  expect(counts[secondUrl]).toBe(0);
  await expect.poll(() => preview.evaluate((element) => element.style.backgroundImage))
    .toContain("blob:");
});

test("a deleted shortcut can be undone and remains restored after reload", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").filter({ hasText: "Wikipedia" });
  await tile.locator(".tile-edit").click();
  await liaPage.locator("#deleteTileButton").click();
  await expect(liaPage.locator(".tile")).toHaveCount(4);

  await liaPage.locator("#shortcutUndoButton").click();
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
  await expect(liaPage.locator(".tile")).toHaveCount(5);
  await expect(liaPage.getByText("Wikipedia", { exact: true })).toBeVisible();

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator(".tile")).toHaveCount(5);
  await expect(liaPage.getByText("Wikipedia", { exact: true })).toBeVisible();
});

test("a deletion notification can be dismissed with an exit animation", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").filter({ hasText: "Wikipedia" });
  await tile.locator(".tile-edit").click();
  await liaPage.locator("#deleteTileButton").click();
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeVisible();

  await liaPage.locator("#shortcutUndoDismissButton").click();
  await expect(liaPage.locator("#shortcutUndoNotification")).toHaveClass(/is-leaving/);
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
  await expect(liaPage.locator(".tile")).toHaveCount(4);
});

test("appearance settings persist across reloads", async ({ liaPage }) => {
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Show labels" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#showLabelsToggle")).not.toBeChecked();
  await expect(liaPage.locator("body")).toHaveClass(/hide-labels/);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#showLabelsToggle")).not.toBeChecked();
  await expect(liaPage.locator("body")).toHaveClass(/hide-labels/);
});

test("a legacy solid background remains the retained color after switching away and reloading", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    const activeKey = "liaActiveProfileId:v1";
    const activeId = (await chrome.storage.local.get(activeKey))[activeKey];
    const recordKey = `liaProfile:v2:${activeId}`;
    const profile = (await chrome.storage.local.get(recordKey))[recordKey];
    const settings = { ...profile.settings, bgType: "solid", bgVal: "#123456" };
    delete settings.lastSolidColor;
    const legacyProfile = { ...profile, settings };
    await chrome.storage.local.set({
      [recordKey]: legacyProfile,
      "liaHotProfileRecord:v1": legacyProfile
    });
  });
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.locator("#bgColorInput")).toHaveValue("#123456");
  await liaPage.locator("#bgTypeSelect").selectOption("default");

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await expect(liaPage.locator("#bgColorInput")).toHaveValue("#123456");
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(18, 52, 86)");
});

test("an uploaded background colors the loading canvas before atomic render", async ({ liaPage }) => {
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64"
  );
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("upload");
  await liaPage.locator("#bgUploadInput").setInputFiles({
    name: "startup-color.png",
    mimeType: "image/png",
    buffer: png
  });
  await expect.poll(() => liaPage.evaluate(() => document.querySelector("#backgroundImageLayer").style.backgroundImage))
    .toContain("blob:");
  await expect.poll(() => liaPage.evaluate(async () => {
    const stored = await chrome.storage.local.get(null);
    const profile = Object.entries(stored)
      .find(([key]) => key.startsWith("liaProfile:v2:"))?.[1];
    return profile?.settings?.bgColorHint || "";
  })).toMatch(/^#[\da-f]{6}$/i);
  const colorHint = await liaPage.evaluate(async () => {
    const stored = await chrome.storage.local.get(null);
    const profile = Object.entries(stored)
      .find(([key]) => key.startsWith("liaProfile:v2:"))?.[1];
    return profile.settings.bgColorHint;
  });

  await liaPage.addInitScript(() => {
    globalThis.__liaStartupColorObservation = null;
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.target !== document.body) continue;
        const controlBar = document.querySelector("#controlBar");
        if (!controlBar?.classList.contains("is-loading")) continue;
        const color = document.body.style.backgroundColor;
        if (color && !globalThis.__liaStartupColorObservation) {
          globalThis.__liaStartupColorObservation = { color, loading: true };
        }
      }
    }).observe(document, {
      attributes: true,
      attributeFilter: ["style"],
      subtree: true
    });
  });
  await liaPage.reload({ waitUntil: "domcontentloaded" });

  const normalizedColorHint = await liaPage.evaluate((color) => {
    const probe = document.createElement("div");
    probe.style.backgroundColor = color;
    return probe.style.backgroundColor;
  }, colorHint);
  await expect.poll(() => liaPage.evaluate(() => globalThis.__liaStartupColorObservation))
    .toEqual({ color: normalizedColorHint, loading: true });
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
});

test("large backgrounds gain and reuse display-sized derivatives across viewport growth", async ({ liaPage }) => {
  const pngBase64 = await liaPage.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2400;
    canvas.height = 1350;
    const context = canvas.getContext("2d");
    const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, "#17324d");
    gradient.addColorStop(0.5, "#769bb8");
    gradient.addColorStop(1, "#d7b47a");
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png").split(",", 2)[1];
  });
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("upload");
  await liaPage.locator("#bgUploadInput").setInputFiles({
    name: "large-background.png",
    mimeType: "image/png",
    buffer: Buffer.from(pngBase64, "base64")
  });

  const derivativeKey = "liaBackgroundDerivativeMetadata:v1";
  await expect.poll(() => liaPage.evaluate(async (key) => {
    const stored = await chrome.storage.local.get(key);
    return Object.values(stored[key] || {})[0] || null;
  }, derivativeKey)).not.toBeNull();
  const initialDerivative = await liaPage.evaluate(async (key) => {
    const stored = await chrome.storage.local.get(key);
    return Object.values(stored[key] || {})[0];
  }, derivativeKey);
  expect(initialDerivative.width).toBeLessThan(2400);
  expect(initialDerivative.height).toBeLessThan(1350);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect.poll(() => liaPage.evaluate(() => state.displayedBackgroundDerivative))
    .toMatchObject({ width: initialDerivative.width, height: initialDerivative.height });

  await liaPage.setViewportSize({ width: 1600, height: 1000 });
  await expect.poll(() => liaPage.evaluate(async ({ key, oldWidth, oldHeight }) => {
    const stored = await chrome.storage.local.get(key);
    const entry = Object.values(stored[key] || {})[0];
    return entry && (entry.width > oldWidth || entry.height > oldHeight) ? entry : null;
  }, {
    key: derivativeKey,
    oldWidth: initialDerivative.width,
    oldHeight: initialDerivative.height
  })).not.toBeNull();
  const upgradedDerivative = await liaPage.evaluate(async (key) => {
    const stored = await chrome.storage.local.get(key);
    return Object.values(stored[key] || {})[0];
  }, derivativeKey);
  await expect.poll(() => liaPage.evaluate(() => state.displayedBackgroundDerivative))
    .toMatchObject({
      width: upgradedDerivative.width,
      height: upgradedDerivative.height
    });
});

test("the CSS theme neutral covers the canvas before the inline startup color is known", async ({ liaPage }) => {
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  const colors = await liaPage.evaluate(() => {
    const inline = document.body.style.backgroundColor;
    document.body.style.backgroundColor = "";
    const withoutInline = getComputedStyle(document.body).backgroundColor;
    const probe = document.createElement("div");
    probe.style.backgroundColor = getComputedStyle(document.documentElement)
      .getPropertyValue("--bg");
    document.body.append(probe);
    const expectedNeutral = getComputedStyle(probe).backgroundColor;
    probe.remove();
    document.body.style.backgroundColor = inline;
    return {
      withoutInline,
      expectedNeutral,
      restored: getComputedStyle(document.body).backgroundColor
    };
  });

  expect(colors.withoutInline).toBe(colors.expectedNeutral);
  expect(colors.restored).not.toBe("rgba(0, 0, 0, 0)");
});

test("the background image lives on a dedicated fixed layer below the texture overlay", async ({ liaPage }) => {
  const layer = await liaPage.evaluate(() => {
    const element = document.querySelector("#backgroundImageLayer");
    if (!element) return null;
    const style = getComputedStyle(element);
    const bodyStyle = getComputedStyle(document.body);
    return {
      present: true,
      position: style.position,
      inset: [style.top, style.right, style.bottom, style.left],
      zIndex: style.zIndex,
      pointerEvents: style.pointerEvents,
      bodyBackgroundImage: bodyStyle.backgroundImage
    };
  });
  expect(layer).toEqual({
    present: true,
    position: "fixed",
    inset: ["0px", "0px", "0px", "0px"],
    zIndex: "-2",
    pointerEvents: "none",
    bodyBackgroundImage: "none"
  });
});

test("icon sizing stays live while centered-grid position easing is suppressed", async ({ liaPage }) => {
  const resizeState = await liaPage.evaluate(async () => {
    const slider = document.querySelector("#iconSizeSlider");
    const grid = document.querySelector("#grid");
    const tile = document.querySelector(".tile");
    const icon = document.querySelector(".icon-art");
    slider.value = "100";
    slider.dispatchEvent(new Event("input", { bubbles: true }));

    const immediate = {
      resizing: grid.classList.contains("is-resizing-icons"),
      tileTransitionProperties: getComputedStyle(tile).transitionProperty,
      iconWidth: getComputedStyle(icon).width
    };
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const afterFirstFrame = grid.classList.contains("is-resizing-icons");
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const afterSecondFrame = grid.classList.contains("is-resizing-icons");
    return { immediate, afterFirstFrame, afterSecondFrame };
  });

  expect(resizeState.immediate).toEqual({
    resizing: true,
    tileTransitionProperties: "box-shadow, opacity",
    iconWidth: "100px"
  });
  expect(resizeState.afterFirstFrame).toBe(true);
  expect(resizeState.afterSecondFrame).toBe(false);
});

test("grid dimensions preview without moving live items and commit on release", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  const grid = liaPage.locator("#grid");
  const searchWidget = liaPage.locator("#searchWidget");
  const columnsInput = liaPage.locator("#columnsInput");
  const gridBefore = await grid.boundingBox();
  const searchBefore = await searchWidget.boundingBox();

  await columnsInput.evaluate((slider) => {
    slider.value = "5";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });

  await expect(grid).toHaveClass(/is-dimension-previewing/);
  await expect(grid).not.toHaveClass(/is-dimension-preview-invalid/);
  await expect(liaPage.locator("#gridDimensionStatus"))
    .toHaveText("Releasing will move 3 shortcuts and Search.");
  expect(await grid.boundingBox()).toEqual(gridBefore);
  expect(await searchWidget.boundingBox()).toEqual(searchBefore);
  await expect.poll(() => grid.evaluate((element) => (
    getComputedStyle(element, "::before").opacity
  ))).toBe("1");
  expect(await grid.evaluate((element) => (
    Number.parseFloat(getComputedStyle(element, "::before").width)
      < element.getBoundingClientRect().width
  ))).toBe(true);
  // The preview frames the candidate 5-column grid, centered on the live grid.
  const dimensionPreview = await grid.evaluate((element) => {
    const { cell, gap } = gridMetrics();
    const style = getComputedStyle(element, "::before");
    const candidateWidth = 5 * cell + 4 * gap;
    const currentWidth = state.settings.columns * cell + (state.settings.columns - 1) * gap;
    const currentHeight = state.settings.rows * cell + (state.settings.rows - 1) * gap;
    return {
      actual: {
        left: Number.parseFloat(style.left),
        width: Number.parseFloat(style.width),
        height: Number.parseFloat(style.height),
        top: Number.parseFloat(style.top)
      },
      expected: {
        left: (currentWidth - candidateWidth) / 2 - gap / 2,
        width: candidateWidth + gap,
        height: currentHeight + gap,
        top: -gap / 2
      }
    };
  });
  expect(dimensionPreview.actual).toEqual(dimensionPreview.expected);

  await columnsInput.evaluate((slider) => {
    slider.dispatchEvent(new Event("change", { bubbles: true }));
  });

  await expect(grid).not.toHaveClass(/is-dimension-previewing/);
  await expect(liaPage.locator("#gridDimensionStatus")).toBeHidden();
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings.columns).toBe(5);
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget.x).toBe(0);
  expect((await grid.boundingBox()).width).toBeLessThan(gridBefore.width);
});

test("grid dimension preview clears when the slider returns to its starting value", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  const grid = liaPage.locator("#grid");
  const columnsInput = liaPage.locator("#columnsInput");
  const committedColumns = await columnsInput.inputValue();

  await columnsInput.evaluate((slider) => {
    slider.value = String(Number(slider.value) - 1);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(grid).toHaveClass(/is-dimension-previewing/);

  await columnsInput.evaluate((slider, value) => {
    slider.value = value;
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  }, committedColumns);

  await expect(grid).toHaveClass(/is-dimension-previewing/);
  await columnsInput.dispatchEvent("pointerup");

  await expect(grid).not.toHaveClass(/is-dimension-previewing/);
  await expect(grid).not.toHaveClass(/is-dimension-preview-invalid/);
  await expect(liaPage.locator("#gridDimensionStatus")).toBeHidden();
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings.columns)
    .toBe(Number(committedColumns));
});

test("control bar auto-hide can be enabled, disabled, and persists", async ({ liaPage }) => {
  const controlBar = liaPage.locator("#controlBar");

  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Auto-hide control bar" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#autoHideControlBarToggle")).toBeChecked();
  await expect(controlBar).toHaveClass(/is-auto-hiding/);

  await liaPage.locator("#settingsButton").click();
  await liaPage.mouse.move(0, 0);
  await expect(controlBar).not.toHaveClass(/is-revealed/);

  await liaPage.addInitScript(() => {
    window.__controlBarWasVisibleWhenReady = null;
    new MutationObserver((mutations, observer) => {
      const bar = document.querySelector("#controlBar");
      if (!bar || bar.classList.contains("is-loading")) return;
      const rect = bar.getBoundingClientRect();
      const visibleWidth = Math.max(
        0,
        Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0)
      );
      window.__controlBarWasVisibleWhenReady = visibleWidth > 2;
      observer.disconnect();
    }).observe(document, {
      attributes: true,
      attributeFilter: ["class"],
      childList: true,
      subtree: true
    });
  });
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#autoHideControlBarToggle")).toBeChecked();
  await expect(controlBar).toHaveClass(/is-auto-hiding/);
  await expect(controlBar).not.toHaveClass(/is-revealed/);
  await expect.poll(() => liaPage.evaluate(() => window.__controlBarWasVisibleWhenReady)).toBe(false);

  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Auto-hide control bar" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#autoHideControlBarToggle")).not.toBeChecked();
  await expect(controlBar).not.toHaveClass(/is-auto-hiding/);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#autoHideControlBarToggle")).not.toBeChecked();
  await expect(controlBar).not.toHaveClass(/is-auto-hiding/);
});

test('external auto-hide preference updates the second installed-extension tab', async ({ liaPage, context }) => {
  const second = await context.newPage();
  await second.goto(liaPage.url());
  await second.locator('#controlBar:not(.is-loading)').waitFor();
  await liaPage.evaluate(() => storageSet(AUTO_HIDE_CONTROL_BAR_KEY, true));
  await expect.poll(() => second.evaluate(() => state.autoHideControlBar)).toBe(true);
  await liaPage.evaluate(() => storageSet(AUTO_HIDE_CONTROL_BAR_KEY, false));
  await expect.poll(() => second.evaluate(() => state.autoHideControlBar)).toBe(false);
});

test("control bar position supports every edge, centers flyouts, and persists", async ({
  liaPage
}) => {
  const controlBar = liaPage.locator("#controlBar");
  const settingsMenu = liaPage.locator("#settingsMenu");
  await liaPage.locator("#settingsButton").click();

  for (const position of ["right", "left", "top", "bottom"]) {
    await liaPage.getByText(position[0].toUpperCase() + position.slice(1), { exact: true }).click();
    await expect(controlBar).toHaveAttribute("data-position", position);
    await expect(liaPage.getByRole("radio", {
      name: position[0].toUpperCase() + position.slice(1)
    })).toBeChecked();

    await expect.poll(() => liaPage.evaluate((currentPosition) => {
      const barRect = document.querySelector("#controlBar").getBoundingClientRect();
      const menuRect = document.querySelector("#settingsMenu").getBoundingClientRect();
      return currentPosition === "left" || currentPosition === "right"
        ? Math.abs(
          (menuRect.top + menuRect.bottom) / 2 - (barRect.top + barRect.bottom) / 2
        )
        : Math.abs(
          (menuRect.left + menuRect.right) / 2 - (barRect.left + barRect.right) / 2
        );
    }, position)).toBeLessThan(0.6);

    const geometry = await liaPage.evaluate(() => {
      const bar = document.querySelector("#controlBar");
      const menu = document.querySelector("#settingsMenu");
      const barRect = bar.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      return {
        direction: getComputedStyle(bar).flexDirection,
        bar: {
          top: barRect.top,
          right: barRect.right,
          bottom: barRect.bottom,
          left: barRect.left
        },
        menu: {
          top: menuRect.top,
          right: menuRect.right,
          bottom: menuRect.bottom,
          left: menuRect.left
        }
      };
    });

    expect(geometry.direction).toBe(position === "left" || position === "right" ? "column" : "row");
    if (position === "left") expect(geometry.menu.left).toBeGreaterThan(geometry.bar.right);
    if (position === "right") expect(geometry.menu.right).toBeLessThan(geometry.bar.left);
    if (position === "top") expect(geometry.menu.top).toBeGreaterThan(geometry.bar.bottom);
    if (position === "bottom") expect(geometry.menu.bottom).toBeLessThan(geometry.bar.top);

    await liaPage.locator("#widgetsButton").click();
    await expect(settingsMenu).toBeHidden();
    await expect(liaPage.locator("#widgetsMenu")).toBeVisible();
    const widgetGeometry = await liaPage.evaluate((currentPosition) => {
      const barRect = document.querySelector("#controlBar").getBoundingClientRect();
      const menuRect = document.querySelector("#widgetsMenu").getBoundingClientRect();
      return currentPosition === "left" || currentPosition === "right"
        ? {
            centers: Math.abs((menuRect.top + menuRect.bottom) / 2 - (barRect.top + barRect.bottom) / 2),
            separated: currentPosition === "left"
              ? menuRect.left > barRect.right
              : menuRect.right < barRect.left
          }
        : {
            centers: Math.abs((menuRect.left + menuRect.right) / 2 - (barRect.left + barRect.right) / 2),
            separated: currentPosition === "top"
              ? menuRect.top > barRect.bottom
              : menuRect.bottom < barRect.top
          };
    }, position);
    expect(widgetGeometry.centers).toBeLessThan(0.6);
    expect(widgetGeometry.separated).toBe(true);
    await liaPage.keyboard.press("Escape");
    await expect(liaPage.locator("#widgetsMenu")).toBeHidden();
    await expect(liaPage.locator("#widgetsButton")).toBeFocused();
    await liaPage.locator("#settingsButton").click();
  }

  await expect.poll(async () => liaPage.evaluate(async () => {
    const stored = await chrome.storage.local.get("liaControlBarPosition:v1");
    return stored["liaControlBarPosition:v1"];
  })).toBe("bottom");

  await liaPage.locator(".settings-row")
    .filter({ hasText: "Enable profiles" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#profilesContainer")).toBeVisible();
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#profilesButton").click();
  const profileFlyoutGeometry = await liaPage.evaluate(() => {
    const barRect = document.querySelector("#controlBar").getBoundingClientRect();
    const menuRect = document.querySelector("#profilesMenu").getBoundingClientRect();
    return {
      barCenter: (barRect.left + barRect.right) / 2,
      barTop: barRect.top,
      menuCenter: (menuRect.left + menuRect.right) / 2,
      menuBottom: menuRect.bottom
    };
  });
  expect(profileFlyoutGeometry.menuCenter).toBeCloseTo(profileFlyoutGeometry.barCenter, 0);
  expect(profileFlyoutGeometry.menuBottom).toBeLessThan(profileFlyoutGeometry.barTop);
  await liaPage.locator("#profilesButton").click();
  await liaPage.locator("#settingsButton").click();

  await liaPage.locator(".settings-row")
    .filter({ hasText: "Auto-hide control bar" })
    .locator("label.switch")
    .click();
  await liaPage.locator("#settingsButton").click();
  await liaPage.mouse.move(0, 0);
  await expect(controlBar).not.toHaveClass(/is-revealed/);
  await revealControls(liaPage);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(controlBar).toHaveAttribute("data-position", "bottom");
  await expect(liaPage.locator('input[name="controlBarPosition"][value="bottom"]')).toBeChecked();
});

test("dragging shortcuts into edge cells uses the full visible drop area and persists", async ({ liaPage }) => {
  const chromiumTile = liaPage.locator(".tile").filter({ hasText: "Google" });
  const mdnTile = liaPage.locator(".tile").filter({ hasText: "YouTube" });
  const chromiumStart = await chromiumTile.boundingBox();
  const mdnStart = await mdnTile.boundingBox();
  const gridBox = await liaPage.locator("#grid").boundingBox();
  expect(chromiumStart).not.toBeNull();
  expect(mdnStart).not.toBeNull();
  expect(gridBox).not.toBeNull();

  await liaPage.mouse.move(
    mdnStart.x + mdnStart.width / 2,
    mdnStart.y + mdnStart.height / 2
  );
  await liaPage.mouse.down();
  await liaPage.mouse.move(
    chromiumStart.x + chromiumStart.width / 4,
    chromiumStart.y + chromiumStart.height / 2,
    { steps: 8 }
  );
  await liaPage.mouse.up();

  await expect.poll(async () => (await mdnTile.boundingBox()).x)
    .toBeCloseTo(chromiumStart.x, 0);
  await expect.poll(async () => (await chromiumTile.boundingBox()).x)
    .toBeCloseTo(mdnStart.x, 0);

  const chromiumAfterSwap = await chromiumTile.boundingBox();
  expect(chromiumAfterSwap).not.toBeNull();
  await liaPage.mouse.move(
    chromiumAfterSwap.x + chromiumAfterSwap.width / 2,
    chromiumAfterSwap.y + chromiumAfterSwap.height / 2
  );
  await liaPage.mouse.down();
  await liaPage.mouse.move(
    gridBox.x + gridBox.width - chromiumAfterSwap.width / 4,
    chromiumAfterSwap.y + chromiumAfterSwap.height / 2,
    { steps: 8 }
  );
  await liaPage.mouse.up();

  await expect.poll(async () => (await chromiumTile.boundingBox()).x)
    .toBeCloseTo(gridBox.x + gridBox.width - chromiumAfterSwap.width, 0);
  await expect.poll(async () => {
    const profile = await readActiveProfile(liaPage);
    return profile.tiles
      .filter(({ title }) => title === "Google" || title === "YouTube")
      .map(({ title, x, y }) => ({ title, x, y }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }).toEqual([
    { title: "Google", x: 10, y: 3 },
    { title: "YouTube", x: 3, y: 3 }
  ]);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  const chromiumReloaded = await liaPage.locator(".tile").filter({ hasText: "Google" }).boundingBox();
  const mdnReloaded = await liaPage.locator(".tile").filter({ hasText: "YouTube" }).boundingBox();
  expect(chromiumReloaded.x).toBeCloseTo(gridBox.x + gridBox.width - chromiumAfterSwap.width, 0);
  expect(mdnReloaded.x).toBeCloseTo(chromiumStart.x, 0);
});

test("shortcut dragging reveals the grid and reports valid, blocked, and outside targets", async ({ liaPage }) => {
  const grid = liaPage.locator("#grid");
  const mdnTile = liaPage.locator(".tile").filter({ hasText: "Wikipedia" });
  const tileBox = await mdnTile.boundingBox();
  const gridBox = await grid.boundingBox();
  const metrics = await grid.evaluate((element) => {
    const styles = getComputedStyle(document.documentElement);
    return {
      cell: Number.parseFloat(styles.getPropertyValue("--cell")),
      gap: Number.parseFloat(styles.getPropertyValue("--gap")),
      overlayInset: Number.parseFloat(getComputedStyle(element, "::before").left)
    };
  });
  const stride = metrics.cell + metrics.gap;
  expect(metrics.overlayInset).toBe(metrics.gap / -2);
  expect(tileBox).not.toBeNull();
  expect(gridBox).not.toBeNull();

  await liaPage.mouse.move(
    tileBox.x + tileBox.width / 2,
    tileBox.y + tileBox.height / 2
  );
  await liaPage.mouse.down();
  await liaPage.mouse.move(
    gridBox.x + 6 * stride + tileBox.width / 2,
    gridBox.y + tileBox.height / 2,
    { steps: 4 }
  );

  await expect(grid).toHaveClass(/is-drop-previewing/);
  await expect(grid).toHaveClass(/has-drop-target/);
  await expect(grid).not.toHaveClass(/has-invalid-drop-target/);
  await expect.poll(
    () => grid.evaluate((element) => getComputedStyle(element, "::before").opacity)
  ).toBe("1");
  await expect(grid).toHaveCSS("--drop-preview-x", `${6 * stride}px`);
  expect(await grid.evaluate((element) => {
    const preview = getComputedStyle(element, "::after");
    return {
      boxSizing: preview.boxSizing,
      width: preview.width,
      height: preview.height
    };
  })).toEqual({
    boxSizing: "border-box",
    width: `${metrics.cell}px`,
    height: `${metrics.cell}px`
  });

  await liaPage.mouse.move(
    gridBox.x + 3 * stride + tileBox.width / 2,
    gridBox.y + 2 * stride + tileBox.height / 2,
    { steps: 4 }
  );
  await expect(grid).toHaveClass(/has-invalid-drop-target/);
  expect(await grid.evaluate((element) => getComputedStyle(element, "::after").left))
    .toBe(`${3 * stride}px`);
  expect(await grid.evaluate((element) => getComputedStyle(element, "::after").top))
    .toBe(`${2 * stride}px`);

  await liaPage.mouse.move(gridBox.x - 8, gridBox.y + tileBox.height / 2, { steps: 4 });
  await expect(grid).toHaveClass(/is-drop-outside/);
  await expect(grid).not.toHaveClass(/has-drop-target/);

  await liaPage.mouse.move(
    gridBox.x + 2 * stride + tileBox.width / 2,
    gridBox.y + stride + tileBox.height / 2,
    { steps: 4 }
  );
  await expect(grid).toHaveClass(/has-drop-target/);
  await expect(grid).not.toHaveClass(/has-invalid-drop-target/);
  await liaPage.mouse.up();

  await expect(grid).not.toHaveClass(/is-drop-previewing/);
  expect(await grid.evaluate((element) => getComputedStyle(element, "::after").left))
    .toBe(`${2 * stride}px`);
  expect(await grid.evaluate((element) => getComputedStyle(element, "::after").top))
    .toBe(`${stride}px`);
  await expect.poll(async () => (await mdnTile.boundingBox()).x)
    .toBeCloseTo(gridBox.x + 2 * stride, 0);
  await expect.poll(async () => (await mdnTile.boundingBox()).y)
    .toBeCloseTo(gridBox.y + stride, 0);

  await liaPage.setViewportSize({ width: 760, height: 720 });
  await expect.poll(() => grid.evaluate((element) => {
    const root = getComputedStyle(document.documentElement);
    return {
      gap: Number.parseFloat(root.getPropertyValue("--gap")),
      overlayInset: Number.parseFloat(getComputedStyle(element, "::before").left)
    };
  })).toEqual({ gap: 6, overlayInset: -3 });
});

test("a same-profile refresh restores and cancels an active shortcut drag", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").first();
  const original = await tile.boundingBox();
  await liaPage.mouse.move(original.x + 30, original.y + 30);
  await liaPage.mouse.down();
  await liaPage.mouse.move(original.x + 170, original.y + 30, { steps: 5 });
  await expect(tile).toHaveClass(/dragging/);
  await liaPage.evaluate(() => commitProfileView(state.activeProfile, prepareProfileView(state.activeProfile)));
  await expect(tile).not.toHaveClass(/dragging/);
  await expect.poll(async () => (await tile.boundingBox()).x).toBeCloseTo(original.x, 1);
  await expect.poll(async () => (await tile.boundingBox()).y).toBeCloseTo(original.y, 1);
  await liaPage.mouse.move(1, 1);
  await liaPage.mouse.up();
  expect(await liaPage.evaluate(() => state.dragging)).toBeNull();
});

test("releasing a shortcut outside the grid leaves the next details click usable", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").first();
  const bounds = await tile.boundingBox();
  await liaPage.mouse.move(bounds.x + 30, bounds.y + 30);
  await liaPage.mouse.down();
  await liaPage.mouse.move(1, 1, { steps: 8 });
  await liaPage.mouse.up();
  await expect(tile).not.toHaveClass(/dragging/);
  await tile.hover();
  await tile.locator(".tile-edit").click();
  await expect(liaPage.locator("#tileDialog")).toBeVisible();
});

test("Escape cancels a shortcut drag and restores its position", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").first();
  const original = await tile.boundingBox();
  await liaPage.mouse.move(original.x + 30, original.y + 30);
  await liaPage.mouse.down();
  await liaPage.mouse.move(original.x + 180, original.y + 30, { steps: 5 });
  await liaPage.keyboard.press("Escape");
  await expect(tile).not.toHaveClass(/dragging/);
  await expect.poll(async () => (await tile.boundingBox()).x).toBeCloseTo(original.x, 1);
  await liaPage.mouse.move(1, 1);
  await liaPage.mouse.up();
});

test("Escape after a short drag suppresses the release click over the original shortcut", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").first();
  const bounds = await tile.boundingBox();
  await tile.locator(".tile-link").evaluate(link => {
    globalThis.shortcutClicks = 0;
    link.addEventListener("click", event => { event.preventDefault(); globalThis.shortcutClicks++; });
  });
  await liaPage.mouse.move(bounds.x + 30, bounds.y + 30);
  await liaPage.mouse.down();
  await liaPage.mouse.move(bounds.x + 40, bounds.y + 30);
  await expect(tile).toHaveClass(/dragging/);
  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
  expect(await liaPage.evaluate(() => globalThis.shortcutClicks)).toBe(0);
  await tile.hover();
  await tile.locator(".tile-edit").click();
  await expect(liaPage.locator("#tileDialog")).toBeVisible();
});

test("search dragging previews its full footprint and shortcuts that will relocate", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    await saveTiles(state.tiles.map((tile, index) => ({ ...tile, x: index, y: 0 })));
    renderTiles();
  });
  const grid = liaPage.locator("#grid");
  const searchWidget = liaPage.locator("#searchWidget");
  const searchHandle = liaPage.locator("#searchConfigButton");
  const widgetBox = await searchWidget.boundingBox();
  const handleBox = await searchHandle.boundingBox();
  const gridBox = await grid.boundingBox();
  const searchWidth = await searchWidget.evaluate((element) => element.offsetWidth);
  const searchHeight = await searchWidget.evaluate((element) => element.offsetHeight);
  expect(widgetBox).not.toBeNull();
  expect(handleBox).not.toBeNull();
  expect(gridBox).not.toBeNull();

  const handleCenter = {
    x: handleBox.x + handleBox.width / 2,
    y: handleBox.y + handleBox.height / 2
  };
  await liaPage.mouse.move(handleCenter.x, handleCenter.y);
  await liaPage.mouse.down();
  await liaPage.mouse.move(
    handleCenter.x + gridBox.x - widgetBox.x,
    handleCenter.y + gridBox.y - widgetBox.y,
    { steps: 8 }
  );

  await expect(grid).toHaveClass(/is-drop-previewing/);
  await expect(grid).toHaveClass(/has-drop-target/);
  await expect(grid).not.toHaveClass(/has-invalid-drop-target/);
  await expect(grid).toHaveCSS("--drop-preview-width", `${searchWidth}px`);
  await expect(grid).toHaveCSS("--drop-preview-x", "0px");
  await expect(grid).toHaveCSS("--drop-preview-y", "0px");
  expect(await grid.evaluate((element) => {
    const preview = getComputedStyle(element, "::after");
    return { width: preview.width, height: preview.height };
  })).toEqual({
    width: `${searchWidth}px`,
    height: `${searchHeight}px`
  });
  await expect(liaPage.locator(".tile.will-relocate")).toHaveCount(5);
  await liaPage.mouse.up();

  await expect(grid).not.toHaveClass(/is-drop-previewing/);
  await expect(liaPage.locator(".tile.will-relocate")).toHaveCount(0);
  await expect(searchWidget).toHaveCSS("--search-x", "0px");
  await expect(searchWidget).toHaveCSS("--search-y", "0px");
});

test("a profile switch cancels both widget drag snapshots without saving their destinations", async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const source = state.activeProfileId;
    await handleAddProfile();
    const destination = state.activeProfileId;
    await switchProfile(source);
    const searchBefore = { ...state.searchWidget };
    handleSearchPointerDown({ button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    handleSearchPointerMove({ pointerId: 1, clientX: 100, clientY: 0, preventDefault() {} });
    await switchProfile(destination);
    await handleSearchPointerUp({ pointerId: 1, clientX: 100, clientY: 0, preventDefault() {} });
    await persistWidgetLayout(profile => ({ notesWidget: { ...profile.notesWidget, enabled: true } }));
    const notesBefore = { ...state.notesWidget };
    handleNotesPointerDown({ button: 0, pointerId: 2, clientX: 0, clientY: 0 });
    handleNotesPointerMove({ pointerId: 2, clientX: 100, clientY: 0 });
    await switchProfile(source);
    await handleNotesPointerUp({ pointerId: 2, clientX: 100, clientY: 0, preventDefault() {} });
    const storedSearch = (await storageGet(profileRecordKey(source))).searchWidget;
    const storedNotes = (await storageGet(profileRecordKey(destination))).notesWidget;
    return { searchCancelled: state.searchDragging === null, notesCancelled: state.notesDragging === null,
      searchUnmoved: storedSearch.x === searchBefore.x && storedSearch.y === searchBefore.y,
      notesUnmoved: storedNotes.x === notesBefore.x && storedNotes.y === notesBefore.y };
  });
  expect(result).toEqual({ searchCancelled: true, notesCancelled: true, searchUnmoved: true, notesUnmoved: true });
});

test("profiles preserve independent shortcut collections", async ({ liaPage }) => {
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Enable profiles" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#enableProfilesToggle")).toBeChecked();
  await expect(liaPage.locator("#profilesContainer")).toBeVisible();

  await liaPage.locator("#profilesButton").click();
  await liaPage.locator("#addProfileButton").click();
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
  await expect(liaPage.locator(".tile")).toHaveCount(0);

  await addShortcut(liaPage, "profile-two.test", "Profile two shortcut");
  await revealControls(liaPage);
  await liaPage.locator("#profilesButton").click();
  await liaPage.getByRole("button", { name: "Default", exact: true }).click();
  await expect(liaPage.locator(".tile")).toHaveCount(5);

  await revealControls(liaPage);
  await liaPage.locator("#profilesButton").click();
  await liaPage.getByRole("button", { name: "Profile 2", exact: true }).click();
  await expect(liaPage.getByText("Profile two shortcut", { exact: true })).toBeVisible();

  const mirror = await liaPage.evaluate(async () => {
    const activeId = (await chrome.storage.local.get("liaActiveProfileId:v1"))["liaActiveProfileId:v1"];
    const recordKey = `liaProfile:v2:${activeId}`;
    const stored = await chrome.storage.local.get([recordKey, "liaHotProfileRecord:v1"]);
    return {
      activeId,
      canonical: stored[recordKey],
      hot: stored["liaHotProfileRecord:v1"]
    };
  });
  expect(mirror.hot).toEqual(mirror.canonical);
  expect(mirror.hot.id).toBe(mirror.activeId);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
  await expect(liaPage.getByText("Profile two shortcut", { exact: true })).toBeVisible();
});

test('duplicating the active profile includes its latest Notes draft', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const sourceId = state.activeProfileId;
    state.notesDraft = 'Copy this latest draft';
    state.notesDraftRevision++;
    await handleDuplicateProfile(sourceId);
    const source = await storageGet(profileRecordKey(sourceId));
    const copy = await storageGet(profileRecordKey(state.activeProfileId));
    return { sourceText: source.notesWidget.text, copyText: copy.notesWidget.text, copied: copy.id !== sourceId };
  });
  expect(result).toEqual({ sourceText: 'Copy this latest draft', copyText: 'Copy this latest draft', copied: true });
});

test("profile duplication waits for a queued rename", async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const id = state.activeProfileId;
    let release, entered;
    const started = new Promise(resolve => { entered = resolve; });
    const blocker = enqueueProfileIndexMutation(async () => {
      entered();
      await new Promise(resolve => { release = resolve; });
    });
    await started;
    const renaming = renameProfile(id, "Renamed profile");
    const copying = handleDuplicateProfile(id);
    release();
    await Promise.all([blocker, renaming, copying]);
    return state.activeProfile.name;
  });
  expect(result).toBe("Renamed profile copy");
});

test("the default-on Option or Alt number shortcut can be disabled and remains safe", async ({ liaPage }) => {
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.locator("#profileKeyboardShortcutsToggle")).toBeDisabled();
  await expect(liaPage.locator("#profileKeyboardShortcutsToggle")).toBeChecked();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Enable profiles" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#profileKeyboardShortcutsToggle")).toBeEnabled();
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#profilesButton").click();
  await liaPage.locator("#addProfileButton").click();
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");

  await liaPage.keyboard.press("Alt+Digit1");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Default");
  await liaPage.keyboard.press("Alt+Digit2");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");

  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Switch profiles with" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#profileKeyboardShortcutsToggle")).not.toBeChecked();
  await expect.poll(async () => liaPage.evaluate(async () => {
    const stored = await chrome.storage.local.get("liaProfileKeyboardShortcuts:v1");
    return stored["liaProfileKeyboardShortcuts:v1"];
  })).toBe(false);
  await liaPage.locator("#settingsButton").click();

  await liaPage.keyboard.press("Alt+Digit1");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");

  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Switch profiles with" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#profileKeyboardShortcutsToggle")).toBeChecked();
  await liaPage.locator("#settingsButton").click();

  await liaPage.locator("#searchInput").focus();
  await liaPage.keyboard.press("Alt+Digit1");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
  await liaPage.locator("#searchInput").blur();

  await liaPage.keyboard.press("Alt+Digit1");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Default");
  await expect(liaPage.locator(".tile")).toHaveCount(5);

  await revealControls(liaPage);
  await liaPage.locator("#addTileButton").click();
  await liaPage.getByRole("button", { name: "Cancel" }).focus();
  await liaPage.keyboard.press("Alt+Digit2");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Default");
  await liaPage.getByRole("button", { name: "Cancel" }).click();

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#profileKeyboardShortcutsToggle")).toBeChecked();
  await liaPage.keyboard.press("Alt+Digit2");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
});

test("a stale storage refresh cannot repaint the profile selected by keyboard", async ({ liaPage }) => {
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Enable profiles" })
    .locator("label.switch")
    .click();
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#profilesButton").click();
  await liaPage.locator("#addProfileButton").click();
  // Wait for the add/switch to Profile 2 to commit before issuing the
  // keyboard switch back; the aria-label updates atomically with
  // state.activeProfileId inside commitProfileView.
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
  await liaPage.keyboard.press("Alt+Digit1");
  await expect(liaPage.locator(".tile")).toHaveCount(5);

  await liaPage.evaluate(async () => {
    let releasePreload;
    const preloadGate = new Promise((resolve) => {
      releasePreload = resolve;
    });
    const originalPreloadActiveIcons = preloadActiveIcons;
    const originalCommitProfileView = commitProfileView;
    let shouldDelay = true;
    globalThis.__profileRaceCommits = [];
    globalThis.__releaseStaleProfilePreload = releasePreload;
    globalThis.__staleProfilePreloadEntered = false;
    globalThis.__staleProfilePreloadCompleted = false;
    preloadActiveIcons = async (...args) => {
      if (shouldDelay) {
        shouldDelay = false;
        globalThis.__staleProfilePreloadEntered = true;
        await preloadGate;
        const result = await originalPreloadActiveIcons(...args);
        globalThis.__staleProfilePreloadCompleted = true;
        return result;
      }
      return originalPreloadActiveIcons(...args);
    };
    commitProfileView = async (profile, view, options) => {
      const result = await originalCommitProfileView(profile, view, options);
      globalThis.__profileRaceCommits.push({
        profileId: profile.id,
        tileCount: view.tiles.length
      });
      return result;
    };

    const active = await chrome.storage.local.get("liaActiveProfileId:v1");
    const profileId = active["liaActiveProfileId:v1"];
    const recordKey = `liaProfile:v2:${profileId}`;
    const stored = await chrome.storage.local.get(recordKey);
    await chrome.storage.local.set({
      [recordKey]: { ...stored[recordKey], name: "Externally refreshed Default" }
    });
  });
  await expect.poll(() => liaPage.evaluate(() => (
    globalThis.__staleProfilePreloadEntered
  ))).toBe(true);

  await liaPage.keyboard.press("Alt+Digit2");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
  await expect(liaPage.locator(".tile")).toHaveCount(0);

  await liaPage.evaluate(() => globalThis.__releaseStaleProfilePreload());
  await expect.poll(() => liaPage.evaluate(() => (
    globalThis.__staleProfilePreloadCompleted
  ))).toBe(true);
  await expect.poll(() => liaPage.evaluate(() => (
    globalThis.__staleProfilePreloadCompleted
    && globalThis.__profileRaceCommits.every(({ tileCount }) => tileCount === 0)
    && document.querySelector("#profilesButton")?.getAttribute("aria-label") === "Profiles: Profile 2"
    && document.querySelectorAll(".tile").length === 0
  ))).toBe(true);

  const profileRecords = await liaPage.evaluate(async () => {
    const active = await chrome.storage.local.get("liaActiveProfileId:v1");
    const activeId = active["liaActiveProfileId:v1"];
    const records = {};
    for (const summary of state.profiles) {
      const recordKey = `liaProfile:v2:${summary.id}`;
      const stored = await chrome.storage.local.get(recordKey);
      records[summary.name] = {
        active: summary.id === activeId,
        tiles: (stored[recordKey]?.tiles || []).map((tile) => tile.title)
      };
    }
    return records;
  });
  expect(profileRecords["Profile 2"].active).toBe(true);
  expect(profileRecords["Profile 2"].tiles).toEqual([]);
  expect(profileRecords["Externally refreshed Default"].active).toBe(false);
  expect(profileRecords["Externally refreshed Default"].tiles).toEqual([
    "Google", "YouTube", "Wikipedia", "GitHub", "Reddit"
  ]);
});

for (const kind of ['summaries', 'view']) {
  for (const initiallyHidden of [true, false]) {
    test(`${kind} commits release the save queue with suspended frames (${initiallyHidden ? 'already hidden' : 'becomes hidden'})`, async ({ liaPage }) => {
      try {
        await liaPage.evaluate(async ({ kind, initiallyHidden }) => {
          const fixture = globalThis.hiddenCommitFixture = {
            originalRAF: requestAnimationFrame, originalCancel: cancelAnimationFrame,
            hidden: initiallyHidden, callback: null, result: null
          };
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => fixture.hidden ? 'hidden' : 'visible' });
          globalThis.requestAnimationFrame = fn => { fixture.callback = fn; return 99999; };
          globalThis.cancelAnimationFrame = () => {};
          const commit = enqueueActiveProfileSave(() => kind === 'summaries'
            ? commitExternalProfileSummaries(state.profiles)
            : commitProfileView(state.activeProfile, prepareProfileView(state.activeProfile)));
          await Promise.resolve(); await Promise.resolve();
          fixture.hidden = true;
          document.dispatchEvent(new Event('visibilitychange'));
          const save = saveTiles(state.tiles.map((tile, index) => index ? tile : { ...tile, title: 'After hidden commit' }));
          fixture.completion = Promise.all([commit, save]).then(() => {
            fixture.result = { settled: true, title: state.tiles[0].title };
          });
        }, { kind, initiallyHidden });
        await expect.poll(() => liaPage.evaluate(() => hiddenCommitFixture.result))
          .toEqual({ settled: true, title: 'After hidden commit' });
      } finally {
        await liaPage.evaluate(async () => {
          const fixture = globalThis.hiddenCommitFixture;
          if (!fixture) return;
          globalThis.requestAnimationFrame = fixture.originalRAF;
          globalThis.cancelAnimationFrame = fixture.originalCancel;
          delete document.visibilityState;
          fixture.callback?.();
          await fixture.completion;
          delete globalThis.hiddenCommitFixture;
        });
      }
    });
  }
}

test("an external active-profile preload cannot mix profile identity and content", async ({
  context,
  extensionId,
  liaPage
}) => {
  const secondPage = await context.newPage();
  await secondPage.goto(`chrome-extension://${extensionId}/newtab.html`);
  await secondPage.locator("#controlBar:not(.is-loading)").waitFor();

  await liaPage.evaluate(async () => {
    const activeKey = "liaActiveProfileId:v1";
    const indexKey = "liaProfilesIndex:v3";
    const hotKey = "liaHotProfileRecord:v1";
    const enabledKey = "liaProfilesEnabled:v1";
    const stored = await chrome.storage.local.get([activeKey, indexKey]);
    const activeId = stored[activeKey];
    const activeRecordKey = `liaProfile:v2:${activeId}`;
    const activeRecord = (await chrome.storage.local.get(activeRecordKey))[activeRecordKey];
    const profileB = {
      ...activeRecord,
      id: crypto.randomUUID(),
      name: "Profile 2",
      tiles: []
    };
    const profileC = {
      ...activeRecord,
      id: crypto.randomUUID(),
      name: "Profile 3",
      tiles: []
    };
    const summary = (profile) => ({
      id: profile.id,
      name: profile.name,
      metadataBytes: new TextEncoder().encode(JSON.stringify(profile)).length,
      assetRefs: []
    });
    await chrome.storage.local.set({
      [indexKey]: [summary(activeRecord), summary(profileB), summary(profileC)],
      [activeKey]: activeId,
      [enabledKey]: true,
      [hotKey]: activeRecord,
      [`liaProfile:v2:${profileB.id}`]: profileB,
      [`liaProfile:v2:${profileC.id}`]: profileC
    });
  });
  await Promise.all([liaPage.reload(), secondPage.reload()]);
  await Promise.all([
    liaPage.locator("#controlBar:not(.is-loading)").waitFor(),
    secondPage.locator("#controlBar:not(.is-loading)").waitFor()
  ]);

  await liaPage.evaluate(() => {
    let releasePreload;
    const preloadGate = new Promise((resolve) => { releasePreload = resolve; });
    const originalPreloadActiveIcons = preloadActiveIcons;
    let shouldDelay = true;
    globalThis.__externalSwitchPreloadEntered = false;
    globalThis.__releaseExternalSwitchPreload = releasePreload;
    preloadActiveIcons = async (...args) => {
      if (shouldDelay) {
        shouldDelay = false;
        globalThis.__externalSwitchPreloadEntered = true;
        await preloadGate;
      }
      return originalPreloadActiveIcons(...args);
    };
  });

  await secondPage.keyboard.press("Alt+Digit2");
  await expect(secondPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
  await expect.poll(() => liaPage.evaluate(() => globalThis.__externalSwitchPreloadEntered)).toBe(true);

  await liaPage.keyboard.press("Alt+Digit3");
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 3");
  await liaPage.evaluate(() => globalThis.__releaseExternalSwitchPreload());
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 3");

  const records = await liaPage.evaluate(async () => {
    const storedIndex = await chrome.storage.local.get("liaProfilesIndex:v3");
    const result = {};
    for (const profile of storedIndex["liaProfilesIndex:v3"]) {
      const key = `liaProfile:v2:${profile.id}`;
      const record = (await chrome.storage.local.get(key))[key];
      result[profile.name] = record.tiles.map((tile) => tile.title);
    }
    return result;
  });
  expect(records.Default).toEqual([
    "Google", "YouTube", "Wikipedia", "GitHub", "Reddit"
  ]);
  expect(records["Profile 2"]).toEqual([]);
  expect(records["Profile 3"]).toEqual([]);
});

test('a save started during destination preload finishes before the profile view commits', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const sourceId = state.activeProfileId;
    await handleAddProfile();
    const destinationId = state.activeProfileId;
    await switchProfile(sourceId);
    const originalPreload = preloadActiveIcons;
    const originalSave = saveProfileRecord;
    let releasePreload, startedPreload, releaseSave, startedSave;
    const preloadGate = new Promise(resolve => { releasePreload = resolve; });
    const preloadStarted = new Promise(resolve => { startedPreload = resolve; });
    const saveGate = new Promise(resolve => { releaseSave = resolve; });
    const saveStarted = new Promise(resolve => { startedSave = resolve; });
    preloadActiveIcons = async (...args) => { startedPreload(); await preloadGate; return originalPreload(...args); };
    saveProfileRecord = async (...args) => { startedSave(); await saveGate; return originalSave(...args); };
    try {
      const switching = switchProfile(destinationId);
      await preloadStarted;
      const saving = saveTiles(state.tiles.map((tile, index) => index ? tile : { ...tile, title: 'Saved during preload' }));
      await saveStarted;
      releasePreload();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      releaseSave();
      await Promise.all([switching, saving]);
      const source = await storageGet(profileRecordKey(sourceId));
      return { identity: state.activeProfileId === destinationId && state.activeProfile.id === destinationId,
        tiles: state.tiles.map(tile => tile.id).join(',') === state.activeProfile.tiles.map(tile => tile.id).join(','),
        saved: source.tiles[0].title };
    } finally { preloadActiveIcons = originalPreload; saveProfileRecord = originalSave; }
  });
  expect(result).toEqual({ identity: true, tiles: true, saved: 'Saved during preload' });
});

test("changes from one Lia tab synchronize into another", async ({ context, extensionId, liaPage }) => {
  const secondPage = await context.newPage();
  await secondPage.goto(`chrome-extension://${extensionId}/newtab.html`);
  await secondPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(secondPage.locator(".tile")).toHaveCount(5);

  await liaPage.locator("#settingsButton").click();
  await liaPage.getByText("Left", { exact: true }).click();
  await expect(secondPage.locator("#controlBar")).toHaveAttribute("data-position", "left");
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Enable profiles" })
    .locator("label.switch")
    .click();
  await expect(secondPage.locator("#profileKeyboardShortcutsToggle")).toBeEnabled();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Switch profiles with" })
    .locator("label.switch")
    .click();
  await expect(secondPage.locator("#profileKeyboardShortcutsToggle")).not.toBeChecked();

  await addShortcut(liaPage, "synchronized.test", "Synchronized shortcut");

  await expect(secondPage.locator(".tile")).toHaveCount(6);
  await expect(secondPage.getByText("Synchronized shortcut", { exact: true })).toBeVisible();
});

test("an invalid configuration import leaves the current profile untouched", async ({ liaPage }) => {
  let alertMessage = "";
  liaPage.once("dialog", async (dialog) => {
    alertMessage = dialog.message();
    await dialog.accept();
  });

  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#importExportButton").click();
  await liaPage.locator("#importConfigButton").click();
  await liaPage.locator("#importFileInput").setInputFiles({
    name: "invalid-lia-config.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"format":"not-lia","version":2}')
  });

  await expect.poll(() => alertMessage).not.toBe("");
  await expect(liaPage.locator(".tile")).toHaveCount(5);
});

test('configuration validators reject an invalid-input matrix without changing storage', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const profile = structuredClone(state.activeProfile);
    profile.searchWidget.enabled = false;
    profile.notesWidget.enabled = false;
    const baseline = { format: EXPORT_FORMAT, version: EXPORT_VERSION, type: 'config', assets: [],
      activeProfileId: profile.id, profiles: [profile] };
    const changes = [
      p => { p.version = 999; },
      p => { p.format = 'other'; },
      p => { p.profiles = []; },
      p => { p.profiles.push(structuredClone(p.profiles[0])); },
      p => { p.profiles[0].tiles[1].id = p.profiles[0].tiles[0].id; },
      p => { p.profiles[0].tiles[0].url = 'javascript:alert(1)'; },
      p => { p.profiles[0].tiles[0].x = 1000; },
      p => { Object.assign(p.profiles[0].tiles[1], { x: p.profiles[0].tiles[0].x, y: p.profiles[0].tiles[0].y }); },
      p => { p.profiles[0].searchWidget.customSearchUrl = 'https://example.test/?q=missing'; p.profiles[0].searchWidget.engine = 'custom'; },
      p => { p.assets = [{ id: 'asset-1', dataUrl: 'data:image/png;base64,AQID' }]; },
      p => { p.profiles[0].tiles[0].imageAssetId = 'asset-99'; },
      p => { p.profiles[0].notesWidget.text = 'x'.repeat(10001); }
    ];
    const before = JSON.stringify(await chrome.storage.local.get(null));
    const valid = validateConfigExport(baseline).profiles[0].id === profile.id;
    const rejected = changes.map(change => {
      const payload = structuredClone(baseline); change(payload);
      try { validateConfigExport(payload); return false; } catch { return true; }
    });
    return { valid, rejected, unchanged: before === JSON.stringify(await chrome.storage.local.get(null)) };
  });
  expect(result.valid).toBe(true);
  expect(result.rejected).toEqual(Array(12).fill(true));
  expect(result.unchanged).toBe(true);
});

test('configuration replacement wins over saves queued during asset preparation with reused IDs', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const incoming = structuredClone(state.activeProfile);
    incoming.settings.theme = 'dark';
    const config = {
      profiles: [incoming], activeProfileId: incoming.id, profilesEnabled: false,
      controlBarPosition: state.controlBarPosition, autoHideControlBar: false,
      profileKeyboardShortcutsEnabled: true
    };
    const original = externalizeProfilesAssets;
    let release, entered;
    const gate = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    externalizeProfilesAssets = async (...args) => { entered(); await gate; return original(...args); };
    try {
      const importing = applyImportedConfig(config);
      await started;
      state.settings.theme = 'light';
      const staleSave = saveSettings();
      const staleRename = renameProfile(incoming.id, 'Stale name');
      release();
      await Promise.all([importing, staleSave, staleRename]);
      const stored = await storageGet(profileRecordKey(incoming.id));
      return { live: state.settings.theme, stored: stored.settings.theme, name: stored.name, expectedName: incoming.name };
    } finally { externalizeProfilesAssets = original; }
  });
  expect(result.live).toBe('dark');
  expect(result.stored).toBe('dark');
  expect(result.name).toBe(result.expectedName);
});

test('confirmed configuration replacement works after reload with unopened inactive profiles', async ({ liaPage }) => {
  const payload = await liaPage.evaluate(async () => {
    await handleAddProfile();
    const profiles = structuredClone(await loadAllProfileRecords());
    profiles[0].tiles[0].title = 'Imported title';
    return { format: 'lia-export', version: 2, type: 'config', assets: [], profiles,
      activeProfileId: state.activeProfileId, profilesEnabled: true, controlBarPosition: state.controlBarPosition,
      autoHideControlBar: state.autoHideControlBar, profileKeyboardShortcutsEnabled: true };
  });
  await liaPage.reload();
  await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
  const result = await liaPage.evaluate(async payload => {
    const messages = [], originalAlert = alert, originalConfirm = confirm;
    globalThis.alert = message => messages.push(message);
    globalThis.confirm = () => true;
    try {
      importKind = 'config';
      await handleImportFile(new File([JSON.stringify(payload)], 'synthetic.json', { type: 'application/json' }));
      const stored = await storageGet(profileRecordKey(payload.profiles[0].id));
      return { messages, title: stored.tiles[0].title };
    } finally { globalThis.alert = originalAlert; globalThis.confirm = originalConfirm; }
  }, payload);
  expect(result).toEqual({ messages: ['Configuration imported.'], title: 'Imported title' });
});

test('a rejected asset-bearing configuration import writes no orphan asset batch', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const profile = structuredClone(state.activeProfile);
    profile.tiles[0].image = 'data:image/png;base64,synthetic';
    const before = await chrome.storage.local.get(null);
    const originalPrepare = prepareProfileAssetFromDataUrl, originalPersist = persistProfileStorage;
    prepareProfileAssetFromDataUrl = async () => ({ ref: profileAssetRef('synthetic-test', 1),
      storageKey: profileAssetStorageKey('synthetic-test'), dataUrlForStorage: 'synthetic bytes' });
    let combined = false;
    persistProfileStorage = async items => {
      combined = items[profileAssetStorageKey('synthetic-test')] === 'synthetic bytes'
        && items[profileRecordKey(profile.id)].tiles[0].image === profileAssetRef('synthetic-test', 1);
      throw namedError('StorageConflictError', 'Synthetic concurrent change', 'external-storage');
    };
    let error;
    try { await applyImportedConfig({ profiles: [profile], activeProfileId: profile.id }); }
    catch (failure) { error = failure.name; }
    finally { prepareProfileAssetFromDataUrl = originalPrepare; persistProfileStorage = originalPersist; }
    return { error, combined, unchanged: JSON.stringify(await chrome.storage.local.get(null)) === JSON.stringify(before) };
  });
  expect(result).toEqual({ error: 'StorageConflictError', combined: true, unchanged: true });
});

test("a cancelled configuration import keeps the existing view and reports no success", async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const oldProfile = state.activeProfileId;
    const profiles = structuredClone(await loadAllProfileRecords());
    const payload = { format: EXPORT_FORMAT, version: EXPORT_VERSION, type: "config", assets: [], profiles,
      activeProfileId: oldProfile, profilesEnabled: state.profilesEnabled,
      controlBarPosition: state.controlBarPosition, autoHideControlBar: state.autoHideControlBar,
      profileKeyboardShortcutsEnabled: state.profileKeyboardShortcutsEnabled };
    const originalFlush = flushNotesDraft, originalAlert = alert, originalConfirm = confirm;
    const messages = [];
    flushNotesDraft = async () => false;
    globalThis.alert = message => messages.push(message);
    globalThis.confirm = () => true;
    try {
      openImportDialog("config");
      await handleImportFile(new File([JSON.stringify(payload)], "synthetic.json"));
      return { messages, sameProfile: state.activeProfileId === oldProfile, stillOpen: importDialog.open };
    } finally { flushNotesDraft = originalFlush; globalThis.alert = originalAlert; globalThis.confirm = originalConfirm; }
  });
  expect(result).toEqual({ messages: [], sameProfile: true, stillOpen: true });
});

test("a configuration export round-trips multiple profiles and widget state", async ({ liaPage }) => {
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Enable profiles" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#profilesContainer")).toBeVisible();
  await liaPage.locator("#profilesButton").click();
  await liaPage.locator("#addProfileButton").click();
  await expect(liaPage.locator(".profile-row")).toHaveCount(2);
  await liaPage.evaluate(async () => {
    state.settings.glassMode = "glass";
    applyGlassMode();
    await saveSettings();
    await persistWidgetLayout(profile => ({
      notesWidget: { ...profile.notesWidget, colorMode: "default", customColor: "#204060" }
    }));
  });

  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#importExportButton").click();
  const downloadPromise = liaPage.waitForEvent("download");
  await liaPage.locator("#exportConfigButton").click();
  const download = await downloadPromise;
  const exportPath = await download.path();
  expect(exportPath).toBeTruthy();

  await addShortcut(liaPage, "roundtrip-change.test", "Temporary change");
  liaPage.on("dialog", async (dialog) => dialog.accept());
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#importExportButton").click();
  await liaPage.locator("#importConfigButton").click();
  await liaPage.locator("#importFileInput").setInputFiles(exportPath);

  await expect.poll(() => liaPage.evaluate(async () => {
    const values = await chrome.storage.local.get("liaProfilesIndex:v3");
    return values["liaProfilesIndex:v3"]?.length;
  })).toBe(2);
  await expect(liaPage.getByText("Temporary change", { exact: true })).toHaveCount(0);
  const restored = await readActiveProfile(liaPage);
  expect(restored.searchWidget.enabled).toBe(true);
  expect(restored.notesWidget.enabled).toBe(false);
  expect(restored.notesWidget).toMatchObject({ colorMode: "default", customColor: "#204060" });
  expect(restored.settings.glassMode).toBe("glass");
});

test('an unsuccessful Notes save prevents an incomplete export', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    let downloaded = false;
    const originalSave = saveProfileRecord, originalDownload = downloadExport, originalAlert = alert;
    saveProfileRecord = async () => { throw namedError('StorageError', 'Quota exceeded'); };
    downloadExport = () => { downloaded = true; };
    globalThis.alert = () => {};
    try {
      state.notesDraft = 'Keep this draft';
      state.notesDraftRevision++;
      await exportConfig();
      return { downloaded, draft: state.notesDraft, committed: state.notesWidget.text, failed: state.notesSaveFailed };
    } finally { saveProfileRecord = originalSave; downloadExport = originalDownload; globalThis.alert = originalAlert; }
  });
  expect(result).toEqual({ downloaded: false, draft: 'Keep this draft', committed: '', failed: true });
});

test('exports wait for the latest Notes draft and pending profile writes', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    let payload;
    const originalDownload = downloadExport;
    downloadExport = value => { payload = value; };
    try {
      state.notesDraft = 'Latest unsaved draft';
      state.notesDraftRevision++;
      const saving = saveTiles(state.tiles.map((tile, index) => index ? tile : { ...tile, title: 'Pending edit' }));
      await exportProfile();
      await saving;
      return { text: payload.profile.notesWidget.text, title: payload.profile.tiles[0].title };
    } finally { downloadExport = originalDownload; }
  });
  expect(result).toEqual({ text: 'Latest unsaved draft', title: 'Pending edit' });
});

test("the theme override forces a palette that survives reload and returns to Auto", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "light" });
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(230, 232, 237)");

  await liaPage.locator("#settingsButton").click();
  await liaPage.getByRole("radio", { name: "Dark", exact: true }).check();
  await expect(liaPage.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(20, 24, 32)");

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(20, 24, 32)");

  await liaPage.locator("#settingsButton").click();
  await liaPage.getByRole("radio", { name: "Auto", exact: true }).check();
  await expect(liaPage.locator("html")).toHaveAttribute("data-theme", "auto");
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(230, 232, 237)");

  await liaPage.emulateMedia({ colorScheme: "dark" });
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(20, 24, 32)");
  await liaPage.getByRole("radio", { name: "Dark", exact: true }).check();
  await liaPage.getByRole("radio", { name: "Light", exact: true }).check();
  await expect(liaPage.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(230, 232, 237)");
});

test('resize followed by a failed theme save preserves committed settings', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    await setTheme('light');
    const input = settingsElement('columnsInput');
    input.value = '13';
    await updateGridDimension('columns', input);
    const separate = state.settings !== state.activeProfile.settings;
    const original = saveProfileRecord;
    saveProfileRecord = async () => { throw new Error('Injected save failure'); };
    try { await setTheme('dark'); } catch {} finally { saveProfileRecord = original; }
    const stored = await storageGet(profileRecordKey(state.activeProfileId));
    return { separate, live: state.settings.theme, committed: state.activeProfile.settings.theme, stored: stored.settings.theme };
  });
  expect(result).toEqual({ separate: true, live: 'light', committed: 'light', stored: 'light' });
});

test("the glass effect toggle persists per profile and survives reload", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "light" });

  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.locator("html")).toHaveAttribute("data-glass", "opaque");
  await expect(liaPage.locator("#controlBar")).toHaveCSS(
    "background-color",
    "rgb(238, 241, 244)"
  );

  await liaPage.getByRole("radio", { name: "Glass", exact: true }).check();
  await expect(liaPage.locator("html")).toHaveAttribute("data-glass", "glass");
  await expect(liaPage.locator("#controlBar")).toHaveCSS(
    "background-color",
    "rgba(233, 237, 241, 0.8)"
  );
  await expect(liaPage.locator("#settingsMenu")).toHaveCSS(
    "background-color",
    "rgba(233, 237, 241, 0.8)"
  );

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("html")).toHaveAttribute("data-glass", "glass");
  await expect(liaPage.locator("#controlBar")).toHaveCSS(
    "background-color",
    "rgba(233, 237, 241, 0.8)"
  );

  await liaPage.locator("#settingsButton").click();
  await liaPage.getByRole("radio", { name: "Opaque", exact: true }).check();
  await expect(liaPage.locator("html")).toHaveAttribute("data-glass", "opaque");
  await expect(liaPage.locator("#controlBar")).toHaveCSS(
    "background-color",
    "rgb(238, 241, 244)"
  );
  await expect(liaPage.locator("#settingsMenu")).toHaveCSS(
    "background-color",
    "rgb(238, 241, 244)"
  );
});

test("a typed background URL survives switching to another background type and back", async ({ liaPage }) => {
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("url");
  await liaPage.locator("#bgUrlInput").fill("https://example.com/wallpaper.jpg");
  await liaPage.locator("#bgUrlInput").blur();
  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await expect(liaPage.locator("#bgUrlOptions")).toBeHidden();
  await liaPage.locator("#bgTypeSelect").selectOption("url");
  await expect(liaPage.locator("#bgUrlOptions")).toBeVisible();
  await expect(liaPage.locator("#bgUrlInput")).toHaveValue("https://example.com/wallpaper.jpg");

  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await liaPage.locator("#bgTypeSelect").selectOption("default");
  await liaPage.locator("#bgTypeSelect").selectOption("url");
  await expect(liaPage.locator("#bgUrlInput")).toHaveValue("https://example.com/wallpaper.jpg");

  await liaPage.locator("#bgUrlInput").fill("");
  await liaPage.locator("#bgUrlInput").blur();
  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await liaPage.locator("#bgTypeSelect").selectOption("url");
  await expect(liaPage.locator("#bgUrlInput")).toHaveValue("");
});

test("background field captions only activate their control over the caption text", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("url");
  const caption = liaPage.locator("label[for=bgUrlInput]");
  const input = liaPage.locator("#bgUrlInput");
  await expect(liaPage.getByRole("textbox", { name: "Image URL", exact: true })).toBeVisible();

  const captionBox = await caption.boundingBox();
  const inputBox = await input.boundingBox();
  expect(captionBox.width).toBeLessThan(inputBox.width / 2);

  await liaPage.mouse.click(inputBox.x + inputBox.width - 8, captionBox.y + captionBox.height / 2);
  await expect(input).not.toBeFocused();

  await caption.click();
  await expect(input).toBeFocused();

  await liaPage.locator("#bgTypeSelect").selectOption("upload");
  const uploadCaption = liaPage.locator("label[for=bgUploadInput]");
  await expect(uploadCaption).toHaveText("Image file");
  const uploadBox = await uploadCaption.boundingBox();
  const textWidth = await uploadCaption.evaluate(label => {
    const range = document.createRange();
    range.selectNodeContents(label);
    return range.getBoundingClientRect().width;
  });
  expect(uploadBox.width).toBeLessThanOrEqual(textWidth + 1);
});

test("a malformed HTTP background prefix is rejected without breaking settings or reload", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("url");
  await liaPage.locator("#bgUrlInput").fill("http://");
  await liaPage.locator("#bgUrlInput").blur();
  await expect(liaPage.locator("#bgStatus")).toHaveText(
    "Enter a valid HTTP(S) background URL."
  );
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings.bgVal).toBe("");

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator(".tile")).toHaveCount(5);
});

for (const failureType of ["StorageError", "DataLimitError"]) {
  test(`a debounced icon-size ${failureType} restores the visible and stored setting`, async ({ liaPage }) => {
    const baseline = await liaPage.evaluate(() => ({
      iconSize: state.settings.iconSize,
      profileId: state.activeProfileId
    }));
    const alerts = [];
    liaPage.on("dialog", async (dialog) => {
      alerts.push(dialog.message());
      await dialog.accept();
    });
    await revealControls(liaPage);
    await liaPage.locator("#settingsButton").click();
    await liaPage.evaluate((failureType) => {
      const fail = () => { throw namedError(failureType, "Synthetic settings failure"); };
      if (failureType === "StorageError") saveProfileRecord = async () => fail();
      else assertActiveProfileWithinStorageLimit = fail;
    }, failureType);
    await liaPage.locator("#iconSizeSlider").evaluate((slider, value) => {
      slider.value = String(value);
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    }, baseline.iconSize + 5);
    await expect.poll(() => alerts.length).toBe(1);
    await expect(liaPage.locator("#iconSizeSlider")).toHaveValue(String(baseline.iconSize));
    await expect(liaPage.locator("#iconSizeValue")).toHaveText(String(baseline.iconSize));
    const savedSize = await liaPage.evaluate(async (profileId) => {
      const key = `liaProfile:v2:${profileId}`;
      return (await chrome.storage.local.get(key))[key].settings.iconSize;
    }, baseline.profileId);
    expect(savedSize).toBe(baseline.iconSize);
    await liaPage.reload();
    await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
    expect(await liaPage.evaluate(() => state.settings.iconSize)).toBe(baseline.iconSize);
    expect(alerts).toHaveLength(1);
  });
}

test("a failed Notes flush cannot misroute an add for a newly created external profile", async ({ liaPage }) => {
  const alerts = [];
  liaPage.on("dialog", async (dialog) => {
    alerts.push(dialog.message());
    await dialog.accept();
  });
  const originalId = await liaPage.evaluate(async () => {
    const originalId = state.activeProfileId;
    const destination = {
      ...structuredClone(state.activeProfile),
      id: "e2e-external-profile",
      name: "External profile",
      tiles: []
    };
    state.notesDraft = "Unsaved synthetic note";
    notesInput.value = state.notesDraft;
    flushNotesDraft = async () => { throw namedError("StorageError", "Synthetic Notes failure"); };
    await chrome.storage.local.set({
      [profileRecordKey(destination.id)]: destination,
      [PROFILES_INDEX_KEY]: [...state.profiles, profileSummaryFromRecord(destination)],
      [ACTIVE_PROFILE_KEY]: destination.id,
      [PENDING_ADD_REQUESTS_KEY]: [{
        id: "e2e-external-add", profileId: destination.id,
        title: "External queued page", url: "https://external-queue.test/"
      }]
    });
    return originalId;
  });
  await expect.poll(() => liaPage.evaluate(async () => (
    await chrome.storage.local.get("liaPendingAddRequests:v1")
  )["liaPendingAddRequests:v1"])).toEqual([]);
  const result = await liaPage.evaluate(async (originalId) => {
    const stored = await chrome.storage.local.get([
      profileRecordKey(originalId), profileRecordKey("e2e-external-profile"),
      PROFILES_INDEX_KEY, ACTIVE_PROFILE_KEY, HOT_PROFILE_RECORD_KEY
    ]);
    return {
      visibleId: state.activeProfileId, draft: state.notesDraft,
      originalHasAdd: stored[profileRecordKey(originalId)].tiles.some(tile => tile.pendingAddRequestId === "e2e-external-add"),
      destinationTiles: stored[profileRecordKey("e2e-external-profile")].tiles,
      indexIds: stored[PROFILES_INDEX_KEY].map(profile => profile.id),
      activeId: stored[ACTIVE_PROFILE_KEY], hotId: stored[HOT_PROFILE_RECORD_KEY].id
    };
  }, originalId);
  expect(result.visibleId).toBe(originalId);
  expect(result.draft).toBe("Unsaved synthetic note");
  expect(result.originalHasAdd).toBe(false);
  expect(result.destinationTiles).toHaveLength(1);
  expect(result.destinationTiles[0].pendingAddRequestId).toBe("e2e-external-add");
  expect(result.indexIds).toEqual([originalId, "e2e-external-profile"]);
  expect(result.activeId).toBe("e2e-external-profile");
  expect(result.hotId).toBe(result.activeId);
  expect(alerts).toHaveLength(1);
});

for (const failureType of ['StorageError', 'DataLimitError']) {
  test(`bulk-add ${failureType} reports failure and retains the draft`, async ({ liaPage }) => {
    const baseline = await readActiveProfile(liaPage);
    const messages = [];
    liaPage.on('dialog', async dialog => { messages.push(dialog.message()); await dialog.accept(); });
    await liaPage.evaluate(failureType => {
      window.auditUnhandled = [];
      window.addEventListener('unhandledrejection', event => window.auditUnhandled.push(String(event.reason)));
      const fail = () => { throw namedError(failureType, 'Synthetic bulk-add failure'); };
      if (failureType === 'StorageError') saveProfileRecord = async () => fail();
      else assertActiveProfileWithinStorageLimit = fail;
    }, failureType);
    await revealControls(liaPage);
    await liaPage.locator('#addTileButton').click();
    await liaPage.locator('#bulkAddButton').click();
    await liaPage.locator('#bulkUrlsInput').fill('https://bulk-failure.test/');
    await liaPage.locator('#bulkAddSubmitButton').click();
    await expect.poll(() => messages.length).toBe(1);
    await expect(liaPage.locator('#bulkAddDialog')).toBeVisible();
    await expect(liaPage.locator('#bulkUrlsInput')).toHaveValue('https://bulk-failure.test/');
    await expect(liaPage.locator('#bulkAddSubmitButton')).toBeEnabled();
    expect(await readActiveProfile(liaPage)).toEqual(baseline);
    expect(await liaPage.evaluate(() => state.tiles)).toEqual(baseline.tiles);
    expect(await liaPage.evaluate(() => window.auditUnhandled)).toEqual([]);
    await liaPage.reload();
    await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
    expect(await readActiveProfile(liaPage)).toEqual(baseline);
  });
}

test('padded JPEG uploads survive reload and a failed configuration write', async ({ liaPage }) => {
  const jpeg = await liaPage.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 8; canvas.height = 8;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#426780'; ctx.fillRect(0, 0, 8, 8);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg'));
    return [...new Uint8Array(await blob.arrayBuffer()), 0, 255, 0, 255];
  });
  const upload = { name: 'padded.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg) };
  await openShortcutEditor(liaPage, 'https://padded-jpeg.test/');
  await liaPage.locator('#tileTitle').fill('Padded JPEG');
  await liaPage.getByRole('radio', { name: 'Upload' }).click();
  await liaPage.locator('#tileFile').setInputFiles(upload);
  await liaPage.locator('#saveTileButton').click();
  await expect(liaPage.locator('#tileDialog')).not.toHaveAttribute('open', '');
  await liaPage.reload();
  await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
  await revealControls(liaPage);
  await liaPage.locator('#settingsButton').click();
  await liaPage.locator('#bgTypeSelect').selectOption('upload');
  await liaPage.locator('#bgUploadInput').setInputFiles(upload);
  await expect.poll(() => liaPage.evaluate(() => document.querySelector('#backgroundImageLayer').style.backgroundImage)).toContain('blob:');
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings.bgVal).toMatch(/^lia-asset:/);
  const baseline = await readActiveProfile(liaPage);
  expect(baseline.tiles.find(tile => tile.title === 'Padded JPEG').image).toMatch(/^lia-asset:/);

  const result = await liaPage.evaluate(async () => {
    const keys = [PROFILES_INDEX_KEY, ACTIVE_PROFILE_KEY, HOT_PROFILE_RECORD_KEY, profileRecordKey(state.activeProfileId)];
    const before = await chrome.storage.local.get(keys);
    const original = structuredClone(state.activeProfile);
    const incoming = { ...structuredClone(original), id: 'synthetic-import', name: 'Incoming', tiles: [] };
    const write = storageSetItems;
    storageSetItems = async () => { throw namedError('StorageError', 'Synthetic import failure'); };
    let errorName;
    try { await applyImportedConfig({ profiles: [incoming], activeProfileId: incoming.id }); }
    catch (error) { errorName = error.name; }
    finally { storageSetItems = write; }
    const refs = [original.settings.bgVal, original.tiles.find(tile => tile.title === 'Padded JPEG').image];
    const readable = await Promise.all(refs.map(async ref => (await readProfileAssetBlob(ref)).size > 0));
    return { before, after: await chrome.storage.local.get(keys), errorName, readable, activeId: state.activeProfileId };
  });
  expect(result.errorName).toBe('StorageError');
  expect(result.after).toEqual(result.before);
  expect(result.activeId).toBe(baseline.id);
  expect(result.readable).toEqual([true, true]);
  await liaPage.reload();
  await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
  expect(await readActiveProfile(liaPage)).toEqual(baseline);
  await expect(liaPage.getByText('Padded JPEG', { exact: true })).toBeVisible();
  expect(await liaPage.evaluate(() => document.querySelector('#backgroundImageLayer').style.backgroundImage)).toContain('blob:');
});


test("Notes retains a failed draft through theme and resize, and Retry persists it", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    showNotesWidgetToggle.checked = true;
    await handleNotesVisibilityChange();
    globalThis.originalNotesSave = saveProfileRecord;
    saveProfileRecord = async () => { throw new Error('injected Notes failure'); };
  });
  await liaPage.locator('#notesInput').fill('Keep this draft');
  await liaPage.evaluate(async () => {
    await flushNotesDraft().catch(() => {});
    settingsButton.focus();
    applyTheme();
    handleResize();
  });
  await expect(liaPage.locator('#notesInput')).toHaveValue('Keep this draft');
  await expect(liaPage.locator('#notesSaveStatus')).toBeVisible();
  expect((await readActiveProfile(liaPage)).notesWidget.text).toBe('');
  await liaPage.evaluate(() => { saveProfileRecord = originalNotesSave; });
  await liaPage.getByRole('button', { name: 'Retry saving Notes' }).click();
  await expect(liaPage.locator('#notesSaveStatus')).toBeHidden();
  await liaPage.reload();
  await expect(liaPage.locator('#notesInput')).toHaveValue('Keep this draft');
});

test("Notes presentation cannot restore old text while a successful save is pending", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    showNotesWidgetToggle.checked = true;
    await handleNotesVisibilityChange();
    globalThis.originalNotesSave = saveProfileRecord;
    saveProfileRecord = async (...args) => {
      await new Promise(resolve => { globalThis.releaseNotesSave = resolve; });
      return originalNotesSave(...args);
    };
    notesInput.value = 'New text';
    handleNotesInput();
    globalThis.pendingNotesSave = flushNotesDraft();
  });
  await liaPage.waitForFunction(() => Boolean(globalThis.releaseNotesSave));
  await liaPage.evaluate(() => { settingsButton.focus(); applyTheme(); handleResize(); });
  await expect(liaPage.locator('#notesInput')).toHaveValue('New text');
  await liaPage.evaluate(async () => {
    saveProfileRecord = originalNotesSave;
    releaseNotesSave();
    await pendingNotesSave;
    await activeProfileSaveOperation;
  });
  await liaPage.reload();
  await expect(liaPage.locator('#notesInput')).toHaveValue('New text');
});


for (const phase of ['preload', 'frame']) {
  test(`a conflicting local edit can be retried after an external refresh during ${phase}`, async ({ liaPage }) => {
    await liaPage.evaluate(async (phase) => {
      const external = { ...state.activeProfile,
        tiles: state.tiles.map((tile, index) => index === 0 ? { ...tile, title: 'External title' } : tile) };
      await storageSet(profileRecordKey(external.id), external);
      let first = true;
      const holdOnce = async () => {
        if (!first) return;
        first = false;
        globalThis.refreshPaused = true;
        await new Promise(resolve => { globalThis.releaseRefresh = resolve; });
      };
      if (phase === 'preload') {
        const original = preloadActiveIcons;
        preloadActiveIcons = async (...args) => { await holdOnce(); return original(...args); };
      } else {
        const original = commitProfileView;
        commitProfileView = async (...args) => { await holdOnce(); return original(...args); };
      }
      globalThis.pendingRefresh = synchronizeExternalStorageChanges({
        [profileRecordKey(external.id)]: { newValue: external }
      });
    }, phase);
    await liaPage.waitForFunction(() => globalThis.refreshPaused);
    await liaPage.evaluate(async phase => {
      const edit = async () => {
        if (phase === 'preload') {
          await saveTiles([...state.tiles, { id: 'local-during-refresh', title: 'Local edit',
            url: 'https://local-edit.test', image: '', ...findOpenPosition() }]);
          renderTiles();
        } else await setTheme('dark');
      };
      const editing = edit().catch(error => { globalThis.conflictName = error.name; });
      releaseRefresh();
      await editing;
      await pendingRefresh;
      await storageChangeProcessing;
      if (globalThis.conflictName) await edit();
      await saveSettings();
    }, phase);
    const conflictName = await liaPage.evaluate(() => globalThis.conflictName);
    if (conflictName) expect(conflictName).toBe('StorageConflictError');
    expect(await liaPage.evaluate(() => state.tiles[0].title)).toBe('External title');
    if (phase === 'preload') await expect(liaPage.locator('.tile')).toHaveCount(6);
    else await expect(liaPage.locator('html')).toHaveAttribute('data-theme', 'dark');
    await liaPage.reload();
    if (phase === 'preload') await expect(liaPage.locator('.tile')).toHaveCount(6);
    else await expect(liaPage.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
}

function syntheticPngUpload(name = 'synthetic.png') {
  return { name, mimeType: 'image/png', buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'
  ) };
}

for (const cancel of [false, true]) {
  test(`uploaded shortcut ${cancel ? 'cancels safely' : 'ignores repeated submissions and uses current placement'}`, async ({ liaPage }) => {
    await openShortcutEditor(liaPage, 'https://upload-race.test');
    await liaPage.locator('#tileTitle').fill('Uploaded race');
    await liaPage.getByRole('radio', { name: 'Upload' }).click();
    await liaPage.locator('#tileFile').setInputFiles(syntheticPngUpload());
    await liaPage.evaluate(() => {
      const original = persistUploadedIcon;
      globalThis.uploadCalls = 0;
      persistUploadedIcon = async (...args) => {
        uploadCalls++;
        await new Promise(resolve => { globalThis.releaseIconUpload = resolve; });
        return original(...args);
      };
      const cleanup = scheduleProfileAssetCleanup;
      scheduleProfileAssetCleanup = ref => { globalThis.abandonedIcon = ref; cleanup(ref); };
    });
    await liaPage.locator('#saveTileButton').click();
    await liaPage.waitForFunction(() => Boolean(globalThis.releaseIconUpload));
    await expect(liaPage.locator('#saveTileButton')).toBeDisabled();
    await liaPage.evaluate(() => form.requestSubmit());
    if (cancel) await liaPage.keyboard.press('Escape');
    else await liaPage.evaluate(async () => {
      await saveTiles([...state.tiles, { id: 'intervening', title: 'Intervening add',
        url: 'https://intervening.test', image: '', ...findOpenPosition() }]);
      renderTiles();
    });
    await liaPage.evaluate(() => releaseIconUpload());
    if (cancel) await liaPage.waitForFunction(() => Boolean(globalThis.abandonedIcon));
    else await expect(liaPage.locator('#tileDialog')).not.toHaveAttribute('open', '');
    expect(await liaPage.evaluate(() => uploadCalls)).toBe(1);
    await liaPage.reload();
    await expect(liaPage.locator('.tile')).toHaveCount(cancel ? 5 : 7);
    const profile = await readActiveProfile(liaPage);
    expect(new Set(profile.tiles.map(tile => `${tile.x}:${tile.y}`)).size).toBe(profile.tiles.length);
    if (!cancel) expect(profile.tiles.find(tile => tile.title === 'Uploaded race').image).toMatch(/^lia-asset:/);
  });
}

for (const change of ['profile', 'selection']) {
  test(`background uploads retain ownership across a newer ${change}`, async ({ liaPage }) => {
    await liaPage.evaluate(async () => {
      state.settings.bgType = 'upload';
      state.settings.bgVal = '';
      await saveSettings();
      globalThis.uploadSourceProfile = state.activeProfileId;
      const store = storeProfileAssetBlob;
      let count = 0;
      storeProfileAssetBlob = async blob => {
        const index = ++count;
        if (index === 1) await new Promise(resolve => { globalThis.releaseBackgroundUpload = resolve; });
        const ref = await store(blob);
        if (index === 1) globalThis.firstUploadedRef = ref;
        else globalThis.secondUploadedRef = ref;
        return ref;
      };
      const cleanup = scheduleProfileAssetCleanup;
      scheduleProfileAssetCleanup = ref => { globalThis.cleanedUpload = ref; cleanup(ref); };
    });
    await liaPage.locator('#bgUploadInput').setInputFiles(syntheticPngUpload('first.png'));
    await liaPage.waitForFunction(() => Boolean(globalThis.releaseBackgroundUpload));
    if (change === 'profile') await liaPage.evaluate(() => handleAddProfile());
    else {
      await liaPage.locator('#bgUploadInput').setInputFiles(syntheticPngUpload('second.png'));
      await liaPage.waitForFunction(() => globalThis.secondUploadedRef && state.settings.bgVal === secondUploadedRef);
    }
    await liaPage.evaluate(() => releaseBackgroundUpload());
    await liaPage.waitForFunction(() => globalThis.firstUploadedRef && globalThis.cleanedUpload === firstUploadedRef);
    const result = await liaPage.evaluate(async () => {
      await cleanupProfileAssets([firstUploadedRef]);
      const old = await storageGet(profileRecordKey(uploadSourceProfile));
      return {
        oldBackground: old.settings.bgVal, currentBackground: state.settings.bgVal,
        expected: globalThis.secondUploadedRef || '',
        abandonedAsset: await storageGet(profileAssetStorageKey(profileAssetId(firstUploadedRef)))
      };
    });
    expect(result.abandonedAsset).toBeNull();
    expect(result.currentBackground).toBe(result.expected);
    expect(result.oldBackground).toBe(change === 'profile' ? '' : result.expected);
    await liaPage.reload();
    await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
    expect((await readActiveProfile(liaPage)).settings.bgVal).toBe(result.expected);
  });
}

for (const failures of [1, 2]) {
  test(`Notes silently retries a transient save with ${failures} failed attempts`, async ({ liaPage }) => {
    await liaPage.evaluate(async failures => {
      showNotesWidgetToggle.checked = true;
      await handleNotesVisibilityChange();
      const original = saveProfileRecord;
      globalThis.notesAttempts = 0;
      globalThis.notesAlerts = [];
      globalThis.alert = message => notesAlerts.push(message);
      saveProfileRecord = async (...args) => {
        notesAttempts++;
        if (notesAttempts <= failures) throw Object.assign(new Error('temporary storage failure'), { name: 'StorageError' });
        return original(...args);
      };
      notesInput.value = 'Retry this note';
      handleNotesInput();
      globalThis.notesOutcome = flushNotesDraft().catch(reportStorageChangeError);
    }, failures);
    await liaPage.waitForFunction(() => notesAttempts === 1);
    await expect(liaPage.locator('#notesSaveStatus')).toBeHidden();
    expect(await liaPage.evaluate(() => notesAlerts)).toEqual([]);
    // Blur and another flush share the delayed attempt; typing updates its text.
    await liaPage.locator('#notesInput').fill('Latest retry text');
    await liaPage.evaluate(() => { void flushNotesDraft().catch(reportStorageChangeError); });
    await liaPage.evaluate(() => notesOutcome);
    expect(await liaPage.evaluate(() => notesAttempts)).toBe(2);
    if (failures === 1) {
      await expect(liaPage.locator('#notesSaveStatus')).toBeHidden();
      expect(await liaPage.evaluate(() => notesAlerts)).toEqual([]);
    } else {
      await expect(liaPage.locator('#notesSaveStatus')).toBeVisible();
      expect(await liaPage.evaluate(() => notesAlerts.length)).toBe(1);
      await expect(liaPage.locator('#notesInput')).toHaveValue('Latest retry text');
      await liaPage.getByRole('button', { name: 'Retry saving Notes' }).click();
      await expect(liaPage.locator('#notesSaveStatus')).toBeHidden();
    }
    await liaPage.reload();
    await expect(liaPage.locator('#notesInput')).toHaveValue('Latest retry text');
  });
}

test('a profile switch waits for the silent Notes retry to persist its latest draft', async ({ liaPage }) => {
  const ids = await liaPage.evaluate(async () => {
    const first = state.activeProfileId;
    await handleAddProfile();
    const second = state.activeProfileId;
    await switchProfile(first);
    showNotesWidgetToggle.checked = true;
    await handleNotesVisibilityChange();
    const original = saveProfileRecord;
    globalThis.notesAttempts = 0;
    saveProfileRecord = async (...args) => {
      if (++notesAttempts === 1) throw Object.assign(new Error('temporary storage failure'), { name: 'StorageError' });
      return original(...args);
    };
    notesInput.value = 'Save before switching';
    handleNotesInput();
    globalThis.notesOutcome = flushNotesDraft();
    globalThis.notesSwitch = switchProfile(second);
    return { first, second };
  });
  await liaPage.waitForFunction(() => notesAttempts === 1);
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(ids.first);
  await expect(liaPage.locator('#notesSaveStatus')).toBeHidden();
  await liaPage.evaluate(() => notesSwitch);
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(ids.second);
  await liaPage.evaluate(id => switchProfile(id), ids.first);
  await liaPage.reload();
  await expect(liaPage.locator('#notesInput')).toHaveValue('Save before switching');
});

test('Notes preserves imported code points and restores a failed hide toggle', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    await persistWidgetLayout(profile => ({ notesWidget: { ...profile.notesWidget, enabled: true, text: profile.notesWidget.text } }));
    state.notesDraft = '😀'.repeat(MAX_NOTES_TEXT_LENGTH);
    state.notesDraftRevision++;
    await flushNotesDraft();
    const length = [...state.notesWidget.text].length;
    state.notesDraft += 'x';
    state.notesDraft = 'new draft';
    state.notesDraftRevision++;
    const original = saveProfileRecord;
    saveProfileRecord = async () => { throw new Error('Injected save failure'); };
    showNotesWidgetToggle.checked = false;
    let failed = false;
    try { await handleNotesVisibilityChange(); } catch { failed = true; } finally { saveProfileRecord = original; }
    return { length, failed, checked: showNotesWidgetToggle.checked, enabled: state.notesWidget.enabled };
  });
  expect(result).toEqual({ length: 10000, failed: true, checked: true, enabled: true });
});
