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

test("with unsaved edits, Duplicate reads Save new and the new shortcut takes the edits, leaving this one as saved", async ({ liaPage }) => {
  const { columns, rows } = await liaPage.evaluate(() => state.settings);
  const [x, y] = [columns - 1, rows - 1];
  await fillGrid(liaPage, [`${x - 1}:${y}`]);
  const before = await readActiveProfile(liaPage);
  const edit = liaPage.getByRole("button", { name: `Shortcut details for Site ${x}-${y}`, exact: true });
  await edit.locator("xpath=ancestor::*[contains(@class, 'tile')][1]").hover();
  await edit.click();
  const dialog = liaPage.locator("#tileDialog");
  const duplicate = dialog.getByRole("button", { name: "Duplicate", exact: true });
  const saveNew = dialog.getByRole("button", { name: "Save new", exact: true });
  await expect(duplicate).toBeVisible();

  // Any change Save would store counts, including the icon.
  await dialog.locator('label:has(#sourceMonogram)').click();
  await expect(saveNew).toBeVisible();
  await dialog.locator('label:has(#sourceNone)').click();
  await expect(duplicate).toBeVisible();

  await liaPage.locator("#tileTitle").fill("Site notes");
  await liaPage.locator("#tileUrl").fill("site-notes.test");
  await saveNew.click();
  await expect(dialog).not.toHaveAttribute("open", "");

  const after = await readActiveProfile(liaPage);
  expect(after.tiles.filter((tile) => before.tiles.some((old) => old.id === tile.id)))
    .toEqual(before.tiles);
  const added = after.tiles.filter((tile) => !before.tiles.some((old) => old.id === tile.id));
  expect(added).toHaveLength(1);
  // The name is what was typed, without " copy".
  expect(added[0]).toMatchObject({ title: "Site notes", url: "https://site-notes.test/", x: x - 1, y });
  await expect(liaPage.locator("#shortcutList .tile", { hasText: "Site notes" })).toBeInViewport();
});

test("Save new with an invalid URL says so and keeps the editor open", async ({ liaPage }) => {
  await fillGrid(liaPage, ["1:0"]);
  const before = (await readActiveProfile(liaPage)).tiles;
  const edit = liaPage.getByRole("button", { name: "Shortcut details for Site 0-0", exact: true });
  await edit.locator("xpath=ancestor::*[contains(@class, 'tile')][1]").hover();
  await edit.click();
  await liaPage.locator("#tileUrl").fill("ftp://site.test/");
  const message = liaPage.waitForEvent("dialog").then(async (alert) => {
    const text = alert.message();
    await alert.accept();
    return text;
  });
  await liaPage.locator("#tileDialog").getByRole("button", { name: "Save new", exact: true }).click();
  expect(await message).toMatch(/^Enter an HTTP\(S\) shortcut URL/);
  await expect(liaPage.locator("#tileDialog")).toHaveAttribute("open", "");
  expect((await readActiveProfile(liaPage)).tiles).toEqual(before);
});

// Records each Web Animation a tile starts, keeping the real animation.
async function recordTileAnimations(page) {
  await page.evaluate(() => {
    window.tileAnimations = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      if (this.classList.contains("tile")) {
        window.tileAnimations.push({ title: this.textContent, keyframes, emerging: this.classList.contains("is-emerging") });
      }
      return animate.call(this, keyframes, options);
    };
  });
}

test("a duplicate slides out of its original, above other shortcuts", async ({ liaPage }) => {
  const { columns, rows } = await liaPage.evaluate(() => state.settings);
  const [x, y] = [columns - 1, rows - 1];
  await fillGrid(liaPage, [`${x - 2}:${y}`]);
  await recordTileAnimations(liaPage);
  await duplicateAt(liaPage, x, y);

  const copy = liaPage.locator("#shortcutList .tile", { hasText: `Site ${x}-${y} copy` });
  await expect(copy).not.toHaveClass(/is-emerging/);
  const [animation] = await liaPage.evaluate(() => window.tileAnimations);
  expect(animation.title).toContain(`Site ${x}-${y} copy`);
  expect(animation.emerging).toBe(true);
  // The copy starts on the original, two cells to its right, and ends in place.
  const original = await liaPage.locator("#shortcutList .tile", { hasText: `Site ${x}-${y}` })
    .filter({ hasNotText: "copy" }).boundingBox();
  const landed = await copy.boundingBox();
  expect(animation.keyframes[0].translate).toBe(`${original.x - landed.x}px ${original.y - landed.y}px`);
  expect(original.x - landed.x).toBeGreaterThan(0);
  expect(animation.keyframes.at(-1).translate).toBe("0px 0px");
});

