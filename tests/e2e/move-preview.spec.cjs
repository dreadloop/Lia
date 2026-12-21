const { test, expect } = require("./fixtures.cjs");

// A pending drop or grid resize shows its result before it commits: each
// shortcut it would move already sits in its destination cell with the amber
// dot, and the commit lands it where the preview showed it.

// An 8×4 grid with Search (4 wide) on the bottom row and shortcuts across the
// left half of the top row. Dropping Search on the top-left corner sends the
// four shortcuts into the bottom-row cells Search leaves.
async function dropFixture(page) {
  await page.evaluate(async () => {
    for (const [dimension, value] of [["columns", 8], ["rows", 4]]) {
      const input = settingsElement(`${dimension}Input`);
      input.value = String(value);
      await updateGridDimension(dimension, input);
    }
    await persistWidgetLayout({
      tiles: [0, 1, 2, 3].map((x) => ({
        id: `top-${x}`, title: `Top ${x}`, url: `https://top-${x}.example/`,
        iconMode: "monogram", image: "", x, y: 0
      })),
      searchWidget: { ...state.searchWidget, enabled: true, x: 0, y: 3, width: 4 },
      notesWidget: { ...state.notesWidget, enabled: false }
    });
    suppressPositionTransitionsUntilPaint();
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
    dismissShortcutUndoNotification({ immediate: true });
  });
  await settle(page);
}

// Waits until no tile or widget is still easing or arriving, so a box read
// now is where it rests.
const settle = (page) => page.evaluate(async () => {
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const finite = document.getAnimations()
    .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime));
  await Promise.all(finite.map((animation) => animation.finished.catch(() => {})));
});

// Holds every profile save until the test opens the gate.
const gateSaves = (page) => page.evaluate(() => {
  window.saveGate = new Promise((resolve) => { window.openSaveGate = resolve; });
  const original = saveProfileRecord;
  saveProfileRecord = async (...args) => {
    await window.saveGate;
    return original(...args);
  };
});

// Each shortcut's rendered offset in the grid, in cells of the current grid.
const tileOffsets = (page) => page.locator(".tile").evaluateAll((tiles) => {
  const { cell, gap } = gridMetrics();
  return Object.fromEntries(tiles.map((tile) => [tile.dataset.id, [
    parseFloat(tile.style.getPropertyValue("--tile-x")) / (cell + gap),
    parseFloat(tile.style.getPropertyValue("--tile-y")) / (cell + gap)
  ]]));
});

const previewedIds = (page) => page.locator(".tile.will-move")
  .evaluateAll((tiles) => tiles.map((tile) => tile.dataset.id).sort());

async function pressSearchHandle(page) {
  const handle = await page.locator("#searchConfigButton").boundingBox();
  const start = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  return start;
}

// The drag must have started before a preview can be checked.
const dropPreviewing = (page) => expect(page.locator("#grid")).toHaveClass(/is-drop-previewing/);

async function dragSearchToTopRow(page) {
  const start = await pressSearchHandle(page);
  const stride = await page.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  await page.mouse.move(start.x, start.y - stride * 3, { steps: 8 });
  await dropPreviewing(page);
}

const TOP = ["top-0", "top-1", "top-2", "top-3"];

test("a Search drag shows displaced shortcuts in their new cells, and Escape slides them home", async ({ liaPage }) => {
  await dropFixture(liaPage);
  await dragSearchToTopRow(liaPage);

  await expect.poll(() => previewedIds(liaPage)).toEqual(TOP);
  expect(await tileOffsets(liaPage)).toEqual({
    "top-0": [0, 3], "top-1": [1, 3], "top-2": [2, 3], "top-3": [3, 3]
  });
  // The pending move shows the same amber dot as a finished one.
  const dot = await liaPage.locator('.tile[data-id="top-0"] .tile-title')
    .evaluate((title) => getComputedStyle(title, "::before").backgroundColor);
  expect(dot).toBe("rgb(240, 180, 0)");
  // A new shortcut that would move keeps its blue new dot.
  const newDot = await liaPage.locator('.tile[data-id="top-1"]').evaluate((tile) => {
    tile.classList.add("is-new");
    return getComputedStyle(tile.querySelector(".tile-title"), "::before").backgroundColor;
  });
  expect(newDot).toBe("rgb(47, 111, 237)");
  // Nothing is saved while the drag is pending.
  expect(await liaPage.evaluate(() => state.tiles.map(({ x, y }) => [x, y]))).toEqual([[0, 0], [1, 0], [2, 0], [3, 0]]);

  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
  await expect.poll(() => previewedIds(liaPage)).toEqual([]);
  expect(await tileOffsets(liaPage)).toEqual({
    "top-0": [0, 0], "top-1": [1, 0], "top-2": [2, 0], "top-3": [3, 0]
  });
});

test("moving off a target puts the shortcuts it displaced back", async ({ liaPage }) => {
  await dropFixture(liaPage);
  await dragSearchToTopRow(liaPage);
  await expect.poll(() => previewedIds(liaPage)).toEqual(TOP);

  // Back over its own cells, Search displaces nothing.
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  const handle = await liaPage.locator("#searchConfigButton").boundingBox();
  await liaPage.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2 + stride * 3, { steps: 8 });
  await expect.poll(() => previewedIds(liaPage)).toEqual([]);
  expect(await tileOffsets(liaPage)).toEqual({
    "top-0": [0, 0], "top-1": [1, 0], "top-2": [2, 0], "top-3": [3, 0]
  });
  await liaPage.mouse.up();
});

