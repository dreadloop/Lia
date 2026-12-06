const { test, expect } = require('./fixtures.cjs');

// Saved shortcuts put many tab stops between the control bar and the end of
// <body>, where the flyouts live, so a misordered Tab visibly skips them.
test.use({ seedShortcuts: true });

const FLYOUTS = [
  { name: 'Settings', button: 'settingsButton', menu: 'settingsMenu', next: 'shortcutList' },
  { name: 'Profiles', button: 'profilesButton', menu: 'profilesMenu', next: 'widgetsButton', profiles: true },
  { name: 'Widgets', button: 'widgetsButton', menu: 'widgetsMenu', next: 'settingsButton' }
];

const focusedWithin = (page, id) => page.evaluate(
  (target) => document.getElementById(target).contains(document.activeElement), id
);
const focusedIs = (page, id) => page.evaluate(
  (target) => document.activeElement === document.getElementById(target), id
);
// Native dialogs restore focus before the next frame, and Lia's close handler
// acts one frame after that.
const settleFrames = (page) => page.evaluate(() => new Promise((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}));

for (const { name, button, menu, next, profiles } of FLYOUTS) {
  test(`Tab enters and leaves the open ${name} flyout between the bar buttons`, async ({ liaPage }) => {
    await liaPage.evaluate(async (profilesEnabled) => {
      if (profilesEnabled) {
        await storageSet(PROFILES_ENABLED_KEY, true);
        state.profilesEnabled = true;
        updateProfilesVisibility();
      }
      await setAutoHideControlBarEnabled(true);
    }, Boolean(profiles));
    const bar = liaPage.locator('#controlBar');

    await liaPage.locator(`#${button}`).focus();
    await liaPage.keyboard.press('Enter');
    await expect(liaPage.locator(`#${menu}`)).toBeVisible();
    // Opening must not move focus: Settings starts on a Theme radio.
    expect(await focusedIs(liaPage, button)).toBe(true);

    await liaPage.keyboard.press('Tab');
    expect(await focusedWithin(liaPage, menu)).toBe(true);
    await expect(bar).toHaveClass(/is-revealed/);

    await liaPage.keyboard.press('Shift+Tab');
    expect(await focusedIs(liaPage, button)).toBe(true);

    await liaPage.keyboard.press('Tab');
    let stops = 1;
    while (await focusedWithin(liaPage, menu) && stops < 150) {
      await liaPage.keyboard.press('Tab');
      stops += 1;
    }
    expect(stops).toBeLessThan(150);
    expect(await focusedWithin(liaPage, next)).toBe(true);
    await expect(bar).toHaveClass(/is-revealed/);
    await expect(liaPage.locator(`#${menu}`)).toBeVisible();

    await liaPage.keyboard.press('Shift+Tab');
    expect(await focusedWithin(liaPage, menu)).toBe(true);
    // Walking back through the flyout ends at the same button.
    let backSteps = 0;
    while (await focusedWithin(liaPage, menu) && backSteps < 150) {
      await liaPage.keyboard.press('Shift+Tab');
      backSteps += 1;
    }
    expect(await focusedIs(liaPage, button)).toBe(true);
    expect(backSteps).toBe(stops - 1);
  });
}

test('Tab through the Settings flyout counts the Theme radios as one stop', async ({ liaPage }) => {
  await liaPage.locator('#settingsButton').focus();
  await liaPage.keyboard.press('Enter');
  await liaPage.keyboard.press('Tab');
  const first = await liaPage.evaluate(() => ({
    name: document.activeElement.name,
    checked: document.activeElement.checked
  }));
  expect(first).toEqual({ name: 'theme', checked: true });
  await liaPage.keyboard.press('Tab');
  expect(await liaPage.evaluate(() => document.activeElement.name)).not.toBe('theme');
});

test('Escape closes an open flyout with focus on its button after Tab entered it', async ({ liaPage }) => {
  await liaPage.locator('#widgetsButton').focus();
  await liaPage.keyboard.press('Enter');
  await liaPage.keyboard.press('Tab');
  await liaPage.keyboard.press('Escape');
  await expect(liaPage.locator('#widgetsMenu')).toBeHidden();
  expect(await focusedIs(liaPage, 'widgetsButton')).toBe(true);
});