test("with reduced motion a duplicate appears in its cell without sliding", async ({ liaPage }) => {
  await liaPage.emulateMedia({ reducedMotion: "reduce" });
  const { columns, rows } = await liaPage.evaluate(() => state.settings);
  const [x, y] = [columns - 1, rows - 1];
  await fillGrid(liaPage, [`${x - 1}:${y}`]);
  await recordTileAnimations(liaPage);
  await duplicateAt(liaPage, x, y);
  await expect(liaPage.locator("#shortcutList .tile", { hasText: `Site ${x}-${y} copy` })).toBeVisible();
  expect(await liaPage.evaluate(() => window.tileAnimations)).toEqual([]);
});

test("Save new with a newly uploaded icon gives it to the new shortcut, and cleanup keeps it", async ({ liaPage }) => {
  const { columns, rows } = await liaPage.evaluate(() => state.settings);
  const [x, y] = [columns - 1, rows - 1];
  await fillGrid(liaPage, ["0:0", `${x - 1}:${y}`]);
  const original = (await readActiveProfile(liaPage)).tiles.find((tile) => tile.title === `Site ${x}-${y}`);

  const edit = liaPage.getByRole("button", { name: `Shortcut details for Site ${x}-${y}`, exact: true });
  await edit.locator("xpath=ancestor::*[contains(@class, 'tile')][1]").hover();
  await edit.click();
  await liaPage.getByRole("radio", { name: "Image" }).check({ force: true });
  await liaPage.locator("#tileFile").setInputFiles({
    name: "icon.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64")
  });
  await expect(liaPage.locator("#tileImageName")).toHaveText("Custom image 1 × 1");
  await liaPage.getByRole("button", { name: "Save new", exact: true }).click();
  await expect(liaPage.locator("#tileDialog")).not.toHaveAttribute("open", "");

  const tiles = (await readActiveProfile(liaPage)).tiles;
  const copy = tiles.find((tile) => tile.id !== original.id && tile.title === `Site ${x}-${y}`);
  expect([copy.x, copy.y]).toEqual([x - 1, y]);
  expect(copy.image).toMatch(/^lia-asset:/);
  expect(tiles.find((tile) => tile.id === original.id)).toEqual(original);

  await liaPage.evaluate(() => cleanupProfileAssets());
  const key = await liaPage.evaluate((ref) => profileAssetStorageKey(profileAssetId(ref)), copy.image);
  expect(await liaPage.evaluate((key) => storageGet(key), key)).not.toBeNull();
  await expect.poll(() => liaPage.locator(`.tile[data-id="${copy.id}"] .icon-art`).evaluate((icon) => (
    icon.style.backgroundImage.includes("blob:")
  ))).toBe(true);
});

// Opens Shortcut details for a shortcut saved with a custom icon URL.
async function openWithIconUrl(page, image) {
  await fillGrid(page, ["1:0"]);
  await page.evaluate(async (image) => {
    const tile = state.tiles.find((candidate) => candidate.title === "Site 0-0");
    await saveTiles(state.tiles.map((candidate) => (candidate === tile ? { ...tile, image, iconMode: "" } : candidate)));
    renderTiles();
  }, image);
  const edit = page.getByRole("button", { name: "Shortcut details for Site 0-0", exact: true });
  await edit.locator("xpath=ancestor::*[contains(@class, 'tile')][1]").hover();
  await edit.click();
}

