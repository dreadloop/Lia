const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFunctions } = require('./app-source-helper.cjs');
const { canonicalShortcutUrl, isAddableShortcutUrl } = require('../url-policy.js');

test('bulk add status lists each cause with its count', () => {
  const { policy } = loadFunctions(['bulkAddStatus'], {});
  const { bulkAddStatus } = policy;
  assert.equal(bulkAddStatus(0, 1, 0), '1 invalid.');
  assert.equal(bulkAddStatus(5, 2, 2), "Added 5. 2 invalid, 2 didn't fit. Increase the grid size.");
  assert.equal(bulkAddStatus(0, 0, 0, 2), '2 already added.');
  assert.equal(bulkAddStatus(3, 0, 0, 1), 'Added 3. 1 already added.');
  assert.equal(bulkAddStatus(5, 2, 2, 2), "Added 5. 2 invalid, 2 didn't fit, 2 already added. Increase the grid size.");
});

function bulkAddHarness({ text, existingUrls = [], free = 10 }) {
  const tiles = existingUrls.map((url, index) => ({ id: `existing-${index}`, url, x: index, y: 0 }));
  const input = { value: text, focus() {} };
  const hint = { textContent: '' };
  const saved = [];
  const marked = [];
  let closed = false;
  let nextCell = existingUrls.length;
  const sandbox = loadFunctions(['handleBulkAdd'], {
    state: { tiles },
    bulkAddSubmitButton: { disabled: false },
    bulkUrlsInput: input,
    bulkUrlsHint: hint,
    bulkAddDialog: {},
    clearDialogError() {},
    focusKeeper: () => () => {},
    occupiedGridPositions: () => new Set(),
    canonicalShortcutUrl,
    isAddableShortcutUrl: (value) => isAddableShortcutUrl(value, 2048),
    parseUrl: (value) => { try { return new URL(value); } catch { return null; } },
    findAvailablePositionInSet: () => (saved.length === 0 && free-- > 0 ? { x: nextCell++, y: 0 } : null),
    positionKey: (x, y) => `${x}:${y}`,
    createTileFromUrl: (_parsed, position, url) => ({ id: `new-${position.x}`, url, ...position }),
    assertActiveProfileWithinStorageLimit: () => {},
    saveTiles: async (next) => { saved.push(next); return true; },
    findTile: (id) => saved.at(-1)?.find((tile) => tile.id === id),
    markNewShortcuts: (ids) => marked.push(...ids),
    updateGridLayout() {},
    renderChangedTiles() {},
    tileElements: new Map(),
    revealTileElement() {},
    refineShortcutTitles: async () => {},
    reportStorageChangeError() {},
    bulkAddStatus: loadFunctions(['bulkAddStatus'], {}).policy.bulkAddStatus,
    closeBulkAddDialog: () => { closed = true; }
  });
  return {
    submit: () => sandbox.policy.handleBulkAdd({ preventDefault() {} }),
    input, hint, saved, marked, wasClosed: () => closed
  };
}

test('bulk add skips repeated lines and shortcuts already on the grid', async () => {
  const run = bulkAddHarness({
    text: [
      'https://one.test/', 'ONE.test', 'https://two.test/', 'https://existing.test/',
      'ftp://invalid.test/'
    ].join('\n'),
    // An older stored string that is not canonical still counts as a match.
    existingUrls: ['HTTPS://Existing.test']
  });
  await run.submit();
  assert.deepEqual([...run.saved[0].map((tile) => tile.url)], [
    'HTTPS://Existing.test', 'https://one.test/', 'https://two.test/'
  ]);
  assert.equal(run.input.value, 'ftp://invalid.test/');
  assert.equal(run.hint.textContent, 'Added 2. 1 invalid, 2 already added.');
  assert.equal(run.wasClosed(), false);
  // Only the shortcuts this add saved get the "new" dot.
  assert.deepEqual([...run.marked], [...run.saved[0].slice(1).map((tile) => tile.id)]);
});

test('bulk add closes after adding when the only skipped lines are duplicates', async () => {
  const run = bulkAddHarness({ text: 'https://one.test/\nhttps://one.test/' });
  await run.submit();
  assert.equal(run.saved[0].length, 1);
  assert.equal(run.wasClosed(), true);
});

test('bulk add of only duplicates saves nothing and reports the count', async () => {
  const run = bulkAddHarness({
    text: 'https://existing.test/\nhttps://existing.test/',
    existingUrls: ['https://existing.test/']
  });
  await run.submit();
  assert.equal(run.saved.length, 0);
  assert.equal(run.input.value, '');
  assert.equal(run.hint.textContent, '2 already added.');
  assert.equal(run.wasClosed(), false);
});

test('a duplicate line does not use a grid cell', async () => {
  const run = bulkAddHarness({
    text: 'https://one.test/\nhttps://one.test/\nhttps://two.test/',
    free: 2
  });
  await run.submit();
  assert.deepEqual([...run.saved[0].map((tile) => tile.url)], ['https://one.test/', 'https://two.test/']);
  assert.equal(run.wasClosed(), true);
});