test("releasing a drop keeps displaced shortcuts where the preview showed them while it saves", async ({ liaPage }) => {
  await dropFixture(liaPage);
  await dragSearchToTopRow(liaPage);
  await expect.poll(() => previewedIds(liaPage)).toEqual(TOP);

  // Records every position written to the displaced shortcuts from release on.
  await gateSaves(liaPage);
  await liaPage.evaluate((ids) => {
    window.writtenOffsets = [];
    const original = positionTilePixels;
    positionTilePixels = (element, x, y) => {
      const { cell, gap } = gridMetrics();
      if (ids.includes(element.dataset.id)) window.writtenOffsets.push([x / (cell + gap), y / (cell + gap)]);
      return original(element, x, y);
    };
  }, TOP);
  await liaPage.mouse.up();

  // The drag is over, so the grid preview fades now, not when the save ends.
  await expect(liaPage.locator("#gridPreview")).not.toHaveClass(/is-visible/);

  // While the save waits, the shortcuts stay in the cells they showed.
  await liaPage.waitForTimeout(200);
  expect(await liaPage.evaluate(() => state.searchWidget.y)).toBe(3);
  expect(await previewedIds(liaPage)).toEqual(TOP);
  expect(await tileOffsets(liaPage)).toEqual({
    "top-0": [0, 3], "top-1": [1, 3], "top-2": [2, 3], "top-3": [3, 3]
  });

  await liaPage.evaluate(() => window.openSaveGate());
  await expect.poll(() => liaPage.evaluate(() => state.searchWidget.y)).toBe(0);
  await expect.poll(() => previewedIds(liaPage)).toEqual([]);

  const written = await liaPage.evaluate(() => window.writtenOffsets);
  // The commit and the cleared preview both write the shortcuts' new cells.
  // A write back to the top row would slide them home and back again.
  expect(written.length).toBeGreaterThan(0);
  for (const [, y] of written) expect(y).toBe(3);
  expect(await tileOffsets(liaPage)).toEqual({
    "top-0": [0, 3], "top-1": [1, 3], "top-2": [2, 3], "top-3": [3, 3]
  });
  await expect(liaPage.locator(".tile.is-moved")).toHaveCount(4);
});

test("a failed drop save slides the displaced shortcuts home", async ({ liaPage }) => {
  await dropFixture(liaPage);
  await dragSearchToTopRow(liaPage);
  await expect.poll(() => previewedIds(liaPage)).toEqual(TOP);
  await liaPage.evaluate(() => {
    saveProfileRecord = async () => { throw namedError("StorageError", "Synthetic drop save failure"); };
  });
  await liaPage.mouse.up();

  await expect.poll(() => previewedIds(liaPage)).toEqual([]);
  expect(await tileOffsets(liaPage)).toEqual({
    "top-0": [0, 0], "top-1": [1, 0], "top-2": [2, 0], "top-3": [3, 0]
  });
  await expect(liaPage.locator("#searchWidget")).toHaveCSS("--search-y", `${3 * await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap)}px`);
});

test("a save still running from an earlier drop leaves a newer preview alone", async ({ liaPage }) => {
  await dropFixture(liaPage);
  const result = await liaPage.evaluate(async () => {
    const read = (id) => {
      const tile = document.querySelector(`.tile[data-id="${id}"]`);
      const { cell, gap } = gridMetrics();
      return [
        tile.classList.contains("will-move"),
        parseFloat(tile.style.getPropertyValue("--tile-y")) / (cell + gap)
      ];
    };
    // An earlier drop's preview is held while its save runs.
    previewShortcutMoves([{ id: "top-0", x: 0, y: 3 }]);
    let finishEarlier;
    const earlier = holdShortcutMovePreview(() => new Promise((resolve) => { finishEarlier = resolve; }));
    // A newer drag previews while that save is still running.
    previewShortcutMoves([{ id: "top-1", x: 1, y: 3 }]);
    finishEarlier();
    await earlier;
    const afterEarlierSettles = read("top-1");

    // A newer preview clears at once, even while an older save still runs.
    previewShortcutMoves([{ id: "top-2", x: 2, y: 3 }]);
    const later = holdShortcutMovePreview(() => new Promise((resolve) => { finishEarlier = resolve; }));
    previewShortcutMoves([{ id: "top-3", x: 3, y: 3 }]);
    clearShortcutMovePreview();
    const afterCancel = read("top-3");
    finishEarlier();
    await later;
    return { afterEarlierSettles, afterCancel };
  });
  expect(result.afterEarlierSettles).toEqual([true, 3]);
  expect(result.afterCancel).toEqual([false, 0]);
});

test("a window resize during a drag keeps the preview in its cells at the new size", async ({ liaPage }) => {
  await liaPage.setViewportSize({ width: 1000, height: 800 });
  await dropFixture(liaPage);
  await dragSearchToTopRow(liaPage);
  await expect.poll(() => previewedIds(liaPage)).toEqual(TOP);
  const strideBefore = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);

  // Below 760px the grid switches to its compact cell size.
  await liaPage.setViewportSize({ width: 700, height: 800 });
  await expect.poll(() => liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap)).not.toBe(strideBefore);
  await expect.poll(() => tileOffsets(liaPage)).toEqual({
    "top-0": [0, 3], "top-1": [1, 3], "top-2": [2, 3], "top-3": [3, 3]
  });
  expect(await previewedIds(liaPage)).toEqual(TOP);

  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
  await expect.poll(() => tileOffsets(liaPage)).toEqual({
    "top-0": [0, 0], "top-1": [1, 0], "top-2": [2, 0], "top-3": [3, 0]
  });
});

