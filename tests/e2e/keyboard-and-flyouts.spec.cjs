const { test, expect } = require("./fixtures.cjs");
const { revealControls, addShortcut, readActiveProfile, expectKeyboardLandmarksInOrder } = require("./page-helpers.cjs");

// Keyboard order, search focus, and flyout layout in narrow and zoomed windows.
// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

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

// One test per dock position. Every open and close below waits out the control
// bar's reveal and hide slides, and all four positions in one test took about
// 20 of its 30 seconds on an idle machine, so a loaded one ran out of time.
for (const position of ["right", "left", "top", "bottom"]) {
  test(`control flyouts leave their buttons usable in narrow and zoomed layouts, docked ${position}`, async ({ liaPage }) => {
    await liaPage.setViewportSize({ width: 1280, height: 900 });
    await liaPage.locator("#settingsButton").click();
    await liaPage.locator("#enableProfilesToggle").locator("..").click();
    await expect(liaPage.locator("#profilesContainer")).toBeVisible();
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

    await liaPage.locator("#settingsButton").click();
    await liaPage.setViewportSize({ width: 1280, height: 900 });
    await expect.poll(() => liaPage.locator("#settingsMenu").evaluate(element =>
      element.getBoundingClientRect().width
    )).toBe(420);
    await liaPage.keyboard.press("Escape");
    await expect(liaPage.locator("#settingsMenu")).toBeHidden();
    await expect(liaPage.locator("#settingsButton")).toBeFocused();
  });
}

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
  const mask = () => input.evaluate(element => getComputedStyle(element).maskImage);
  const fadeEnd = () => input.evaluate(element => getComputedStyle(element).getPropertyValue("--scroll-fade-end"));
  // Chrome keeps the hidden clear button's 26px with or without a draft, so
  // the fade always ends there.
  const endsAtClearButton = /transparent calc\(100% - 26px\)|rgba\(0, 0, 0, 0\) calc\(100% - 26px\)/;
  await input.fill(`a long draft ${"that keeps going ".repeat(6)}`);
  await input.press("Home");
  await input.blur();
  await expect.poll(mask).toMatch(endsAtClearButton);
  await expect.poll(fadeEnd).toBe("24px");
  await input.fill("");
  await expect.poll(mask).toMatch(endsAtClearButton);
});
