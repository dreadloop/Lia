const { test, expect } = require("./fixtures.cjs");
const { readActiveProfile } = require("./page-helpers.cjs");

// Undo after a grid shrink that moved shortcuts or widgets.

// An 8×4 grid with a full top row, four shortcuts below it, and Search on the
// bottom row. Each one-column shrink moves the last shortcut of the top row.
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
        id: `grid-${index}`, title: `Grid ${index}`, url: `https://grid-${index}.example/`, image: "", x, y
      })),
      searchWidget: { ...state.searchWidget, enabled: true, x: 0, y: 3, width: 5 },
      notesWidget: { ...state.notesWidget, enabled: false }
    });
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
    dismissShortcutUndoNotification({ immediate: true });
  });
}

const storedLayout = async (page) => {
  const { settings, tiles, searchWidget } = await readActiveProfile(page);
  return {
    columns: settings.columns,
    rows: settings.rows,
    tiles: tiles.map(({ id, x, y }) => ({ id, x, y })),
    search: [searchWidget.x, searchWidget.y, searchWidget.width]
  };
};

async function setColumns(page, value) {
  await page.locator("#columnsInput").evaluate((slider, value) => {
    slider.value = String(value);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    slider.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

test("Undo after a shrink that moved a shortcut restores the grid size and positions", async ({ liaPage }) => {
  await gridFixture(liaPage);
  const before = await storedLayout(liaPage);
  await liaPage.locator("#settingsButton").click();

  await setColumns(liaPage, 7);
  const toast = liaPage.locator("#shortcutUndoNotification");
  await expect(toast).toBeVisible();
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Moved 1 shortcut");
  expect((await storedLayout(liaPage)).columns).toBe(7);
  // Undo must not revert edits other than position and size.
  await liaPage.evaluate(async () => {
    await saveTiles(state.tiles.map((tile) => (tile.id === "grid-0" ? { ...tile, title: "Renamed" } : tile)));
  });

  await liaPage.locator("#shortcutUndoButton").click();
  await expect.poll(() => storedLayout(liaPage)).toEqual(before);
  await expect(toast).toBeHidden();
  expect(await liaPage.evaluate(() => state.settings.columns)).toBe(8);
  const { tiles } = await readActiveProfile(liaPage);
  expect(tiles.find((tile) => tile.id === "grid-0").title).toBe("Renamed");

  // Settings stays open with the slider back at the restored size.
  await expect(liaPage.locator("#settingsMenu")).toBeVisible();
  await expect(liaPage.locator("#settingsButton")).toHaveAttribute("aria-expanded", "true");
  await expect(liaPage.locator("#columnsInput")).toBeFocused();
  await expect(liaPage.locator("#columnsInput")).toHaveValue("8");
  await expect(liaPage.locator("#columnsValue")).toHaveText("8");
});

test("consecutive slider key presses merge into one Undo, including a step back up", async ({ liaPage }) => {
  await gridFixture(liaPage);
  const before = await storedLayout(liaPage);
  await liaPage.locator("#settingsButton").click();
  const columnsInput = liaPage.locator("#columnsInput");
  await columnsInput.focus();

  for (const key of ["ArrowLeft", "ArrowLeft", "ArrowLeft", "ArrowRight"]) {
    const expected = (await storedLayout(liaPage)).columns + (key === "ArrowLeft" ? -1 : 1);
    await liaPage.keyboard.press(key);
    await expect.poll(async () => (await storedLayout(liaPage)).columns).toBe(expected);
    await expect(columnsInput).toBeEnabled();
  }
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Moved 3 shortcuts");

  // Keyboard activation also keeps Settings open and returns focus to the slider.
  await liaPage.locator("#shortcutUndoButton").focus();
  await liaPage.keyboard.press("Enter");
  await expect.poll(() => storedLayout(liaPage)).toEqual(before);
  await expect(liaPage.locator("#settingsMenu")).toBeVisible();
  await expect(columnsInput).toBeFocused();
  await expect(columnsInput).toHaveValue("8");
  await expect(liaPage.locator("#columnsValue")).toHaveText("8");
});

test("dismissing the grid Undo keeps Settings open, and Undo after Settings closes focuses its button", async ({ liaPage }) => {
  await gridFixture(liaPage);
  await liaPage.locator("#settingsButton").click();
  await setRows(liaPage, 3);
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Moved Search");
  await liaPage.locator("#shortcutUndoDismissButton").click();
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
  await expect(liaPage.locator("#settingsMenu")).toBeVisible();

  await setColumns(liaPage, 7);
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Moved 1 shortcut");
  await liaPage.keyboard.press("Escape");
  await expect(liaPage.locator("#settingsMenu")).toBeHidden();
  await liaPage.locator("#shortcutUndoButton").click();
  await expect.poll(async () => (await storedLayout(liaPage)).columns).toBe(8);
  await expect(liaPage.locator("#settingsMenu")).toBeHidden();
  await expect(liaPage.locator("#settingsButton")).toBeFocused();
});

async function setRows(page, value) {
  await page.locator("#rowsInput").evaluate((slider, value) => {
    slider.value = String(value);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    slider.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

test("Undo puts back a widget that a smaller grid moved or shrank", async ({ liaPage }) => {
  await gridFixture(liaPage);
  const before = await storedLayout(liaPage);
  await liaPage.locator("#settingsButton").click();
  // Search sits on the bottom row and slides up into the empty third row.
  await setRows(liaPage, 3);
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Moved Search");
  await liaPage.locator("#shortcutUndoButton").click();
  await expect.poll(() => storedLayout(liaPage)).toEqual(before);
  await expect(liaPage.locator("#settingsMenu")).toBeVisible();
  await expect(liaPage.locator("#rowsInput")).toBeFocused();
  await expect(liaPage.locator("#rowsValue")).toHaveText("4");

  // A 4×4 Notes on an otherwise empty grid shrinks to three columns wide.
  await liaPage.evaluate(async () => {
    await persistWidgetLayout({
      tiles: [],
      searchWidget: { ...state.searchWidget, enabled: false },
      notesWidget: { ...state.notesWidget, enabled: true, x: 0, y: 0, width: 4, height: 4 }
    });
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
  });
  await setColumns(liaPage, 3);
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Shrank Notes");
  await liaPage.locator("#shortcutUndoButton").click();
  await expect.poll(async () => {
    const { settings, notesWidget } = await readActiveProfile(liaPage);
    return [settings.columns, notesWidget.width, notesWidget.height];
  }).toEqual([8, 4, 4]);
});

test("after a pending Undo ends, a shrink that removes only empty cells offers none", async ({ liaPage }) => {
  await gridFixture(liaPage);
  await liaPage.locator("#settingsButton").click();
  await setRows(liaPage, 3);
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Moved Search");
  await liaPage.evaluate(() => dismissShortcutUndoNotification({ immediate: true }));

  // Growing back moves nothing, and neither does removing the empty row again.
  for (const value of [4, 3]) {
    await setRows(liaPage, value);
    await expect.poll(async () => (await storedLayout(liaPage)).rows).toBe(value);
  }
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
});

test("a grid shrink saved while another profile preloads leaves no Undo after the switch", async ({ liaPage }) => {
  await gridFixture(liaPage);
  const result = await liaPage.evaluate(async () => {
    const sourceId = state.activeProfileId;
    await handleAddProfile();
    const destinationId = state.activeProfileId;
    await switchProfile(sourceId);
    const originalPreload = preloadActiveIcons;
    const originalSave = saveProfileRecord;
    let releasePreload, startedPreload, releaseSave, startedSave;
    const preloadGate = new Promise((resolve) => { releasePreload = resolve; });
    const preloadStarted = new Promise((resolve) => { startedPreload = resolve; });
    const saveGate = new Promise((resolve) => { releaseSave = resolve; });
    const saveStarted = new Promise((resolve) => { startedSave = resolve; });
    preloadActiveIcons = async (...args) => { startedPreload(); await preloadGate; return originalPreload(...args); };
    saveProfileRecord = async (...args) => { startedSave(); await saveGate; return originalSave(...args); };
    try {
      const switching = switchProfile(destinationId);
      await preloadStarted;
      const input = settingsElement("columnsInput");
      input.value = "7";
      const shrinking = updateGridDimension("columns", input);
      await saveStarted;
      releaseSave();
      await shrinking;
      const offeredDuringPreload = !shortcutUndoNotification.hidden;
      releasePreload();
      await switching;
      return {
        offeredDuringPreload,
        switched: state.activeProfileId === destinationId,
        hidden: shortcutUndoNotification.hidden,
        pending: pendingLayoutUndo
      };
    } finally {
      preloadActiveIcons = originalPreload;
      saveProfileRecord = originalSave;
    }
  });
  expect(result).toEqual({ offeredDuringPreload: true, switched: true, hidden: true, pending: null });
});

test("grid Undo refuses once another tab changes the layout", async ({ liaPage, context }) => {
  await gridFixture(liaPage);
  await liaPage.locator("#settingsButton").click();
  await setColumns(liaPage, 7);
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Moved 1 shortcut");
  // Hovering pauses the five-second timer while the other tab writes.
  await liaPage.locator("#shortcutUndoNotification").hover();

  const other = await context.newPage();
  await other.goto(liaPage.url());
  await other.locator("#controlBar:not(.is-loading)").waitFor();
  await other.evaluate(async () => {
    await saveTiles(state.tiles.map((tile) => (tile.id === "grid-8" ? { ...tile, x: 5, y: 2 } : tile)));
  });
  await other.close();
  await expect.poll(() => liaPage.evaluate(() => state.tiles.find((tile) => tile.id === "grid-8").y)).toBe(2);
  const changed = await storedLayout(liaPage);

  await liaPage.locator("#shortcutUndoButton").click();
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Could not undo because the layout changed.");
  expect(await storedLayout(liaPage)).toEqual(changed);
});