test("with reduced motion, previewed shortcuts appear in their cells at once", async ({ liaPage }) => {
  await liaPage.emulateMedia({ reducedMotion: "reduce" });
  await dropFixture(liaPage);
  const durations = await liaPage.evaluate(() => {
    const tile = document.querySelector('.tile[data-id="top-0"]');
    previewShortcutMoves([{ id: "top-0", x: 0, y: 3 }]);
    getComputedStyle(tile).transform;
    return tile.getAnimations()
      .filter((animation) => animation.transitionProperty === "transform")
      .map((animation) => animation.effect.getComputedTiming().duration);
  });
  // The move eases over 140ms normally; with reduced motion it is instant.
  expect(durations.length).toBeGreaterThan(0);
  for (const duration of durations) expect(duration).toBeLessThan(1);
  expect(await tileOffsets(liaPage)).toMatchObject({ "top-0": [0, 3] });
});

// An 8×4 grid with Notes (2×2) in the bottom-left corner and shortcuts in the
// 2×2 block above it. Dragging Notes up two rows sends the four shortcuts into
// the cells Notes leaves.
async function notesFixture(page) {
  await page.evaluate(async () => {
    for (const [dimension, value] of [["columns", 8], ["rows", 4]]) {
      const input = settingsElement(`${dimension}Input`);
      input.value = String(value);
      await updateGridDimension(dimension, input);
    }
    await persistWidgetLayout({
      tiles: [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y], index) => ({
        id: `above-${index}`, title: `Above ${index}`, url: `https://above-${index}.example/`,
        iconMode: "monogram", image: "", x, y
      })),
      searchWidget: { ...state.searchWidget, enabled: false },
      notesWidget: { ...state.notesWidget, enabled: true, x: 0, y: 2, width: 2, height: 2 }
    });
    suppressPositionTransitionsUntilPaint();
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
    dismissShortcutUndoNotification({ immediate: true });
  });
  await settle(page);
}

test("a Notes drag shows displaced shortcuts in the cells Notes leaves, and Escape slides them home", async ({ liaPage }) => {
  await notesFixture(liaPage);
  const before = await tileOffsets(liaPage);
  const handle = liaPage.locator("#notesConfigButton");
  await handle.hover();
  const box = await handle.boundingBox();
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  await liaPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await liaPage.mouse.down();
  await liaPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - stride * 2, { steps: 8 });
  await dropPreviewing(liaPage);

  const ids = ["above-0", "above-1", "above-2", "above-3"];
  await expect.poll(() => previewedIds(liaPage)).toEqual(ids);
  const cells = Object.values(await tileOffsets(liaPage)).map(([x, y]) => `${x}:${y}`).sort();
  expect(cells).toEqual(["0:2", "0:3", "1:2", "1:3"]);

  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
  await expect.poll(() => previewedIds(liaPage)).toEqual([]);
  expect(await tileOffsets(liaPage)).toEqual(before);
});

// An 8×4 grid with no widgets: alpha and beta at the left of the top row,
// gamma and delta three cells to their right.
async function groupFixture(page) {
  await page.evaluate(async () => {
    for (const [dimension, value] of [["columns", 8], ["rows", 4]]) {
      const input = settingsElement(`${dimension}Input`);
      input.value = String(value);
      await updateGridDimension(dimension, input);
    }
    await persistWidgetLayout({
      tiles: [["alpha", 0], ["beta", 1], ["gamma", 3], ["delta", 4]].map(([id, x]) => ({
        id, title: id, url: `https://${id}.example/`, iconMode: "monogram", image: "", x, y: 0
      })),
      searchWidget: { ...state.searchWidget, enabled: false },
      notesWidget: { ...state.notesWidget, enabled: false }
    });
    suppressPositionTransitionsUntilPaint();
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
    dismissShortcutUndoNotification({ immediate: true });
  });
  await settle(page);
}

const PRIMARY = process.platform === "darwin" ? "Meta" : "Control";

async function tileCenter(page, id) {
  const box = await page.locator(`.tile[data-id="${id}"]`).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function chordSelect(page, ...ids) {
  await page.keyboard.down(PRIMARY);
  await page.keyboard.down("Alt");
  for (const id of ids) {
    const point = await tileCenter(page, id);
    await page.mouse.click(point.x, point.y);
  }
  await page.keyboard.up("Alt");
  await page.keyboard.up(PRIMARY);
  await expect(page.locator(".tile.is-selected")).toHaveCount(ids.length);
}

async function pressAndMoveTile(page, id, cells) {
  const from = await tileCenter(page, id);
  const stride = await page.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + stride * cells, from.y, { steps: 8 });
  await dropPreviewing(page);
}

test("one selected shortcut dropped on another is a swap and shows no preview", async ({ liaPage }) => {
  await groupFixture(liaPage);
  await chordSelect(liaPage, "alpha");
  await pressAndMoveTile(liaPage, "alpha", 1);
  // Give the preview time to appear if it were going to.
  await liaPage.waitForTimeout(200);
  expect(await previewedIds(liaPage)).toEqual([]);
  expect((await tileOffsets(liaPage)).beta).toEqual([1, 0]);
  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
});

