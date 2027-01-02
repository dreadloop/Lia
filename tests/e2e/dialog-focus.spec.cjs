const { test, expect } = require('./fixtures.cjs');

const focusedIs = (page, id) => page.evaluate(
  (target) => document.activeElement === document.getElementById(target), id
);
// Native dialogs restore focus before the next frame, and Lia's close handler
// acts one frame after that.
const settleFrames = (page) => page.evaluate(() => new Promise((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}));

async function declineOnlineFeatures(page) {
  await page.evaluate(async () => {
    await storageSet(CONNECTED_FEATURES_CONSENT_KEY, CONNECTED_FEATURES_DECLINED);
    state.connectedFeaturesConsent = CONNECTED_FEATURES_DECLINED;
    syncConnectedFeaturesToUI();
  });
}

const CLOSERS = [
  ['Escape', (page) => page.keyboard.press('Escape')],
  ['Keep Lia local', (page) => page.locator('#declineConnectedFeaturesButton').focus().then(() => page.keyboard.press('Enter'))],
  ['Enable online features', (page) => page.locator('#acceptConnectedFeaturesButton').focus().then(() => page.keyboard.press('Enter'))]
];

for (const [name, close] of CLOSERS) {
  test(`the Online features dialog opened from the switch by keyboard returns focus after ${name}`, async ({ liaPage }) => {
    await declineOnlineFeatures(liaPage);
    await liaPage.evaluate(() => setAutoHideControlBarEnabled(true));
    await liaPage.locator('#settingsButton').focus();
    await liaPage.keyboard.press('Enter');
    let stops = 0;
    while (!(await focusedIs(liaPage, 'connectedFeaturesToggle')) && stops < 60) {
      await liaPage.keyboard.press('Tab');
      stops += 1;
    }
    expect(await focusedIs(liaPage, 'connectedFeaturesToggle')).toBe(true);
    await liaPage.keyboard.press('Space');
    await expect(liaPage.locator('#connectedFeaturesDialog')).toBeVisible();

    await close(liaPage);
    await expect(liaPage.locator('#connectedFeaturesDialog')).toBeHidden();
    await settleFrames(liaPage);
    // Closing the dialog closes the Settings flyout, so focus lands on its button.
    expect(await focusedIs(liaPage, 'settingsButton')).toBe(true);
    await expect(liaPage.locator('#controlBar')).toHaveClass(/is-revealed/);
  });
}

test('the Online features dialog opened from the switch by pointer releases focus', async ({ liaPage }) => {
  await declineOnlineFeatures(liaPage);
  await liaPage.evaluate(() => setAutoHideControlBarEnabled(true));
  const viewport = liaPage.viewportSize();
  await liaPage.mouse.move(viewport.width - 1, viewport.height / 2);
  await liaPage.locator('#settingsButton').click();
  await liaPage.locator('label.switch:has(#connectedFeaturesToggle)').click();
  await expect(liaPage.locator('#connectedFeaturesDialog')).toBeVisible();
  await liaPage.keyboard.press('Escape');
  await expect(liaPage.locator('#connectedFeaturesDialog')).toBeHidden();
  await settleFrames(liaPage);
  expect(await liaPage.evaluate(() => document.activeElement === document.body)).toBe(true);
  await liaPage.mouse.move(viewport.width / 2, viewport.height / 2);
  await expect(liaPage.locator('#controlBar')).not.toHaveClass(/is-revealed/);
});

// Browser default searches without online features, so these submit a chat
// prompt, which still asks for them.
async function useChatMode(page) {
  await page.locator('#chatModeButton').click();
  await expect(page.locator('#chatModeButton')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => state.searchSelectionSaving)).toBe(false);
}

test('the Online features dialog opened by a keyboard search submit returns focus to the search field', async ({ liaPage }) => {
  await declineOnlineFeatures(liaPage);
  await useChatMode(liaPage);
  await liaPage.locator('#searchInput').focus();
  await liaPage.keyboard.type('lia');
  await liaPage.keyboard.press('Enter');
  await expect(liaPage.locator('#connectedFeaturesDialog')).toBeVisible();
  await liaPage.keyboard.press('Escape');
  await expect(liaPage.locator('#connectedFeaturesDialog')).toBeHidden();
  await settleFrames(liaPage);
  expect(await focusedIs(liaPage, 'searchInput')).toBe(true);
});

