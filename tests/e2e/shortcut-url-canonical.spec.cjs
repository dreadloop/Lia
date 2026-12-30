const { test, expect } = require('./fixtures.cjs');

async function openAddEditor(page, url) {
  await page.locator('#addTileButton').click();
  await page.locator('#urlPromptInput').fill(url);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('#tileDialog')).toHaveAttribute('open', '');
}

async function storedUrls(page) {
  return page.evaluate(async () => {
    const active = (await chrome.storage.local.get('liaActiveProfileId:v1'))['liaActiveProfileId:v1'];
    const key = `liaProfile:v2:${active}`;
    return (await chrome.storage.local.get(key))[key].tiles.map((tile) => tile.url);
  });
}

async function saveEditedUrl(page, typed) {
  await page.locator('#tileUrl').fill(typed);
  await page.locator('#saveTileButton').click();
  await expect(page.locator('#tileDialog')).not.toHaveAttribute('open', '');
}

test('the editor stores and shows the canonical URL on reopening', async ({ liaPage }) => {
  await openAddEditor(liaPage, 'https://example.test/');
  await liaPage.locator('#saveTileButton').click();
  await expect(liaPage.locator('.tile')).toHaveCount(1);

  for (const [typed, canonical] of [
    ['HTTP://EX.COM', 'http://ex.com/'],
    ['//ex.com', 'https://ex.com/'],
    ['http:/foo', 'http://foo/'],
    ['Example.com/A b?q=1#Frag', 'https://example.com/A%20b?q=1#Frag']
  ]) {
    await liaPage.locator('.tile-edit').click();
    await saveEditedUrl(liaPage, typed);
    expect(await storedUrls(liaPage)).toEqual([canonical]);
    await liaPage.locator('.tile-edit').click();
    await expect(liaPage.locator('#tileUrl')).toHaveValue(canonical);
    await liaPage.keyboard.press('Escape');
  }
});

test('a typed Unicode host stays readable, survives reload, and opens the punycode destination', async ({ liaPage }) => {
  await openAddEditor(liaPage, 'https://example.test/');
  await liaPage.locator('#saveTileButton').click();
  await liaPage.locator('.tile-edit').click();
  await saveEditedUrl(liaPage, 'bücher.de');
  expect(await storedUrls(liaPage)).toEqual(['https://bücher.de/']);

  await liaPage.reload();
  await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
  await expect(liaPage.locator('.tile')).toHaveCount(1);
  expect(await storedUrls(liaPage)).toEqual(['https://bücher.de/']);
  expect(await liaPage.locator('.tile-link').evaluate((link) => link.href)).toBe('https://xn--bcher-kva.de/');
  await liaPage.locator('.tile-edit').click();
  await expect(liaPage.locator('#tileUrl')).toHaveValue('https://bücher.de/');
});

test('bulk add stores a typed Unicode host the same way as the editor', async ({ liaPage }) => {
  await liaPage.locator('#addTileButton').focus();
  await liaPage.keyboard.press('Enter');
  await liaPage.locator('#bulkAddButton').focus();
  await liaPage.keyboard.press('Enter');
  await liaPage.locator('#bulkUrlsInput').fill('bücher.de\nHTTP://EX.COM/Path');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(liaPage.locator('#bulkAddDialog')).toBeHidden();
  expect((await storedUrls(liaPage)).sort()).toEqual(['http://ex.com/Path', 'https://bücher.de/']);
});

test('the editor rejects a URL whose canonical form exceeds the limit', async ({ liaPage }) => {
  await openAddEditor(liaPage, 'https://example.test/');
  // 1,400 two-byte characters fit in the input but become 8,400 characters once encoded.
  await liaPage.locator('#tileUrl').fill(`https://example.test/${'ä'.repeat(1400)}`);
  await liaPage.locator('#saveTileButton').click();
  await expect(liaPage.locator('#tileUrlError')).toHaveText('This link is too long. Lia stores it as 8,421 characters, and the limit is 8,192.');
  expect(await storedUrls(liaPage)).toEqual([]);
});