test("releasing a group drop keeps displaced shortcuts where the preview showed them while it saves", async ({ liaPage }) => {
  await groupFixture(liaPage);
  await chordSelect(liaPage, "alpha", "beta");
  await pressAndMoveTile(liaPage, "alpha", 3);
  await expect.poll(() => previewedIds(liaPage)).toEqual(["delta", "gamma"]);
  const previewed = await tileOffsets(liaPage);
  expect([previewed.gamma, previewed.delta].map(([x, y]) => `${x}:${y}`).sort()).toEqual(["0:0", "1:0"]);

  await gateSaves(liaPage);
  await liaPage.mouse.up();
  await liaPage.waitForTimeout(200);
  expect(await previewedIds(liaPage)).toEqual(["delta", "gamma"]);
  const held = await tileOffsets(liaPage);
  expect([held.gamma, held.delta]).toEqual([previewed.gamma, previewed.delta]);

  await liaPage.evaluate(() => window.openSaveGate());
  await expect.poll(() => previewedIds(liaPage)).toEqual([]);
  const committed = await tileOffsets(liaPage);
  expect([committed.gamma, committed.delta]).toEqual([previewed.gamma, previewed.delta]);
  expect([committed.alpha, committed.beta]).toEqual([[3, 0], [4, 0]]);
});

// An 8×4 grid with a full top row and four shortcuts below it. A one-column
// shrink moves grid-7, the last shortcut of the top row.
async function gridFixture(page) {
  await page.evaluate(async () => {
    for (const [dimension, value] of [["columns", 8], ["rows", 4]]) {
      const input = settingsElement(`${dimension}Input`);
      input.value = String(value);
      await updateGridDimension(dimension, input);
    }
    const tiles = [];
    for (let x = 0; x < 8; x += 1) tiles.push([x, 0]);
    for (let x = 0; x < 4; x += 1) tiles.push([x, 1]);
    await persistWidgetLayout({
      tiles: tiles.map(([x, y], index) => ({
        id: `grid-${index}`, title: `Grid ${index}`, url: `https://grid-${index}.example/`,
        iconMode: "monogram", image: "", x, y
      })),
      searchWidget: { ...state.searchWidget, enabled: false },
      notesWidget: { ...state.notesWidget, enabled: false }
    });
    suppressPositionTransitionsUntilPaint();
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
    dismissShortcutUndoNotification({ immediate: true });
  });
  await settle(page);
}

// A pointer scrub fires input on each step and change only on release.
const scrubColumns = (page, value) => page.locator("#columnsInput").evaluate((slider, value) => {
  slider.value = String(value);
  slider.dispatchEvent(new Event("input", { bubbles: true }));
}, value);

const tileBoxes = (page) => page.locator(".tile").evaluateAll((tiles) => Object.fromEntries(
  tiles.map((tile) => {
    const box = tile.getBoundingClientRect();
    return [tile.dataset.id, [Math.round(box.left), Math.round(box.top)]];
  })
));

test("scrubbing the grid slider shows the resized board, and releasing lands every shortcut where it showed", async ({ liaPage }) => {
  await gridFixture(liaPage);
  await scrubColumns(liaPage, 7);

  const preview = liaPage.locator("#gridPreview");
  await expect(preview).toHaveClass(/is-visible/);
  await expect(preview).toHaveClass(/is-sizing/);
  // Only the shortcut that changes cells shows the dot.
  expect(await previewedIds(liaPage)).toEqual(["grid-7"]);
  // The 7-column board re-centers half a cell to the right, so every shortcut
  // previews there, and grid-7 previews in its new cell.
  const offsets = await tileOffsets(liaPage);
  for (let x = 0; x < 7; x += 1) expect(offsets[`grid-${x}`]).toEqual([x + 0.5, 0]);
  const destination = await liaPage.evaluate(() => {
    const { x, y } = state.gridDimensionPreview.candidate.tiles.find((tile) => tile.id === "grid-7");
    return [x + 0.5, y];
  });
  expect(offsets["grid-7"]).toEqual(destination);
  expect(await liaPage.evaluate(() => state.settings.columns)).toBe(8);

  await settle(liaPage);
  const previewed = await tileBoxes(liaPage);
  // The commit places each shortcut without easing, so it is already where
  // the preview showed it.
  const committed = await liaPage.locator("#columnsInput").evaluate(async (slider) => {
    await updateGridDimension("columns", slider);
    return Object.fromEntries([...document.querySelectorAll(".tile")].map((tile) => {
      const box = tile.getBoundingClientRect();
      return [tile.dataset.id, [Math.round(box.left), Math.round(box.top)]];
    }));
  });
  expect(committed).toEqual(previewed);
  await expect(preview).not.toHaveClass(/is-visible/);
  expect(await previewedIds(liaPage)).toEqual([]);
  await expect(liaPage.locator(".tile.is-moved")).toHaveCount(1);
});

test("a grid slider preview that ends without a change puts the board back", async ({ liaPage }) => {
  await gridFixture(liaPage);
  const before = await tileOffsets(liaPage);
  await scrubColumns(liaPage, 7);
  expect(await previewedIds(liaPage)).toEqual(["grid-7"]);

  await liaPage.locator("#columnsInput").evaluate((slider) => slider.dispatchEvent(new Event("blur")));
  expect(await previewedIds(liaPage)).toEqual([]);
  expect(await tileOffsets(liaPage)).toEqual(before);
  expect(await liaPage.evaluate(() => state.settings.columns)).toBe(8);
  // The slider and its label go back to the committed size too.
  await expect(liaPage.locator("#columnsInput")).toHaveValue("8");
  await expect(liaPage.locator("#columnsValue")).toHaveText("8");
});

