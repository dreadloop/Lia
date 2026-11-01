const { test, expect } = require("./fixtures.cjs");

// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

async function pressDetails(page, tile) {
  await tile.hover();
  const box = await tile.locator(".tile-edit").boundingBox();
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  return point;
}

async function positions(page) {
  return page.evaluate(async () => {
    const profile = await storageGet(profileRecordKey(state.activeProfileId));
    return profile.tiles.map(({ id, x, y }) => ({ id, x, y }));
  });
}

test("the shortcut three-dot button moves and swaps shortcuts without opening details", async ({ liaPage }) => {
  const id = await liaPage.locator(".tile").first().getAttribute("data-id");
  const tile = liaPage.locator(`.tile[data-id="${id}"]`);
  const before = await positions(liaPage);
  const source = before.find(candidate => candidate.id === id);
  const target = before.find(candidate => candidate.id !== id);
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  const start = await pressDetails(liaPage, tile);
  await liaPage.mouse.move(start.x + (target.x - source.x) * stride,
    start.y + (target.y - source.y) * stride, { steps: 8 });
  await expect(tile).toHaveClass(/dragging/);
  await liaPage.mouse.up();
  const swapped = before.map(candidate => candidate.id === id
    ? { ...candidate, x: target.x, y: target.y }
    : candidate.id === target.id ? { ...candidate, x: source.x, y: source.y } : candidate);
  await expect.poll(() => positions(liaPage)).toEqual(swapped);
  await expect(liaPage.locator("#tileDialog")).not.toBeVisible();

  const empty = await liaPage.evaluate(() => {
    const reserved = new Set([...searchCellKeys(state.searchWidget), ...notesCellKeys(state.notesWidget),
      ...state.tiles.map(tile => positionKey(tile.x, tile.y))]);
    const { columns, rows } = gridBounds();
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        if (!reserved.has(positionKey(x, y))) return { x, y };
      }
    }
  });
  const nextStart = await pressDetails(liaPage, tile);
  await liaPage.mouse.move(nextStart.x + (empty.x - target.x) * stride,
    nextStart.y + (empty.y - target.y) * stride, { steps: 8 });
  await liaPage.mouse.up();
  const moved = swapped.map(candidate => candidate.id === id ? { ...candidate, ...empty } : candidate);
  await expect.poll(() => positions(liaPage)).toEqual(moved);
  await expect(liaPage.locator("#tileDialog")).not.toBeVisible();
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  expect(await positions(liaPage)).toEqual(moved);
});

test("a click with small pointer movement and keyboard activation still open shortcut details", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").first();
  const before = await positions(liaPage);
  const start = await pressDetails(liaPage, tile);
  await liaPage.mouse.move(start.x + 2, start.y + 1);
  await liaPage.mouse.up();
  await expect(liaPage.locator("#tileDialog")).toBeVisible();
  await liaPage.keyboard.press("Escape");
  const button = tile.locator(".tile-edit");
  // A frame after a pointer-opened dialog closes, Lia blurs its opener.
  await expect(liaPage.locator("#tileDialog")).not.toBeVisible();
  await expect(button).not.toBeFocused();
  for (const key of ["Enter", "Space"]) {
    await button.focus();
    await liaPage.keyboard.press(key);
    await expect(liaPage.locator("#tileDialog")).toBeVisible();
    await liaPage.keyboard.press("Escape");
    await expect(liaPage.locator("#tileDialog")).not.toBeVisible();
  }
  expect(await positions(liaPage)).toEqual(before);
});

for (const outcome of ["Escape", "outside"]) {
  test(`a three-dot drag cancelled by ${outcome} restores the shortcut without opening details`, async ({ liaPage }) => {
    const tile = liaPage.locator(".tile").first();
    const before = await positions(liaPage);
    const original = await tile.boundingBox();
    const start = await pressDetails(liaPage, tile);
    if (outcome === "Escape") {
      await liaPage.mouse.move(start.x + 10, start.y);
      await expect(tile).toHaveClass(/dragging/);
      await liaPage.keyboard.press("Escape");
    } else {
      await liaPage.mouse.move(1, 1, { steps: 8 });
    }
    await liaPage.mouse.up();
    await expect(tile).not.toHaveClass(/dragging/);
    await expect.poll(async () => (await tile.boundingBox()).x).toBeCloseTo(original.x, 1);
    await expect.poll(async () => (await tile.boundingBox()).y).toBeCloseTo(original.y, 1);
    expect(await positions(liaPage)).toEqual(before);
    await expect(liaPage.locator("#tileDialog")).not.toBeVisible();
    await tile.hover();
    await tile.locator(".tile-edit").click();
    await expect(liaPage.locator("#tileDialog")).toBeVisible();
  });
}
