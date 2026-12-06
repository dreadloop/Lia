const { test, expect } = require("./fixtures.cjs");
const { readActiveProfile } = require("./page-helpers.cjs");

// Fills every free cell except `leaveFree`, keeping Search where it is.
// Returns the grid size so the test can name cells.
async function fillGrid(page, leaveFree) {
  return page.evaluate(async (free) => {
    const { columns, rows } = state.settings;
    const occupied = occupiedGridPositions([]);
    const tiles = [];
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < columns; x += 1) {
        if (occupied.has(positionKey(x, y)) || free.includes(positionKey(x, y))) continue;
        tiles.push({ id: crypto.randomUUID(), title: `Site ${x}-${y}`, url: `https://site-${x}-${y}.test/`, x, y });
      }
    }
    const profile = sanitizeProfileRecord({ ...state.activeProfile, tiles }, state.activeProfileId);
    await saveTiles(profile.tiles);
    renderTiles();
    return { columns, rows };
  }, leaveFree);
}

async function duplicateAt(page, x, y) {
  const edit = page.getByRole("button", { name: `Shortcut details for Site ${x}-${y}`, exact: true });
  await edit.locator("xpath=ancestor::*[contains(@class, 'tile')][1]").hover();
  await edit.click();
  await expect(page.locator("#tileDialog")).toHaveAttribute("open", "");
  await page.locator("#duplicateTileButton").click();
}

test("a duplicate lands in the free cell nearest its original", async ({ liaPage }) => {
  const { columns, rows } = await liaPage.evaluate(() => state.settings);
  const [x, y] = [columns - 1, rows - 1];
  // (0, 0) comes first in reading order; the cell left of the original is nearest.
  await fillGrid(liaPage, ["0:0", `${x - 1}:${y}`]);
  await duplicateAt(liaPage, x, y);
  await expect(liaPage.locator("#tileDialog")).not.toHaveAttribute("open", "");

  const stored = await readActiveProfile(liaPage);
  const copy = stored.tiles.find((tile) => tile.title === `Site ${x}-${y} copy`);
  expect([copy.x, copy.y]).toEqual([x - 1, y]);
  await expect(liaPage.locator("#shortcutList .tile", { hasText: `Site ${x}-${y} copy` })).toBeInViewport();
});

test("duplicating on a full grid shows the grid-full message and adds nothing", async ({ liaPage }) => {
  await fillGrid(liaPage, []);
  const before = (await readActiveProfile(liaPage)).tiles.length;
  const message = liaPage.waitForEvent("dialog").then(async (dialog) => {
    const text = dialog.message();
    await dialog.accept();
    return text;
  });
  await duplicateAt(liaPage, 0, 0);
  expect(await message).toMatch(/^Grid is full\./);
  expect((await readActiveProfile(liaPage)).tiles.length).toBe(before);
});
