const { test, expect } = require("./fixtures.cjs");

test.use({ seedShortcuts: true });

const sheet = (page) => page.locator("#keyboardHelpDialog");
const actions = (page) => page.locator("#keyboardHelpDialog dt").allTextContents();

test("? opens the sheet and Escape closes it", async ({ liaPage }) => {
  await liaPage.locator("body").click({ position: { x: 5, y: 5 } });
  await liaPage.keyboard.press("Shift+Slash");
  await expect(sheet(liaPage)).toBeVisible();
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
  await liaPage.locator("#keyboardHelpButton").focus();
  await liaPage.keyboard.press("Enter");
  await expect(sheet(liaPage)).toBeVisible();
  await expect(liaPage.locator("#settingsMenu")).toBeHidden();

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
    state.profileKeyboardShortcutsEnabled = true;
  });
  await liaPage.evaluate(() => openKeyboardHelp());
  expect(await actions(liaPage)).toEqual(expect.arrayContaining(["Focus Search", "Switch profiles", "Search in this tab", "Resize Search or Notes"]));
  await liaPage.keyboard.press("Escape");

  await liaPage.evaluate(() => {
    state.profileKeyboardShortcutsEnabled = false;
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
    await expect(page.locator('[data-setup-tip="organize"] kbd')).toHaveCount(1);
    await expect(page.locator('[data-setup-tip="widgets"]')).toHaveText("To resize Search or Notes, drag its edge.");
  });

  test("More hidden actions opens in place and lists what the hints don't teach", async ({ context, extensionId }) => {
    const page = await readyStep(context, extensionId);
    const toggle = page.locator("#onboardingHiddenActionsToggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#onboardingHiddenActionsPanel")).toBeHidden();
    await expect(toggle).toHaveAccessibleName("More hidden actions");

    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#onboardingHiddenActionsList dt")).toHaveText([
      "Focus Search", "Undo the last change", "Add the page you're on", "Swap two shortcuts", "Search in a background tab"
    ]);

    await toggle.click();
    await expect(page.locator("#onboardingHiddenActionsPanel")).toBeHidden();
  });

  test("turning both widgets off in setup leaves out their rows but keeps the resize tip", async ({ context, extensionId }) => {
    const page = await readyStep(context, extensionId, { search: false });
    // The tip teaches widgets someone may turn on later, so it always shows.
    await expect(page.locator('[data-setup-tip="widgets"]')).toHaveText("To resize Search or Notes, drag its edge.");
    await page.locator("#onboardingHiddenActionsToggle").click();
    await expect(page.locator("#onboardingHiddenActionsList dt")).toHaveText([
      "Undo the last change", "Add the page you're on", "Swap two shortcuts"
    ]);
  });

  test("See all keyboard shortcuts opens the sheet over setup and returns to it", async ({ context, extensionId }) => {
    const page = await readyStep(context, extensionId);
    await page.locator("#onboardingHiddenActionsToggle").click();
    await page.locator("#onboardingAllShortcutsButton").click();
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeHidden();
    await expect(page.locator("#onboardingReadyStep")).toBeVisible();
    await expect(page.locator("#onboardingAllShortcutsButton")).toBeFocused();
  });

  test("the empty-profile tip's ? button opens the sheet", async ({ context, extensionId }) => {
    // Search sits on the tip's row and would hide it.
    const page = await readyStep(context, extensionId, { search: false });
    await page.locator("#finishOnboardingButton").click();
    await expect(page.locator("#onboardingDialog")).toBeHidden();
    const help = page.getByRole("button", { name: "Show keyboard shortcuts" });
    await expect(help).toBeVisible();
    await help.click();
    await expect(sheet(page)).toBeVisible();
  });
});
