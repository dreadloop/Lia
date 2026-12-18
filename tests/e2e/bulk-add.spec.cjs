const { test, expect } = require('./fixtures.cjs');

const HINT = 'One URL per line';

async function shrinkGrid(page, columns, rows) {
  await page.evaluate(async ({ columns, rows }) => {
    for (const [name, value] of [['columns', columns], ['rows', rows]]) {
      const input = settingsElement(`${name}Input`);
      input.value = String(value);
      await updateGridDimension(name, input);
    }
  }, { columns, rows });
}

async function openBulkAdd(page) {
  await page.locator('#addTileButton').focus();
  await page.keyboard.press('Enter');
  await page.locator('#bulkAddButton').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#bulkAddDialog')).toBeVisible();
}

async function storedUrls(page) {
  return page.evaluate(async () => {
    const active = (await chrome.storage.local.get('liaActiveProfileId:v1'))['liaActiveProfileId:v1'];
    const key = `liaProfile:v2:${active}`;
    return (await chrome.storage.local.get(key))[key].tiles.map(tile => tile.url);
  });
}

test('placeholders in dialog fields use the muted text color', async ({ liaPage }) => {
  await openBulkAdd(liaPage);
  const colors = await liaPage.locator('#bulkUrlsInput').evaluate((field) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--muted)';
    document.body.append(probe);
    const muted = getComputedStyle(probe).color;
    probe.remove();
    const placeholder = getComputedStyle(field, '::placeholder');
    return { muted, placeholder: placeholder.color, opacity: placeholder.opacity };
  });
  expect(colors.placeholder).toBe(colors.muted);
  expect(colors.opacity).toBe('1');
});

test('bulk add keeps skipped lines, splits the causes, and does not resize the dialog', async ({ liaPage }) => {
  // A 5×2 grid minus the 5-cell Search widget leaves five free cells.
  await shrinkGrid(liaPage, 5, 2);
  await openBulkAdd(liaPage);
  const dialog = liaPage.locator('#bulkAddDialog');
  const input = liaPage.locator('#bulkUrlsInput');
  const hint = liaPage.locator('#bulkUrlsHint');
  await expect(hint).toHaveText(HINT);
  const before = await dialog.boundingBox();

  await input.fill([
    'https://one.test/', 'ftp://invalid.test/', '', 'https://two.test/', 'https://three.test/',
    'https://four.test/', 'https://five.test/', 'https://six.test/', 'javascript:alert(1)', 'https://seven.test/'
  ].join('\n'));
  await liaPage.locator('#bulkAddSubmitButton').click();

  await expect(hint).toHaveText("Added 5. 2 invalid, 2 didn't fit. Increase the grid size.");
  await expect(dialog).toBeVisible();
  await expect(input).toHaveValue(['ftp://invalid.test/', 'https://six.test/', 'javascript:alert(1)', 'https://seven.test/'].join('\n'));
  await expect(input).toBeFocused();
  await expect(hint).toHaveAttribute('role', 'status');
  await expect(input).toHaveAttribute('aria-describedby', 'bulkUrlsHint');
  expect((await dialog.boundingBox()).height).toBe(before.height);
  expect(await storedUrls(liaPage)).toEqual([
    'https://one.test/', 'https://two.test/', 'https://three.test/', 'https://four.test/', 'https://five.test/'
  ]);
  await expect(liaPage.locator('#grid .tile')).toHaveCount(5);

  await liaPage.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  // A full grid leaves nothing for the Add dialog to add.
  await expect(liaPage.locator('#urlPromptDialog')).toBeHidden();
  // The grid is full now, so the Add button would report that instead.
  await liaPage.evaluate(() => openBulkAddDialog());
  await expect(hint).toHaveText(HINT);
  await expect(input).toHaveValue('');
});

test('bulk add reports a single invalid line without plural wording', async ({ liaPage }) => {
  await openBulkAdd(liaPage);
  await liaPage.locator('#bulkUrlsInput').fill('ftp://invalid.test/');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(liaPage.locator('#bulkUrlsHint')).toHaveText('1 invalid.');
  await expect(liaPage.locator('#bulkUrlsInput')).toHaveValue('ftp://invalid.test/');
  expect(await storedUrls(liaPage)).toEqual([]);
});

test('bulk add closes the dialog when every line is added', async ({ liaPage }) => {
  await openBulkAdd(liaPage);
  await liaPage.locator('#bulkUrlsInput').fill('https://one.test/\nhttps://two.test/');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(liaPage.locator('#bulkAddDialog')).toBeHidden();
  expect(await storedUrls(liaPage)).toEqual(['https://one.test/', 'https://two.test/']);
});

test('bulk add skips repeated lines and shortcuts already on the grid', async ({ liaPage }) => {
  await openBulkAdd(liaPage);
  await liaPage.locator('#bulkUrlsInput').fill('https://one.test/');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(liaPage.locator('#bulkAddDialog')).toBeHidden();

  await openBulkAdd(liaPage);
  const input = liaPage.locator('#bulkUrlsInput');
  const hint = liaPage.locator('#bulkUrlsHint');
  // "ONE.test" differs from the stored string only before canonicalization.
  await input.fill(['ONE.test', 'https://two.test/', 'https://two.test/', 'ftp://invalid.test/'].join('\n'));
  await liaPage.locator('#bulkAddSubmitButton').click();

  await expect(hint).toHaveText('Added 1. 1 invalid, 2 already added.');
  await expect(input).toHaveValue('ftp://invalid.test/');
  await expect(liaPage.locator('#grid .tile')).toHaveCount(2);
  expect(await storedUrls(liaPage)).toEqual(['https://one.test/', 'https://two.test/']);
});

