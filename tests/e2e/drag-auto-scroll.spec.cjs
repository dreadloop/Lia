const { test, expect } = require("./fixtures.cjs");
const { readActiveProfile } = require("./page-helpers.cjs");

// A board larger than the window scrolls when a drag reaches its visible edge,
// and the dragged item, its drop target and the move previews follow the board
// while the pointer holds still.

const VIEWPORT = { width: 1280, height: 720 };

// A 25×25 grid, far larger than the window, panned to its top-left corner.
// Shortcuts sit in the top-left area; Search and Notes are off unless a test
// turns them on.
async function largeBoard(page, { search = null, notes = null, columns = 25, extraTiles = [] } = {}) {
  await page.setViewportSize(VIEWPORT);
  await page.evaluate(async ({ search, notes, columns, extraTiles }) => {
    for (const name of ["columns", "rows"]) {
      const input = settingsElement(`${name}Input`);
      input.value = name === "columns" ? String(columns) : "25";
      await updateGridDimension(name, input);
    }
    await persistWidgetLayout({
      tiles: [[1, 1], [2, 1], [3, 1], [1, 2], [2, 2], ...extraTiles].map(([x, y]) => ({
        id: `t-${x}-${y}`, title: `Site ${x}-${y}`, url: `https://site-${x}-${y}.example/`,
        iconMode: "monogram", image: "", x, y
      })),
      searchWidget: { ...state.searchWidget, enabled: Boolean(search), ...(search || {}) },
      notesWidget: { ...state.notesWidget, enabled: Boolean(notes), ...(notes || {}) }
    });
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
    dismissShortcutUndoNotification({ immediate: true });
    boardWrap.scrollLeft = 0;
    boardWrap.scrollTop = 0;
  }, { search, notes, columns, extraTiles });
  // Search and Notes slide from their old cells to the new ones. A test that
  // measures a handle mid-slide presses beside it and starts no drag, so wait
  // for every finite animation to end.
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
    .map((animation) => animation.finished.catch(() => {}))));
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

const scroll = (page) => page.evaluate(() => ({ left: boardWrap.scrollLeft, top: boardWrap.scrollTop }));
const center = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

// The board's visible area, in client pixels.
const boardEdges = (page) => page.evaluate(() => {
  const box = boardWrap.getBoundingClientRect();
  return {
    left: box.left + boardWrap.clientLeft,
    top: box.top + boardWrap.clientTop,
    right: box.left + boardWrap.clientLeft + boardWrap.clientWidth,
    bottom: box.top + boardWrap.clientTop + boardWrap.clientHeight
  };
});

// The cell a shortcut held by its center at a client point drops into: the
// cell nearest its top-left corner, as the app rounds it.
const cellAt = (page, point) => page.evaluate(({ x, y }) => {
  const box = grid.getBoundingClientRect();
  const { cell, gap } = gridMetrics();
  return {
    x: Math.round((x - box.left - cell / 2) / (cell + gap)),
    y: Math.round((y - box.top - cell / 2) / (cell + gap))
  };
}, point);

async function pickUp(page, locator) {
  const start = center(await locator.boundingBox());
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 12, start.y + 12, { steps: 3 });
  return start;
}

