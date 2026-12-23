const { test, expect } = require("./fixtures.cjs");

// The selection chord: Cmd+Option on macOS, Ctrl+Alt elsewhere.
const PRIMARY = process.platform === "darwin" ? "Meta" : "Control";

// Shortcuts Lia moves to make room show an amber dot in the page where they
// moved, until they are touched, the action is undone, the user switches
// profiles, or the page reloads.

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
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
    dismissShortcutUndoNotification({ immediate: true });
  });
}

async function setColumns(page, value) {
  await page.locator("#columnsInput").evaluate((slider, value) => {
    slider.value = String(value);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    slider.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

const movedIds = (page) => page.locator(".tile.is-moved").evaluateAll((tiles) => tiles.map((tile) => tile.dataset.id).sort());

const cellsOf = (page, ...ids) => page.evaluate((ids) => ids.map((id) => {
  const { x, y } = state.tiles.find((tile) => tile.id === id);
  return [x, y];
}), ids);

const undoToast = (page) => page.locator("#shortcutUndoNotification");

async function center(page, id) {
  const box = await page.locator(`.tile[data-id="${id}"]`).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function drag(page, fromId, toId) {
  const from = await center(page, fromId);
  const to = await center(page, toId);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
}

async function chordSelect(page, ...ids) {
  await page.keyboard.down(PRIMARY);
  await page.keyboard.down("Alt");
  for (const id of ids) {
    const point = await center(page, id);
    await page.mouse.click(point.x, point.y);
  }
  await page.keyboard.up("Alt");
  await page.keyboard.up(PRIMARY);
}

async function turnOn(page, kind, rect) {
  await page.evaluate(async ({ kind, rect }) => {
    const key = `${kind}Widget`;
    await persistWidgetLayout({ [key]: { ...state[key], enabled: false, ...rect } });
    if (kind === "notes") {
      showNotesWidgetToggle.checked = true;
      await handleNotesVisibilityChange();
    } else {
      showSearchWidgetToggle.checked = true;
      await handleSearchVisibilityChange();
    }
  }, { kind, rect });
}

const position = (page, id) => page.evaluate((id) => {
  const { x, y } = state.tiles.find((tile) => tile.id === id);
  return [x, y];
}, id);

test("a grid shrink marks the shortcut it moved until Undo", async ({ liaPage }) => {
  await gridFixture(liaPage);
  await liaPage.locator("#settingsButton").click();
  await setColumns(liaPage, 7);
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Moved 1 shortcut");
  await expect.poll(() => movedIds(liaPage)).toEqual(["grid-7"]);
  const link = liaPage.locator('.tile[data-id="grid-7"] .tile-link');
  await expect(link).toHaveAttribute("aria-describedby", "tileMovedDescription");

  await liaPage.locator("#shortcutUndoButton").click();
  await expect.poll(() => movedIds(liaPage)).toEqual([]);
  await expect(link).not.toHaveAttribute("aria-describedby");
});

test("merged slider steps share one Undo that takes back all their marks", async ({ liaPage }) => {
  await gridFixture(liaPage);
  await liaPage.locator("#settingsButton").click();
  await setColumns(liaPage, 7);
  await setColumns(liaPage, 6);
  await expect.poll(() => movedIds(liaPage)).toEqual(["grid-6", "grid-7"]);
  await liaPage.locator("#shortcutUndoButton").click();
  await expect.poll(() => movedIds(liaPage)).toEqual([]);
});

test("the moved mark stays in its own page only, adds up, and clears when the shortcut is touched", async ({ liaPage, context, extensionId }) => {
  await gridFixture(liaPage);
  const other = await context.newPage();
  await other.goto(`chrome-extension://${extensionId}/newtab.html`);
  await other.locator("#controlBar:not(.is-loading)").waitFor();

  await liaPage.locator("#settingsButton").click();
  await setColumns(liaPage, 7);
  await expect.poll(() => movedIds(liaPage)).toEqual(["grid-7"]);
  await expect.poll(() => other.evaluate(() => state.settings.columns)).toBe(7);
  expect(await movedIds(other)).toEqual([]);
  await liaPage.keyboard.press("Escape");
  await expect(liaPage.locator("#settingsMenu")).toBeHidden();

  // A later move adds marks; grid-7 stays where the shrink put it.
  const shrunkTo = await position(liaPage, "grid-7");
  await turnOn(liaPage, "notes", { x: 0, y: 1, width: 2, height: 2 });
  await expect.poll(() => movedIds(liaPage)).toEqual(["grid-7", "grid-8", "grid-9"]);
  expect(await position(liaPage, "grid-7")).toEqual(shrunkTo);

  // Right-clicking counts as touching it, like a new mark.
  await liaPage.locator('.tile[data-id="grid-8"] .tile-link').click({ button: "right" });
  await liaPage.keyboard.press("Escape");
  await expect.poll(() => movedIds(liaPage)).toEqual(["grid-7", "grid-9"]);

  // Chord-selecting clears it too.
  await chordSelect(liaPage, "grid-9");
  await expect.poll(() => movedIds(liaPage)).toEqual(["grid-7"]);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  expect(await movedIds(liaPage)).toEqual([]);
  await other.close();
});

test("Undo takes back only the marks of the action it undoes", async ({ liaPage }) => {
  await gridFixture(liaPage);
  await turnOn(liaPage, "notes", { x: 0, y: 1, width: 2, height: 2 });
  await expect.poll(() => movedIds(liaPage)).toEqual(["grid-8", "grid-9"]);
  await liaPage.locator("#settingsButton").click();
  await setColumns(liaPage, 7);
  await expect.poll(() => movedIds(liaPage)).toEqual(["grid-7", "grid-8", "grid-9"]);
  await liaPage.locator("#shortcutUndoButton").click();
  await expect.poll(() => movedIds(liaPage)).toEqual(["grid-8", "grid-9"]);
});

test("swapping two shortcuts marks neither, also when one of them is selected", async ({ liaPage }) => {
  await gridFixture(liaPage);
  await drag(liaPage, "grid-8", "grid-9");
  await expect.poll(() => position(liaPage, "grid-8")).toEqual([1, 1]);
  expect(await movedIds(liaPage)).toEqual([]);
  await expect(undoToast(liaPage)).toBeHidden();

  await chordSelect(liaPage, "grid-10");
  await drag(liaPage, "grid-10", "grid-11");
  await expect.poll(() => position(liaPage, "grid-10")).toEqual([3, 1]);
  expect(await movedIds(liaPage)).toEqual([]);
});

test("a group drop marks the shortcuts it displaced, not the group, until Undo", async ({ liaPage }) => {
  await gridFixture(liaPage);
  await chordSelect(liaPage, "grid-8", "grid-9");
  // The group moves one cell right and one up, onto grid-1 and grid-2.
  await drag(liaPage, "grid-8", "grid-1");
  await expect.poll(() => position(liaPage, "grid-8")).toEqual([1, 0]);
  await expect.poll(() => movedIds(liaPage)).toEqual(["grid-1", "grid-2"]);
  await liaPage.locator("#shortcutUndoButton").click();
  await expect.poll(() => position(liaPage, "grid-8")).toEqual([0, 1]);
  expect(await movedIds(liaPage)).toEqual([]);
});

test("turning Notes or Search on moves the shortcuts it covered to the nearest empty cells, marks them, and offers no Undo", async ({ liaPage }) => {
  await gridFixture(liaPage);
  await turnOn(liaPage, "notes", { x: 0, y: 1, width: 2, height: 2 });
  await expect.poll(() => movedIds(liaPage)).toEqual(["grid-8", "grid-9"]);
  expect(await cellsOf(liaPage, "grid-8", "grid-9")).toEqual([[0, 3], [2, 2]]);
  await expect(undoToast(liaPage)).toBeHidden();

  await gridFixture(liaPage);
  await liaPage.evaluate(() => clearMovedShortcuts([...movedShortcutMarks]));
  await turnOn(liaPage, "search", { x: 0, y: 1, width: 4 });
  await expect.poll(() => movedIds(liaPage)).toEqual(["grid-10", "grid-11", "grid-8", "grid-9"]);
  expect(await cellsOf(liaPage, "grid-8", "grid-9", "grid-10", "grid-11")).toEqual([[0, 2], [1, 2], [2, 2], [4, 1]]);
  await expect(undoToast(liaPage)).toBeHidden();
});

test("turning Notes on in the setup step marks the shortcuts it covered", async ({ liaPage }) => {
  await gridFixture(liaPage);
  await liaPage.evaluate(async () => {
    await persistWidgetLayout({ notesWidget: { ...state.notesWidget, enabled: false, x: 0, y: 1, width: 2, height: 2 } });
    openOnboardingSetup();
    onboardingNotesToggle.checked = true;
    handleOnboardingPreviewChange();
    await applyOnboardingSetup();
  });
  await expect.poll(() => movedIds(liaPage)).toEqual(["grid-8", "grid-9"]);
  expect(await cellsOf(liaPage, "grid-8", "grid-9")).toEqual([[0, 3], [2, 2]]);
});

test("a widget resize marks the shortcuts it moved until Undo", async ({ liaPage }) => {
  await gridFixture(liaPage);
  await liaPage.evaluate(async () => {
    await persistWidgetLayout({
      tiles: [[0, 3], [1, 3], [7, 0]].map(([x, y], index) => ({
        id: `grid-${index}`, title: `Grid ${index}`, url: `https://grid-${index}.example/`,
        iconMode: "monogram", image: "", x, y
      })),
      notesWidget: { ...state.notesWidget, enabled: true, x: 0, y: 0, width: 3, height: 3 }
    });
    renderNotesWidget();
    renderTiles();
  });
  await liaPage.locator("#notesConfigButton").click();
  await liaPage.locator("#notesSizeField").getByRole("group", { name: "Height" })
    .getByRole("button", { name: "Increase height" }).click();
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect.poll(() => movedIds(liaPage)).toEqual(["grid-0", "grid-1"]);
  await liaPage.locator("#shortcutUndoButton").click();
  await expect.poll(() => movedIds(liaPage)).toEqual([]);
});

test("new dots are blue and moved dots amber, with a white ring, in both themes and with labels hidden", async ({ liaPage }) => {
  await gridFixture(liaPage);
  await liaPage.evaluate(() => markNewShortcuts(["grid-0"]));
  await liaPage.locator("#settingsButton").click();
  await setColumns(liaPage, 7);
  await expect.poll(() => movedIds(liaPage)).toEqual(["grid-7"]);
  const dot = (id) => liaPage.evaluate((id) => {
    const tile = document.querySelector(`.tile[data-id="${id}"]`);
    const style = document.body.classList.contains("hide-labels")
      ? getComputedStyle(tile.querySelector(".tile-link"), "::after")
      : getComputedStyle(tile.querySelector(".tile-title"), "::before");
    return [style.backgroundColor, style.boxShadow, style.width];
  }, id);
  for (const theme of ["light", "dark"]) {
    for (const showLabels of [true, false]) {
      await liaPage.evaluate(({ theme, showLabels }) => {
        state.settings.theme = theme;
        applyTheme();
        document.body.classList.toggle("hide-labels", !showLabels);
      }, { theme, showLabels });
      const [blue, ring, size] = await dot("grid-0");
      const [amber, amberRing, amberSize] = await dot("grid-7");
      expect(blue).toBe("rgb(47, 111, 237)");
      expect(amber).toBe("rgb(240, 180, 0)");
      expect(ring).toBe("rgb(255, 255, 255) 0px 0px 0px 1.5px");
      expect([amberRing, amberSize]).toEqual([ring, size]);
    }
  }
  // Blue wins if a tile ever carries both classes.
  await liaPage.evaluate(() => document.querySelector('.tile[data-id="grid-7"]').classList.add("is-new"));
  expect((await dot("grid-7"))[0]).toBe("rgb(47, 111, 237)");
});