test("a grid slider preview moves Search and Notes with the board, through a re-render", async ({ liaPage }) => {
  await gridFixture(liaPage);
  await liaPage.evaluate(async () => {
    await persistWidgetLayout({
      tiles: state.tiles.filter((tile) => tile.y === 0),
      searchWidget: { ...state.searchWidget, enabled: true, x: 0, y: 1, width: 4 },
      notesWidget: { ...state.notesWidget, enabled: true, x: 4, y: 1, width: 2, height: 2 }
    });
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
  });
  await scrubColumns(liaPage, 7);
  const { cell, gap } = await liaPage.evaluate(() => gridMetrics());
  const stride = cell + gap;
  const notesX = await liaPage.evaluate(() => state.gridDimensionPreview.candidate.notesWidget.x);
  const search = liaPage.locator("#searchWidget");
  const notes = liaPage.locator("#notesWidget");
  await expect(search).toHaveCSS("--search-x", `${stride / 2}px`);
  await expect(notes).toHaveCSS("--notes-x", `${stride / 2 + notesX * stride}px`);

  // A render while the slider is held, such as from another tab, keeps the
  // widgets with the previewed board.
  await liaPage.evaluate(() => { renderSearchWidget(); renderNotesWidget(); });
  await expect(search).toHaveCSS("--search-x", `${stride / 2}px`);
  await expect(notes).toHaveCSS("--notes-x", `${stride / 2 + notesX * stride}px`);

  await liaPage.locator("#columnsInput").evaluate((slider) => slider.dispatchEvent(new Event("blur")));
  await expect(search).toHaveCSS("--search-x", "0px");
  await expect(notes).toHaveCSS("--notes-x", `${4 * stride}px`);
});

// Past a certain size the grid is wider than the window, stops centering and
// scrolls. The preview must still land where the commit does.
async function previewAndCommitBoxes(page, columns) {
  await scrubColumns(page, columns);
  await settle(page);
  const previewed = await tileBoxes(page);
  const committed = await page.locator("#columnsInput").evaluate(async (slider) => {
    await updateGridDimension("columns", slider);
    return Object.fromEntries([...document.querySelectorAll(".tile")].map((tile) => {
      const box = tile.getBoundingClientRect();
      return [tile.dataset.id, [Math.round(box.left), Math.round(box.top)]];
    }));
  });
  return { previewed, committed };
}

test("a grid slider preview that grows the board past the window lands where the commit does", async ({ liaPage }) => {
  await liaPage.setViewportSize({ width: 1280, height: 720 });
  await gridFixture(liaPage);
  const { previewed, committed } = await previewAndCommitBoxes(liaPage, 25);
  expect(await liaPage.evaluate(() => boardWrap.scrollWidth > boardWrap.clientWidth)).toBe(true);
  expect(committed).toEqual(previewed);
});

test("a grid slider preview that shrinks a scrolled board back into the window lands where the commit does", async ({ liaPage }) => {
  await liaPage.setViewportSize({ width: 1280, height: 720 });
  await gridFixture(liaPage);
  await liaPage.evaluate(async () => {
    const input = settingsElement("columnsInput");
    input.value = "25";
    await updateGridDimension("columns", input);
    boardWrap.scrollLeft = boardWrap.scrollWidth;
  });
  await settle(liaPage);
  expect(await liaPage.evaluate(() => boardWrap.scrollLeft)).toBeGreaterThan(0);
  const { previewed, committed } = await previewAndCommitBoxes(liaPage, 8);
  expect(committed).toEqual(previewed);
});

// The grid preview: an icon-shaped slot in each cell that nothing will cover,
// and a red tray behind a dimmed board when a size is too small.

const slotCells = (page) => page.locator(".grid-preview-slot").evaluateAll((slots) => slots
  .map((slot) => `${slot.style.getPropertyValue("--slot-x")}:${slot.style.getPropertyValue("--slot-y")}`)
  .sort());

const boxOf = (locator) => locator.evaluate((element) => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return [left, top, width, height].map((value) => Math.round(value * 2) / 2);
});

test("a grid slider preview spans the new size with a slot in each free cell, where an icon would sit", async ({ liaPage }) => {
  await gridFixture(liaPage);
  await scrubColumns(liaPage, 7);
  await settle(liaPage);

  const preview = liaPage.locator("#gridPreview");
  await expect(preview).toHaveClass(/is-visible/);
  await expect(preview).not.toHaveClass(/is-invalid/);
  await expect(liaPage.locator("#gridPreviewColumns")).toHaveText("7");
  await expect(liaPage.locator("#gridPreviewRows")).toHaveText("4");
  await expect(liaPage.locator("#gridPreviewWarning")).toBeHidden();
  // 28 cells, 12 shortcuts.
  expect((await slotCells(liaPage)).length).toBe(16);
  expect(await slotCells(liaPage)).not.toContain("0:0");

  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  const area = await boxOf(liaPage.locator("#gridPreviewSlots"));
  expect(area.slice(2)).toEqual([7 * stride, 4 * stride]);
  // A valid size shows no tray and keeps the board at full strength.
  expect(await liaPage.locator("#gridPreviewTray").evaluate((tray) => getComputedStyle(tray).opacity)).toBe("0");

  // grid-0 previews in cell 0:0, so the slot in cell 4:1 sits four columns
  // right of its icon and one row down, at the icon's size.
  const icon = await boxOf(liaPage.locator('.tile[data-id="grid-0"] .icon-art'));
  const slot = liaPage.locator('.grid-preview-slot[style*="--slot-x: 4;"][style*="--slot-y: 1;"]');
  expect(await boxOf(slot)).toEqual([icon[0] + 4 * stride, icon[1] + stride, icon[2], icon[3]]);

  // Hidden labels center the icon in its cell, and the slot follows.
  await liaPage.evaluate(() => document.body.classList.add("hide-labels"));
  const centered = await boxOf(liaPage.locator('.tile[data-id="grid-0"] .icon-art'));
  expect(centered[1]).not.toBe(icon[1]);
  expect((await boxOf(slot))[1]).toBe(centered[1] + stride);
});

