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
    "Anywhere on the page", "Mouse", "Search", "Select shortcuts"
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
  const moveWidgets = liaPage.locator(".keyboard-help-row", { hasText: "Move Search or Notes" }).locator("dd");
  await expect(moveWidgets.locator(".keep-together .three-dot-chip")).toHaveAttribute("aria-hidden", "true");

  await liaPage.keyboard.press("Escape");
  await expect(sheet(liaPage)).toBeHidden();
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

async function readyStep(context, extensionId, { search = true } = {}) {
  const page = context.pages()[0] || await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/newtab.html`);
  await page.locator("#controlBar:not(.is-loading)").waitFor();
  await page.locator("#startOnboardingButton").click();
  if (!search) await page.locator("#onboardingSearchToggle").evaluate((toggle) => toggle.click());
  await page.locator("#onboardingSetupStep").getByRole("button", { name: "Continue" }).click();
  await page.locator("#localOnboardingButton").click();
  await expect(page.locator("#onboardingReadyStep")).toBeVisible();
  return page;
}

test.describe("setup step", () => {
  test.use({ seedShortcuts: false });

  test("hints teach hidden actions with this platform's keys", async ({ context, extensionId }) => {
    const page = await readyStep(context, extensionId);
    const isMac = await page.evaluate(() => platformKind(currentPlatform()) === "mac");
    await expect(page.locator('[data-setup-tip="add"]')).toHaveText(isMac
      ? "Or drop a link on an empty cell, or paste links with \u2318VCommand+V."
      : "Or drop a link on an empty cell, or paste links with Ctrl+V.");
    await expect(page.locator('[data-setup-tip="widgets"]')).toHaveText("To resize Search or Notes, drag its edge.");
  });

  test("More hidden actions opens as a flyout and lists what the hints don't teach", async ({ context, extensionId }) => {
    const page = await readyStep(context, extensionId);
    const toggle = page.locator("#onboardingHiddenActionsToggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#onboardingHiddenActionsPanel")).toBeHidden();
    await expect(toggle).toHaveAccessibleName("More hidden actions");

    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#onboardingHiddenActionsList dt")).toHaveText([
      "Focus Search", "Undo the last change", "Add the page you're on", "Search in a background tab", "Select several shortcuts"
    ]);
    const isMac = await page.evaluate(() => platformKind(currentPlatform()) === "mac");
    await expect(page.locator("#onboardingHiddenActionsList .keyboard-help-row", { hasText: "Select several shortcuts" }).locator("dd"))
      .toHaveText(isMac ? "\u2318\u2325Command+Option + click or drag" : "Ctrl+Alt + click or drag");

    await toggle.click();
    await expect(page.locator("#onboardingHiddenActionsPanel")).toBeHidden();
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

  for (const viewport of [{ width: 1280, height: 720 }, { width: 1024, height: 576 }]) {
    test(`the ready step fits a ${viewport.width}x${viewport.height} window with the flyout open`, async ({ context, extensionId }) => {
      const page = await readyStep(context, extensionId);
      await page.setViewportSize(viewport);
      await page.locator("#onboardingHiddenActionsToggle").click();
      await expect(page.locator("#onboardingHiddenActionsPanel")).toBeVisible();
      const fit = await page.evaluate(() => {
        const dialog = document.querySelector("#onboardingDialog");
        const flyout = document.querySelector("#onboardingHiddenActionsPanel").getBoundingClientRect();
        const box = dialog.getBoundingClientRect();
        return {
          overflow: dialog.scrollHeight - dialog.clientHeight,
          inside: flyout.top >= box.top && flyout.bottom <= box.bottom,
          finishVisible: document.querySelector("#finishOnboardingButton").getBoundingClientRect().bottom <= innerHeight
        };
      });
      expect(fit).toEqual({ overflow: 0, inside: true, finishVisible: true });
    });
  }

  test("turning both widgets off in setup leaves out their rows but keeps the resize tip", async ({ context, extensionId }) => {
    const page = await readyStep(context, extensionId, { search: false });
    // The tip teaches widgets someone may turn on later, so it always shows.
    await expect(page.locator('[data-setup-tip="widgets"]')).toHaveText("To resize Search or Notes, drag its edge.");
    await page.locator("#onboardingHiddenActionsToggle").click();
    await expect(page.locator("#onboardingHiddenActionsList dt")).toHaveText([
      "Undo the last change", "Add the page you're on", "Select several shortcuts"
    ]);
  });

  test("Open Help opens the sheet over setup and returns to it", async ({ context, extensionId }) => {
    const page = await readyStep(context, extensionId);
    await page.locator("#onboardingHiddenActionsToggle").click();
    await page.locator("#onboardingAllShortcutsButton").click();
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeHidden();
    await expect(page.locator("#onboardingReadyStep")).toBeVisible();
    await expect(page.locator("#onboardingAllShortcutsButton")).toBeFocused();
  });
});
