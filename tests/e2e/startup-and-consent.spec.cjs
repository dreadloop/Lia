const { test, expect, seedShortcutFixtures } = require("./fixtures.cjs");
const { revealControls, readActiveProfile } = require("./page-helpers.cjs");

// Startup, onboarding, online-features consent, and recovery of stored profiles.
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
  await expect(engine).toHaveValue("browser");
  await expect(engine.locator("option")).toHaveText([
    "Browser default", "DuckDuckGo", "Google", "Brave Search", "Bing", "Startpage", "Kagi", "Yandex"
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
  expect(uncommitted.searchWidget.engine).toBe("browser");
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
    const globals = await chrome.storage.local.get(["liaProfilesEnabled:v1", "liaHotProfileRecord:v1"]);
    return {
      hotProfile: globals["liaHotProfileRecord:v1"],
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
  expect(savedSetup.hotProfile).toEqual(savedSetup.profile);

  await page.locator("#backConnectedOnboardingButton").click();
  await expect(page.getByRole("heading", { name: "Customize Lia" })).toBeVisible();
  await expect(engine).toHaveValue("google");
  await page.locator("#onboardingSetupStep").getByRole("button", { name: "Continue" }).click();
  await page.locator("#localOnboardingButton").click();
  await expect(page.getByRole("heading", { name: "Lia is ready" })).toBeVisible();
  await expect(page.locator("#onboardingReadyMessage")).toBeVisible();
  await expect(page.locator("#onboardingReadyMessage")).toHaveText("Page titles, remote images, and chat are off. You can enable online features in Settings.");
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

test.describe("fresh installation", () => {
  test.use({ seedShortcuts: false });
  test("a fresh install renders the complete default profile", async ({ liaPage }) => {
    await expect(liaPage.locator(".tile")).toHaveCount(0);
    await expect(liaPage.locator("#searchWidget")).toBeVisible();
    await expect(liaPage.locator("#searchInput")).toHaveAttribute(
      "placeholder",
      "Search the web"
    );
    await expect(liaPage.locator("#searchModeButton")).toHaveAttribute("aria-pressed", "true");
    await expect(liaPage.locator("#chatModeButton")).toHaveAttribute("aria-pressed", "false");
    await expect(liaPage.locator("#showSearchWidgetToggle")).toBeChecked();
    await expect(liaPage.locator("#showNotesWidgetToggle")).not.toBeChecked();
    await expect(liaPage.locator("#notesWidget")).toBeHidden();
    await expect(liaPage.locator("#profilesContainer")).toBeHidden();
    await expect(liaPage.locator("#autoHideControlBarToggle")).not.toBeChecked();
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
    // The build waits up to 5 seconds for idle time, then decodes every icon,
    // which takes longer while other test workers load the CPU.
  )), { timeout: 20_000 }).toBe(1);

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

test("an uploaded background colors the loading canvas before atomic render", async ({ liaPage }) => {
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64"
  );
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("image");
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
