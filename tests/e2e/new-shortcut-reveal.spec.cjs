const { test, expect } = require("./fixtures.cjs");
const { addShortcut } = require("./page-helpers.cjs");

// A 25×25 grid is far larger than the test window. Every cell except `free`
// holds a shortcut, and the board is panned back to its top-left corner, so
// the first free cell starts out of view.
async function fillLargeGridExcept(page, free) {
  await page.evaluate(async (freeKeys) => {
    for (const name of ["columns", "rows"]) {
      const input = settingsElement(`${name}Input`);
      input.value = "25";
      await updateGridDimension(name, input);
    }
    const occupied = occupiedGridPositions([]);
    const tiles = [];
    for (let y = 0; y < 25; y += 1) {
      for (let x = 0; x < 25; x += 1) {
        if (occupied.has(positionKey(x, y)) || freeKeys.includes(positionKey(x, y))) continue;
        tiles.push({ id: crypto.randomUUID(), title: `Site ${x}-${y}`, url: `https://site-${x}-${y}.test/`, x, y });
      }
    }
    const profile = sanitizeProfileRecord({ ...state.activeProfile, tiles }, state.activeProfileId);
    await saveTiles(profile.tiles);
    renderTiles();
    const boardWrap = document.querySelector(".board-wrap");
    boardWrap.scrollLeft = 0;
    boardWrap.scrollTop = 0;
  }, free);
}

test("a shortcut added from the Add dialog scrolls into view", async ({ liaPage }) => {
  await fillLargeGridExcept(liaPage, ["24:24"]);
  const added = liaPage.locator("#shortcutList .tile", { hasText: "Far away" });
  await addShortcut(liaPage, "https://far-away.test/", "Far away");
  await expect(added).toBeInViewport();
});

test("bulk add scrolls to the first shortcut it adds", async ({ liaPage }) => {
  await fillLargeGridExcept(liaPage, ["23:24", "24:24"]);
  await liaPage.locator("#addTileButton").focus();
  await liaPage.keyboard.press("Enter");
  await liaPage.locator("#bulkAddButton").focus();
  await liaPage.keyboard.press("Enter");
  await liaPage.locator("#bulkUrlsInput").fill("https://first-added.test/\nhttps://second-added.test/");
  await liaPage.locator("#bulkAddSubmitButton").click();
  await expect(liaPage.locator("#bulkAddDialog")).not.toBeVisible();
  await expect(liaPage.locator("#shortcutList .tile", { hasText: "first-added" })).toBeInViewport();
});
