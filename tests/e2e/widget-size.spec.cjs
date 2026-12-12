const { test, expect } = require("./fixtures.cjs");
const { readActiveProfile } = require("./page-helpers.cjs");

// Resizing Search and Notes from their settings dialogs.
test.use({ seedShortcuts: true });

async function layout(page, candidate) {
  await page.evaluate(async (candidate) => {
    await persistWidgetLayout(candidate);
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
  }, candidate);
}

function stepButton(page, kind, dimension, direction) {
  return page.locator(`#${kind}SizeField`)
    .getByRole("group", { name: dimension === "width" ? "Width" : "Height" })
    .getByRole("button", { name: `${direction === 1 ? "Increase" : "Decrease"} ${dimension}` });
}

test("Notes previews a taller size, Cancel reverts it, and Save persists it", async ({ liaPage }) => {
  await layout(liaPage, { notesWidget: { enabled: true, x: 0, y: 0 } });
  const before = await liaPage.evaluate(() => structuredClone(state.tiles));

  await liaPage.locator("#notesConfigButton").click();
  await expect(liaPage.locator("#notesWidthValue")).toHaveText("3");
  await expect(liaPage.locator("#notesHeightValue")).toHaveText("3");

  await stepButton(liaPage, "notes", "height", 1).click();
  await stepButton(liaPage, "notes", "height", 1).click();
  await expect(liaPage.locator("#notesHeightValue")).toHaveText("5");
  const preview = await liaPage.evaluate(() => ({
    rows: notesWidget.style.getPropertyValue("--notes-rows"),
    moved: document.querySelectorAll(".tile.will-relocate").length,
    // Each widget is one block over its cells, and every other cell still has
    // its own square.
    mapOwn: Array.from(document.querySelectorAll("#notesSizeMap .is-own"), (block) => block.style.gridArea),
    mapPeer: Array.from(document.querySelectorAll("#notesSizeMap .is-peer"), (block) => block.style.gridArea),
    mapCells: document.querySelectorAll("#notesSizeMap > span:not(.is-own, .is-peer)").length,
    notes: { x: state.notesWidget.x, y: state.notesWidget.y },
    grid: { ...state.searchWidget, columns: state.settings.columns, rows: state.settings.rows },
    committedHeight: state.notesWidget.height
  }));
  expect(preview.rows).toBe("5");
  const { x, y, width, columns, rows } = preview.grid;
  expect(preview.mapOwn).toEqual([`${preview.notes.y + 1} / ${preview.notes.x + 1} / ${preview.notes.y + 6} / ${preview.notes.x + 4}`]);
  expect(preview.mapPeer).toEqual([`${y + 1} / ${x + 1} / ${y + 2} / ${x + width + 1}`]);
  expect(preview.mapCells).toBe(columns * rows - width - 15);
  // Steps are announced once, through the hidden live region.
  await expect(liaPage.locator("#notesSizeAnnouncement")).toHaveText(
    preview.moved ? new RegExp(`^Height 5\\. Moves ${preview.moved} shortcuts?\\.$`) : /^Height 5\.$/
  );
  expect(preview.committedHeight).toBe(3);

  await liaPage.getByRole("button", { name: "Cancel" }).filter({ visible: true }).click();
  await expect(liaPage.locator("#notesConfigDialog")).not.toHaveAttribute("open", "");
  expect(await liaPage.evaluate(() => notesWidget.style.getPropertyValue("--notes-rows"))).toBe("3");
  await expect(liaPage.locator(".tile.will-relocate")).toHaveCount(0);
  expect((await readActiveProfile(liaPage)).notesWidget.height).toBe(3);

  await liaPage.locator("#notesConfigButton").click();
  await expect(liaPage.locator("#notesHeightValue")).toHaveText("3");
  await stepButton(liaPage, "notes", "height", 1).click();
  await stepButton(liaPage, "notes", "height", 1).click();
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesConfigDialog")).not.toHaveAttribute("open", "");
  await expect.poll(async () => {
    const { notesWidget } = await readActiveProfile(liaPage);
    return [notesWidget.width, notesWidget.height];
  }).toEqual([3, 5]);

  const saved = await readActiveProfile(liaPage);
  const notesCells = new Set();
  for (let row = saved.notesWidget.y; row < saved.notesWidget.y + 5; row += 1) {
    for (let column = saved.notesWidget.x; column < saved.notesWidget.x + 3; column += 1) notesCells.add(`${column}:${row}`);
  }
  expect(saved.tiles.filter((tile) => notesCells.has(`${tile.x}:${tile.y}`))).toEqual([]);
  // Only shortcuts that Notes now covers moved.
  const moved = saved.tiles.filter((tile) => {
    const old = before.find((item) => item.id === tile.id);
    return old.x !== tile.x || old.y !== tile.y;
  });
  expect(moved.length).toBe(preview.moved);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  expect(await liaPage.evaluate(() => notesWidget.style.getPropertyValue("--notes-rows"))).toBe("5");
});

