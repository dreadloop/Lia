const { test, expect } = require("./fixtures.cjs");
const { readActiveProfile } = require("./page-helpers.cjs");

// Dragging an edge of Notes, or an end of Search, resizes the widget a cell at
// a time. The edges draw nothing; only the cursor shows where they are.

// An 8×4 grid: Notes 2×2 in the top-left corner, two shortcuts to its right,
// and Search 4 wide on the bottom row under Notes.
async function resizeFixture(page) {
  await page.evaluate(async () => {
    for (const [dimension, value] of [["columns", 8], ["rows", 4]]) {
      const input = settingsElement(`${dimension}Input`);
      input.value = String(value);
      await updateGridDimension(dimension, input);
    }
    await persistWidgetLayout({
      tiles: [2, 3].map((x) => ({
        id: `top-${x}`, title: `Top ${x}`, url: `https://top-${x}.example/`,
        iconMode: "monogram", image: "", x, y: 0
      })),
      searchWidget: { ...state.searchWidget, enabled: true, x: 0, y: 3, width: 4 },
      notesWidget: { ...state.notesWidget, enabled: true, x: 0, y: 0, width: 2, height: 2 }
    });
    suppressPositionTransitionsUntilPaint();
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
    dismissShortcutUndoNotification({ immediate: true });
  });
  await settle(page);
}

const settle = (page) => page.evaluate(async () => {
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const finite = document.getAnimations()
    .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime));
  await Promise.all(finite.map((animation) => animation.finished.catch(() => {})));
});

// The viewport point of grid line (column, row): the middle of the gap
// before that column and row.
const gridLine = (page, column, row) => page.evaluate(([column, row]) => {
  const { cell, gap } = gridMetrics();
  const box = grid.getBoundingClientRect();
  return { x: box.left + column * (cell + gap) - gap / 2, y: box.top + row * (cell + gap) - gap / 2 };
}, [column, row]);

const notesZone = (page, edge) => page.locator(`#notesWidget .widget-resize-zone[data-edge="${edge}"]`);