test("a shortcut held at the bottom edge scrolls the board and stays under the pointer", async ({ liaPage }) => {
  await largeBoard(liaPage);
  const tile = liaPage.locator('.tile[data-id="t-2-2"]');
  await pickUp(liaPage, tile);
  const edges = await boardEdges(liaPage);
  const hold = { x: 300, y: edges.bottom - 12 };
  await liaPage.mouse.move(hold.x, hold.y, { steps: 6 });

  await expect.poll(async () => (await scroll(liaPage)).top).toBeGreaterThan(300);
  // The pointer has not moved since, yet the shortcut is still under it and
  // the glowing target sits in the cell under it.
  const tileCenter = center(await tile.boundingBox());
  // It was picked up at its center, so its center follows the pointer.
  expect(Math.abs(tileCenter.x - hold.x)).toBeLessThan(8);
  expect(Math.abs(tileCenter.y - hold.y)).toBeLessThan(8);
  const targetY = await liaPage.evaluate(() => Number.parseFloat(grid.style.getPropertyValue("--drop-preview-y")));
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  expect(targetY / stride).toBeGreaterThan(4);

  // Moving back out of the zone stops the scroll.
  await liaPage.mouse.move(hold.x, edges.bottom - 200, { steps: 4 });
  const stopped = (await scroll(liaPage)).top;
  await liaPage.waitForTimeout(300);
  expect((await scroll(liaPage)).top).toBe(stopped);

  const dropPoint = { x: hold.x, y: edges.bottom - 200 };
  const expectedCell = await cellAt(liaPage, dropPoint);
  await liaPage.mouse.up();
  await expect.poll(async () => {
    const profile = await readActiveProfile(liaPage);
    const moved = profile.tiles.find(({ id }) => id === "t-2-2");
    return { x: moved.x, y: moved.y };
  }).toEqual(expectedCell);
  expect(expectedCell.y).toBeGreaterThan(4);
});

test("a shortcut held at the right edge scrolls the board sideways", async ({ liaPage }) => {
  await largeBoard(liaPage);
  await pickUp(liaPage, liaPage.locator('.tile[data-id="t-1-1"]'));
  const edges = await boardEdges(liaPage);
  await liaPage.mouse.move(edges.right - 4, 300, { steps: 6 });
  await expect.poll(async () => (await scroll(liaPage)).left).toBeGreaterThan(200);
  expect((await scroll(liaPage)).top).toBe(0);
  await liaPage.mouse.up();
});

test("a drag starting near an edge does not scroll until it heads for that edge", async ({ liaPage }) => {
  await largeBoard(liaPage);
  const tile = liaPage.locator('.tile[data-id="t-1-2"]');
  // Pan so the shortcut's center sits 20px below the board's top edge.
  const edges = await boardEdges(liaPage);
  const box = await tile.boundingBox();
  await liaPage.evaluate((by) => { boardWrap.scrollTop = by; }, Math.round(box.y + box.height / 2 - (edges.top + 20)));
  const panned = (await scroll(liaPage)).top;
  expect(panned).toBeGreaterThan(0);
  const pressed = center(await tile.boundingBox());
  await liaPage.mouse.move(pressed.x, pressed.y);
  await liaPage.mouse.down();
  expect(pressed.y - edges.top).toBeLessThan(40);

  // Sideways, along the edge: nothing scrolls.
  await liaPage.mouse.move(pressed.x + 200, pressed.y, { steps: 6 });
  await liaPage.waitForTimeout(300);
  expect((await scroll(liaPage)).top).toBe(panned);

  // Nearer the edge than where it started: the board scrolls up.
  await liaPage.mouse.move(pressed.x + 200, edges.top + 2, { steps: 4 });
  await expect.poll(async () => (await scroll(liaPage)).top).toBeLessThan(panned);
  await liaPage.mouse.up();
});

test("auto-scroll stops at the grid's edge even though the dragged shortcut hangs past it", async ({ liaPage }) => {
  await largeBoard(liaPage);
  await pickUp(liaPage, liaPage.locator('.tile[data-id="t-3-1"]'));
  const edges = await boardEdges(liaPage);
  await liaPage.mouse.move(edges.right + 40, edges.bottom + 40, { steps: 6 });
  // Wait until the board settles: it holds still for 30 drawn frames. A busy
  // machine can go long enough without a frame to look settled by the clock.
  const held = await liaPage.evaluate(() => new Promise((resolve) => {
    let last = null;
    let still = 0;
    const check = () => {
      const now = { left: boardWrap.scrollLeft, top: boardWrap.scrollTop };
      still = last && now.top > 0 && now.left === last.left && now.top === last.top ? still + 1 : 0;
      last = now;
      if (still >= 30) resolve(now);
      else requestAnimationFrame(check);
    };
    check();
  }));
  // Past the edge the drop is outside the grid, so release puts it back.
  await liaPage.mouse.up();
  const profile = await readActiveProfile(liaPage);
  expect(profile.tiles.find(({ id }) => id === "t-3-1")).toMatchObject({ x: 3, y: 1 });
  // With nothing hanging past the grid, the browser's own furthest scroll is
  // where the drag stopped, so the last row and column were reachable.
  const furthest = await liaPage.evaluate(() => {
    boardWrap.scrollLeft = 1e9;
    boardWrap.scrollTop = 1e9;
    return { left: boardWrap.scrollLeft, top: boardWrap.scrollTop };
  });
  expect(held).toEqual(furthest);
});