test('turning Online features off leaves no opener record for a later dialog', async ({ liaPage }) => {
  await liaPage.locator('#settingsButton').focus();
  await liaPage.keyboard.press('Enter');
  await liaPage.locator('#connectedFeaturesToggle').focus();
  await liaPage.keyboard.press('Space');
  await expect.poll(() => liaPage.evaluate(() => state.connectedFeaturesConsent)).toBe('declined');
  await expect(liaPage.locator('#connectedFeaturesDialog')).toBeHidden();
  await liaPage.keyboard.press('Escape');

  await useChatMode(liaPage);
  await liaPage.locator('#searchInput').focus();
  await liaPage.keyboard.type('lia');
  await liaPage.keyboard.press('Enter');
  await expect(liaPage.locator('#connectedFeaturesDialog')).toBeVisible();
  await liaPage.keyboard.press('Escape');
  await expect(liaPage.locator('#connectedFeaturesDialog')).toBeHidden();
  await settleFrames(liaPage);
  expect(await focusedIs(liaPage, 'searchInput')).toBe(true);
});

// Where each dialog puts focus when it opens, by keyboard where one exists.
// Close never starts focused: Chrome would ring it after a keyboard open.
// Dialogs with nothing to type start on themselves, forms on their field, and
// confirms on their safe choice. Every dialog on the page needs a row.
async function pressOn(page, selector) {
  await page.locator(selector).first().focus();
  await page.keyboard.press('Enter');
}

const DIALOG_FOCUS = [
  ['keyboardHelpDialog', 'keyboardHelpDialog', async (page) => {
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Shift+Slash');
  }],
  ['dataDialog', 'dataDialog', async (page) => {
    await pressOn(page, '#settingsButton');
    await pressOn(page, '#importExportButton');
  }],
  ['importDialog', 'importDialog', async (page) => {
    await pressOn(page, '#settingsButton');
    await pressOn(page, '#importExportButton');
    await pressOn(page, '#importConfigButton');
  }],
  ['importConfirmDialog', 'importConfirmCancel', (page) => page.evaluate(() => {
    openImportDialog('config');
    void confirmConfigImport({ profiles: [state.activeProfile] }, 'synthetic.json');
  })],
  ['noticeDialog', 'closeNoticeButton', (page) => page.evaluate(() => showNotice('Synthetic notice', ['Something happened.']))],
  ['dataTransferStatus', 'dataTransferStatus', (page) => page.evaluate(() => {
    runDataTransfer('Exporting…', () => new Promise(() => {}), { showImmediately: true });
  })],
  ['searchConfigDialog', 'searchConfigDialog', (page) => pressOn(page, '#searchConfigButton')],
  ['notesConfigDialog', 'notesConfigDialog', async (page) => {
    await page.locator('#widgetsButton').click();
    await page.locator('.settings-row').filter({ hasText: 'Notes' }).locator('label.switch').click();
    await expect(page.locator('#notesWidget')).toBeVisible();
    await page.keyboard.press('Escape');
    await pressOn(page, '#notesConfigButton');
  }],
  ['urlPromptDialog', 'urlPromptInput', (page) => pressOn(page, '#addTileButton')],
  ['bulkAddDialog', 'bulkUrlsInput', async (page) => {
    await pressOn(page, '#addTileButton');
    await pressOn(page, '#bulkAddButton');
  }],
  ['tileDialog', 'tileTitle', (page) => pressOn(page, '.tile-edit')],
  ['profileDeleteDialog', 'profileDeleteCancel', async (page) => {
    await page.evaluate(async () => {
      await storageSet(PROFILES_ENABLED_KEY, true);
      state.profilesEnabled = true;
      updateProfilesVisibility();
      await handleAddProfile();
    });
    await pressOn(page, '#profilesButton');
    await pressOn(page, '[data-profile-action="delete"]');
  }],
  ['openSelectionDialog', 'openSelectionCancel', (page) => page.evaluate(() => {
    confirmOpenSelection(11, { detail: 0 }, { inWindow: false });
  })],
  ['connectedFeaturesDialog', 'declineConnectedFeaturesButton', async (page) => {
    await declineOnlineFeatures(page);
    await useChatMode(page);
    await page.locator('#searchInput').focus();
    await page.keyboard.type('lia');
    await page.keyboard.press('Enter');
  }],
  ['onboardingDialog', 'onboardingDialog', (page) => page.evaluate(() => showOnboardingStep('welcome'))]
];