async function zoneCenter(locator) {
  const box = await locator.boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// A point on the outline of one of Search's round ends.
async function searchEnd(page, edge) {
  const box = await page.locator("#searchWidget form").boundingBox();
  return { x: edge === "left" ? box.x + 2 : box.x + box.width - 2, y: box.y + box.height / 2 };
}

// Presses at `from`, then moves in steps so the target's change in x or y
// matches the change from `from` to `to` exactly.
async function pressAndMove(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
}


// Moves Search, keeping the rest of the fixture.
async function placeSearch(page, place) {
  await page.evaluate(async (place) => {
    await persistWidgetLayout({ searchWidget: { ...state.searchWidget, ...place } });
    suppressPositionTransitionsUntilPaint();
    renderSearchWidget();
    dismissShortcutUndoNotification({ immediate: true });
  }, place);
  await settle(page);
}

// Where Search is drawn, in cells.
const searchCells = (page) => page.evaluate(() => {
  const { cell, gap } = gridMetrics();
  const stride = cell + gap;
  const box = grid.getBoundingClientRect();
  const widget = searchWidgetElement.getBoundingClientRect();
  return {
    column: Math.round((widget.left - box.left) / stride),
    row: Math.round((widget.top - box.top) / stride),
    span: Math.round((widget.width + gap) / stride)
  };
});
const searchRow = async (page) => (await searchCells(page)).row;
const searchColumn = async (page) => (await searchCells(page)).column;
const searchSpan = async (page) => (await searchCells(page)).span;

test.describe("widget edge resize", () => {
  test.beforeEach(async ({ liaPage }) => {
    await resizeFixture(liaPage);
  });

  test("edges draw nothing and show only the resize cursor", async ({ liaPage }) => {
    // How every visible part of both widgets looks.
    const looks = () => liaPage.locator("#notesWidget, #searchWidget").evaluateAll((widgets) => widgets
      .flatMap((widget) => [widget, ...widget.querySelectorAll("*")])
      .filter((element) => element.checkVisibility())
      .map((element) => {
        const style = getComputedStyle(element);
        return [element.className.baseVal ?? element.className, style.opacity, style.borderColor,
          style.backgroundColor, style.stroke, style.boxShadow].join(" | ");
      }));
    const resting = await looks();

    // Each edge and corner of Notes, and each end of Search, has its cursor.
    const cursors = {
      top: "ns-resize", bottom: "ns-resize", left: "ew-resize", right: "ew-resize",
      "top-left": "nwse-resize", "bottom-right": "nwse-resize", "top-right": "nesw-resize", "bottom-left": "nesw-resize"
    };
    for (const [edge, cursor] of Object.entries(cursors)) {
      await expect(notesZone(liaPage, edge)).toHaveCSS("cursor", cursor);
    }
    for (const edge of ["left", "right"]) {
      await expect(liaPage.locator(`#searchWidget .widget-resize-zone[data-edge="${edge}"]`)).toHaveCSS("cursor", "ew-resize");
    }

    // Resting on an edge or a round end changes nothing on screen.
    for (const point of [await zoneCenter(notesZone(liaPage, "right")), await searchEnd(liaPage, "left")]) {
      await liaPage.mouse.move(point.x, point.y);
      const edge = await liaPage.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.dataset.edge, point);
      expect(["right", "left"]).toContain(edge);
      await liaPage.waitForTimeout(500);
      expect(await looks()).toEqual(resting);
    }
  });

  test("the settings buttons stay clickable out to the rim of their circles", async ({ liaPage }) => {
    // The corner and end bands overlap the buttons' boxes; the buttons sit
    // above them, so every point of each circle reaches its button.
    const missed = await liaPage.evaluate(() => {
      const misses = [];
      for (const id of ["notesConfigButton", "searchConfigButton"]) {
        const button = document.getElementById(id);
        const box = button.getBoundingClientRect();
        const radius = box.width / 2 - 1;
        for (let step = 0; step < 72; step += 1) {
          const angle = (step / 72) * 2 * Math.PI;
          const x = box.left + box.width / 2 + radius * Math.cos(angle);
          const y = box.top + box.height / 2 + radius * Math.sin(angle);
          if (!button.contains(document.elementFromPoint(x, y))) misses.push(`${id} at ${step * 5}°`);
        }
      }
      return misses;
    });
    expect(missed).toEqual([]);
  });

  test("edges take no pointer while a shortcut is being dragged", async ({ liaPage }) => {
    const tile = await liaPage.locator('.tile[data-id="top-3"]').boundingBox();
    await liaPage.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 3);
    await liaPage.mouse.down();
    const right = await zoneCenter(notesZone(liaPage, "right"));
    await liaPage.mouse.move(right.x, right.y, { steps: 8 });
    await expect(liaPage.locator("#grid")).toHaveClass(/is-drop-previewing/);
    await expect(notesZone(liaPage, "right")).toHaveCSS("pointer-events", "none");
    await liaPage.keyboard.press("Escape");
    await liaPage.mouse.up();
  });

  test("dragging the right edge snaps to cells, moves covered shortcuts, and offers Undo", async ({ liaPage }) => {
    const from = await zoneCenter(notesZone(liaPage, "right"));
    const target = await gridLine(liaPage, 4, 1);
    await pressAndMove(liaPage, from, { x: target.x + 20, y: from.y });

    await expect(liaPage.locator("#notesWidget")).toHaveClass(/is-resizing/);
    await expect(liaPage.locator("#widgetResizeSize")).toHaveClass(/is-visible/);
    await expect(liaPage.locator("#widgetResizeSize")).toContainText(/4\s*×\s*2/);
    await expect(liaPage.locator("#widgetResizeWarning")).toHaveText("Moves 2");
    await expect(liaPage.locator('.tile[data-id="top-2"]')).toHaveClass(/will-move/);
    await expect.poll(() => liaPage.evaluate(() => document.documentElement.dataset.resizeCursor)).toBe("right");

    await liaPage.mouse.up();
    await expect.poll(async () => (await readActiveProfile(liaPage)).notesWidget)
      .toMatchObject({ x: 0, y: 0, width: 4, height: 2 });
    const profile = await readActiveProfile(liaPage);
    for (const tile of profile.tiles) expect(tile.x >= 4 || tile.y >= 2).toBe(true);
    await expect(liaPage.locator("#widgetResizeSize")).not.toHaveClass(/is-visible/);
    expect(await liaPage.evaluate(() => document.documentElement.dataset.resizeCursor)).toBeUndefined();

    await liaPage.locator("#shortcutUndoButton").click();
    await expect.poll(async () => (await readActiveProfile(liaPage)).notesWidget)
      .toMatchObject({ x: 0, y: 0, width: 2, height: 2 });
    expect((await readActiveProfile(liaPage)).tiles.map(({ x, y }) => [x, y])).toEqual([[2, 0], [3, 0]]);
  });

  test("the opposite edges stay put when the top-left corner is dragged", async ({ liaPage }) => {
    await liaPage.evaluate(async () => {
      await persistWidgetLayout({ notesWidget: { ...state.notesWidget, x: 5, y: 1, width: 2, height: 2 } });
      renderNotesWidget();
    });
    await settle(liaPage);
    const from = await zoneCenter(notesZone(liaPage, "top-left"));
    const target = await gridLine(liaPage, 4, 0);
    await pressAndMove(liaPage, from, target);
    await liaPage.mouse.up();
    await expect.poll(async () => (await readActiveProfile(liaPage)).notesWidget)
      .toMatchObject({ x: 4, y: 0, width: 3, height: 3 });
  });

  test("an edge pushes the other widget along, and Undo puts both back", async ({ liaPage }) => {
    await placeSearch(liaPage, { x: 0, y: 2, width: 4 });
    const from = await zoneCenter(notesZone(liaPage, "bottom"));
    const target = await gridLine(liaPage, 1, 3);
    await pressAndMove(liaPage, from, { x: from.x, y: target.y + 20 });

    await expect(liaPage.locator("#widgetResizeSize")).toContainText(/2\s*×\s*3/);
    await expect(liaPage.locator("#widgetResizeWarning")).toHaveText("Moves Search");
    await expect(liaPage.locator("#widgetResizeSize")).not.toHaveClass(/is-invalid/);
    await expect(liaPage.locator("#searchWidget")).toHaveClass(/is-pushed/);
    // Search slides down a row and keeps its width.
    await expect.poll(() => searchRow(liaPage)).toBe(3);
    await expect.poll(() => searchSpan(liaPage)).toBe(4);

    await liaPage.mouse.up();
    await expect.poll(async () => (await readActiveProfile(liaPage)).notesWidget)
      .toMatchObject({ x: 0, y: 0, width: 2, height: 3 });
    expect((await readActiveProfile(liaPage)).searchWidget).toMatchObject({ x: 0, y: 3, width: 4 });
    await expect(liaPage.locator("#searchWidget")).not.toHaveClass(/is-pushed/);
    await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Moved Search");

    await liaPage.locator("#shortcutUndoButton").click();
    await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget)
      .toMatchObject({ x: 0, y: 2, width: 4 });
    expect((await readActiveProfile(liaPage)).notesWidget).toMatchObject({ width: 2, height: 2 });
  });

  test("a push with no room left moves the other widget beside the widget, and dragging back undoes it", async ({ liaPage }) => {
    await placeSearch(liaPage, { x: 0, y: 2, width: 4 });
    const from = await zoneCenter(notesZone(liaPage, "bottom"));
    const lastRow = await gridLine(liaPage, 1, 4);
    await pressAndMove(liaPage, from, { x: from.x, y: lastRow.y - 10 });
    // Search can't slide off the grid, so it moves to the nearest place
    // beside Notes.
    await expect(liaPage.locator("#widgetResizeSize")).toContainText(/2\s*×\s*4/);
    await expect(liaPage.locator("#widgetResizeWarning")).toHaveText("Moves Search");
    await expect.poll(() => searchRow(liaPage)).toBe(2);
    await expect.poll(() => searchColumn(liaPage)).toBe(2);

    // Back a row, Search slides along under Notes again.
    const third = await gridLine(liaPage, 1, 3);
    await liaPage.mouse.move(from.x, third.y + 20, { steps: 6 });
    await expect(liaPage.locator("#widgetResizeSize")).toContainText(/2\s*×\s*3/);
    await expect.poll(() => searchColumn(liaPage)).toBe(0);
    await expect.poll(() => searchRow(liaPage)).toBe(3);

    // Back to Notes' own size, Search is home and nothing is saved.
    const second = await gridLine(liaPage, 1, 2);
    await liaPage.mouse.move(from.x, second.y, { steps: 6 });
    await expect.poll(() => searchRow(liaPage)).toBe(2);
    await expect(liaPage.locator("#searchWidget")).not.toHaveClass(/is-pushed/);
    await liaPage.mouse.up();
    await settle(liaPage);
    const after = await readActiveProfile(liaPage);
    expect(after.searchWidget).toMatchObject({ x: 0, y: 2, width: 4 });
    expect(after.notesWidget).toMatchObject({ width: 2, height: 2 });
  });

  test("a move over a shortcut moves the shortcut too, and Cmd+Z puts all three back", async ({ liaPage }) => {
    await placeSearch(liaPage, { x: 0, y: 2, width: 4 });
    // Shortcuts beside the rows above and below make the middle place,
    // over one shortcut, the cheapest.
    await liaPage.evaluate(async () => {
      const extra = [1, 2, 3].map((y) => ({
        id: `side-${y}`, title: `Side ${y}`, url: `https://side-${y}.example/`, iconMode: "monogram", image: "", x: 5, y
      }));
      await persistWidgetLayout({ tiles: [...state.tiles, ...extra] });
      renderTiles();
    });
    await settle(liaPage);
    const before = await readActiveProfile(liaPage);
    const from = await zoneCenter(notesZone(liaPage, "bottom"));
    const lastRow = await gridLine(liaPage, 1, 4);
    await pressAndMove(liaPage, from, { x: from.x, y: lastRow.y - 10 });
    await expect(liaPage.locator("#widgetResizeWarning")).toHaveText("Moves Search and 1");
    await expect.poll(() => searchCells(liaPage)).toEqual({ column: 2, row: 2, span: 4 });
    await expect(liaPage.locator('.tile[data-id="side-2"]')).toHaveClass(/will-move/);

    await liaPage.mouse.up();
    await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Moved Search and 1 shortcut");
    const after = await readActiveProfile(liaPage);
    expect(after.searchWidget).toMatchObject({ x: 2, y: 2, width: 4 });
    expect(after.notesWidget).toMatchObject({ width: 2, height: 4 });
    expect(after.tiles.find((tile) => tile.id === "side-2")).not.toMatchObject({ x: 5, y: 2 });

    await liaPage.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget).toMatchObject({ x: 0, y: 2, width: 4 });
    const undone = await readActiveProfile(liaPage);
    expect(undone.notesWidget).toEqual(before.notesWidget);
    expect(undone.tiles).toEqual(before.tiles);
  });

  test("a corner drag pushes the other widget the shorter way", async ({ liaPage }) => {
    await placeSearch(liaPage, { x: 2, y: 2, width: 4 });
    const from = await zoneCenter(notesZone(liaPage, "bottom-right"));
    const target = await gridLine(liaPage, 4, 3);
    await pressAndMove(liaPage, from, target);
    await expect(liaPage.locator("#widgetResizeSize")).toContainText(/4\s*×\s*3/);
    await expect(liaPage.locator("#widgetResizeWarning")).toHaveText("Moves Search and 2");
    // Down a row is shorter than right two columns.
    await expect.poll(() => searchCells(liaPage)).toEqual({ column: 2, row: 3, span: 4 });
    await liaPage.mouse.up();
    await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget).toMatchObject({ x: 2, y: 3, width: 4 });
  });

  test("an edge stops at the other widget and turns red only when no place fits it", async ({ liaPage }) => {
    // Search spans the whole bottom row, so no row beside a 4-row Notes fits it.
    await placeSearch(liaPage, { x: 0, y: 3, width: 8 });
    const from = await zoneCenter(notesZone(liaPage, "bottom"));
    const target = await gridLine(liaPage, 1, 4);
    await pressAndMove(liaPage, from, { x: from.x, y: target.y });

    await expect(liaPage.locator("#notesWidget")).toHaveClass(/is-resize-stopped/);
    await expect(liaPage.locator("#widgetResizeWarning")).toHaveText("No room for Search");
    await expect(liaPage.locator("#widgetResizeSize")).toHaveClass(/is-invalid/);
    await expect(liaPage.locator("#widgetResizeSize")).toContainText(/2\s*×\s*3/);
    await expect(liaPage.locator("#searchWidget")).not.toHaveClass(/is-pushed/);

    await liaPage.mouse.up();
    await expect.poll(async () => (await readActiveProfile(liaPage)).notesWidget)
      .toMatchObject({ width: 2, height: 3 });
    expect((await readActiveProfile(liaPage)).searchWidget).toMatchObject({ x: 0, y: 3, width: 8 });
    await expect(liaPage.locator("#notesWidget")).not.toHaveClass(/is-resize-stopped/);
  });

  test("Escape puts a pushed widget back without saving", async ({ liaPage }) => {
    await placeSearch(liaPage, { x: 0, y: 2, width: 4 });
    const before = await readActiveProfile(liaPage);
    const from = await zoneCenter(notesZone(liaPage, "bottom"));
    const target = await gridLine(liaPage, 1, 3);
    await pressAndMove(liaPage, from, { x: from.x, y: target.y + 20 });
    await expect.poll(() => searchRow(liaPage)).toBe(3);
    await liaPage.keyboard.press("Escape");
    await liaPage.mouse.up();
    await settle(liaPage);

    const after = await readActiveProfile(liaPage);
    expect(after.searchWidget).toEqual(before.searchWidget);
    expect(after.notesWidget).toEqual(before.notesWidget);
    expect(await searchRow(liaPage)).toBe(2);
    await expect(liaPage.locator("#searchWidget")).not.toHaveClass(/is-pushed/);
  });

  test("a push is dropped when another tab moved the other widget during the drag", async ({ liaPage, context }) => {
    await placeSearch(liaPage, { x: 0, y: 2, width: 4 });
    const from = await zoneCenter(notesZone(liaPage, "bottom"));
    const target = await gridLine(liaPage, 1, 3);
    await pressAndMove(liaPage, from, { x: from.x, y: target.y + 20 });
    await expect.poll(() => searchRow(liaPage)).toBe(3);

    const other = await context.newPage();
    await other.goto(liaPage.url());
    await other.locator("#controlBar:not(.is-loading)").waitFor();
    await other.evaluate(async () => {
      await persistWidgetLayout({ searchWidget: { ...state.searchWidget, x: 3, y: 2 } });
    });
    await other.close();
    await expect.poll(() => liaPage.evaluate(() => state.searchWidget.x)).toBe(3);

    // The other tab's layout wins: nothing from the drag is saved.
    await liaPage.mouse.up();
    await settle(liaPage);
    const after = await readActiveProfile(liaPage);
    expect(after.searchWidget).toMatchObject({ x: 3, y: 2, width: 4 });
    expect(after.notesWidget).toMatchObject({ width: 2, height: 2 });
    expect(await searchColumn(liaPage)).toBe(3);
  });

  test("a release saves nothing when another tab's shortcut would change what the preview showed", async ({ liaPage, context }) => {
    await placeSearch(liaPage, { x: 0, y: 2, width: 4 });
    const from = await zoneCenter(notesZone(liaPage, "bottom"));
    const lastRow = await gridLine(liaPage, 1, 4);
    await pressAndMove(liaPage, from, { x: from.x, y: lastRow.y - 10 });
    await expect.poll(() => searchCells(liaPage)).toEqual({ column: 2, row: 2, span: 4 });

    // Stand in for the moment between another tab's save and this tab
    // hearing of it: the drag keeps running though the shortcuts changed.
    await liaPage.evaluate(() => {
      window.keepDragsForTest = cancelGridDrags;
      window.cancelGridDrags = () => {};
    });
    const other = await context.newPage();
    await other.goto(liaPage.url());
    await other.locator("#controlBar:not(.is-loading)").waitFor();
    await other.evaluate(async () => {
      await persistWidgetLayout({ tiles: [...state.tiles, {
        id: "late", title: "Late", url: "https://late.example/", iconMode: "monogram", image: "", x: 5, y: 2
      }] });
    });
    await other.close();
    await expect.poll(() => liaPage.evaluate(() => state.tiles.some((tile) => tile.id === "late"))).toBe(true);

    // With that shortcut, Search would land somewhere the preview never
    // showed, so the release saves nothing.
    await liaPage.mouse.up();
    await settle(liaPage);
    await liaPage.evaluate(() => { window.cancelGridDrags = window.keepDragsForTest; });
    const after = await readActiveProfile(liaPage);
    expect(after.searchWidget).toMatchObject({ x: 0, y: 2, width: 4 });
    expect(after.notesWidget).toMatchObject({ width: 2, height: 2 });
    expect(after.tiles.find((tile) => tile.id === "late")).toMatchObject({ x: 5, y: 2 });
    expect(await searchCells(liaPage)).toEqual({ column: 0, row: 2, span: 4 });
    await expect(liaPage.locator("#notesWidget")).not.toHaveClass(/is-resizing/);
  });

  test("Escape cancels a resize without saving", async ({ liaPage }) => {
    const before = await readActiveProfile(liaPage);
    const from = await zoneCenter(notesZone(liaPage, "bottom-right"));
    const target = await gridLine(liaPage, 5, 3);
    await pressAndMove(liaPage, from, target);
    await expect(liaPage.locator("#widgetResizeSize")).toContainText(/5\s*×\s*3/);
    await liaPage.keyboard.press("Escape");
    await liaPage.mouse.up();
    await settle(liaPage);

    const after = await readActiveProfile(liaPage);
    expect(after.notesWidget).toEqual(before.notesWidget);
    expect(after.tiles).toEqual(before.tiles);
    await expect(liaPage.locator("#notesWidget")).not.toHaveClass(/is-resizing/);
    await expect(liaPage.locator('.tile[data-id="top-2"]')).not.toHaveClass(/will-move/);
    const box = await liaPage.locator("#notesWidget").boundingBox();
    const line = await gridLine(liaPage, 2, 0);
    expect(box.x + box.width).toBeLessThan(line.x);
  });

  test("the size label sits on the middle of the widget's top outline as the widget grows", async ({ liaPage }) => {
    // How far the label's center is from the middle of the outline's top edge.
    const offset = (outline) => liaPage.evaluate((selector) => {
      const label = document.getElementById("widgetResizeSize").getBoundingClientRect();
      const box = document.querySelector(selector).getBoundingClientRect();
      return Math.max(
        Math.abs(label.left + label.width / 2 - (box.left + box.width / 2)),
        Math.abs(label.top + label.height / 2 - box.top)
      );
    }, outline);

    await liaPage.evaluate(async () => {
      await persistWidgetLayout({ notesWidget: { ...state.notesWidget, x: 5, y: 1, width: 2, height: 2 } });
      renderNotesWidget();
    });
    await settle(liaPage);
    // The top edge moves up a row, so the label rides up with the outline.
    const top = await zoneCenter(notesZone(liaPage, "top"));
    const line = await gridLine(liaPage, 5, 0);
    await pressAndMove(liaPage, top, { x: top.x, y: line.y - 10 });
    await expect(liaPage.locator("#widgetResizeSize")).toContainText(/2\s*×\s*3/);
    await expect.poll(() => offset("#notesWidget")).toBeLessThan(1);
    await liaPage.mouse.up();
    await settle(liaPage);

    // Search's label sits on the top of the bar, not the top of its row.
    const right = await searchEnd(liaPage, "right");
    const wider = await gridLine(liaPage, 6, 3);
    await pressAndMove(liaPage, right, { x: wider.x + 20, y: right.y });
    await expect(liaPage.locator("#widgetResizeSize")).toContainText("Width 6");
    await expect.poll(() => offset("#searchWidget form")).toBeLessThan(1);
    await liaPage.mouse.up();
  });

  test("either end of Search resizes it while the other end stays put", async ({ liaPage }) => {
    await liaPage.evaluate(async () => {
      await persistWidgetLayout({ searchWidget: { ...state.searchWidget, x: 2, y: 3, width: 4 } });
      renderSearchWidget();
    });
    await settle(liaPage);
    const left = await searchEnd(liaPage, "left");
    const rightBefore = await searchEnd(liaPage, "right");
    // Past the grid's edge, the end stops at the first column.
    const start = await gridLine(liaPage, 0, 3);
    await pressAndMove(liaPage, left, { x: start.x - 40, y: left.y });
    await expect(liaPage.locator("#widgetResizeSize")).toContainText("Width 6");
    await liaPage.mouse.up();
    await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget)
      .toMatchObject({ x: 0, y: 3, width: 6 });
    await settle(liaPage);
    const right = await searchEnd(liaPage, "right");
    expect(Math.abs(right.x - rightBefore.x)).toBeLessThan(1);

    // Search is never narrower than four cells.
    const narrow = await gridLine(liaPage, 2, 3);
    await pressAndMove(liaPage, right, { x: narrow.x, y: right.y });
    await expect(liaPage.locator("#widgetResizeSize")).toContainText("Width 4");
    const end = await gridLine(liaPage, 8, 3);
    await liaPage.mouse.move(end.x + 40, right.y, { steps: 6 });
    await expect(liaPage.locator("#widgetResizeSize")).toContainText("Width 8");
    await liaPage.mouse.up();
    await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget)
      .toMatchObject({ x: 0, y: 3, width: 8 });
  });
});
