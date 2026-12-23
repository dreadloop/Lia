const { test, expect } = require('./fixtures.cjs');
const { problems } = require('./page-helpers.cjs');

const STATE_KEY = 'liaContextMenuState:v1';
const NOTICE_KEY = 'liaPendingNotice:v1';
const QUEUE_KEY = 'liaPendingAddRequests:v1';
const NOTICE = '"Race" was not added because the grid is full.';

async function resizeGrid(page, columns, rows) {
  await page.evaluate(async ({ columns, rows }) => {
    for (const [name, value] of [['columns', columns], ['rows', rows]]) {
      const input = settingsElement(`${name}Input`);
      input.value = String(value);
      await updateGridDimension(name, input);
    }
  }, { columns, rows });
}

// A 5×2 grid minus the 5-cell Search widget leaves five free cells.
async function fillGrid(page) {
  await resizeGrid(page, 5, 2);
  await page.locator('#addTileButton').focus();
  await page.keyboard.press('Enter');
  await page.locator('#bulkAddButton').focus();
  await page.keyboard.press('Enter');
  await page.locator('#bulkUrlsInput').fill(
    ['one', 'two', 'three', 'four', 'five'].map((name) => `https://${name}.test/`).join('\n')
  );
  await page.locator('#bulkAddSubmitButton').click();
  await expect(page.locator('#bulkAddDialog')).toBeHidden();
}

async function storedFlag(page) {
  return page.evaluate(async (key) => {
    const flag = (await chrome.storage.local.get(key))[key];
    const activeId = (await chrome.storage.local.get('liaActiveProfileId:v1'))['liaActiveProfileId:v1'];
    return flag ? { ...flag, active: flag.profileId === activeId } : null;
  }, STATE_KEY);
}

async function spyOnMenuUpdates(context) {
  const worker = context.serviceWorkers()[0];
  await worker.evaluate(() => {
    globalThis.menuUpdates = [];
    const update = chrome.contextMenus.update.bind(chrome.contextMenus);
    chrome.contextMenus.update = (id, properties, callback) => {
      globalThis.menuUpdates.push({ id, ...properties });
      return update(id, properties, callback);
    };
  });
  return () => worker.evaluate(() => globalThis.menuUpdates.at(-1) ?? null);
}

async function queueRequest(context, page) {
  const worker = context.serviceWorkers()[0];
  const profileId = await page.evaluate(() => state.activeProfileId);
  // The same record a context-menu click would queue.
  await worker.evaluate(async ({ key, profileId }) => {
    await chrome.storage.local.set({
      [key]: [{ id: crypto.randomUUID(), title: 'Race', url: 'https://race.test/', profileId }]
    });
  }, { key: QUEUE_KEY, profileId });
}

async function storedKey(page, key) {
  return page.evaluate(async (name) => (await chrome.storage.local.get(name))[name] ?? null, key);
}

test('the context menu is greyed out while the grid is full and enabled again after a resize', async ({ context, liaPage }) => {
  const latestUpdate = await spyOnMenuUpdates(context);
  expect(await storedFlag(liaPage)).toMatchObject({ full: false, active: true });

  await fillGrid(liaPage);
  await expect.poll(() => storedFlag(liaPage)).toMatchObject({ full: true, active: true });
  await expect.poll(latestUpdate).toEqual({
    id: 'add-page-to-lia', enabled: false, title: 'Add page to Lia (grid is full)'
  });

  await resizeGrid(liaPage, 5, 3);
  await expect.poll(() => storedFlag(liaPage)).toMatchObject({ full: false, active: true });
  await expect.poll(latestUpdate).toEqual({ id: 'add-page-to-lia', enabled: true, title: 'Add page to Lia' });
});

test('hiding the Search widget frees cells and the full flag follows', async ({ liaPage }) => {
  await fillGrid(liaPage);
  await expect.poll(() => storedFlag(liaPage)).toMatchObject({ full: true });
  await liaPage.evaluate(async () => {
    const searchWidget = { ...state.searchWidget, enabled: false };
    await saveProfileRecord({ ...state.activeProfile, searchWidget });
    state.activeProfile = { ...state.activeProfile, searchWidget };
    state.searchWidget = searchWidget;
    renderSearchWidget();
    renderTiles();
  });
  await expect.poll(() => storedFlag(liaPage)).toMatchObject({ full: false });
});

test('the flag is not part of the exported configuration', async ({ liaPage }) => {
  await fillGrid(liaPage);
  await expect.poll(() => storedFlag(liaPage)).toMatchObject({ full: true });
  const exported = await liaPage.evaluate(async () => {
    let payload = null;
    downloadExport = (value) => { payload = value; };
    await exportConfig();
    return JSON.stringify(payload);
  });
  expect(exported).toContain('"type":"config"');
  expect(exported).not.toContain('ContextMenu');
  expect(exported).not.toContain('"full"');
});

async function openSecondTab(context, extensionId) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/newtab.html`);
  await page.locator('#controlBar:not(.is-loading)').waitFor();
  return page;
}

test('a request that races a full grid says which page was not added until the notice is closed', async ({ context, liaPage }) => {
  await fillGrid(liaPage);
  await queueRequest(context, liaPage);
  await expect(problems(liaPage)).toHaveText([NOTICE]);
  await expect.poll(() => storedKey(liaPage, QUEUE_KEY)).toEqual([]);

  // The user may have been on another page, so a new tab still says it.
  await liaPage.reload();
  await expect(problems(liaPage)).toHaveText([NOTICE]);
  await liaPage.locator('.problem-notification button').click();
  await expect(problems(liaPage)).toHaveCount(0);
  await expect.poll(() => storedKey(liaPage, NOTICE_KEY)).toBeNull();
  await liaPage.reload();
  await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
  await liaPage.waitForTimeout(300);
  await expect(problems(liaPage)).toHaveCount(0);
});

test('closing the full-grid notice in one tab closes it in the others', async ({ context, extensionId, liaPage }) => {
  await fillGrid(liaPage);
  const second = await openSecondTab(context, extensionId);
  await queueRequest(context, liaPage);
  await expect(problems(liaPage)).toHaveText([NOTICE]);
  await expect(problems(second)).toHaveText([NOTICE]);
  await second.locator('.problem-notification button').click();
  await expect(problems(liaPage)).toHaveCount(0);
});

test('pages refused one after another share one notice', async ({ context, liaPage }) => {
  await fillGrid(liaPage);
  await queueRequest(context, liaPage);
  await expect(problems(liaPage)).toHaveText([NOTICE]);
  await queueRequest(context, liaPage);
  await expect(problems(liaPage)).toHaveText(['2 pages were not added because the grid is full.']);
});