test("the size map sits left of the steppers and moves above the status line only on a wide grid", async ({ liaPage }) => {
  await layout(liaPage, { notesWidget: { enabled: true, x: 0, y: 0 } });
  const boxes = () => liaPage.evaluate(() => {
    const box = (selector) => document.querySelector(selector).getBoundingClientRect().toJSON();
    return {
      stacked: document.querySelector("#notesSizeField .widget-size-body").classList.contains("is-stacked"),
      map: box("#notesSizeMap"),
      steppers: box("#notesSizeField .widget-size-steppers"),
      status: box("#notesSizeStatus"),
      save: box("#saveNotesConfigButton")
    };
  });

  await liaPage.locator("#notesConfigButton").click();
  const side = await boxes();
  expect(side.stacked).toBe(false);
  expect(side.steppers.left).toBeGreaterThanOrEqual(side.map.right);
  expect(side.status.left).toBe(side.steppers.left);
  expect(side.status.top).toBeGreaterThanOrEqual(side.steppers.bottom);
  // A step that shows a message keeps the dialog's buttons in place.
  await stepButton(liaPage, "notes", "width", 1).click();
  await expect(liaPage.locator("#notesSizeStatus")).not.toBeEmpty();
  expect((await boxes()).save).toEqual(side.save);
  await liaPage.getByRole("button", { name: "Cancel" }).filter({ visible: true }).click();

  await liaPage.evaluate(async () => {
    state.settings.columns = 25;
    await saveSettings();
    renderTiles();
  });
  await liaPage.locator("#notesConfigButton").click();
  const wide = await boxes();
  expect(wide.stacked).toBe(true);
  expect(wide.map.top).toBeGreaterThanOrEqual(wide.steppers.bottom);
  expect(wide.status.top).toBeGreaterThanOrEqual(wide.map.bottom);
  await liaPage.getByRole("button", { name: "Cancel" }).filter({ visible: true }).click();

  // On a small grid the map's cells grow until it reaches the controls, so no
  // gap opens between them beyond the column gap and cell rounding.
  await liaPage.evaluate(async () => {
    state.settings.columns = 6;
    state.settings.rows = 4;
    await saveSettings();
    renderTiles();
  });
  await liaPage.locator("#notesConfigButton").click();
  const small = await boxes();
  expect(small.stacked).toBe(false);
  expect(small.steppers.left - small.map.right).toBeLessThan(24 + 6);
});

test("Search width steps stop at their limits with focus kept, and Restore defaults returns to 5", async ({ liaPage }) => {
  await liaPage.locator("#searchConfigButton").click();
  await expect(liaPage.locator("#searchWidthValue")).toHaveText("5");
  const wider = stepButton(liaPage, "search", "width", 1);
  const narrower = stepButton(liaPage, "search", "width", -1);
  await narrower.focus();
  // Repeated presses stop at the limit; focus stays on the blocked button, so
  // a held key never turns around and steps the other way.
  for (let press = 0; press < 4; press += 1) await liaPage.keyboard.press("Enter");
  await expect(liaPage.locator("#searchWidthValue")).toHaveText("4");
  await expect(narrower).toBeDisabled();
  await expect(narrower).toBeFocused();
  // The focus ring keeps full strength on a button at its limit.
  expect(await narrower.evaluate((button) => getComputedStyle(button).opacity)).toBe("1");

  await liaPage.keyboard.press("Tab");
  await expect(wider).toBeFocused();
  const columns = await liaPage.evaluate(() => state.settings.columns);
  for (let width = 4; width < columns + 3; width += 1) await liaPage.keyboard.press("Enter");
  await expect(liaPage.locator("#searchWidthValue")).toHaveText(String(columns));
  await expect(wider).toBeDisabled();
  await expect(wider).toBeFocused();
  // The blocked button's description is the reason.
  await expect(wider).toHaveAccessibleDescription("Search is as wide as the grid.");
  // Search's row holds no shortcuts, so even a full-width bar moves none, and
  // the disabled increase button still gets a reason.
  await expect(liaPage.locator("#searchSizeStatus")).toHaveText("Search is as wide as the grid.");

  await liaPage.locator("#resetSearchConfigButton").click();
  await expect(liaPage.locator("#searchWidthValue")).toHaveText("5");
  await narrower.click();
  await liaPage.locator("#saveSearchConfigButton").click();
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget.width).toBe(4);
  await expect(liaPage.locator("#searchInput")).toHaveAttribute("aria-label", /^Search with /);
});