test("Escape during auto-scroll stops the scroll and puts the shortcut back", async ({ liaPage }) => {
  await largeBoard(liaPage);
  const tile = liaPage.locator('.tile[data-id="t-2-1"]');
  await pickUp(liaPage, tile);
  const edges = await boardEdges(liaPage);
  await liaPage.mouse.move(400, edges.bottom - 4, { steps: 6 });
  await expect.poll(async () => (await scroll(liaPage)).top).toBeGreaterThan(100);
  await liaPage.keyboard.press("Escape");
  const stopped = (await scroll(liaPage)).top;
  await liaPage.waitForTimeout(300);
  expect((await scroll(liaPage)).top).toBe(stopped);
  expect(await liaPage.evaluate(() => dragAutoScroll)).toBeNull();
  await liaPage.mouse.up();
  const profile = await readActiveProfile(liaPage);
  expect(profile.tiles.find(({ id }) => id === "t-2-1")).toMatchObject({ x: 2, y: 1 });
});

test("a wheel scroll during a drag moves the target with the board", async ({ liaPage }) => {
  await largeBoard(liaPage);
  const tile = liaPage.locator('.tile[data-id="t-2-2"]');
  await pickUp(liaPage, tile);
  await liaPage.mouse.move(400, 300, { steps: 4 });
  const before = await cellAt(liaPage, { x: 400, y: 300 });
  await liaPage.evaluate(() => { boardWrap.scrollTop += 400; });
  const after = await cellAt(liaPage, { x: 400, y: 300 });
  expect(after.y).toBeGreaterThan(before.y);
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  await expect.poll(() => liaPage.evaluate(() => Number.parseFloat(grid.style.getPropertyValue("--drop-preview-y"))))
    .toBe(after.y * stride);
  await liaPage.mouse.up();
  await expect.poll(async () => {
    const profile = await readActiveProfile(liaPage);
    const moved = profile.tiles.find(({ id }) => id === "t-2-2");
    return { x: moved.x, y: moved.y };
  }).toEqual(after);
});

test("Search and Notes drags scroll the board and drop where the pointer is", async ({ liaPage }) => {
  await largeBoard(liaPage, {
    search: { x: 6, y: 1, width: 5 },
    notes: { x: 1, y: 4, width: 3, height: 3 }
  });
  for (const [selector, record] of [["#searchConfigButton", "searchWidget"], ["#notesConfigButton", "notesWidget"]]) {
    await liaPage.evaluate(() => { boardWrap.scrollTop = 0; });
    const handle = liaPage.locator(selector);
    const start = center(await handle.boundingBox());
    const edges = await boardEdges(liaPage);
    const before = (await readActiveProfile(liaPage))[record];
    await liaPage.mouse.move(start.x, start.y);
    await liaPage.mouse.down();
    await liaPage.mouse.move(start.x, start.y + 20, { steps: 3 });
    await liaPage.mouse.move(start.x, edges.bottom - 6, { steps: 6 });
    // Wait for at least three rows of scroll. Notes' handle starts about as
    // low as the pointer ends up, so its drop row comes almost entirely from
    // the scroll, and a smaller wait could leave it only two rows down.
    const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
    await expect.poll(async () => (await scroll(liaPage)).top).toBeGreaterThan(3 * stride);
    await liaPage.mouse.move(start.x, edges.bottom - 250, { steps: 4 });
    const scrolled = (await scroll(liaPage)).top;
    // The widget moves by the pointer's travel plus the board's scroll.
    const expectedY = before.y + Math.round((edges.bottom - 250 - start.y + scrolled) / stride);
    await liaPage.mouse.up();
    await expect.poll(async () => (await readActiveProfile(liaPage))[record].y).toBe(expectedY);
    expect(expectedY).toBeGreaterThan(before.y + 2);
  }
});

