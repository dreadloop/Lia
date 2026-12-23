const { test, expect } = require("./fixtures.cjs");
const { revealControls } = require("./page-helpers.cjs");

// Control bar auto-hide and position.
// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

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
  // A malformed value counts as off, not as a truthy string.
  await liaPage.evaluate(() => storageSet(AUTO_HIDE_CONTROL_BAR_KEY, true));
  await expect.poll(() => second.evaluate(() => state.autoHideControlBar)).toBe(true);
  await liaPage.evaluate(() => storageSet(AUTO_HIDE_CONTROL_BAR_KEY, 'false'));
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

    // The bar eases to its new edge, and Lia places the open flyout again
    // once it lands. Measuring sooner sees the bar partway there.
    await controlBar.evaluate((bar) => Promise.all(
      bar.getAnimations().map((animation) => animation.finished.catch(() => {}))
    ));
    await liaPage.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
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
