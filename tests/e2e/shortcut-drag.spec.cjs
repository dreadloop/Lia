const { test, expect } = require("./fixtures.cjs");
const { readActiveProfile } = require("./page-helpers.cjs");

// Dragging shortcuts and cancelling drags.
// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

test("dragging shortcuts into edge cells uses the full visible drop area and persists", async ({ liaPage }) => {
  const chromiumTile = liaPage.locator(".tile").filter({ hasText: "Google" });
  const mdnTile = liaPage.locator(".tile").filter({ hasText: "YouTube" });
  const chromiumStart = await chromiumTile.boundingBox();
  const mdnStart = await mdnTile.boundingBox();
  const gridBox = await liaPage.locator("#grid").boundingBox();
  expect(chromiumStart).not.toBeNull();
  expect(mdnStart).not.toBeNull();
  expect(gridBox).not.toBeNull();

  await liaPage.mouse.move(
    mdnStart.x + mdnStart.width / 2,
    mdnStart.y + mdnStart.height / 2
  );
  await liaPage.mouse.down();
  await liaPage.mouse.move(
    chromiumStart.x + chromiumStart.width / 4,
    chromiumStart.y + chromiumStart.height / 2,
    { steps: 8 }
  );
  await liaPage.mouse.up();

  await expect.poll(async () => (await mdnTile.boundingBox()).x)
    .toBeCloseTo(chromiumStart.x, 0);
  await expect.poll(async () => (await chromiumTile.boundingBox()).x)
    .toBeCloseTo(mdnStart.x, 0);

  const chromiumAfterSwap = await chromiumTile.boundingBox();
  expect(chromiumAfterSwap).not.toBeNull();
  await liaPage.mouse.move(
    chromiumAfterSwap.x + chromiumAfterSwap.width / 2,
    chromiumAfterSwap.y + chromiumAfterSwap.height / 2
  );
  await liaPage.mouse.down();
  await liaPage.mouse.move(
    gridBox.x + gridBox.width - chromiumAfterSwap.width / 4,
    chromiumAfterSwap.y + chromiumAfterSwap.height / 2,
    { steps: 8 }
  );
  await liaPage.mouse.up();

  await expect.poll(async () => (await chromiumTile.boundingBox()).x)
    .toBeCloseTo(gridBox.x + gridBox.width - chromiumAfterSwap.width, 0);
  await expect.poll(async () => {
    const profile = await readActiveProfile(liaPage);
    return profile.tiles
      .filter(({ title }) => title === "Google" || title === "YouTube")
      .map(({ title, x, y }) => ({ title, x, y }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }).toEqual([
    { title: "Google", x: 10, y: 3 },
    { title: "YouTube", x: 3, y: 3 }
  ]);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  const chromiumReloaded = await liaPage.locator(".tile").filter({ hasText: "Google" }).boundingBox();
  const mdnReloaded = await liaPage.locator(".tile").filter({ hasText: "YouTube" }).boundingBox();
  expect(chromiumReloaded.x).toBeCloseTo(gridBox.x + gridBox.width - chromiumAfterSwap.width, 0);
  expect(mdnReloaded.x).toBeCloseTo(chromiumStart.x, 0);
});

for (const { direction, from, to } of [
  { direction: "forward", from: "Google", to: "YouTube" },
  { direction: "reverse", from: "YouTube", to: "Google" }
]) {
  test(`a ${direction} swap slides the displaced shortcut into the cell it leaves`, async ({ liaPage }) => {
    const ids = await liaPage.evaluate(() => Object.fromEntries(state.tiles.map((tile) => [tile.title, tile.id])));
    const centerOf = async (id) => {
      const box = await liaPage.locator(`.tile[data-id="${id}"]`).boundingBox();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const start = await centerOf(ids[from]);
    const target = await centerOf(ids[to]);
    await liaPage.mouse.move(start.x, start.y);
    await liaPage.mouse.down();
    await liaPage.mouse.move(target.x, target.y, { steps: 8 });
    await expect(liaPage.locator(`.tile[data-id="${ids[from]}"]`)).toHaveClass(/dragging/);
    // A swap previews nothing, so only the release starts the displaced slide.
    await liaPage.evaluate(() => {
      globalThis.releasedTransformTransitions = [];
      shortcutList.addEventListener("transitionrun", (event) => {
        if (event.target.matches(".tile") && event.propertyName === "transform") {
          globalThis.releasedTransformTransitions.push(event.target.dataset.id);
        }
      });
    });
    await liaPage.mouse.up();
    await expect.poll(() => liaPage.evaluate(() => globalThis.releasedTransformTransitions))
      .toContain(ids[to]);
  });
}

test("shortcut dragging shows the grid preview and reports valid, blocked, and outside targets", async ({ liaPage }) => {
  const grid = liaPage.locator("#grid");
  const mdnTile = liaPage.locator(".tile").filter({ hasText: "Wikipedia" });
  const tileBox = await mdnTile.boundingBox();
  const gridBox = await grid.boundingBox();
  const metrics = await grid.evaluate((element) => {
    const styles = getComputedStyle(document.documentElement);
    return {
      cell: Number.parseFloat(styles.getPropertyValue("--cell")),
      gap: Number.parseFloat(styles.getPropertyValue("--gap")),
      icon: Number.parseFloat(styles.getPropertyValue("--icon")),
      paddingTop: Number.parseFloat(styles.getPropertyValue("--tile-padding-top")),
      // The hidden preview waits on the committed grid, half a gap outside it.
      overlayInset: Number.parseFloat(getComputedStyle(document.querySelector("#gridPreviewSlots")).left)
    };
  });
  const stride = metrics.cell + metrics.gap;
  // A shortcut's target is a slot where its icon will sit.
  const slotX = (x) => `${x * stride + (metrics.cell - metrics.icon) / 2}px`;
  const slotY = (y) => `${y * stride + metrics.paddingTop}px`;
  expect(metrics.overlayInset).toBe(metrics.gap / -2);
  expect(tileBox).not.toBeNull();
  expect(gridBox).not.toBeNull();

  await liaPage.mouse.move(
    tileBox.x + tileBox.width / 2,
    tileBox.y + tileBox.height / 2
  );
  await liaPage.mouse.down();
  await liaPage.mouse.move(
    gridBox.x + 6 * stride + tileBox.width / 2,
    gridBox.y + tileBox.height / 2,
    { steps: 4 }
  );

  await expect(grid).toHaveClass(/is-drop-previewing/);
  await expect(grid).toHaveClass(/has-drop-target/);
  await expect(grid).not.toHaveClass(/has-invalid-drop-target/);
  await expect(liaPage.locator("#gridPreview")).toHaveClass(/is-visible/);
  await expect(liaPage.locator("#gridPreview")).not.toHaveClass(/is-invalid/);
  await expect.poll(
    () => liaPage.locator("#gridPreviewSlots").evaluate((element) => getComputedStyle(element).opacity)
  ).toBe("1");
  await expect(grid).toHaveCSS("--drop-preview-x", `${6 * stride}px`);
  await expect(grid).toHaveClass(/has-slot-target/);
  expect(await grid.evaluate((element) => {
    const preview = getComputedStyle(element, "::after");
    return {
      boxSizing: preview.boxSizing,
      left: preview.left,
      top: preview.top,
      width: preview.width,
      height: preview.height
    };
  })).toEqual({
    boxSizing: "border-box",
    left: slotX(6),
    top: slotY(0),
    width: `${metrics.icon}px`,
    height: `${metrics.icon}px`
  });

  await liaPage.mouse.move(
    gridBox.x + 3 * stride + tileBox.width / 2,
    gridBox.y + 2 * stride + tileBox.height / 2,
    { steps: 4 }
  );
  await expect(grid).toHaveClass(/has-invalid-drop-target/);
  expect(await grid.evaluate((element) => getComputedStyle(element, "::after").left))
    .toBe(slotX(3));
  expect(await grid.evaluate((element) => getComputedStyle(element, "::after").top))
    .toBe(slotY(2));

  await liaPage.mouse.move(gridBox.x - 8, gridBox.y + tileBox.height / 2, { steps: 4 });
  await expect(liaPage.locator("#gridPreview")).toHaveClass(/is-invalid/);
  await expect(grid).not.toHaveClass(/has-drop-target/);
  // The held shortcut dims while it cannot land.
  await expect.poll(() => mdnTile.evaluate((element) => getComputedStyle(element).opacity)).toBe("0.5");

  await liaPage.mouse.move(
    gridBox.x + 2 * stride + tileBox.width / 2,
    gridBox.y + stride + tileBox.height / 2,
    { steps: 4 }
  );
  await expect(grid).toHaveClass(/has-drop-target/);
  await expect(grid).not.toHaveClass(/has-invalid-drop-target/);
  await liaPage.mouse.up();

  await expect(grid).not.toHaveClass(/is-drop-previewing/);
  await expect(liaPage.locator("#gridPreview")).not.toHaveClass(/is-visible/);
  expect(await grid.evaluate((element) => getComputedStyle(element, "::after").left))
    .toBe(slotX(2));
  expect(await grid.evaluate((element) => getComputedStyle(element, "::after").top))
    .toBe(slotY(1));
  await expect.poll(async () => (await mdnTile.boundingBox()).x)
    .toBeCloseTo(gridBox.x + 2 * stride, 0);
  await expect.poll(async () => (await mdnTile.boundingBox()).y)
    .toBeCloseTo(gridBox.y + stride, 0);

  await liaPage.setViewportSize({ width: 760, height: 720 });
  await expect.poll(() => grid.evaluate((element) => {
    const root = getComputedStyle(document.documentElement);
    return {
      gap: Number.parseFloat(root.getPropertyValue("--gap")),
      overlayInset: Number.parseFloat(getComputedStyle(document.querySelector("#gridPreviewSlots")).left)
    };
  })).toEqual({ gap: 6, overlayInset: -3 });
});

test("a same-profile refresh restores and cancels an active shortcut drag", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").first();
  const original = await tile.boundingBox();
  await liaPage.mouse.move(original.x + 30, original.y + 30);
  await liaPage.mouse.down();
  await liaPage.mouse.move(original.x + 170, original.y + 30, { steps: 5 });
  await expect(tile).toHaveClass(/dragging/);
  await liaPage.evaluate(() => commitProfileView(state.activeProfile, prepareProfileView(state.activeProfile)));
  await expect(tile).not.toHaveClass(/dragging/);
  await expect.poll(async () => (await tile.boundingBox()).x).toBeCloseTo(original.x, 1);
  await expect.poll(async () => (await tile.boundingBox()).y).toBeCloseTo(original.y, 1);
  await liaPage.mouse.move(1, 1);
  await liaPage.mouse.up();
  expect(await liaPage.evaluate(() => state.dragging)).toBeNull();
});

test("releasing a shortcut outside the grid leaves the next details click usable", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").first();
  const bounds = await tile.boundingBox();
  await liaPage.mouse.move(bounds.x + 30, bounds.y + 30);
  await liaPage.mouse.down();
  await liaPage.mouse.move(1, 1, { steps: 8 });
  await liaPage.mouse.up();
  await expect(tile).not.toHaveClass(/dragging/);
  await tile.hover();
  await tile.locator(".tile-edit").click();
  await expect(liaPage.locator("#tileDialog")).toBeVisible();
});

test("Escape cancels a shortcut drag and restores its position", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").first();
  const original = await tile.boundingBox();
  await liaPage.mouse.move(original.x + 30, original.y + 30);
  await liaPage.mouse.down();
  await liaPage.mouse.move(original.x + 180, original.y + 30, { steps: 5 });
  await liaPage.keyboard.press("Escape");
  await expect(tile).not.toHaveClass(/dragging/);
  await expect.poll(async () => (await tile.boundingBox()).x).toBeCloseTo(original.x, 1);
  await liaPage.mouse.move(1, 1);
  await liaPage.mouse.up();
});

