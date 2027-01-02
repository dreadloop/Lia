const { test, expect } = require("./fixtures.cjs");

test.use({ seedShortcuts: true });

const sheet = (page) => page.locator("#keyboardHelpDialog");
const actions = (page) => page.locator("#keyboardHelpDialog dt").allTextContents();

test("? opens the sheet and Escape closes it", async ({ liaPage }) => {
  await liaPage.locator("body").click({ position: { x: 5, y: 5 } });
  await liaPage.keyboard.press("Shift+Slash");
  await expect(sheet(liaPage)).toBeVisible();
  // The sheet itself takes focus, so Close shows no focus ring on open.
  await expect(sheet(liaPage)).toBeFocused();
  await expect(sheet(liaPage)).toHaveCSS("outline-style", "none");
  await expect(liaPage.locator(".keyboard-help-section h3")).toHaveText([
    "Anywhere on the page", "Select shortcuts", "Mouse", "Keyboard", "Search"
  ]);

  const isMac = await liaPage.evaluate(() => platformKind(currentPlatform()) === "mac");
  const undo = liaPage.locator(".keyboard-help-row", { hasText: "Undo the last change" }).locator("kbd");
  if (isMac) {
    await expect(undo.locator("[aria-hidden=true]")).toHaveText("\u2318Z");
    await expect(undo.locator(".visually-hidden")).toHaveText("Command+Z");
  } else {
    await expect(undo).toHaveText("Ctrl+Z");
  }

  // Hyphenated words stay on one line through CSS, so copied text keeps plain hyphens.
  const arrow = liaPage.locator(".keyboard-help-row", { hasText: "Same, from the arrow" }).locator("dd");
  await expect(arrow).toContainText("middle-click");
  await expect(arrow.locator(".keep-together")).toHaveText("middle-click");
  await expect(arrow).toHaveCSS("white-space", "normal");
  const moveWidgets = liaPage.locator(".keyboard-help-row", { hasText: "Drag its three-dot" }).locator("dd");
  await expect(moveWidgets.locator(".keep-together .three-dot-chip")).toHaveAttribute("aria-hidden", "true");

  await liaPage.keyboard.press("Escape");
  await expect(sheet(liaPage)).toBeHidden();
});

test("the whole sheet fits a 1100 by 760 window", async ({ liaPage }) => {
  await liaPage.setViewportSize({ width: 1100, height: 760 });
  // Key names are longer off macOS. The system font differs there too, so a
  // line may wrap on another machine.
  const slack = process.platform === "darwin" ? 0 : 40;
  for (const platform of ["macOS", "Windows"]) {
    await liaPage.evaluate((name) => {
      Object.defineProperty(navigator, "userAgentData", { value: { platform: name }, configurable: true });
      state.profilesEnabled = true;
      openKeyboardHelp();
    }, platform);
    await expect(liaPage.locator("#keyboardHelpDialog dt", { hasText: "Reorder profiles" })).toBeVisible();
    expect(await sheet(liaPage).evaluate((dialog) => dialog.scrollHeight - dialog.clientHeight), platform)
      .toBeLessThanOrEqual(slack);
    await liaPage.keyboard.press("Escape");
  }
});

test("only Ctrl+Alt platforms say to let go of the keys before Delete", async ({ liaPage }) => {
  const row = liaPage.locator("#keyboardHelpDialog .keyboard-help-row", { hasText: "Delete them" });
  for (const [platform, notes] of [["Windows", ["Let go of Ctrl+Alt, then press Delete."]], ["macOS", []]]) {
    await liaPage.evaluate((name) => {
      Object.defineProperty(navigator, "userAgentData", { value: { platform: name }, configurable: true });
      openKeyboardHelp();
    }, platform);
    await expect(sheet(liaPage)).toBeVisible();
    await expect(row.locator(".keyboard-help-note")).toHaveText(notes);
    await liaPage.keyboard.press("Escape");
    await expect(sheet(liaPage)).toBeHidden();
  }
});

test("? typed in Search stays in the field", async ({ liaPage }) => {
  await liaPage.locator("#searchInput").click();
  await liaPage.keyboard.type("why?");
  await expect(liaPage.locator("#searchInput")).toHaveValue("why?");
  await expect(sheet(liaPage)).toBeHidden();
});