// Confirm buttons have no IDs; these name them for the table.
const FOCUS_TARGETS = {
  profileDeleteCancel: '#profileDeleteDialog [data-close-profile-delete]',
  importConfirmCancel: "#importConfirmDialog button[value='cancel']",
  openSelectionCancel: "#openSelectionDialog button[value='cancel']"
};

test('every dialog on the page has a row in the focus table', async ({ liaPage }) => {
  const ids = await liaPage.evaluate(() => [...document.querySelectorAll('dialog')].map((dialog) => dialog.id));
  expect(ids.sort()).toEqual(DIALOG_FOCUS.map(([id]) => id).sort());
});

test.describe('dialogs open with focus on the dialog, its field, or the safe choice', () => {
  test.use({ seedShortcuts: true });

  async function checkFocus(page, [id, target, open]) {
    await open(page);
    await expect(page.locator(`#${id}`)).toBeVisible();
    const focused = page.locator(FOCUS_TARGETS[target] || `#${target}`);
    await expect(focused).toBeFocused();
    expect(await page.evaluate(() => document.activeElement.matches('[aria-label="Close"]'))).toBe(false);
    if (target === id) await expect(focused).toHaveCSS('outline-style', 'none');
  }

  // Opening these saves something, so each gets its own browser. The others
  // share one and start from a reload.
  const SAVES = new Set(['notesConfigDialog', 'profileDeleteDialog', 'connectedFeaturesDialog']);

  for (const row of DIALOG_FOCUS.filter(([id]) => SAVES.has(id))) {
    test(row[0], async ({ liaPage }) => checkFocus(liaPage, row));
  }

  test('dialogs that open without saving', async ({ liaPage }) => {
    for (const row of DIALOG_FOCUS.filter(([id]) => !SAVES.has(id))) {
      await test.step(row[0], async () => {
        await checkFocus(liaPage, row);
        await liaPage.reload();
        await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
      });
    }
  });

  test('onboarding starts on the dialog, quick setup on its first control, and the steps to read on the dialog', async ({ context, extensionId }) => {
    const page = context.pages()[0] || await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/newtab.html`);
    await page.locator('#controlBar:not(.is-loading)').waitFor();
    await expect(page.locator('#onboardingDialog')).toBeFocused();
    await pressOn(page, '#startOnboardingButton');
    await expect(page.locator('#onboardingSetupStep input[name="onboardingTheme"][value="auto"]')).toBeFocused();
    await pressOn(page, '#onboardingSetupStep button[type="submit"]');
    await expect(page.locator('#onboardingConnectedStep')).toBeVisible();
    await expect(page.locator('#onboardingDialog')).toBeFocused();
    await pressOn(page, '#localOnboardingButton');
    await expect(page.locator('#onboardingReadyStep')).toBeVisible();
    await expect(page.locator('#onboardingDialog')).toBeFocused();
  });

  // The table opens the editor by keyboard; a pointer open starts on the dialog.
  test('tileDialog opened by pointer', async ({ liaPage }) => {
    await liaPage.locator('.tile').first().hover();
    await liaPage.locator('.tile-edit').first().click();
    const editor = liaPage.locator('#tileDialog');
    await expect(editor).toBeFocused();
    await expect(editor).toHaveCSS('outline-style', 'none');
    await liaPage.keyboard.press('Tab');
    await expect(liaPage.locator('#tileTitle')).toBeFocused();
  });
});
