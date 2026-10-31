const { test, expect } = require('./fixtures.cjs');

const SHARED_MUTED = 'rgb(80, 90, 102)';
const DIALOG_MUTED = 'rgb(58, 66, 74)';
const DARK_MUTED = 'rgb(176, 176, 176)';
const SHARED_DANGER = 'rgb(184, 35, 46)';
const DIALOG_DANGER = 'rgb(142, 27, 35)';

async function chooseAppearance(page, { theme, glass }) {
  if (await page.locator('#settingsMenu').isHidden()) await page.locator('#settingsButton').click();
  await page.locator(`.theme-options label:has(input[value="${theme}"])`).click();
  await page.locator(`.glass-mode-options label:has(input[value="${glass}"])`).click();
  await expect.poll(() => page.evaluate(() => `${document.documentElement.dataset.theme}/${document.documentElement.dataset.glass}`))
    .toBe(`${theme}/${glass}`);
  // Move off the segments so no option is hovered.
  await page.mouse.move(2, 2);
}

// The hovered option fades to the ink color over 140 ms, so callers poll.
// An unselected option of a segmented control and the editor's Delete text.
function colors(page) {
  return page.evaluate(() => {
    const color = (selector) => getComputedStyle(document.querySelector(selector)).color;
    return {
      dialog: color('#tileDialog .segmented input:not(:checked) + span'),
      flyout: color('#settingsMenu .segmented input:not(:checked) + span'),
      danger: color('#deleteTileButton')
    };
  });
}

test('light Glass dialogs use the darker secondary and danger text, and nothing else does', async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: 'light' });
  await chooseAppearance(liaPage, { theme: 'light', glass: 'glass' });
  await expect.poll(() => colors(liaPage)).toEqual({ dialog: DIALOG_MUTED, flyout: SHARED_MUTED, danger: DIALOG_DANGER });

  await chooseAppearance(liaPage, { theme: 'light', glass: 'opaque' });
  await expect.poll(() => colors(liaPage)).toEqual({ dialog: SHARED_MUTED, flyout: SHARED_MUTED, danger: SHARED_DANGER });

  await chooseAppearance(liaPage, { theme: 'dark', glass: 'glass' });
  await expect.poll(async () => (await colors(liaPage)).dialog).toBe(DARK_MUTED);
  await chooseAppearance(liaPage, { theme: 'dark', glass: 'opaque' });
  await expect.poll(async () => (await colors(liaPage)).dialog).toBe(DARK_MUTED);
});

test('Auto follows the OS scheme for the dialog text', async ({ liaPage }) => {
  await chooseAppearance(liaPage, { theme: 'auto', glass: 'glass' });
  await liaPage.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => colors(liaPage)).toEqual({ dialog: DIALOG_MUTED, flyout: SHARED_MUTED, danger: DIALOG_DANGER });
  await liaPage.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(async () => (await colors(liaPage)).dialog).toBe(DARK_MUTED);

  await chooseAppearance(liaPage, { theme: 'auto', glass: 'opaque' });
  await liaPage.emulateMedia({ colorScheme: 'light' });
  await expect.poll(async () => (await colors(liaPage)).dialog).toBe(SHARED_MUTED);
});

test('an explicit Light theme keeps the darker dialog text under a dark OS scheme', async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: 'dark' });
  await chooseAppearance(liaPage, { theme: 'light', glass: 'glass' });
  await expect.poll(async () => (await colors(liaPage)).dialog).toBe(DIALOG_MUTED);
});