test("? does nothing while a menu is open", async ({ liaPage }) => {
  await liaPage.locator("#widgetsButton").click();
  await expect(liaPage.locator("#widgetsMenu")).toBeVisible();
  await liaPage.keyboard.press("Shift+Slash");
  await expect(sheet(liaPage)).toBeHidden();
});

test("Settings opens the sheet, and a keyboard open returns focus to Settings", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.locator("#keyboardHelpButton")).toHaveAccessibleName("Help");
  await liaPage.locator("#keyboardHelpButton").focus();
  await liaPage.keyboard.press("Enter");
  await expect(sheet(liaPage)).toBeVisible();
  await expect(sheet(liaPage)).toBeFocused();
  await expect(sheet(liaPage)).toHaveAccessibleName("Help");
  await expect(liaPage.locator("#settingsMenu")).toBeHidden();
  await liaPage.keyboard.press("Tab");
  await expect(liaPage.locator("#restartTourButton")).toBeFocused();
  await liaPage.keyboard.press("Tab");
  await expect(liaPage.locator("#closeKeyboardHelpButton")).toBeFocused();

  await liaPage.locator("#closeKeyboardHelpButton").click();
  await expect(sheet(liaPage)).toBeHidden();
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#keyboardHelpButton").focus();
  await liaPage.keyboard.press("Enter");
  await liaPage.keyboard.press("Escape");
  await expect(sheet(liaPage)).toBeHidden();
  await expect(liaPage.locator("#settingsButton")).toBeFocused();
});

test("clicking the backdrop closes the sheet", async ({ liaPage }) => {
  await liaPage.locator("body").click({ position: { x: 5, y: 5 } });
  await liaPage.keyboard.press("Shift+Slash");
  await expect(sheet(liaPage)).toBeVisible();
  await liaPage.mouse.click(4, 4);
  await expect(sheet(liaPage)).toBeHidden();
});

test("rows for features that are off are hidden", async ({ liaPage }) => {
  await liaPage.evaluate(() => {
    state.profilesEnabled = true;
  });
  await liaPage.evaluate(() => openKeyboardHelp());
  expect(await actions(liaPage)).toEqual(expect.arrayContaining(["Focus Search", "Switch profiles", "Search in this tab", "Resize Search or Notes"]));
  await liaPage.keyboard.press("Escape");

  await liaPage.evaluate(() => {
    state.profilesEnabled = false;
    state.searchWidget = { ...state.searchWidget, enabled: false };
    state.notesWidget = { ...state.notesWidget, enabled: false };
  });
  await liaPage.evaluate(() => openKeyboardHelp());
  const shown = await actions(liaPage);
  for (const hidden of ["Focus Search", "Switch profiles", "Search in this tab", "Move Search or Notes", "Resize Search or Notes"]) {
    expect(shown).not.toContain(hidden);
  }
  await expect(liaPage.locator(".keyboard-help-section h3", { hasText: /^Search$/ })).toHaveCount(0);
});