test('bulk add closes the dialog when the new lines add and the rest are duplicates', async ({ liaPage }) => {
  await openBulkAdd(liaPage);
  await liaPage.locator('#bulkUrlsInput').fill('https://one.test/\nhttps://one.test/');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(liaPage.locator('#bulkAddDialog')).toBeHidden();
  expect(await storedUrls(liaPage)).toEqual(['https://one.test/']);
});

test('bulk add of only duplicates stays open with a count and saves nothing', async ({ liaPage }) => {
  await openBulkAdd(liaPage);
  await liaPage.locator('#bulkUrlsInput').fill('https://one.test/');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(liaPage.locator('#bulkAddDialog')).toBeHidden();

  await openBulkAdd(liaPage);
  await liaPage.locator('#bulkUrlsInput').fill('https://one.test/\nhttps://ONE.test');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(liaPage.locator('#bulkUrlsHint')).toHaveText('2 already added.');
  await expect(liaPage.locator('#bulkAddDialog')).toBeVisible();
  await expect(liaPage.locator('#bulkUrlsInput')).toHaveValue('');
  expect(await storedUrls(liaPage)).toEqual(['https://one.test/']);
});

test('the longest bulk-add status does not resize the dialog', async ({ liaPage }) => {
  // The status is sized to fit one line in the macOS system font.
  // Linux CI fonts are wider, so the longest status wraps there.
  test.skip(process.platform === 'linux', 'The one-line fit depends on the system font');
  await shrinkGrid(liaPage, 5, 2);
  await openBulkAdd(liaPage);
  const dialog = liaPage.locator('#bulkAddDialog');
  const before = await dialog.boundingBox();
  await liaPage.locator('#bulkUrlsInput').fill([
    'https://one.test/', 'https://one.test/', 'https://one.test/', 'ftp://invalid.test/', 'ftp://other.test/',
    'https://two.test/', 'https://three.test/', 'https://four.test/', 'https://five.test/',
    'https://six.test/', 'https://seven.test/'
  ].join('\n'));
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(liaPage.locator('#bulkUrlsHint')).toHaveText(
    "Added 5. 2 invalid, 2 didn't fit, 2 already added. Increase the grid size."
  );
  expect((await dialog.boundingBox()).height).toBe(before.height);
});

test('a failed bulk-add save keeps the dialog, the text, and the committed tiles', async ({ liaPage }) => {
  const alerts = [];
  liaPage.on('dialog', async (alert) => { alerts.push(alert.message()); await alert.accept(); });
  await liaPage.evaluate(() => {
    saveProfileRecord = async () => { throw namedError('StorageError', 'Synthetic write failure'); };
  });
  await openBulkAdd(liaPage);
  const text = 'https://one.test/\nftp://invalid.test/';
  await liaPage.locator('#bulkUrlsInput').fill(text);
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect.poll(() => alerts.length).toBe(1);
  await expect(liaPage.locator('#bulkAddDialog')).toBeVisible();
  await expect(liaPage.locator('#bulkUrlsInput')).toHaveValue(text);
  await expect(liaPage.locator('#bulkUrlsHint')).toHaveText(HINT);
  expect(await liaPage.evaluate(() => state.tiles.length)).toBe(0);
  expect(await storedUrls(liaPage)).toEqual([]);
});

for (const [how, dismiss] of [
  ['Cancel', (page) => page.locator('#bulkAddDialog').getByRole('button', { name: 'Cancel' }).click()],
  ['the close button', (page) => page.locator('#bulkAddDialog').getByRole('button', { name: 'Close' }).click()],
  ['Escape', (page) => page.keyboard.press('Escape')]
]) {
  test(`dismissing bulk add with ${how} returns to the Add dialog with its URL`, async ({ liaPage }) => {
    await liaPage.locator('#addTileButton').focus();
    await liaPage.keyboard.press('Enter');
    await liaPage.keyboard.type('example.com');
    await liaPage.locator('#bulkAddButton').focus();
    await liaPage.keyboard.press('Enter');
    await expect(liaPage.locator('#bulkAddDialog')).toBeVisible();
    await liaPage.locator('#bulkUrlsInput').fill('https://one.test/');

    await dismiss(liaPage);
    await expect(liaPage.locator('#bulkAddDialog')).toBeHidden();
    await expect(liaPage.locator('#urlPromptDialog')).toBeVisible();
    await expect(liaPage.locator('#urlPromptInput')).toHaveValue('example.com');
    await expect(liaPage.locator('#bulkAddButton')).toBeFocused();
    await expect(liaPage.locator('body')).not.toHaveClass(/modal-open/);
    expect(await storedUrls(liaPage)).toEqual([]);
  });
}

test('a complete bulk add closes the Add dialog too', async ({ liaPage }) => {
  await openBulkAdd(liaPage);
  await liaPage.locator('#bulkUrlsInput').fill('https://one.test/');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(liaPage.locator('#bulkAddDialog')).toBeHidden();
  await expect(liaPage.locator('#urlPromptDialog')).toBeHidden();
});

test('bulk-added shortcuts take their page titles', async ({ liaPage }) => {
  await liaPage.route(/\.test\//, (route) => {
    const { hostname } = new URL(route.request().url());
    return route.fulfill({ status: 200, contentType: 'text/html', body: `<title>Page of ${hostname}</title>` });
  });
  await openBulkAdd(liaPage);
  await liaPage.locator('#bulkUrlsInput').fill('https://one.test/\nhttps://two.test/');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(liaPage.locator('#bulkAddDialog')).toBeHidden();
  await expect(liaPage.locator('.tile-title')).toHaveText(['Page of one.test', 'Page of two.test']);
  await liaPage.reload();
  await expect(liaPage.locator('.tile-title')).toHaveText(['Page of one.test', 'Page of two.test']);
});
