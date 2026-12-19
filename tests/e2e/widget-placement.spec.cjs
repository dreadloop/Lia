const { test, expect } = require("./fixtures.cjs");

// Search and Notes keep their elements across renders, so a position change
// would ease through their transform transitions. The first render and
// profile switches must place them in their final positions at once.
test.use({ seedShortcuts: true });

async function enableNotes(page) {
  await page.locator("#widgetsButton").click();
  await page.locator(".settings-row").filter({ hasText: "Notes" }).locator("label.switch").click();
  await expect(page.locator("#notesWidget")).toBeVisible();
  await page.keyboard.press("Escape");
}

function recordWidgetTransitions() {
  window.__widgetTransitions = [];
  document.addEventListener("transitionrun", (event) => {
    if (event.propertyName === "transform" && ["searchWidget", "notesWidget"].includes(event.target.id)) {
      window.__widgetTransitions.push(event.target.id);
    }
  }, true);
}

async function settledWidgetTransitions(page) {
  // transitionrun fires on a later frame than the style change that starts it.
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 200)));
  }));
  return page.evaluate(() => window.__widgetTransitions.splice(0));
}

test("Search and Notes appear in place when a new tab loads", async ({ liaPage }) => {
  await enableNotes(liaPage);
  await liaPage.addInitScript(recordWidgetTransitions);
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#searchWidget")).toBeVisible();
  await expect(liaPage.locator("#notesWidget")).toBeVisible();

  expect(await settledWidgetTransitions(liaPage)).toEqual([]);
  await expect(liaPage.locator("#grid")).not.toHaveClass(/is-repositioning/);
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("transition-property", "opacity, transform");
});

test("Search and Notes move without easing when profiles switch", async ({ liaPage }) => {
  await enableNotes(liaPage);
  await liaPage.evaluate(recordWidgetTransitions);
  const originalId = await liaPage.evaluate(async () => {
    const originalId = state.activeProfileId;
    const profile = {
      id: crypto.randomUUID(),
      name: "Moved widgets",
      tiles: [],
      settings: createDefaultSettings(),
      searchWidget: { ...createDefaultSearchWidget(DEFAULT_SETTINGS), x: 0, y: 0 },
      notesWidget: { ...createDefaultNotesWidget(DEFAULT_SETTINGS), enabled: true, x: 4, y: 3 }
    };
    await switchProfile(profile.id, { persistProfiles: [profile] });
    return originalId;
  });
  expect(await settledWidgetTransitions(liaPage)).toEqual([]);

  await liaPage.evaluate((profileId) => switchProfile(profileId), originalId);
  expect(await settledWidgetTransitions(liaPage)).toEqual([]);
  await expect(liaPage.locator("#grid")).not.toHaveClass(/is-repositioning/);
  await expect(liaPage.locator("#searchWidget")).toHaveCSS("transition-property", "opacity, transform");
});

test("the search and chat switch shows the new profile's mode at once on a switch", async ({ liaPage }) => {
  await liaPage.evaluate(() => {
    window.__modeTransitions = [];
    document.addEventListener("transitionrun", (event) => {
      if (event.target.classList?.contains("search-widget-mode")) window.__modeTransitions.push(event.propertyName);
    }, true);
  });
  const originalId = await liaPage.evaluate(async () => {
    const originalId = state.activeProfileId;
    const profile = {
      id: crypto.randomUUID(),
      name: "Chat profile",
      tiles: [],
      settings: createDefaultSettings(),
      searchWidget: { ...createDefaultSearchWidget(DEFAULT_SETTINGS), mode: "chat" },
      notesWidget: createDefaultNotesWidget(DEFAULT_SETTINGS)
    };
    await switchProfile(profile.id, { persistProfiles: [profile] });
    return originalId;
  });
  await expect(liaPage.locator("#chatModeButton")).toHaveAttribute("aria-pressed", "true");
  await liaPage.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 200)));
  }));
  expect(await liaPage.evaluate(() => window.__modeTransitions.splice(0))).toEqual([]);

  await liaPage.evaluate((profileId) => switchProfile(profileId), originalId);
  await expect(liaPage.locator("#searchModeButton")).toHaveAttribute("aria-pressed", "true");
  await liaPage.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 200)));
  }));
  expect(await liaPage.evaluate(() => window.__modeTransitions.splice(0))).toEqual([]);
  await expect(liaPage.locator("#grid")).not.toHaveClass(/is-repositioning/);
  await expect(liaPage.locator("#searchModeButton")).toHaveCSS("transition-duration", "0.12s, 0.12s, 0.12s");
});