test("a selected group dragged to the edge scrolls and keeps its previewed targets in step", async ({ liaPage }) => {
  await largeBoard(liaPage);
  await liaPage.evaluate(() => setSelection(["t-1-1", "t-2-1"]));
  const lead = liaPage.locator('.tile[data-id="t-1-1"]');
  const start = await pickUp(liaPage, lead);
  const edges = await boardEdges(liaPage);
  await liaPage.mouse.move(start.x, edges.bottom - 6, { steps: 6 });
  await expect.poll(async () => (await scroll(liaPage)).top).toBeGreaterThan(250);
  await liaPage.mouse.move(start.x, edges.bottom - 250, { steps: 4 });
  const scrolled = (await scroll(liaPage)).top;
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  const offsetY = Math.round((edges.bottom - 250 - start.y + scrolled) / stride);
  const previewTops = await liaPage.locator(".group-drop-preview > span:not([hidden])").evaluateAll(
    (spans) => spans.map((span) => Number.parseFloat(span.style.top))
  );
  expect(previewTops).toEqual([(1 + offsetY) * stride, (1 + offsetY) * stride]);
  await liaPage.mouse.up();
  await expect.poll(async () => (await readActiveProfile(liaPage)).tiles
    .filter(({ id }) => id === "t-1-1" || id === "t-2-1").map(({ y }) => y))
    .toEqual([1 + offsetY, 1 + offsetY]);
});

// Every way a drag ends stops the scroll loop with it.
test("every way a drag ends stops its auto-scroll", async ({ liaPage }) => {
  for (const [ending, end] of [
    ["the tab is hidden", (page) => page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
      delete document.visibilityState;
    })],
    ["the window loses focus", (page) => page.evaluate(() => dispatchEvent(new Event("blur")))],
    ["the pointer is cancelled", (page) => page.evaluate(() => document.dispatchEvent(new PointerEvent("pointercancel", {
      pointerId: state.dragging.pointerId, bubbles: true
    })))],
    ["Settings opens from the keyboard", async (page) => {
      await page.locator("#settingsButton").focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("#settingsMenu")).toBeVisible();
    }]
  ]) {
    await test.step(ending, async () => {
      await largeBoard(liaPage);
      await pickUp(liaPage, liaPage.locator('.tile[data-id="t-2-1"]'));
      const edges = await boardEdges(liaPage);
      await liaPage.mouse.move(400, edges.bottom - 4, { steps: 6 });
      await expect.poll(async () => (await scroll(liaPage)).top).toBeGreaterThan(100);
      await end(liaPage);
      expect(await liaPage.evaluate(() => ({ drag: Boolean(state.dragging), scroller: dragAutoScroll })))
        .toEqual({ drag: false, scroller: null });
      const stopped = (await scroll(liaPage)).top;
      await liaPage.waitForTimeout(300);
      expect((await scroll(liaPage)).top).toBe(stopped);
      await liaPage.mouse.up();
      const profile = await readActiveProfile(liaPage);
      expect(profile.tiles.find(({ id }) => id === "t-2-1")).toMatchObject({ x: 2, y: 1 });
    });
  }
});