test("a widened Search moves the shortcuts it covers", async ({ liaPage }) => {
  // Shift the seeded row to the left edge and put Search beside it, so the
  // second step (which grows left) covers the last shortcut.
  await liaPage.evaluate(async () => {
    const { y } = state.tiles[0];
    const tiles = state.tiles.map((tile, index) => ({ ...tile, x: index }));
    await persistWidgetLayout({ tiles, searchWidget: { ...state.searchWidget, x: 5, y } });
    renderSearchWidget();
    renderTiles();
  });
  await liaPage.locator("#searchConfigButton").click();
  const wider = stepButton(liaPage, "search", "width", 1);
  await wider.click();
  await expect(liaPage.locator("#searchSizeStatus")).toHaveText("");
  await wider.click();
  await expect(liaPage.locator("#searchSizeStatus")).toHaveText("Moves 1 shortcut to the outlined cell.");
  await expect(liaPage.locator("#searchSizeMap .is-moved")).toHaveCount(1);
  await expect(liaPage.locator(".tile.will-relocate")).toHaveCount(1);
  await liaPage.locator("#saveSearchConfigButton").click();
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget.width).toBe(7);
  const saved = await readActiveProfile(liaPage);
  expect(saved.searchWidget.x).toBe(4);
  const cells = new Set(Array.from({ length: 7 }, (_, index) => `${4 + index}:${saved.searchWidget.y}`));
  expect(saved.tiles.filter((tile) => cells.has(`${tile.x}:${tile.y}`))).toEqual([]);
  expect(saved.tiles.filter((tile) => tile.y === saved.searchWidget.y).map((tile) => tile.x)).toEqual([0, 1, 2, 3]);
});

test("another tab's size change applies without a reload", async ({ liaPage, context }) => {
  const other = await context.newPage();
  await other.goto(liaPage.url());
  await other.locator("#controlBar:not(.is-loading)").waitFor();
  await other.locator("#searchConfigButton").click();
  await stepButton(other, "search", "width", 1).click();
  await other.locator("#saveSearchConfigButton").click();
  await expect.poll(() => liaPage.evaluate(() => state.searchWidget.width)).toBe(6);
  expect(await liaPage.evaluate(() => searchWidget.style.getPropertyValue("--search-span"))).toBe("6");
  await other.close();
});