// fetch() refuses a URL with credentials, so title autofill fails before any request.
test('embedded credentials stay in the stored URL but reach no title or icon request', async ({ context, liaPage }) => {
  const requested = [];
  const logged = [];
  context.on('request', (request) => requested.push(request.url()));
  liaPage.on('console', (message) => logged.push(message.text()));

  await openAddEditor(liaPage, 'https://alice:s3cret@creds.test/private');
  await expect(liaPage.locator('#tileUrl')).toHaveValue('https://alice:s3cret@creds.test/private');
  await expect(liaPage.locator('#tileTitle')).toHaveValue('creds.test');
  await expect(liaPage.locator('#titleAutofillStatus')).toBeHidden();
  await liaPage.locator('#saveTileButton').click();
  await expect(liaPage.locator('.tile')).toHaveCount(1);
  expect(await storedUrls(liaPage)).toEqual(['https://alice:s3cret@creds.test/private']);

  await liaPage.locator('.tile-edit').click();
  await expect(liaPage.locator('#tileUrl')).toHaveValue('https://alice:s3cret@creds.test/private');
  await liaPage.waitForTimeout(500);
  expect(requested.filter((url) => /s3cret|alice|creds\.test\/private/.test(url))).toEqual([]);
  expect(logged.filter((text) => text.includes('s3cret'))).toEqual([]);
});

// Chromium percent-encodes a space in a host instead of rejecting it, which
// Node does not, so only a browser test can cover this.
test('text with a space in the host is refused when typed, edited, added in bulk, or pasted', async ({ liaPage }) => {
  expect(await liaPage.evaluate(() => new URL('https://hello world').hostname)).toBe('hello%20world');

  await liaPage.locator('#addTileButton').click();
  await liaPage.locator('#urlPromptInput').fill('hello world');
  await liaPage.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(liaPage.locator('#urlPromptInputError')).toHaveText("This isn't a web address. Try one like example.com.");
  await expect(liaPage.locator('#urlPromptDialog')).toHaveAttribute('open', '');
  await expect(liaPage.locator('#urlPromptInput')).toHaveValue('hello world');

  await liaPage.locator('#bulkAddButton').click();
  await liaPage.locator('#bulkUrlsInput').fill('hello world\nexample.com/a b');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(liaPage.locator('#bulkUrlsInput')).toHaveValue('hello world');
  expect(await storedUrls(liaPage)).toEqual(['https://example.com/a%20b']);
  await liaPage.keyboard.press('Escape');
  // Closing the bulk dialog reopens the URL prompt a moment later.
  await expect(liaPage.locator('#urlPromptDialog')).toHaveAttribute('open', '');
  await liaPage.keyboard.press('Escape');
  await expect(liaPage.locator('dialog[open]')).toHaveCount(0);

  await liaPage.locator('.tile-edit').click();
  await liaPage.locator('#tileUrl').fill('my site.com');
  await liaPage.locator('#saveTileButton').click();
  await expect(liaPage.locator('#tileUrlError')).toHaveText("This isn't a web address. Try one like example.com.");
  await expect(liaPage.locator('#tileDialog')).toHaveAttribute('open', '');
  await liaPage.keyboard.press('Escape');

  await liaPage.evaluate(() => pasteShortcuts('https://hello%20world.com/'));
  expect(await storedUrls(liaPage)).toEqual(['https://example.com/a%20b']);
});

test('a shortcut saved earlier with a space in its host stays after a reload', async ({ liaPage }) => {
  await openAddEditor(liaPage, 'https://example.test/');
  await liaPage.locator('#saveTileButton').click();
  await expect(liaPage.locator('.tile')).toHaveCount(1);
  await liaPage.evaluate(() => saveTiles(state.tiles.map((tile) => ({ ...tile, url: 'https://hello%20world/' }))));
  await liaPage.reload();
  await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
  await expect(liaPage.locator('.tile')).toHaveCount(1);
  expect(await storedUrls(liaPage)).toEqual(['https://hello%20world/']);
});