test('shortcut details opened by keyboard return focus to its edit button', async ({ liaPage }) => {
  const edit = liaPage.locator('.tile .tile-edit').first();
  await edit.focus();
  await liaPage.keyboard.press('Enter');
  await expect(liaPage.locator('#tileDialog')).toBeVisible();
  await liaPage.keyboard.press('Escape');
  await expect(liaPage.locator('#tileDialog')).toBeHidden();
  await settleFrames(liaPage);
  expect(await liaPage.evaluate(() => document.activeElement.classList.contains('tile-edit'))).toBe(true);
  expect(await liaPage.evaluate(() => document.activeElement.getAttribute('aria-label')))
    .toBe(await edit.getAttribute('aria-label'));
});

test('a deleted shortcut hands keyboard focus to another shortcut', async ({ liaPage }) => {
  await liaPage.locator('.tile .tile-edit').first().focus();
  await liaPage.keyboard.press('Enter');
  await expect(liaPage.locator('#tileDialog')).toBeVisible();
  await liaPage.locator('#deleteTileButton').first().click();
  await expect(liaPage.locator('#tileDialog')).toBeHidden();
  await settleFrames(liaPage);
  expect(await liaPage.evaluate(() => document.activeElement === document.body)).toBe(false);
});

test('the Add dialogs opened by keyboard return focus to the Add button', async ({ liaPage }) => {
  await liaPage.evaluate(() => setAutoHideControlBarEnabled(true));
  await liaPage.locator('#addTileButton').focus();
  await liaPage.keyboard.press('Enter');
  await expect(liaPage.locator('#urlPromptDialog')).toBeVisible();
  await liaPage.keyboard.press('Escape');
  await expect(liaPage.locator('#urlPromptDialog')).toBeHidden();
  await settleFrames(liaPage);
  expect(await focusedIs(liaPage, 'addTileButton')).toBe(true);
  // Keyboard focus on the bar reveals it on purpose.
  await expect(liaPage.locator('#controlBar')).toHaveClass(/is-revealed/);

  await liaPage.keyboard.press('Enter');
  await liaPage.keyboard.type('example.com');
  await liaPage.keyboard.press('Enter');
  await expect(liaPage.locator('#tileDialog')).toBeVisible();
  await liaPage.keyboard.press('Escape');
  await expect(liaPage.locator('#tileDialog')).toBeHidden();
  await settleFrames(liaPage);
  expect(await focusedIs(liaPage, 'addTileButton')).toBe(true);
});

test('import and export dialogs opened from Settings by keyboard return to the Settings button', async ({ liaPage }) => {
  await liaPage.evaluate(() => setAutoHideControlBarEnabled(true));
  await liaPage.locator('#settingsButton').focus();
  await liaPage.keyboard.press('Enter');
  await liaPage.locator('#importExportButton').focus();
  await liaPage.keyboard.press('Enter');
  await expect(liaPage.locator('#dataDialog')).toBeVisible();
  await liaPage.keyboard.press('Escape');
  await expect(liaPage.locator('#dataDialog')).toBeHidden();
  await settleFrames(liaPage);
  expect(await focusedIs(liaPage, 'settingsButton')).toBe(true);
  await expect(liaPage.locator('#controlBar')).toHaveClass(/is-revealed/);

  // The chained Import dialog keeps the original opener.
  await liaPage.keyboard.press('Enter');
  await liaPage.locator('#importExportButton').focus();
  await liaPage.keyboard.press('Enter');
  await liaPage.locator('#importConfigButton').focus();
  await liaPage.keyboard.press('Enter');
  await expect(liaPage.locator('#importDialog')).toBeVisible();
  await liaPage.keyboard.press('Escape');
  await expect(liaPage.locator('#importDialog')).toBeHidden();
  await settleFrames(liaPage);
  expect(await focusedIs(liaPage, 'settingsButton')).toBe(true);
});

test('bulk add opened from the Add dialog by keyboard returns through Add to the Add button', async ({ liaPage }) => {
  await liaPage.locator('#addTileButton').focus();
  await liaPage.keyboard.press('Enter');
  await liaPage.locator('#bulkAddButton').focus();
  await liaPage.keyboard.press('Enter');
  await expect(liaPage.locator('#bulkAddDialog')).toBeVisible();
  await liaPage.keyboard.press('Escape');
  await expect(liaPage.locator('#bulkAddDialog')).toBeHidden();
  await expect(liaPage.locator('#urlPromptDialog')).toBeVisible();
  await settleFrames(liaPage);
  expect(await focusedIs(liaPage, 'bulkAddButton')).toBe(true);
  await liaPage.keyboard.press('Escape');
  await expect(liaPage.locator('#urlPromptDialog')).toBeHidden();
  await settleFrames(liaPage);
  expect(await focusedIs(liaPage, 'addTileButton')).toBe(true);
});