test("on a grid that fits the window's width, a vertical auto-scroll leaves the sideways scroll alone", async ({ liaPage }) => {
  await largeBoard(liaPage, { columns: 8 });
  // The grid fits the width, so only a dragged shortcut hanging past it can
  // make room to scroll sideways.
  expect(await liaPage.evaluate(() => boardWrap.scrollWidth <= boardWrap.clientWidth)).toBe(true);
  await pickUp(liaPage, liaPage.locator('.tile[data-id="t-2-1"]'));
  const edges = await boardEdges(liaPage);
  await liaPage.mouse.move(edges.right - 20, 300, { steps: 6 });
  // A trackpad's sideways scroll into that room.
  await liaPage.evaluate(() => { boardWrap.scrollLeft += 30; });
  expect((await scroll(liaPage)).left).toBeGreaterThan(0);
  const sideways = (await scroll(liaPage)).left;
  await liaPage.mouse.move(edges.right - 20, edges.bottom - 4, { steps: 4 });
  await expect.poll(async () => (await scroll(liaPage)).top).toBeGreaterThan(200);
  expect((await scroll(liaPage)).left).toBe(sideways);
  await liaPage.mouse.up();
});

test("a drag that starts right at an edge scrolls once it reaches that edge", async ({ liaPage }) => {
  await largeBoard(liaPage);
  const tile = liaPage.locator('.tile[data-id="t-1-2"]');
  // Pan so the shortcut's center sits 10px below the board's top edge.
  const edges = await boardEdges(liaPage);
  const box = await tile.boundingBox();
  await liaPage.evaluate((by) => { boardWrap.scrollTop = by; }, Math.round(box.y + box.height / 2 - (edges.top + 10)));
  const panned = (await scroll(liaPage)).top;
  const pressed = center(await tile.boundingBox());
  await liaPage.mouse.move(pressed.x, pressed.y);
  await liaPage.mouse.down();
  await liaPage.mouse.move(pressed.x + 200, pressed.y, { steps: 6 });
  await liaPage.waitForTimeout(300);
  expect((await scroll(liaPage)).top).toBe(panned);
  // The edge is less than the usual 16px away, so reaching it is enough.
  await liaPage.mouse.move(pressed.x + 200, edges.top + 1, { steps: 4 });
  await expect.poll(async () => (await scroll(liaPage)).top).toBeLessThan(panned);
  await liaPage.mouse.up();
});

test("a scroll while a shortcut is only pressed does not make it jump when the drag starts", async ({ liaPage }) => {
  await largeBoard(liaPage);
  const tile = liaPage.locator('.tile[data-id="t-2-2"]');
  const start = center(await tile.boundingBox());
  await liaPage.mouse.move(start.x, start.y);
  await liaPage.mouse.down();
  await liaPage.evaluate(() => { boardWrap.scrollTop += 300; });
  await liaPage.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const pressed = center(await tile.boundingBox());
  await liaPage.mouse.move(start.x + 12, start.y + 12, { steps: 3 });
  const dragged = center(await tile.boundingBox());
  // It moves with the pointer from where the scroll left it.
  expect(Math.abs(dragged.x - pressed.x - 12)).toBeLessThan(4);
  expect(Math.abs(dragged.y - pressed.y - 12)).toBeLessThan(4);
  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
});

// The selection box: hold the chord and drag across empty cells.
const CHORD = process.platform === "darwin" ? "Meta" : "Control";
async function holdChord(page) {
  await page.keyboard.down(CHORD);
  await page.keyboard.down("Alt");
}
async function releaseChord(page) {
  await page.keyboard.up("Alt");
  await page.keyboard.up(CHORD);
}
const previewIds = (page) => page.evaluate(() => [...(state.selectionGesture?.preview || [])].sort());
const selectedIds = (page) => page.evaluate(() => [...state.selection.keys()].sort());

// A point in the empty cell left of and above the first shortcut.
async function emptyCorner(page) {
  const box = await page.locator('.tile[data-id="t-1-1"]').boundingBox();
  return { x: box.x - 30, y: box.y - 30 };
}