test("a wider Search slides Notes out of the way, Cancel puts it back, and Save keeps both", async ({ liaPage }) => {
  // Search is 4 wide at the left edge with Notes right beside it, so the
  // default width of 5 has nowhere to grow but over Notes.
  await liaPage.evaluate(async () => {
    const { y } = state.searchWidget;
    const taken = (tile) => (tile.y === y && tile.x < 6) || (tile.y === y + 1 && tile.x >= 4 && tile.x < 6);
    await persistWidgetLayout({
      tiles: state.tiles.filter((tile) => !taken(tile)),
      searchWidget: { ...state.searchWidget, x: 0, width: 4 },
      notesWidget: { ...state.notesWidget, enabled: true, x: 4, y, width: 2, height: 2 }
    });
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
  });
  // A Search save writes the layout record, which must keep the Notes text.
  await liaPage.locator("#notesInput").fill("keep this note");
  await expect.poll(async () => (await readActiveProfile(liaPage)).notesWidget.text).toBe("keep this note");
  const notesAt = () => liaPage.evaluate(() => [
    notesWidget.style.getPropertyValue("--notes-x"),
    state.notesWidget.x
  ]);
  const [startPixels] = await notesAt();

  await liaPage.locator("#searchConfigButton").click();
  await liaPage.locator("#resetSearchConfigButton").click();
  await expect(liaPage.locator("#searchWidthValue")).toHaveText("5");
  await expect(liaPage.locator("#searchSizeStatus")).toHaveText(/^Moves Notes 1 cell right( and \d+ shortcuts?)?\.$/);
  await expect(liaPage.locator("#searchSizeAnnouncement")).toHaveText(/^Width 5\. Moves Notes 1 cell right( and \d+ shortcuts?)?\.$/);
  // The map draws Notes at its new place, outlined as moving, and the widget
  // behind the dialog previews there too.
  const y = await liaPage.evaluate(() => state.searchWidget.y);
  await expect(liaPage.locator("#searchSizeMap .is-peer.is-pushed"))
    .toHaveCSS("grid-area", `${y + 1} / 6 / ${y + 3} / 8`);
  const [previewPixels, committedX] = await notesAt();
  expect(previewPixels).not.toBe(startPixels);
  expect(committedX).toBe(4);

  await liaPage.getByRole("button", { name: "Cancel" }).filter({ visible: true }).click();
  await expect.poll(notesAt).toEqual([startPixels, 4]);
  expect((await readActiveProfile(liaPage)).notesWidget.x).toBe(4);

  await liaPage.locator("#searchConfigButton").click();
  await stepButton(liaPage, "search", "width", 1).click();
  await liaPage.locator("#saveSearchConfigButton").click();
  await expect(liaPage.locator("#searchConfigDialog")).not.toHaveAttribute("open", "");
  await expect.poll(async () => {
    const { searchWidget, notesWidget, tiles } = await readActiveProfile(liaPage);
    const covered = tiles.some((tile) => tile.y >= y && tile.y < y + 2 && tile.x < 7
      && (tile.y === y || tile.x >= 5));
    return [searchWidget.x, searchWidget.width, notesWidget.x, notesWidget.y, notesWidget.text, covered];
  }).toEqual([0, 5, 5, y, "keep this note", false]);
});

test("a wider Notes slides Search, and Save keeps the Notes text", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    await persistWidgetLayout({
      tiles: [],
      searchWidget: { ...state.searchWidget, x: 3, y: 2, width: 5 },
      notesWidget: { ...state.notesWidget, enabled: true, x: 0, y: 0, width: 3, height: 3 }
    });
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
  });
  await liaPage.locator("#notesInput").fill("keep this note");
  await expect.poll(async () => (await readActiveProfile(liaPage)).notesWidget.text).toBe("keep this note");

  await liaPage.locator("#notesConfigButton").click();
  await stepButton(liaPage, "notes", "width", 1).click();
  await expect(liaPage.locator("#notesSizeStatus")).toHaveText("Moves Search 1 cell right.");
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesConfigDialog")).not.toHaveAttribute("open", "");
  await expect.poll(async () => {
    const { searchWidget, notesWidget } = await readActiveProfile(liaPage);
    return [searchWidget.x, searchWidget.y, notesWidget.width, notesWidget.text];
  }).toEqual([4, 2, 4, "keep this note"]);
  expect(await liaPage.evaluate(() => state.searchWidget.x)).toBe(4);
});

