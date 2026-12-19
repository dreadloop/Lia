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