test('profile deletion opened by keyboard returns to the Profiles button', async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    await storageSet(PROFILES_ENABLED_KEY, true);
    state.profilesEnabled = true;
    updateProfilesVisibility();
    await handleAddProfile();
  });
  await liaPage.locator('#profilesButton').focus();
  await liaPage.keyboard.press('Enter');
  await liaPage.locator('[data-profile-action="delete"]').first().focus();
  await liaPage.keyboard.press('Enter');
  await expect(liaPage.locator('#profileDeleteDialog')).toBeVisible();
  await liaPage.keyboard.press('Escape');
  await expect(liaPage.locator('#profileDeleteDialog')).toBeHidden();
  await settleFrames(liaPage);
  expect(await focusedIs(liaPage, 'profilesButton')).toBe(true);
});

for (const [name, button, dialog] of [
  ['Search settings', 'searchConfigButton', 'searchConfigDialog'],
  ['Notes settings', 'notesConfigButton', 'notesConfigDialog']
]) {
  test(`${name} opened by keyboard return focus to their button`, async ({ liaPage }) => {
    if (button === 'notesConfigButton') {
      await liaPage.evaluate(() => {
        showNotesWidgetToggle.checked = true;
        return handleNotesVisibilityChange();
      });
    }
    await liaPage.locator(`#${button}`).focus();
    await liaPage.keyboard.press('Enter');
    await expect(liaPage.locator(`#${dialog}`)).toBeVisible();
    await liaPage.keyboard.press('Escape');
    await expect(liaPage.locator(`#${dialog}`)).toBeHidden();
    await settleFrames(liaPage);
    expect(await focusedIs(liaPage, button)).toBe(true);
  });
}

test('pointer-opened dialogs still blur their opener so the auto-hidden bar and edit button do not stay pinned', async ({ liaPage }) => {
  await liaPage.evaluate(() => setAutoHideControlBarEnabled(true));
  const viewport = liaPage.viewportSize();
  const bar = liaPage.locator('#controlBar');

  await liaPage.mouse.move(viewport.width - 1, viewport.height / 2);
  await expect(bar).toHaveClass(/is-revealed/);
  await liaPage.locator('#addTileButton').click();
  await expect(liaPage.locator('#urlPromptDialog')).toBeVisible();
  await liaPage.keyboard.press('Escape');
  await settleFrames(liaPage);
  expect(await liaPage.evaluate(() => document.activeElement === document.body)).toBe(true);
  await liaPage.mouse.move(viewport.width / 2, viewport.height / 2);
  await expect(bar).not.toHaveClass(/is-revealed/);

  const tile = liaPage.locator('.tile').first();
  await tile.hover();
  await tile.locator('.tile-edit').click();
  await expect(liaPage.locator('#tileDialog')).toBeVisible();
  await liaPage.keyboard.press('Escape');
  await settleFrames(liaPage);
  expect(await liaPage.evaluate(() => document.activeElement === document.body)).toBe(true);
});

// Control bar position and auto-hide stay disabled while their value saves,
// and disabling the focused control drops focus to <body>. Theme stays enabled.
test('arrow keys in saved Settings controls keep keyboard focus', async ({ liaPage }) => {
  const focusedValue = (name) => liaPage.evaluate((group) => {
    const active = document.activeElement;
    return active?.name === group ? active.value : null;
  }, name);

  await liaPage.locator('#settingsButton').focus();
  await liaPage.keyboard.press('Enter');
  await expect(liaPage.locator('#settingsMenu')).toBeVisible();

  await liaPage.locator('input[name="theme"]:checked').focus();
  await liaPage.keyboard.press('ArrowRight');
  await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.theme)).toBe('light');
  await expect.poll(() => focusedValue('theme')).toBe('light');
  await liaPage.keyboard.press('ArrowRight');
  await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.theme)).toBe('dark');
  await expect.poll(() => focusedValue('theme')).toBe('dark');

  await liaPage.locator('input[name="controlBarPosition"]:checked').focus();
  await liaPage.keyboard.press('ArrowRight');
  await expect.poll(() => liaPage.evaluate(() => state.controlBarPosition)).toBe('bottom');
  await expect.poll(() => focusedValue('controlBarPosition')).toBe('bottom');

  await liaPage.locator('#autoHideControlBarToggle').focus();
  await liaPage.keyboard.press('Space');
  await expect.poll(() => liaPage.evaluate(() => state.autoHideControlBar)).toBe(true);
  await expect.poll(() => focusedIs(liaPage, 'autoHideControlBarToggle')).toBe(true);
  await expect(liaPage.locator('#settingsMenu')).toBeVisible();
});