test("a selection box held at the bottom edge scrolls the board and selects what comes into view", async ({ liaPage }) => {
  await largeBoard(liaPage, { extraTiles: [[2, 12]] });
  const start = await emptyCorner(liaPage);
  const edges = await boardEdges(liaPage);
  await holdChord(liaPage);
  await liaPage.mouse.move(start.x, start.y);
  await liaPage.mouse.down();
  await liaPage.mouse.move(start.x + 360, edges.bottom - 4, { steps: 8 });
  await expect.poll(() => previewIds(liaPage), { timeout: 12_000 }).toContain("t-2-12");
  expect((await scroll(liaPage)).top).toBeGreaterThan(0);
  await liaPage.mouse.up();
  await releaseChord(liaPage);
  expect(await selectedIds(liaPage)).toEqual(expect.arrayContaining(["t-1-1", "t-2-12"]));
  expect(await liaPage.evaluate(() => dragAutoScroll)).toBeNull();
});

test("a wheel scroll while drawing a selection box grows the box with the board", async ({ liaPage }) => {
  await largeBoard(liaPage, { extraTiles: [[2, 12]] });
  const start = await emptyCorner(liaPage);
  await holdChord(liaPage);
  await liaPage.mouse.move(start.x, start.y);
  await liaPage.mouse.down();
  await liaPage.mouse.move(start.x + 360, 400, { steps: 6 });
  expect(await previewIds(liaPage)).not.toContain("t-2-12");
  await liaPage.evaluate(() => { boardWrap.scrollTop += 1000; });
  // The pointer holds still, yet the box now reaches the shortcut.
  await expect.poll(() => previewIds(liaPage)).toContain("t-2-12");
  await liaPage.mouse.up();
  await releaseChord(liaPage);
  expect(await selectedIds(liaPage)).toContain("t-2-12");
  expect(await liaPage.evaluate(() => dragAutoScroll)).toBeNull();
});

test("Escape while a selection box auto-scrolls stops the scroll", async ({ liaPage }) => {
  await largeBoard(liaPage);
  const start = await emptyCorner(liaPage);
  const edges = await boardEdges(liaPage);
  await holdChord(liaPage);
  await liaPage.mouse.move(start.x, start.y);
  await liaPage.mouse.down();
  await liaPage.mouse.move(start.x + 200, edges.bottom - 4, { steps: 8 });
  await expect.poll(async () => (await scroll(liaPage)).top).toBeGreaterThan(100);
  await liaPage.keyboard.press("Escape");
  expect(await liaPage.evaluate(() => ({ gesture: state.selectionGesture, scroller: dragAutoScroll })))
    .toEqual({ gesture: null, scroller: null });
  const stopped = (await scroll(liaPage)).top;
  await liaPage.waitForTimeout(300);
  expect((await scroll(liaPage)).top).toBe(stopped);
  await liaPage.mouse.up();
  await releaseChord(liaPage);
});

test("a selection box started near an edge does not scroll until it heads for that edge", async ({ liaPage }) => {
  await largeBoard(liaPage);
  const edges = await boardEdges(liaPage);
  // Pan so the empty cell above the first shortcut sits 20px below the top edge.
  const corner = await emptyCorner(liaPage);
  await liaPage.evaluate((by) => { boardWrap.scrollTop = by; }, Math.round(corner.y - (edges.top + 20)));
  const panned = (await scroll(liaPage)).top;
  expect(panned).toBeGreaterThan(0);
  const start = await emptyCorner(liaPage);
  expect(start.y - edges.top).toBeLessThan(40);
  await holdChord(liaPage);
  await liaPage.mouse.move(start.x, start.y);
  await liaPage.mouse.down();

  // Sideways, along the edge: the box grows but nothing scrolls.
  await liaPage.mouse.move(start.x + 250, start.y, { steps: 6 });
  await liaPage.waitForTimeout(300);
  expect((await scroll(liaPage)).top).toBe(panned);

  // Nearer the edge than where it started: the board scrolls up.
  await liaPage.mouse.move(start.x + 250, edges.top + 2, { steps: 4 });
  await expect.poll(async () => (await scroll(liaPage)).top).toBeLessThan(panned);
  await liaPage.mouse.up();
  await releaseChord(liaPage);
});

