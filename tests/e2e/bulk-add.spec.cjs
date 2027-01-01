const { test, expect } = require('./fixtures.cjs');
const { dialogError, DIALOG_STORAGE_PROBLEM } = require('./page-helpers.cjs');

const labels = (page) => page.locator('.bulk-add-label');
const notes = (page) => page.locator('.bulk-add-note');

async function pasteInto(page, text) {
  await page.evaluate((value) => {
    const data = new DataTransfer();
    data.setData('text/plain', value);
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
}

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

test('a pasted list shows every address and its problem, and adding keeps what could not be added', async ({ liaPage }) => {
  // A 5×2 grid minus the 5-cell Search widget leaves five free cells.
  await shrinkGrid(liaPage, 5, 2);
  await openBulkAdd(liaPage);
  const dialog = liaPage.locator('#bulkAddDialog');
  const submit = liaPage.locator('#bulkAddSubmitButton');
  const status = liaPage.locator('#bulkAddStatus');
  await expect(submit).toBeDisabled();
  const before = await dialog.boundingBox();

  await pasteInto(liaPage, [
    'https://one.test/', 'ftp://invalid.test/', '', 'two.test', 'https://three.test/a', 'ONE.test',
    'four.test', 'five.test', 'six.test', 'hacker news'
  ].join('\n'));
  await expect(labels(liaPage)).toHaveText([
    'one.test', 'ftp://invalid.test/', 'two.test', 'three.test/a', 'one.test', 'four.test', 'five.test', 'six.test', 'hacker news'
  ]);
  await expect(notes(liaPage)).toHaveText([
    '', 'Only http and https links', '', '', 'Already added', '', '', 'No room', 'Not a web address'
  ]);
  await expect(status).toHaveText('2 invalid, no room for 1, 1 already added.');
  expect(await storedUrls(liaPage)).toEqual([]);
  await expect(submit).toHaveText('Add 5 shortcuts');
  await submit.click();

  await expect(status).toHaveText('Added 5. 2 invalid, no room for 1.');
  await expect(labels(liaPage)).toHaveText(['ftp://invalid.test/', 'six.test', 'hacker news']);
  await expect(submit).toBeDisabled();
  await expect(liaPage.locator('#bulkUrlsInput')).toBeFocused();
  expect(await dialog.boundingBox()).toEqual(before);
  expect(await storedUrls(liaPage)).toEqual([
    'https://one.test/', 'https://two.test/', 'https://three.test/a', 'https://four.test/', 'https://five.test/'
  ]);

  await liaPage.locator('#bulkAddCancelButton').click();
  await expect(dialog).toBeHidden();
  await expect(liaPage.locator('#urlPromptDialog')).toBeHidden();
});

test('Enter puts each address in the list, and Enter in the empty field adds them', async ({ liaPage }) => {
  await openBulkAdd(liaPage);
  await liaPage.keyboard.type('one.test');
  await expect(liaPage.locator('#bulkAddSubmitButton')).toHaveText('Add 1 shortcut');
  await liaPage.keyboard.press('Enter');
  await expect(labels(liaPage)).toHaveText(['one.test']);
  await liaPage.keyboard.type('two.test, three.test');
  await liaPage.keyboard.press('Enter');
  await expect(labels(liaPage)).toHaveText(['one.test', 'two.test', 'three.test']);
  await expect(liaPage.locator('#bulkUrlsInput')).toHaveValue('');
  await liaPage.keyboard.press('Enter');
  await expect(liaPage.locator('#bulkAddDialog')).toBeHidden();
  expect(await storedUrls(liaPage)).toEqual(['https://one.test/', 'https://two.test/', 'https://three.test/']);
});

test('the button adds an address still in the field, or says what is wrong with it', async ({ liaPage }) => {
  await openBulkAdd(liaPage);
  await liaPage.keyboard.type('youtube');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(notes(liaPage)).toHaveText(['Not a full address']);
  await liaPage.keyboard.type('one.test');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(liaPage.locator('#bulkAddStatus')).toHaveText('Added 1. 1 invalid.');
  expect(await storedUrls(liaPage)).toEqual(['https://one.test/']);
});

test('a pasted link joins the list at once, and part of an address stays in the field', async ({ liaPage }) => {
  await openBulkAdd(liaPage);
  await pasteInto(liaPage, 'https://one.test/a');
  await expect(labels(liaPage)).toHaveText(['one.test/a']);
  await liaPage.keyboard.type('two.test');
  // A list pasted after typed text does not join onto it.
  await pasteInto(liaPage, 'three.test\nfour.test');
  await expect(labels(liaPage)).toHaveText(['one.test/a', 'two.test', 'three.test', 'four.test']);
  await liaPage.keyboard.type('https://');
  await pasteInto(liaPage, 'five.test');
  await expect(labels(liaPage)).toHaveCount(4);
});

test('selecting an address edits it, and Escape ends only the edit', async ({ liaPage }) => {
  await openBulkAdd(liaPage);
  await pasteInto(liaPage, 'youtube\none.test\none.test');
  const field = liaPage.locator('.bulk-add-row input');
  await liaPage.locator('.bulk-add-address').first().click();
  await expect(field).toBeFocused();
  await expect(liaPage.locator('.bulk-add-row .field-error')).toHaveText('Enter the full address, such as youtube.com.');
  await liaPage.keyboard.type('nope');
  await liaPage.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await expect(liaPage.locator('#bulkAddDialog')).toBeVisible();
  await expect(liaPage.locator('.bulk-add-address').first()).toBeFocused();
  await expect(labels(liaPage)).toHaveText(['youtube', 'one.test', 'one.test']);

  await liaPage.keyboard.press('Enter');
  await liaPage.keyboard.type('you tube');
  await liaPage.keyboard.press('Enter');
  await expect(field).toBeFocused();
  await expect(liaPage.locator('.bulk-add-row .field-error')).toHaveText("This isn't a web address. Try one like example.com.");
  await liaPage.keyboard.press('ControlOrMeta+a');
  await liaPage.keyboard.type('youtube.com');
  await liaPage.keyboard.press('Enter');
  await expect(labels(liaPage)).toHaveText(['youtube.com', 'one.test', 'one.test']);
  await expect(notes(liaPage)).toHaveText(['', '', 'Already added']);

  // Removing the first copy makes the second one count.
  await liaPage.getByRole('button', { name: 'Remove one.test' }).first().click();
  await expect(notes(liaPage)).toHaveText(['', '']);
  // Leaving the field keeps the edit, and an empty one removes the row.
  await liaPage.locator('.bulk-add-address').last().click();
  await field.fill('two.test');
  await liaPage.locator('#bulkUrlsInput').click();
  await expect(labels(liaPage)).toHaveText(['youtube.com', 'two.test']);
  await liaPage.locator('.bulk-add-address').last().click();
  await field.fill('');
  await liaPage.keyboard.press('Enter');
  await expect(labels(liaPage)).toHaveText(['youtube.com']);
});

test('the Add button keeps a row edit that is still open', async ({ liaPage }) => {
  await openBulkAdd(liaPage);
  await pasteInto(liaPage, 'one.test\ntwo.test');
  await liaPage.locator('.bulk-add-address').first().click();
  await liaPage.locator('.bulk-add-row input').fill('three.test');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(liaPage.locator('#bulkAddDialog')).toBeHidden();
  expect(await storedUrls(liaPage)).toEqual(['https://three.test/', 'https://two.test/']);
});

test('the list holds no more than the largest grid', async ({ liaPage }) => {
  await openBulkAdd(liaPage);
  await pasteInto(liaPage, Array.from({ length: 700 }, (_, index) => `site-${index}.test`).join('\n'));
  await expect(labels(liaPage)).toHaveCount(625);
  const status = liaPage.locator('#bulkAddStatus');
  const field = liaPage.locator('#bulkUrlsInput');
  await expect(status).toHaveText('The list is full. Lia can hold up to 625 shortcuts.');

  // What the list has no room for stays in the field, and the button's count leaves it out.
  expect((await field.inputValue()).split('\n')).toHaveLength(75);
  await field.fill('');
  await liaPage.locator('.bulk-add-row button[title="Remove"]').first().click();
  await field.click();
  await liaPage.keyboard.type('one.test two.test');
  await liaPage.keyboard.press('Enter');
  await expect(labels(liaPage)).toHaveCount(625);
  await expect(labels(liaPage).last()).toHaveText('one.test');
  await expect(field).toHaveValue('two.test');

  const room = await liaPage.evaluate(() => state.settings.columns * state.settings.rows - occupiedGridPositions().size);
  await expect(liaPage.locator('#bulkAddSubmitButton')).toHaveText(`Add ${room} shortcuts`);
  await field.fill('');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(status).toHaveText(`Added ${room}. No room for ${625 - room}.`);
});

test('a click on another row counts while an invalid row is being edited', async ({ liaPage }) => {
  await openBulkAdd(liaPage);
  await pasteInto(liaPage, 'hacker news\none.test\ntwo.test\nthree.test');
  const field = liaPage.locator('.bulk-add-row input');
  await liaPage.locator('.bulk-add-address').first().click();
  await liaPage.getByRole('button', { name: 'Remove two.test' }).click();
  await expect(labels(liaPage)).toHaveText(['hacker news', 'one.test', 'three.test']);
  await expect(field).toHaveCount(0);

  await liaPage.locator('.bulk-add-address').first().click();
  await field.fill('still wrong');
  await liaPage.locator('.bulk-add-address').nth(1).click();
  await expect(field).toHaveCount(1);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('one.test');
  await expect(labels(liaPage).first()).toHaveText('still wrong');
});

test('a status that wraps does not move the dialog', async ({ liaPage }) => {
  await liaPage.setViewportSize({ width: 360, height: 520 });
  await shrinkGrid(liaPage, 5, 2);
  await openBulkAdd(liaPage);
  const dialog = liaPage.locator('#bulkAddDialog');
  const before = await dialog.boundingBox();
  await pasteInto(liaPage, 'a.test\nb.test\nc.test\nd.test\ne.test\nf.test\na.test\nhacker news');
  const status = liaPage.locator('#bulkAddStatus');
  await expect(status).toHaveText('1 invalid, no room for 1, 1 already added.');
  expect((await status.boundingBox()).height).toBeGreaterThan(20);
  expect(await dialog.boundingBox()).toEqual(before);
});

test('the list follows shortcuts added in another tab', async ({ liaPage, context, extensionId }) => {
  await openBulkAdd(liaPage);
  await pasteInto(liaPage, 'one.test\ntwo.test');
  const other = await context.newPage();
  await other.goto(`chrome-extension://${extensionId}/newtab.html`);
  await openBulkAdd(other);
  await pasteInto(other, 'two.test');
  await other.locator('#bulkAddSubmitButton').click();
  await expect(other.locator('#bulkAddDialog')).toBeHidden();
  await liaPage.bringToFront();
  await expect(notes(liaPage)).toHaveText(['', 'Already added']);
  await expect(liaPage.locator('#bulkAddSubmitButton')).toHaveText('Add 1 shortcut');
});

test('a list that closes while it saves leaves a new one alone', async ({ liaPage }) => {
  await liaPage.evaluate(() => {
    const save = saveProfileRecord;
    saveProfileRecord = async (...args) => {
      await new Promise((resolve) => { globalThis.releaseSave = resolve; });
      return save(...args);
    };
  });
  await openBulkAdd(liaPage);
  await pasteInto(liaPage, 'one.test');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await liaPage.waitForFunction(() => globalThis.releaseSave);
  await liaPage.locator('#bulkAddCancelButton').click();
  await expect(liaPage.locator('#urlPromptDialog')).toBeVisible();
  await liaPage.locator('#bulkAddButton').click();
  await pasteInto(liaPage, 'two.test');
  await liaPage.evaluate(() => globalThis.releaseSave());
  await expect.poll(() => storedUrls(liaPage)).toEqual(['https://one.test/']);
  await expect(liaPage.locator('#bulkAddDialog')).toBeVisible();
  await expect(labels(liaPage)).toHaveText(['two.test']);
  await expect(liaPage.locator('#bulkAddSubmitButton')).toBeEnabled();
});

test('rows show site icons only with online features on', async ({ liaPage }) => {
  const requests = [];
  await liaPage.route(/google\.com\/s2\/favicons/, (route) => {
    requests.push(new URL(route.request().url()).searchParams.get('domain'));
    return route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64') });
  });
  const online = await liaPage.evaluate(() => connectedFeaturesEnabled());
  expect(online).toBe(true);
  await openBulkAdd(liaPage);
  await pasteInto(liaPage, 'one.test\nhacker news');
  await expect(liaPage.locator('.bulk-add-icon').first()).toHaveCSS('background-image', /blob:/);
  expect(requests).toEqual(['one.test']);

  await liaPage.evaluate(() => { state.connectedFeaturesConsent = 'declined'; });
  await pasteInto(liaPage, 'two.test');
  await expect(liaPage.locator('.bulk-add-icon').last()).toHaveAttribute('data-fallback-letter', 'T');
  expect(requests).toEqual(['one.test']);
});

test('a failed bulk-add save keeps the dialog, the list, and the committed tiles', async ({ liaPage }) => {
  await liaPage.evaluate(() => {
    saveProfileRecord = async () => { throw namedError('StorageError', 'Synthetic write failure'); };
  });
  await openBulkAdd(liaPage);
  await liaPage.locator('#bulkUrlsInput').fill('https://one.test/\nftp://invalid.test/');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(dialogError(liaPage)).toHaveText(DIALOG_STORAGE_PROBLEM);
  await expect(liaPage.locator('#bulkAddDialog')).toBeVisible();
  await expect(labels(liaPage)).toHaveText(['one.test', 'ftp://invalid.test/']);
  await expect(liaPage.locator('#bulkAddSubmitButton')).toHaveText('Add 1 shortcut');
  await expect(liaPage.locator('#bulkAddSubmitButton')).toBeEnabled();
  expect(await liaPage.evaluate(() => state.tiles.length)).toBe(0);
  expect(await storedUrls(liaPage)).toEqual([]);
});

test('dismissing bulk add returns to the Add dialog with its URL', async ({ liaPage }) => {
  for (const [how, dismiss] of [
    ['Cancel', (page) => page.locator('#bulkAddDialog').getByRole('button', { name: 'Cancel' }).click()],
    ['the close button', (page) => page.locator('#bulkAddDialog').getByRole('button', { name: 'Close' }).click()],
    ['Escape', (page) => page.keyboard.press('Escape')]
  ]) {
    await test.step(how, async () => {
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
      await liaPage.keyboard.press('Escape');
      await expect(liaPage.locator('#urlPromptDialog')).toBeHidden();
    });
  }
});

test('a complete bulk add closes both dialogs', async ({ liaPage }) => {
  await openBulkAdd(liaPage);
  await liaPage.locator('#bulkUrlsInput').fill('https://one.test/\nhttps://two.test/');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(liaPage.locator('#bulkAddDialog')).toBeHidden();
  await expect(liaPage.locator('#urlPromptDialog')).toBeHidden();
  expect(await storedUrls(liaPage)).toEqual(['https://one.test/', 'https://two.test/']);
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

test('Change grid size opens the setting and brings the list back', async ({ liaPage }) => {
  await shrinkGrid(liaPage, 5, 2);
  const dialog = liaPage.locator('#bulkAddDialog');
  const change = liaPage.locator('#bulkAddGridSizeButton');
  const columns = liaPage.locator('#columnsInput');
  await openBulkAdd(liaPage);
  await pasteInto(liaPage, 'a.test\nb.test\nc.test\nd.test\ne.test');
  await expect(change).toBeHidden();
  await pasteInto(liaPage, 'f.test\ng.test\nhacker news');
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(liaPage.locator('#bulkAddStatus')).toHaveText('Added 5. 1 invalid, no room for 2.');
  await liaPage.keyboard.type('h.test');

  await test.step('by keyboard, with an unchanged size', async () => {
    await change.focus();
    await liaPage.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(columns).toBeFocused();
    await liaPage.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    await expect(liaPage.locator('#settingsMenu')).toBeHidden();
    await expect(liaPage.locator('#bulkUrlsInput')).toBeFocused();
    await expect(liaPage.locator('#bulkUrlsInput')).toHaveValue('h.test');
    await expect(notes(liaPage)).toHaveText(['No room', 'No room', 'Not a web address']);
  });

  await test.step('by pointer, with a larger grid', async () => {
    await change.click();
    await expect(columns).toBeInViewport();
    await columns.focus();
    await liaPage.keyboard.press('ArrowRight');
    await expect.poll(() => liaPage.evaluate(() => state.settings.columns)).toBe(6);
    await expect(dialog).toBeHidden();
    await liaPage.mouse.click(4, 4);
    await expect(dialog).toBeVisible();
    await expect(notes(liaPage)).toHaveText(['', '', 'Not a web address']);
    await expect(liaPage.locator('#bulkAddStatus')).toHaveText('1 invalid.');
    await expect(change).toBeHidden();
  });

  await liaPage.locator('#bulkUrlsInput').fill('');
  await liaPage.getByRole('button', { name: 'Remove hacker news' }).click();
  await liaPage.locator('#bulkAddSubmitButton').click();
  await expect(dialog).toBeHidden();
  expect((await storedUrls(liaPage)).slice(-2)).toEqual(['https://f.test/', 'https://g.test/']);
  await expect(liaPage.locator('#urlPromptDialog')).toBeHidden();
});

test('a list left for another menu comes back with Add multiple shortcuts, and Cancel drops it', async ({ liaPage }) => {
  await shrinkGrid(liaPage, 5, 2);
  const dialog = liaPage.locator('#bulkAddDialog');
  await openBulkAdd(liaPage);
  await pasteInto(liaPage, 'a.test\nb.test\nc.test\nd.test\ne.test\nf.test');
  await liaPage.locator('#bulkAddGridSizeButton').click();
  await expect(liaPage.locator('#settingsMenu')).toBeVisible();
  await liaPage.locator('#widgetsButton').click();
  await expect(liaPage.locator('#widgetsMenu')).toBeVisible();
  await expect(dialog).toBeHidden();
  await liaPage.keyboard.press('Escape');

  await openBulkAdd(liaPage);
  await expect(labels(liaPage)).toHaveCount(6);
  await liaPage.locator('#bulkAddCancelButton').click();
  await expect(liaPage.locator('#urlPromptDialog')).toBeVisible();
  await liaPage.locator('#bulkAddButton').click();
  await expect(dialog).toBeVisible();
  await expect(labels(liaPage)).toHaveCount(0);
});
