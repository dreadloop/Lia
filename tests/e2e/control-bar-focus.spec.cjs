const { test, expect } = require('./fixtures.cjs');

async function barIsOffscreen(page) {
  return page.locator('#controlBar').evaluate((bar) => {
    const rect = bar.getBoundingClientRect();
    return rect.right <= 0 || rect.left >= innerWidth
      || rect.bottom <= 0 || rect.top >= innerHeight;
  });
}

for (const position of ['right', 'left', 'top', 'bottom']) {
  test(`auto-hide clears stale hover on window blur at the ${position} edge`, async ({ liaPage }) => {
    await liaPage.evaluate(async (edge) => {
      await setControlBarPosition(edge);
      await setAutoHideControlBarEnabled(true);
    }, position);
    const viewport = liaPage.viewportSize();
    const x = position === 'left' ? 1 : position === 'right' ? viewport.width - 1 : viewport.width / 2;
    const y = position === 'top' ? 1 : position === 'bottom' ? viewport.height - 1 : viewport.height / 2;
    await liaPage.mouse.move(x, y);
    const bar = liaPage.locator('#controlBar');
    await expect(bar).toHaveClass(/is-revealed/);
    await bar.hover();
    // Model a window switch without pointerleave. Chromium can keep :hover.
    await liaPage.evaluate(() => window.dispatchEvent(new Event('blur')));
    await expect(bar).not.toHaveClass(/is-revealed/);
    await expect.poll(() => barIsOffscreen(liaPage)).toBe(true);
    expect(await liaPage.evaluate(() => isControlBarHovered)).toBe(false);
    await liaPage.mouse.move(viewport.width / 2, viewport.height / 2);
    await liaPage.mouse.move(x, y);
    await expect(bar).toHaveClass(/is-revealed/);
  });
}

test('auto-hide closes flyouts on blur and restores keyboard access on focus', async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    await storageSet(PROFILES_ENABLED_KEY, true);
    state.profilesEnabled = true;
    updateProfilesVisibility();
    await setAutoHideControlBarEnabled(true);
  });
  for (const [button, menu] of [['settingsButton', 'settingsMenu'], ['profilesButton', 'profilesMenu'], ['widgetsButton', 'widgetsMenu']]) {
    await liaPage.evaluate((id) => document.getElementById(id).focus(), button);
    await liaPage.keyboard.press('Enter');
    await expect(liaPage.locator(`#${menu}`)).toBeVisible();
    await liaPage.evaluate(() => window.dispatchEvent(new Event('blur')));
    await expect(liaPage.locator(`#${menu}`)).toBeHidden();
    await expect(liaPage.locator(`#${button}`)).toHaveAttribute('aria-expanded', 'false');
    await expect.poll(() => barIsOffscreen(liaPage)).toBe(true);
    await liaPage.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(liaPage.locator('#controlBar')).toHaveClass(/is-revealed/);
  }
});

test('blur preserves the control bar and menus when auto-hide is disabled', async ({ liaPage }) => {
  await liaPage.locator('#settingsButton').click();
  await liaPage.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(liaPage.locator('#settingsMenu')).toBeVisible();
  expect(await barIsOffscreen(liaPage)).toBe(false);
});

test('inactive documents ignore reveal events and settings reapplication', async ({ liaPage }) => {
  await liaPage.evaluate(() => setAutoHideControlBarEnabled(true));
  const result = await liaPage.evaluate(() => {
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false });
    try {
      window.dispatchEvent(new Event('blur'));
      document.dispatchEvent(new PointerEvent('pointermove', { clientX: innerWidth - 1, clientY: innerHeight / 2 }));
      settingsButton.focus();
      const afterEvents = controlBar.classList.contains('is-revealed');
      applyControlBarAutoHide();
      return { afterEvents, afterApply: controlBar.classList.contains('is-revealed') };
    } finally {
      delete document.hasFocus;
    }
  });
  expect(result).toEqual({ afterEvents: false, afterApply: false });
});