test("a grid size too small for every shortcut shows a red tray behind a dimmed board, with no slots", async ({ liaPage }) => {
  await gridFixture(liaPage);
  const tileOpacity = () => liaPage.locator('.tile[data-id="grid-0"]')
    .evaluate((tile) => getComputedStyle(tile).opacity);
  const before = await boxOf(liaPage.locator('.tile[data-id="grid-0"]'));
  await scrubColumns(liaPage, 2);
  await settle(liaPage);

  const preview = liaPage.locator("#gridPreview");
  await expect(preview).toHaveClass(/is-invalid/);
  await expect(liaPage.locator("#gridPreviewColumns")).toHaveText("2");
  await expect(liaPage.locator("#gridPreviewWarning")).toBeVisible();
  await expect(liaPage.locator(".grid-preview-slot")).toHaveCount(0);
  // The tray shows the requested size, in red, with no hard line.
  const tray = liaPage.locator("#gridPreviewTray");
  await expect.poll(() => tray.evaluate((element) => getComputedStyle(element).opacity)).toBe("1");
  expect(await tray.evaluate((element) => getComputedStyle(element).backgroundColor))
    .toBe("rgba(255, 107, 107, 0.1)");
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  expect((await boxOf(tray))[2]).toBe(2 * stride);
  // The board holds still and dims.
  await expect.poll(tileOpacity).toBe("0.4");
  expect(await boxOf(liaPage.locator('.tile[data-id="grid-0"]'))).toEqual(before);

  // A valid size clears the red state, lifts the dim and brings the slots back.
  await scrubColumns(liaPage, 8);
  await expect(preview).not.toHaveClass(/is-invalid/);
  await expect(liaPage.locator(".grid-preview-slot")).toHaveCount(20);
  await expect.poll(tileOpacity).toBe("1");
});

test("a drag shows slots in the cells nothing will cover, then fades the preview on release", async ({ liaPage }) => {
  await dropFixture(liaPage);
  await dragSearchToTopRow(liaPage);
  await expect.poll(() => previewedIds(liaPage)).toEqual(TOP);

  const preview = liaPage.locator("#gridPreview");
  await expect(preview).toHaveClass(/is-visible/);
  await expect(preview).not.toHaveClass(/is-sizing/);
  // The target covers the top-left four cells and the displaced shortcuts the
  // four Search leaves, so 24 of the 32 cells are free.
  const free = await slotCells(liaPage);
  expect(free.length).toBe(24);
  for (const covered of ["0:0", "3:0", "0:3", "3:3"]) expect(free).not.toContain(covered);
  // The size label shows only for the slider.
  expect(await liaPage.locator("#gridPreviewSize").evaluate((size) => getComputedStyle(size).opacity)).toBe("0");
  // The slots span the grid, half a gap outside it.
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  const gap = await liaPage.evaluate(() => gridMetrics().gap);
  const [gridLeft] = await boxOf(liaPage.locator("#grid"));
  const area = await boxOf(liaPage.locator("#gridPreviewSlots"));
  expect(area[0]).toBe(gridLeft - gap / 2);
  expect(area[2]).toBe(8 * stride);

  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
  await expect(preview).not.toHaveClass(/is-visible/);
});

test("a drag outside the grid marks the preview invalid", async ({ liaPage }) => {
  await dropFixture(liaPage);
  const start = await pressSearchHandle(liaPage);
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  await liaPage.mouse.move(start.x, start.y + stride * 3, { steps: 8 });
  await dropPreviewing(liaPage);
  await expect(liaPage.locator("#gridPreview")).toHaveClass(/is-invalid/);
  await liaPage.mouse.move(start.x, start.y - stride, { steps: 4 });
  await expect(liaPage.locator("#gridPreview")).not.toHaveClass(/is-invalid/);
  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
});

test("a cancelled slider preview wider than the window leaves no scroll range behind", async ({ liaPage }) => {
  await gridFixture(liaPage);
  const scrollWidth = () => liaPage.evaluate(() => boardWrap.scrollWidth - boardWrap.clientWidth);
  const before = await scrollWidth();
  await scrubColumns(liaPage, 25);
  await expect(liaPage.locator("#gridPreview")).toHaveClass(/is-visible/);
  await expect.poll(scrollWidth).toBeGreaterThan(before);

  await liaPage.locator("#columnsInput").evaluate((slider) => slider.dispatchEvent(new Event("blur")));
  await expect(liaPage.locator("#gridPreview")).not.toHaveClass(/is-visible/);
  // Once it has faded, the hidden preview sits on the committed grid again.
  await expect.poll(scrollWidth).toBe(before);
  const { gap, columns, stride } = await liaPage.evaluate(() => ({
    gap: gridMetrics().gap, columns: state.settings.columns, stride: gridMetrics().cell + gridMetrics().gap
  }));
  for (const layer of ["#gridPreviewSlots", "#gridPreviewTray"]) {
    const area = await liaPage.locator(layer).evaluate((element) => {
      const style = getComputedStyle(element);
      return [Number.parseFloat(style.left), Number.parseFloat(style.width)];
    });
    expect(area).toEqual([-gap / 2, columns * stride]);
  }
});