async function readyStep(context, extensionId, { search = true, online = false, engine = "" } = {}) {
  const page = context.pages()[0] || await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/newtab.html`);
  await page.locator("#controlBar:not(.is-loading)").waitFor();
  await page.locator("#startOnboardingButton").click();
  if (!search) await page.locator("#onboardingSearchToggle").evaluate((toggle) => toggle.click());
  if (engine) await page.locator("#onboardingSearchEngineSelect").selectOption(engine);
  await page.locator("#onboardingSetupStep").getByRole("button", { name: "Continue" }).click();
  await page.locator(online ? "#connectedOnboardingButton" : "#localOnboardingButton").click();
  await expect(page.locator("#onboardingReadyStep")).toBeVisible();
  return page;
}

test.describe("setup step", () => {
  test.use({ seedShortcuts: false });

  test("hints teach hidden actions with this platform's keys", async ({ context, extensionId }) => {
    const page = await readyStep(context, extensionId);
    const isMac = await page.evaluate(() => platformKind(currentPlatform()) === "mac");
    const tip = (hint) => page.locator(`[data-setup-tip="${hint}"]`);
    await expect(tip("add")).toHaveText(isMac
      ? "Drop a link on an empty cell, or paste links with \u2318VCommand+V."
      : "Drop a link on an empty cell, or paste links with Ctrl+V.");
    await expect(tip("select")).toHaveText(isMac
      ? "To select several, hold \u2318\u2325Command+Option and drag across them."
      : "To select several, hold Ctrl+Alt and drag across them.");
    // The icon stands for the button, so screen readers hear its name.
    await expect(tip("widgets")).toHaveText("Drag an edge to resize, or the three-dot button to move.");
    await expect(tip("widgets").locator(".three-dot-chip")).toBeVisible();
    await expect(tip("edit")).toHaveText("Select the three-dot button on a shortcut to edit it.");
  });

  test("More hidden actions lists the profile keys only while Profiles is on", async ({ context, extensionId }) => {
    const page = await readyStep(context, extensionId);
    const toggle = page.locator("#onboardingHiddenActionsToggle");
    const actions = page.locator("#onboardingHiddenActionsList dt");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toHaveAccessibleName("More hidden actions");
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(actions).toHaveText([
      "Focus Search", "Undo the last change", "Add the page you're on", "Search in a background tab"
    ]);
    await toggle.click();
    await expect(page.locator("#onboardingHiddenActionsPanel")).toBeHidden();

    // Going Back and turning Profiles on updates the list.
    const choose = async () => {
      await page.locator("#backReadyOnboardingButton").click();
      await page.locator("#backConnectedOnboardingButton").click();
      await page.locator(".onboarding-option").filter({ hasText: "Profiles" }).click();
      await page.locator("#onboardingSetupStep").getByRole("button", { name: "Continue" }).click();
      await page.locator("#localOnboardingButton").click();
      await toggle.click();
    };
    await choose();
    const isMac = await page.evaluate(() => platformKind(currentPlatform()) === "mac");
    await expect(page.locator("#onboardingHiddenActionsList .keyboard-help-row", { hasText: "Switch profiles" }).locator("dd"))
      .toHaveText(isMac ? "\u23251Option+1 to \u23255Option+5" : "Alt+1 to Alt+5");
    await choose();
    await expect(actions.filter({ hasText: "Switch profiles" })).toHaveCount(0);
  });

  test("the flyout closes on a press outside it, Escape, or focus leaving it", async ({ context, extensionId }) => {
    const page = await readyStep(context, extensionId);
    const toggle = page.locator("#onboardingHiddenActionsToggle");
    const panel = page.locator("#onboardingHiddenActionsPanel");

    await toggle.click();
    await expect(panel).toBeVisible();
    await page.locator("#onboardingReadyTitle").click();
    await expect(panel).toBeHidden();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    await toggle.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(page.locator("#onboardingAllShortcutsButton")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(toggle).toBeFocused();
    await expect(page.locator("#onboardingDialog")).toBeVisible();

    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(page.locator("#backReadyOnboardingButton")).toBeFocused();
    await expect(panel).toBeHidden();
  });

  test("a press inside the flyout keeps it open, and Escape still returns focus", async ({ context, extensionId }) => {
    const page = await readyStep(context, extensionId);
    const toggle = page.locator("#onboardingHiddenActionsToggle");
    const panel = page.locator("#onboardingHiddenActionsPanel");
    await toggle.click();
    await page.locator("#onboardingHiddenActionsList dt", { hasText: "Undo the last change" }).click();
    await page.locator("#onboardingHiddenActionsList dd").first().click();
    await expect(panel).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(toggle).toBeFocused();
  });

  test("Shift+Tab out of the flyout closes it, and Escape works with focus outside the dialog", async ({ context, extensionId }) => {
    const page = await readyStep(context, extensionId);
    const toggle = page.locator("#onboardingHiddenActionsToggle");
    const panel = page.locator("#onboardingHiddenActionsPanel");
    const onPage = () => page.evaluate(() => document.activeElement === document.body);

    await toggle.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Shift+Tab");
    if (await onPage()) {
      // Focus left the dialog for the page: Escape still closes the flyout.
      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
      await expect(toggle).toBeFocused();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Shift+Tab");
    }
    await expect(page.locator("#finishOnboardingButton")).toBeFocused();
    await expect(panel).toBeHidden();
  });

  test("Start using Lia finishes setup in one click while the flyout is open", async ({ context, extensionId }) => {
    const page = await readyStep(context, extensionId);
    await page.locator("#onboardingHiddenActionsToggle").click();
    await page.locator("#finishOnboardingButton").click();
    await expect(page.locator("#onboardingDialog")).toBeHidden();
  });

  test("the last step fits common windows with the flyout open, and a shorter one keeps its buttons in view", async ({ context, extensionId }) => {
    const page = await readyStep(context, extensionId);
    await page.locator("#onboardingHiddenActionsToggle").click();
    await expect(page.locator("#onboardingHiddenActionsPanel")).toBeVisible();
    const measure = () => page.evaluate(() => {
      const dialog = document.querySelector("#onboardingDialog");
      const body = document.querySelector("#onboardingReadyStep .onboarding-body");
      return {
        dialogScrolls: dialog.scrollHeight > dialog.clientHeight || dialog.scrollWidth > dialog.clientWidth,
        bodyScrolls: body.scrollHeight > body.clientHeight,
        finishVisible: document.querySelector("#finishOnboardingButton").getBoundingClientRect().bottom <= innerHeight
      };
    });
    for (const [width, height] of [[1280, 720], [1024, 576], [1024, 550]]) {
      await page.setViewportSize({ width, height });
      expect(await measure(), `${width}x${height}`).toEqual({ dialogScrolls: false, bodyScrolls: false, finishVisible: true });
    }
    // A 1280x800 window at 200% zoom, and a narrow one.
    for (const [width, height] of [[640, 400], [320, 480]]) {
      await page.setViewportSize({ width, height });
      expect(await measure(), `${width}x${height}`).toEqual({ dialogScrolls: false, bodyScrolls: true, finishVisible: true });
    }
  });

  test("at 200% zoom quick setup scrolls to its last choice, and each step opens at its top", async ({ context, extensionId }) => {
    const page = context.pages()[0] || await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/newtab.html`);
    await page.locator("#controlBar:not(.is-loading)").waitFor();
    await page.setViewportSize({ width: 640, height: 400 });
    await page.locator("#startOnboardingButton").click();
    const body = page.locator("#onboardingSetupStep .onboarding-body");
    await body.hover();
    await page.mouse.wheel(0, 2000);
    await expect.poll(() => page.evaluate(() => {
      const box = document.querySelector("#onboardingSetupStep .onboarding-body").getBoundingClientRect();
      const keys = document.querySelector("#onboardingProfilesToggle").getBoundingClientRect();
      const options = document.querySelector(".onboarding-options");
      return keys.bottom <= box.bottom && options.scrollHeight <= options.clientHeight;
    })).toBe(true);
    await page.locator("#onboardingSetupStep").getByRole("button", { name: "Continue" }).click();
    // The steps to read start on the dialog, so nothing out of view is focused.
    await expect(page.locator("#onboardingDialog")).toBeFocused();
    await page.locator("#backConnectedOnboardingButton").click();
    await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBe(0);
  });

  test("the tips stay when both widgets are off", async ({ context, extensionId }) => {
    // They teach widgets someone may turn on later.
    const page = await readyStep(context, extensionId, { search: false });
    await expect(page.locator('[data-setup-tip="widgets"]')).toBeVisible();
    await expect(page.locator("#onboardingReadyMessage")).toHaveText("Online features are off. You can enable them in Settings.");
  });

  test("the message says what Search can do with an engine that needs online features", async ({ context, extensionId }) => {
    const page = await readyStep(context, extensionId, { engine: "duckduckgo" });
    await expect(page.locator("#onboardingReadyMessage")).toHaveText(
      "Online features are off. You can enable them in Settings. Until then, Search works only with Browser default."
    );
  });

  test("Open Help opens the sheet over setup and returns to it", async ({ context, extensionId }) => {
    const page = await readyStep(context, extensionId, { online: true });
    await expect(page.locator("#onboardingReadyMessage")).toBeHidden();
    await page.locator("#onboardingHiddenActionsToggle").click();
    const help = page.locator("#onboardingAllShortcutsButton");
    await help.focus();
    await page.keyboard.press("Enter");
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeHidden();
    await expect(page.locator("#onboardingReadyStep")).toBeVisible();
    await expect(help).toBeFocused();
  });
});