test("an edited size resets when another tab moves the other widget", async ({ liaPage, context }) => {
  // Widening Search to 9 fits above Notes. Once another tab moves Notes up,
  // the same draft would slide Notes back down, undoing that tab's move.
  await liaPage.evaluate(async () => {
    await persistWidgetLayout({
      tiles: [],
      searchWidget: { ...state.searchWidget, x: 3, y: 1, width: 8 },
      notesWidget: { ...state.notesWidget, enabled: true, x: 0, y: 2, width: 3, height: 3 }
    });
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
  });
  await liaPage.locator("#searchConfigButton").click();
  await stepButton(liaPage, "search", "width", 1).click();
  await expect(liaPage.locator("#searchWidthValue")).toHaveText("9");
  await expect(liaPage.locator("#searchSizeStatus")).toHaveText("");

  const other = await context.newPage();
  await other.goto(liaPage.url());
  await other.locator("#controlBar:not(.is-loading)").waitFor();
  await other.evaluate(() => persistWidgetLayout({ notesWidget: { ...state.notesWidget, y: 0 } }));
  await other.close();

  const notice = "Notes changed in another tab, so Search's size was reset.";
  await expect(liaPage.locator("#searchWidthValue")).toHaveText("8");
  await expect(liaPage.locator("#searchSizeStatus")).toHaveText(notice);
  await expect(liaPage.locator("#searchSizeAnnouncement")).toHaveText(notice);
  await liaPage.locator("#saveSearchConfigButton").click();
  await expect.poll(async () => {
    const { searchWidget, notesWidget } = await readActiveProfile(liaPage);
    return [searchWidget.width, notesWidget.y];
  }).toEqual([8, 0]);
});

test("an edited size resets when another tab hides the widget", async ({ liaPage, context }) => {
  await liaPage.locator("#searchConfigButton").click();
  await stepButton(liaPage, "search", "width", 1).click();
  await expect(liaPage.locator("#searchWidthValue")).toHaveText("6");
  const other = await context.newPage();
  await other.goto(liaPage.url());
  await other.locator("#controlBar:not(.is-loading)").waitFor();
  await other.evaluate(() => persistWidgetLayout({ searchWidget: { ...state.searchWidget, enabled: false } }));
  await other.close();
  await expect(liaPage.locator("#searchSizeStatus")).toHaveText("Search changed in another tab, so its size was reset.");
  await expect(liaPage.locator("#searchWidthValue")).toHaveText("5");
});

test("Restore defaults keeps a width when Notes can't move and says why", async ({ liaPage }) => {
  // Notes fills every row to the right of Search, so it can't slide any way.
  await liaPage.evaluate(async () => {
    const { columns, rows } = state.settings;
    await persistWidgetLayout({
      tiles: [],
      searchWidget: { ...state.searchWidget, x: 0, y: 0, width: 4 },
      notesWidget: { ...state.notesWidget, enabled: true, x: 4, y: 0, width: columns - 4, height: rows }
    });
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
  });
  await liaPage.locator("#searchConfigButton").click();
  await expect(liaPage.locator("#searchWidthValue")).toHaveText("4");
  await expect(stepButton(liaPage, "search", "width", 1)).toBeDisabled();
  await liaPage.locator("#resetSearchConfigButton").click();
  await expect(liaPage.locator("#searchWidthValue")).toHaveText("4");
  const reason = "Search can't return to width 5 here because Notes can't move.";
  await expect(liaPage.locator("#searchSizeStatus")).toHaveText(reason);
  await expect(liaPage.locator("#searchSizeAnnouncement")).toHaveText(`Width 4. ${reason}`);
});

test("an open size dialog follows another tab's change and never saves over it", async ({ liaPage, context }) => {
  await layout(liaPage, { notesWidget: { enabled: true, x: 0, y: 0 } });
  await liaPage.locator("#notesConfigButton").click();
  await expect(liaPage.locator("#notesHeightValue")).toHaveText("3");

  // An untouched draft follows the other tab's size without a notice.
  const other = await context.newPage();
  await other.goto(liaPage.url());
  await other.locator("#controlBar:not(.is-loading)").waitFor();
  await other.locator("#notesConfigButton").click();
  await stepButton(other, "notes", "height", 1).click();
  await other.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesHeightValue")).toHaveText("4");
  await expect(liaPage.locator("#notesSizeStatus")).not.toContainText("another tab");

  // An edited draft resets and says why.
  await stepButton(liaPage, "notes", "height", 1).click();
  await expect(liaPage.locator("#notesHeightValue")).toHaveText("5");
  await other.locator("#notesConfigButton").click();
  await stepButton(other, "notes", "height", -1).click();
  await other.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesHeightValue")).toHaveText("3");
  await expect(liaPage.locator("#notesSizeStatus")).toContainText("Notes changed in another tab, so its size was reset.");
  await expect(liaPage.locator("#notesSizeAnnouncement")).toHaveText("Notes changed in another tab, so its size was reset.");
  await other.close();

  // Saving only the color keeps the other tab's size.
  await liaPage.getByRole("radio", { name: "Yellow" }).check();
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect.poll(async () => {
    const { notesWidget } = await readActiveProfile(liaPage);
    return [notesWidget.colorMode, notesWidget.height];
  }).toEqual(["yellow", 3]);
});