test("dragging outside the grid dims the held widget and shows no tray", async ({ liaPage }) => {
  await dropFixture(liaPage);
  const start = await pressSearchHandle(liaPage);
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  const search = liaPage.locator("#searchWidget");
  await liaPage.mouse.move(start.x, start.y + stride * 3, { steps: 8 });
  await dropPreviewing(liaPage);
  await expect(liaPage.locator("#gridPreview")).toHaveClass(/is-invalid/);
  await expect.poll(() => search.evaluate((element) => getComputedStyle(element).opacity)).toBe("0.5");
  expect(await liaPage.locator("#gridPreviewTray").evaluate((tray) => getComputedStyle(tray).opacity)).toBe("0");
  // Shortcuts stay at full strength; only the held item dims.
  expect(await liaPage.locator(".tile").first().evaluate((tile) => getComputedStyle(tile).opacity)).toBe("1");
  await liaPage.mouse.move(start.x, start.y - stride, { steps: 4 });
  await expect.poll(() => search.evaluate((element) => getComputedStyle(element).opacity)).toBe("0.9");
  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
});

test("losing window focus while a grid slider is held ends its preview", async ({ liaPage }) => {
  await gridFixture(liaPage);
  await scrubColumns(liaPage, 10);
  const preview = liaPage.locator("#gridPreview");
  await expect(preview).toHaveClass(/is-visible/);

  await liaPage.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect(preview).not.toHaveClass(/is-visible/);
  expect(await liaPage.evaluate(() => state.gridDimensionPreview)).toBeNull();
  await expect(liaPage.locator("#columnsInput")).toHaveValue("8");
});

test("a profile switch during a drag takes the preview with it at once", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    const source = state.activeProfileId;
    await handleAddProfile();
    window.destinationProfile = state.activeProfileId;
    await switchProfile(source);
  });
  await dropFixture(liaPage);
  await dragSearchToTopRow(liaPage);
  expect((await slotCells(liaPage)).length).toBeGreaterThan(0);

  const after = await liaPage.evaluate(async () => {
    await switchProfile(window.destinationProfile);
    return {
      slots: document.querySelectorAll(".grid-preview-slot").length,
      visible: gridPreview.classList.contains("is-visible"),
      opacity: getComputedStyle(document.querySelector("#gridPreviewSlots")).opacity
    };
  });
  expect(after).toEqual({ slots: 0, visible: false, opacity: "0" });
  await liaPage.mouse.up();
});

test("the size label stays clear of the open Settings menu", async ({ liaPage }) => {
  await liaPage.setViewportSize({ width: 1440, height: 1000 });
  await gridFixture(liaPage);
  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.locator("#settingsMenu")).toBeVisible();
  await scrubColumns(liaPage, 18);
  await settle(liaPage);

  const size = await boxOf(liaPage.locator("#gridPreviewSize"));
  const menu = await boxOf(liaPage.locator("#settingsMenu"));
  const overlaps = size[0] < menu[0] + menu[2] && size[0] + size[2] > menu[0]
    && size[1] < menu[1] + menu[3] && size[1] + size[3] > menu[1];
  expect(overlaps).toBe(false);
  expect(size[0]).toBeGreaterThanOrEqual(0);
});

test("the first step of a grid slider scrub eases the preview along with the shortcuts", async ({ liaPage }) => {
  await gridFixture(liaPage);
  await settle(liaPage);
  const sample = await liaPage.evaluate(async () => {
    const frame = document.querySelector("#gridPreviewSlots");
    const icon = document.querySelector('.tile[data-id="grid-0"]');
    const offset = () => frame.getBoundingClientRect().left - icon.getBoundingClientRect().left;
    const settled = offset();
    const slider = settingsElement("columnsInput");
    const start = frame.getBoundingClientRect().width;
    slider.value = "10";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    // Sample the first frame where the ease has begun, instead of after a
    // fixed delay that a busy machine may not have rendered yet.
    const began = performance.now();
    while (frame.getBoundingClientRect().width === start && performance.now() - began < 1000) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return { settled, midway: offset(), width: frame.getBoundingClientRect().width };
  });
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  // Halfway through, the preview is between its sizes and keeps its place
  // beside the shortcuts.
  expect(sample.width).toBeGreaterThan(8 * stride);
  expect(sample.width).toBeLessThan(10 * stride);
  expect(Math.abs(sample.midway - sample.settled)).toBeLessThan(2);
});

test("with reduced motion a cancelled slider preview clears its slots at once", async ({ liaPage }) => {
  await liaPage.emulateMedia({ reducedMotion: "reduce" });
  await gridFixture(liaPage);
  await scrubColumns(liaPage, 10);
  await expect(liaPage.locator(".grid-preview-slot")).not.toHaveCount(0);
  const slots = await liaPage.locator("#columnsInput").evaluate((slider) => {
    slider.dispatchEvent(new Event("blur"));
    return document.querySelectorAll(".grid-preview-slot").length;
  });
  expect(slots).toBe(0);
});

test("a window resize during a drag moves its drop target to the new cell size", async ({ liaPage }) => {
  await dropFixture(liaPage);
  await dragSearchToTopRow(liaPage);
  await liaPage.setViewportSize({ width: 700, height: 720 });
  const { x, expected } = await liaPage.evaluate(() => {
    const [target] = state.dropPreviewTargets;
    const { cell, gap } = gridMetrics();
    return {
      x: grid.style.getPropertyValue("--drop-preview-x"),
      expected: `${target.x * (cell + gap)}px`
    };
  });
  expect(x).toBe(expected);
  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
});