// Every way a selection box ends stops the scroll loop with it.
test("every way a selection box ends stops its auto-scroll", async ({ liaPage }) => {
  for (const [ending, end] of [
    ["the tab is hidden", (page) => page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
      delete document.visibilityState;
    })],
    ["the window loses focus", (page) => page.evaluate(() => dispatchEvent(new Event("blur")))],
    ["the pointer is cancelled", (page) => page.evaluate(() => document.dispatchEvent(new PointerEvent("pointercancel", {
      pointerId: state.selectionGesture.pointerId, bubbles: true
    })))],
    ["Settings opens from the keyboard", async (page) => {
      // Chromium sends no click for Enter while the chord is held.
      await releaseChord(page);
      await page.locator("#settingsButton").focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("#settingsMenu")).toBeVisible();
    }]
  ]) {
    await test.step(ending, async () => {
      await largeBoard(liaPage);
      const start = await emptyCorner(liaPage);
      const edges = await boardEdges(liaPage);
      await holdChord(liaPage);
      await liaPage.mouse.move(start.x, start.y);
      await liaPage.mouse.down();
      await liaPage.mouse.move(start.x + 200, edges.bottom - 4, { steps: 8 });
      await expect.poll(async () => (await scroll(liaPage)).top).toBeGreaterThan(100);
      await end(liaPage);
      expect(await liaPage.evaluate(() => ({
        gesture: state.selectionGesture, scroller: dragAutoScroll, marquee: selectionMarquee.hidden
      }))).toEqual({ gesture: null, scroller: null, marquee: true });
      const stopped = (await scroll(liaPage)).top;
      await liaPage.waitForTimeout(300);
      expect((await scroll(liaPage)).top).toBe(stopped);
      await liaPage.mouse.up();
      await releaseChord(liaPage);
    });
  }
});

test("a chord press that has not moved yet ends when Settings opens from the keyboard", async ({ liaPage }) => {
  await largeBoard(liaPage);
  const start = await emptyCorner(liaPage);
  await holdChord(liaPage);
  await liaPage.mouse.move(start.x, start.y);
  await liaPage.mouse.down();
  await releaseChord(liaPage);
  await liaPage.locator("#settingsButton").focus();
  await liaPage.keyboard.press("Enter");
  await expect(liaPage.locator("#settingsMenu")).toBeVisible();
  expect(await liaPage.evaluate(() => state.selectionGesture)).toBeNull();
  // Moving the still-held pointer neither draws a box nor closes Settings.
  await liaPage.mouse.move(start.x + 200, start.y + 200, { steps: 6 });
  await expect(liaPage.locator("#settingsMenu")).toBeVisible();
  expect(await liaPage.evaluate(() => selectionMarquee.hidden)).toBe(true);
  await liaPage.mouse.up();
});

test("letting go of a selection box right after a scroll selects what the scroll brought in", async ({ liaPage }) => {
  await largeBoard(liaPage, { extraTiles: [[2, 12]] });
  const start = await emptyCorner(liaPage);
  await holdChord(liaPage);
  await liaPage.mouse.move(start.x, start.y);
  await liaPage.mouse.down();
  await liaPage.mouse.move(start.x + 360, 400, { steps: 6 });
  expect(await previewIds(liaPage)).not.toContain("t-2-12");
  // The release lands before the scroll event that would replay the box.
  await liaPage.evaluate(() => {
    boardWrap.scrollTop += 1000;
    document.dispatchEvent(new PointerEvent("pointerup", {
      pointerId: state.selectionGesture.pointerId, pointerType: "mouse",
      clientX: state.selectionGesture.clientX, clientY: state.selectionGesture.clientY, bubbles: true
    }));
  });
  expect(await selectedIds(liaPage)).toContain("t-2-12");
  await liaPage.mouse.up();
  await releaseChord(liaPage);
});