test("clearing or pasting the icon URL updates the labels to match what the buttons do", async ({ liaPage }) => {
  await openWithIconUrl(liaPage, "https://icons.example/original.png");
  const dialog = liaPage.locator("#tileDialog");
  const duplicate = dialog.getByRole("button", { name: "Duplicate", exact: true });
  const saveNew = dialog.getByRole("button", { name: "Save new", exact: true });
  await expect(duplicate).toBeVisible();

  await dialog.getByRole("button", { name: "Clear image", exact: true }).click();
  await expect(liaPage.locator("#tileImage")).toHaveValue("");
  await expect(saveNew).toBeVisible();

  // Pasting the saved URL over a new local icon makes the form match the
  // shortcut again.
  await liaPage.locator("#tileFile").setInputFiles({
    name: "icon.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64")
  });
  await expect(liaPage.locator("#tileImageName")).toHaveText("Custom image 1 × 1");
  await expect(saveNew).toBeVisible();
  await liaPage.locator("#tileImage").evaluate((field) => {
    const data = new DataTransfer();
    data.setData("text/plain", "https://icons.example/original.png");
    field.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(liaPage.locator("#tileImage")).toHaveValue("https://icons.example/original.png");
  await expect(duplicate).toBeVisible();
});

test("input that Save would store unchanged is no edit", async ({ liaPage }) => {
  await fillGrid(liaPage, ["1:0"]);
  await liaPage.evaluate(async () => {
    const tile = state.tiles.find((candidate) => candidate.title === "Site 0-0");
    await saveTiles(state.tiles.map((candidate) => (candidate === tile
      ? { ...tile, url: "https://alpha.example/", image: "", iconMode: "monogram" } : candidate)));
    renderTiles();
  });
  const edit = liaPage.getByRole("button", { name: "Shortcut details for Site 0-0", exact: true });
  await edit.locator("xpath=ancestor::*[contains(@class, 'tile')][1]").hover();
  await edit.click();
  const dialog = liaPage.locator("#tileDialog");
  const duplicate = dialog.getByRole("button", { name: "Duplicate", exact: true });
  await expect(duplicate).toBeVisible();

  for (const url of ["https://alpha.example", "alpha.example", "https://ALPHA.example/"]) {
    await liaPage.locator("#tileUrl").fill(url);
    await expect(duplicate).toBeVisible();
  }
  // Image with an empty field stores the same monogram.
  await liaPage.getByRole("radio", { name: "Image" }).check({ force: true });
  await expect(duplicate).toBeVisible();
  await liaPage.locator("#tileUrl").fill("beta.example");
  await expect(dialog.getByRole("button", { name: "Save new", exact: true })).toBeVisible();
});

test("Save new still adds its shortcut if the original is deleted while its icon is stored", async ({ liaPage }) => {
  await fillGrid(liaPage, ["1:0"]);
  const original = (await readActiveProfile(liaPage)).tiles.find((tile) => tile.title === "Site 0-0");
  const edit = liaPage.getByRole("button", { name: "Shortcut details for Site 0-0", exact: true });
  await edit.locator("xpath=ancestor::*[contains(@class, 'tile')][1]").hover();
  await edit.click();
  await liaPage.locator("#tileTitle").fill("Site notes");
  await liaPage.getByRole("radio", { name: "Image" }).check({ force: true });
  await liaPage.locator("#tileFile").setInputFiles({
    name: "icon.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64")
  });
  await expect(liaPage.locator("#tileImageName")).toHaveText("Custom image 1 × 1");
  // Another writer deletes the original while the icon is being stored.
  await liaPage.evaluate((id) => {
    const store = storeProfileAssetBlob;
    window.storeProfileAssetBlob = async (blob) => {
      const ref = await store(blob);
      await saveTiles(state.tiles.filter((tile) => tile.id !== id));
      renderTiles();
      return ref;
    };
  }, original.id);
  await liaPage.locator("#tileDialog").getByRole("button", { name: "Save new", exact: true }).click();
  await expect(liaPage.locator("#tileDialog")).not.toHaveAttribute("open", "");

  const tiles = (await readActiveProfile(liaPage)).tiles;
  expect(tiles.some((tile) => tile.id === original.id)).toBe(false);
  const added = tiles.find((tile) => tile.title === "Site notes");
  expect(added).toMatchObject({ x: original.x, y: original.y });
  expect(added.image).toMatch(/^lia-asset:/);
});