// A resize mid-drag rebuilds the board at the new cell size. The held item
// stays the same distance from its origin cell, and the target is worked out
// again at the new size, so releasing lands exactly on the target shown.
test("a window resize during a drag keeps the held item over its drop target, and the release lands there", async ({ liaPage }) => {
  await liaPage.setViewportSize({ width: 1000, height: 800 });
  await dropFixture(liaPage);
  await liaPage.evaluate(async () => {
    await persistWidgetLayout({ notesWidget: { ...state.notesWidget, enabled: true, x: 5, y: 0, width: 2, height: 2 } });
    renderNotesWidget();
  });
  await settle(liaPage);
  const cases = [
    { handle: "#searchConfigButton", held: "#searchWidget", cells: { x: 1, y: -1 }, landed: () => [state.searchWidget.x, state.searchWidget.y] },
    { handle: "#notesConfigButton", held: "#notesWidget", cells: { x: 0, y: 1 }, landed: () => [state.notesWidget.x, state.notesWidget.y] },
    { handle: '.tile[data-id="top-3"] .icon-art', held: '.tile[data-id="top-3"]', cells: { x: 0, y: 1 }, landed: () => [findTile("top-3").x, findTile("top-3").y] }
  ];
  for (const { handle, held, cells, landed } of cases) {
    await liaPage.setViewportSize({ width: 1000, height: 800 });
    await settle(liaPage);
    const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
    const box = await liaPage.locator(handle).boundingBox();
    const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await liaPage.mouse.move(start.x, start.y);
    await liaPage.mouse.down();
    await liaPage.mouse.move(start.x + cells.x * stride, start.y + cells.y * stride, { steps: 8 });
    await dropPreviewing(liaPage);

    // Below 760px the grid switches to its compact cell size.
    await liaPage.setViewportSize({ width: 700, height: 800 });
    await expect.poll(() => liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap)).not.toBe(stride);
    // The narrower window can leave the pointer in the board's edge zone, and
    // the scroll that starts there moves the target until it runs out of board.
    await expect.poll(() => liaPage.evaluate(() => Boolean(dragAutoScroll?.frame))).toBe(false);
    const shown = await liaPage.evaluate((held) => {
      const { cell, gap } = gridMetrics();
      const origin = grid.getBoundingClientRect();
      const item = document.querySelector(held).getBoundingClientRect();
      const [target] = state.dropPreviewTargets;
      const stride = cell + gap;
      // Centers, because a held item is lifted by a small scale around its
      // center, which moves its corners but not its middle.
      const centerOf = (start, size) => (start * stride) + ((size * stride) - gap) / 2;
      return {
        target: [target.x, target.y],
        offset: [
          ((item.left + item.right) / 2 - origin.left - centerOf(target.x, target.width ?? 1)) / stride,
          ((item.top + item.bottom) / 2 - origin.top - centerOf(target.y, target.height ?? 1)) / stride
        ]
      };
    }, held);
    for (const offset of shown.offset) expect(Math.abs(offset), `${held} stays over its target`).toBeLessThanOrEqual(0.501);

    await liaPage.mouse.up();
    await expect.poll(() => liaPage.evaluate(landed), `${held} lands on the target shown`).toEqual(shown.target);
    await settle(liaPage);
  }
});

// Records each transition the drop target (the grid's ::after) starts from
// now on. A CSS transition always fires transitionrun, however short it is.
const recordTargetTransitions = (page) => page.evaluate(() => {
  window.targetTransitions = [];
  grid.addEventListener("transitionrun", (event) => {
    if (event.target === grid && event.pseudoElement === "::after") {
      window.targetTransitions.push(event.propertyName);
    }
  });
});

const targetState = (page) => page.evaluate(() => ({
  transitions: window.targetTransitions,
  opacity: getComputedStyle(grid, "::after").opacity
}));

// The held item drops below the target's layer on release, so a target that
// faded out then would show over the shortcut or widget that just landed.
test("ending a drag takes the drop target away at once instead of fading it over the released item", async ({ liaPage }) => {
  await dropFixture(liaPage);
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);

  // A shortcut released on an empty cell.
  const tile = await liaPage.locator('.tile[data-id="top-0"] .icon-art').boundingBox();
  await liaPage.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2);
  await liaPage.mouse.down();
  await liaPage.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2 + stride, { steps: 8 });
  await expect(liaPage.locator("#grid")).toHaveClass(/has-slot-target/);
  // Moving off the grid still fades the target, so the recorder works.
  await recordTargetTransitions(liaPage);
  await liaPage.mouse.move(tile.x + tile.width / 2, tile.y - stride * 3, { steps: 4 });
  await expect.poll(async () => (await targetState(liaPage)).transitions).toContain("opacity");
  await liaPage.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2 + stride, { steps: 4 });
  await expect(liaPage.locator("#grid")).toHaveClass(/has-drop-target/);
  await recordTargetTransitions(liaPage);
  await liaPage.mouse.up();
  expect(await targetState(liaPage)).toEqual({ transitions: [], opacity: "0" });
  await expect.poll(() => liaPage.evaluate(() => findTile("top-0").y)).toBe(1);

  // Search released over its target, and a drag that Escape cancels.
  for (const end of ["release", "escape"]) {
    await dropFixture(liaPage);
    await dragSearchToTopRow(liaPage);
    await expect(liaPage.locator("#grid")).toHaveClass(/has-drop-target/);
    await recordTargetTransitions(liaPage);
    if (end === "escape") await liaPage.keyboard.press("Escape");
    await liaPage.mouse.up();
    expect(await targetState(liaPage)).toEqual({ transitions: [], opacity: "0" });
    await settle(liaPage);
  }
});