test("Escape after a short drag suppresses the release click over the original shortcut", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").first();
  const bounds = await tile.boundingBox();
  await tile.locator(".tile-link").evaluate(link => {
    globalThis.shortcutClicks = 0;
    link.addEventListener("click", event => { event.preventDefault(); globalThis.shortcutClicks++; });
  });
  await liaPage.mouse.move(bounds.x + 30, bounds.y + 30);
  await liaPage.mouse.down();
  await liaPage.mouse.move(bounds.x + 40, bounds.y + 30);
  await expect(tile).toHaveClass(/dragging/);
  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
  expect(await liaPage.evaluate(() => globalThis.shortcutClicks)).toBe(0);
  await tile.hover();
  await tile.locator(".tile-edit").click();
  await expect(liaPage.locator("#tileDialog")).toBeVisible();
});

test("a profile switch cancels both widget drag snapshots without saving their destinations", async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const source = state.activeProfileId;
    await handleAddProfile();
    const destination = state.activeProfileId;
    await switchProfile(source);
    const searchBefore = { ...state.searchWidget };
    handleSearchPointerDown({ button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    handleSearchPointerMove({ pointerId: 1, clientX: 100, clientY: 0, preventDefault() {} });
    await switchProfile(destination);
    await handleSearchPointerUp({ pointerId: 1, clientX: 100, clientY: 0, preventDefault() {} });
    await persistWidgetLayout(profile => ({ notesWidget: { ...profile.notesWidget, enabled: true } }));
    const notesBefore = { ...state.notesWidget };
    handleNotesPointerDown({ button: 0, pointerId: 2, clientX: 0, clientY: 0 });
    handleNotesPointerMove({ pointerId: 2, clientX: 100, clientY: 0 });
    await switchProfile(source);
    await handleNotesPointerUp({ pointerId: 2, clientX: 100, clientY: 0, preventDefault() {} });
    const storedSearch = (await storageGet(profileRecordKey(source))).searchWidget;
    const storedNotes = (await storageGet(profileRecordKey(destination))).notesWidget;
    return { searchCancelled: state.searchDragging === null, notesCancelled: state.notesDragging === null,
      searchUnmoved: storedSearch.x === searchBefore.x && storedSearch.y === searchBefore.y,
      notesUnmoved: storedNotes.x === notesBefore.x && storedNotes.y === notesBefore.y };
  });
  expect(result).toEqual({ searchCancelled: true, notesCancelled: true, searchUnmoved: true, notesUnmoved: true });
});