async function undoFixture(page, tiles) {
  await page.evaluate(async (tiles) => {
    const { rows } = state.settings;
    await persistWidgetLayout({
      tiles: tiles.map(([x, y], index) => ({
        id: `undo-${index}`, title: `Undo ${index}`, url: `https://undo-${index}.example/`, image: "", x, y
      })),
      searchWidget: { ...state.searchWidget, enabled: true, x: 4, y: rows - 1, width: 5 },
      notesWidget: { ...state.notesWidget, enabled: true, x: 0, y: 0, width: 3, height: 3 }
    });
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
  }, tiles);
}

async function saveTallerNotes(page) {
  await page.locator("#notesConfigButton").click();
  await stepButton(page, "notes", "height", 1).click();
  await page.locator("#saveNotesConfigButton").click();
  await expect(page.locator("#notesConfigDialog")).not.toHaveAttribute("open", "");
}

const storedLayout = async (page) => {
  const { tiles, notesWidget } = await readActiveProfile(page);
  return {
    tiles: tiles.map(({ id, x, y }) => ({ id, x, y })),
    notes: [notesWidget.x, notesWidget.y, notesWidget.width, notesWidget.height]
  };
};

test("Undo after a resize that moved shortcuts restores the widget and the shortcuts", async ({ liaPage }) => {
  await undoFixture(liaPage, [[0, 3], [1, 3], [6, 0]]);
  const before = await storedLayout(liaPage);

  await saveTallerNotes(liaPage);
  const toast = liaPage.locator("#shortcutUndoNotification");
  await expect(toast).toBeVisible();
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Moved 2 shortcuts");
  await expect(liaPage.locator("#shortcutUndoStatus")).toHaveText("Moved 2 shortcuts. Undo is available for five seconds.");
  expect((await storedLayout(liaPage)).notes).toEqual([0, 0, 3, 4]);
  // Undo must not revert edits other than position and size.
  await liaPage.evaluate(async () => {
    await saveTiles(state.tiles.map((tile) => (tile.id === "undo-2" ? { ...tile, title: "Renamed" } : tile)));
  });

  await liaPage.locator("#shortcutUndoButton").click();
  await expect.poll(() => storedLayout(liaPage)).toEqual(before);
  await expect(toast).toBeHidden();
  await expect(liaPage.locator("#notesConfigButton")).toBeFocused();
  const { tiles } = await readActiveProfile(liaPage);
  expect(tiles.find((tile) => tile.id === "undo-2").title).toBe("Renamed");
});

test("a resize into empty cells offers no Undo", async ({ liaPage }) => {
  await undoFixture(liaPage, [[6, 0]]);
  await saveTallerNotes(liaPage);
  expect((await storedLayout(liaPage)).notes).toEqual([0, 0, 3, 4]);
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
});

test("Undo refuses once another tab changes the layout", async ({ liaPage, context }) => {
  await undoFixture(liaPage, [[0, 3], [1, 3], [6, 0]]);
  await saveTallerNotes(liaPage);
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Moved 2 shortcuts");
  // Hovering pauses the five-second timer while the other tab writes.
  await liaPage.locator("#shortcutUndoNotification").hover();

  const other = await context.newPage();
  await other.goto(liaPage.url());
  await other.locator("#controlBar:not(.is-loading)").waitFor();
  await other.evaluate(async () => {
    await saveTiles(state.tiles.map((tile) => (tile.id === "undo-2" ? { ...tile, x: 7 } : tile)));
  });
  await other.close();
  await expect.poll(() => liaPage.evaluate(() => state.tiles.find((tile) => tile.id === "undo-2").x)).toBe(7);
  const changed = await storedLayout(liaPage);

  await liaPage.locator("#shortcutUndoButton").click();
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Could not undo because the layout changed.");
  await expect(liaPage.locator("#shortcutUndoButton")).toBeHidden();
  expect(await storedLayout(liaPage)).toEqual(changed);
});