test("a second pointer starts no drag or pan while a selection box is drawn", async ({ liaPage }) => {
  await largeBoard(liaPage, { extraTiles: [[2, 12]] });
  const start = await emptyCorner(liaPage);
  await holdChord(liaPage);
  await liaPage.mouse.move(start.x, start.y);
  await liaPage.mouse.down();
  await liaPage.mouse.move(start.x + 360, 400, { steps: 6 });
  const tile = center(await liaPage.locator('.tile[data-id="t-2-1"]').boundingBox());
  const before = await scroll(liaPage);
  // A touch on a shortcut, then a pen on empty board space.
  await liaPage.evaluate(({ tile, empty }) => {
    const press = (target, pointerId, pointerType, isPrimary, x, y) => {
      const init = { pointerId, pointerType, isPrimary, button: 0, buttons: 1, clientX: x, clientY: y, bubbles: true, cancelable: true };
      target.dispatchEvent(new PointerEvent("pointerdown", init));
      document.dispatchEvent(new PointerEvent("pointermove", { ...init, clientX: x + 60, clientY: y + 200 }));
    };
    press(document.elementFromPoint(tile.x, tile.y), 91, "touch", false, tile.x, tile.y);
    press(document.elementFromPoint(empty.x, empty.y), 92, "pen", true, empty.x, empty.y);
  }, { tile, empty: { x: 900, y: 300 } });
  expect(await liaPage.evaluate(() => ({
    dragging: Boolean(state.dragging), gesture: Boolean(state.selectionGesture)
  }))).toEqual({ dragging: false, gesture: true });
  expect(await scroll(liaPage)).toEqual(before);
  // The box still follows a scroll, since no other gesture took the replay.
  await liaPage.evaluate(() => { boardWrap.scrollTop += 1000; });
  await expect.poll(() => previewIds(liaPage)).toContain("t-2-12");
  await liaPage.mouse.up();
  await releaseChord(liaPage);
});

test("a selection box held at the bottom edge keeps an auto-hiding control bar out of the way", async ({ liaPage }) => {
  await largeBoard(liaPage);
  await liaPage.evaluate(async () => {
    await setControlBarPosition("bottom");
    await setAutoHideControlBarEnabled(true);
  });
  const start = await emptyCorner(liaPage);
  const edges = await boardEdges(liaPage);
  await holdChord(liaPage);
  await liaPage.mouse.move(start.x, start.y);
  await liaPage.mouse.down();
  await liaPage.mouse.move(640, edges.bottom - 2, { steps: 8 });
  await expect.poll(async () => (await scroll(liaPage)).top).toBeGreaterThan(100);
  // A small move along the edge, right over where the bar would show.
  await liaPage.mouse.move(641, edges.bottom - 1);
  expect(await liaPage.evaluate(() => controlBar.classList.contains("is-revealed"))).toBe(false);
  await liaPage.mouse.up();
  await releaseChord(liaPage);
});

test("letting go of the chord keys before the mouse keeps the box and its scroll going", async ({ liaPage }) => {
  await largeBoard(liaPage, { extraTiles: [[2, 12]] });
  const start = await emptyCorner(liaPage);
  const edges = await boardEdges(liaPage);
  await holdChord(liaPage);
  await liaPage.mouse.move(start.x, start.y);
  await liaPage.mouse.down();
  await liaPage.mouse.move(start.x + 360, edges.bottom - 4, { steps: 8 });
  await expect.poll(async () => (await scroll(liaPage)).top).toBeGreaterThan(100);
  await releaseChord(liaPage);
  const released = (await scroll(liaPage)).top;
  // The keys only start a box; the mouse button ends it.
  await expect.poll(async () => (await scroll(liaPage)).top).toBeGreaterThan(released);
  await expect.poll(() => previewIds(liaPage), { timeout: 12_000 }).toContain("t-2-12");
  await liaPage.mouse.up();
  expect(await selectedIds(liaPage)).toEqual(expect.arrayContaining(["t-1-1", "t-2-12"]));
  expect(await liaPage.evaluate(() => dragAutoScroll)).toBeNull();
});
