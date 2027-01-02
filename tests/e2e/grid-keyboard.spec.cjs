const { expect, test } = require("./fixtures.cjs");
const { problems, readActiveProfile } = require("./page-helpers.cjs");

// Puts shortcuts and widgets on a small grid. Names double as IDs.
async function seedGrid(page, tiles, { search = null, notes = null, columns = 7, rows = 5 } = {}) {
  await page.evaluate(async ({ tiles, search, notes, columns, rows }) => {
    Object.assign(state.settings, { columns, rows });
    const profile = sanitizeProfileRecord({
      ...state.activeProfile,
      settings: { ...state.activeProfile.settings, columns, rows },
      searchWidget: { ...state.activeProfile.searchWidget, enabled: Boolean(search), ...search },
      notesWidget: { ...state.activeProfile.notesWidget, enabled: Boolean(notes), ...notes },
      tiles: tiles.map(([id, x, y]) => ({ id, title: id, url: `https://${id}.example/`, x, y }))
    }, state.activeProfileId);
    await persistWidgetLayout({
      columns, rows, tiles: profile.tiles, searchWidget: profile.searchWidget, notesWidget: profile.notesWidget
    });
    updateGridLayout();
    renderTiles();
    renderSearchWidget();
    renderNotesWidget();
    document.activeElement?.blur();
  }, { tiles, search, notes, columns, rows });
}

const link = (page, id) => page.locator(`.tile[data-id="${id}"] .tile-link`);
const details = (page, id) => page.locator(`.tile[data-id="${id}"] .tile-edit`);
const cells = async (page) => Object.fromEntries((await readActiveProfile(page)).tiles.map(({ id, x, y }) => [id, [x, y]]));

// Holds Shift, presses the arrows, and lets go.
async function move(page, ...arrows) {
  await page.keyboard.down("Shift");
  for (const arrow of arrows) await page.keyboard.press(arrow);
  await page.keyboard.up("Shift");
}

const GRID = [["alpha", 0, 1], ["beta", 2, 1], ["gamma", 5, 1], ["delta", 1, 3]];

test("the grid is two Tab stops, and arrows go between shortcuts", async ({ liaPage }) => {
  await seedGrid(liaPage, GRID);
  await liaPage.keyboard.press("ArrowDown");
  await expect(link(liaPage, "alpha")).toBeFocused();
  await liaPage.keyboard.press("ArrowRight");
  await expect(link(liaPage, "beta")).toBeFocused();
  await expect(link(liaPage, "beta").locator(".icon-art")).not.toHaveCSS("outline-style", "none");
  await liaPage.keyboard.press("End");
  await expect(link(liaPage, "gamma")).toBeFocused();
  await liaPage.keyboard.press("ArrowRight");
  await expect(link(liaPage, "gamma"), "the edge keeps focus").toBeFocused();
  await liaPage.keyboard.press("ArrowDown");
  await expect(link(liaPage, "delta")).toBeFocused();

  await liaPage.keyboard.press("Tab");
  await expect(details(liaPage, "delta")).toBeFocused();
  await liaPage.keyboard.press("Tab");
  await expect(liaPage.locator("#shortcutList :focus")).toHaveCount(0);
  await liaPage.keyboard.press("Shift+Tab");
  await expect(details(liaPage, "delta")).toBeFocused();
  await liaPage.keyboard.press("Enter");
  await expect(liaPage.locator("#tileDialog")).toBeVisible();
  await liaPage.keyboard.press("Escape");
  await expect(details(liaPage, "delta")).toBeFocused();
});

test("Search and Notes keep their arrows, except in an empty search box", async ({ liaPage }) => {
  await seedGrid(liaPage, GRID, { search: { x: 1, y: 0, width: 5 }, notes: { x: 3, y: 2, width: 3, height: 2 } });
  const input = liaPage.locator("#searchInput");
  await input.fill("git");
  for (const key of ["ArrowDown", "ArrowUp", "ArrowLeft", "Shift+ArrowDown"]) {
    await liaPage.keyboard.press(key);
    await expect(input).toBeFocused();
  }
  await input.fill("");
  await liaPage.keyboard.press("ArrowDown");
  await expect(link(liaPage, "beta")).toBeFocused();

  const before = await cells(liaPage);
  const note = liaPage.locator("#notesInput");
  await note.fill("one\ntwo");
  await liaPage.keyboard.press("ArrowUp");
  await liaPage.keyboard.press("Shift+ArrowRight");
  await expect(note).toBeFocused();
  expect(await cells(liaPage)).toEqual(before);
});

test("Shift with arrows moves and swaps, saves once on release, and keeps focus", async ({ liaPage }) => {
  await seedGrid(liaPage, GRID);
  await link(liaPage, "alpha").focus();
  await liaPage.evaluate(() => {
    window.layoutWrites = 0;
    chrome.storage.onChanged.addListener((changes) => {
      if (Object.keys(changes).some((key) => key.startsWith("liaProfile:v2:"))) window.layoutWrites += 1;
    });
  });
  await liaPage.keyboard.down("Shift");
  await liaPage.keyboard.press("ArrowRight");
  await liaPage.keyboard.press("ArrowRight");
  await expect(liaPage.locator("#gridKeyStatus")).toContainText("alpha: row 2, column 3, swaps with beta.");
  expect((await cells(liaPage)).alpha).toEqual([0, 1]);
  await liaPage.keyboard.up("Shift");
  await expect.poll(() => cells(liaPage)).toEqual({ alpha: [2, 1], beta: [0, 1], gamma: [5, 1], delta: [1, 3] });
  await expect(link(liaPage, "alpha")).toBeFocused();
  await expect(liaPage.locator("#gridKeyStatus")).toHaveText("Swapped alpha with beta.");
  await expect(liaPage.locator(".tile.is-moved")).toHaveCount(0);
  await expect(liaPage.locator(".tile.dragging, .tile.will-move")).toHaveCount(0);
  expect(await liaPage.evaluate(() => window.layoutWrites)).toBe(1);
});

test("Escape, Tab, and losing the window put a held shortcut back", async ({ liaPage }) => {
  await seedGrid(liaPage, GRID);
  const before = await cells(liaPage);
  for (const cancel of [
    () => liaPage.keyboard.press("Escape"),
    () => liaPage.keyboard.press("Tab"),
    () => liaPage.evaluate(() => dispatchEvent(new Event("blur")))
  ]) {
    await link(liaPage, "alpha").focus();
    await liaPage.keyboard.down("Shift");
    await liaPage.keyboard.press("ArrowDown");
    await expect(liaPage.locator(".tile.is-keyboard-held")).toHaveCount(1);
    await cancel();
    await liaPage.keyboard.up("Shift");
    await expect(liaPage.locator(".tile.dragging")).toHaveCount(0);
    await expect(liaPage.locator("#gridKeyStatus")).toHaveText("Move canceled.");
    expect(await cells(liaPage)).toEqual(before);
  }
});

test("a selection moves together, marks nothing, and undoes from the keyboard", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 1], ["beta", 1, 1], ["gamma", 1, 2]]);
  await link(liaPage, "alpha").focus();
  const chord = process.platform === "darwin" ? "Meta+Alt+Enter" : "Control+Alt+Enter";
  await liaPage.keyboard.press(chord);
  await liaPage.keyboard.press("ArrowRight");
  await liaPage.keyboard.press(chord);
  await liaPage.keyboard.down("Shift");
  await liaPage.keyboard.press("ArrowDown");
  await expect(liaPage.locator(".tile.is-keyboard-held")).toHaveCount(2);
  await expect(liaPage.locator(".tile.will-move")).toHaveCount(0);
  await liaPage.keyboard.up("Shift");
  await expect.poll(() => cells(liaPage)).toEqual({ alpha: [0, 2], beta: [1, 2], gamma: [1, 1] });
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeVisible();
  await expect(liaPage.locator(".tile.is-moved")).toHaveCount(0);
  await expect(liaPage.locator("#selectionCount")).toHaveText("2 selected");
  await liaPage.keyboard.press(process.platform === "darwin" ? "Meta+Z" : "Control+Z");
  await expect.poll(() => cells(liaPage)).toEqual({ alpha: [0, 1], beta: [1, 1], gamma: [1, 2] });
  await expect(link(liaPage, "beta")).toBeFocused();
});

test("held items pass over what blocks them, and Search and Notes move too", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 3, 1]], {
    search: { x: 1, y: 0, width: 5 }, notes: { x: 0, y: 3, width: 2, height: 2 }
  });
  await link(liaPage, "alpha").focus();
  await move(liaPage, "ArrowRight");
  await expect.poll(async () => (await cells(liaPage)).alpha).toEqual([6, 0]);

  await liaPage.locator("#searchConfigButton").focus();
  await move(liaPage, "ArrowDown");
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget).toMatchObject({ x: 1, y: 1 });
  await expect.poll(async () => (await cells(liaPage)).beta).toEqual([3, 0]);
  await expect(liaPage.locator(".tile.is-moved")).toHaveCount(0);
  await expect(liaPage.locator("#searchConfigButton")).toBeFocused();

  await liaPage.locator("#notesConfigButton").focus();
  await move(liaPage, "ArrowRight", "ArrowRight");
  await expect.poll(async () => (await readActiveProfile(liaPage)).notesWidget).toMatchObject({ x: 2, y: 3 });
});

test("quick presses while a move saves all count, and a failed save puts it back", async ({ liaPage }) => {
  await seedGrid(liaPage, GRID);
  await link(liaPage, "alpha").focus();
  await move(liaPage, "ArrowDown");
  await move(liaPage, "ArrowDown");
  await liaPage.keyboard.press("ArrowRight");
  await expect(link(liaPage, "delta")).toBeFocused();
  await expect.poll(async () => (await cells(liaPage)).alpha).toEqual([0, 3]);

  await liaPage.evaluate(() => {
    storageSetItems = async () => { throw namedError("StorageError", "Synthetic move failure"); };
  });
  await link(liaPage, "alpha").focus();
  await move(liaPage, "ArrowUp");
  await expect(problems(liaPage)).toHaveCount(1);
  await expect(link(liaPage, "alpha")).toBeFocused();
  expect((await cells(liaPage)).alpha).toEqual([0, 3]);
  await expect(liaPage.locator(".tile.dragging")).toHaveCount(0);
  await expect(liaPage.locator("#gridKeyStatus")).toHaveText("Back where it was.");
});

test("a mouse press while a shortcut is held only puts it back", async ({ liaPage, context }) => {
  await seedGrid(liaPage, GRID);
  const before = await cells(liaPage);
  const pages = context.pages().length;
  for (const [target, button] of [
    [link(liaPage, "gamma"), "left"], [link(liaPage, "gamma"), "middle"],
    [details(liaPage, "gamma"), "left"], [liaPage.locator("#settingsButton"), "left"]
  ]) {
    await link(liaPage, "alpha").focus();
    await liaPage.keyboard.down("Shift");
    await liaPage.keyboard.press("ArrowDown");
    await expect(liaPage.locator(".tile.is-keyboard-held")).toHaveCount(1);
    await target.click({ button });
    await liaPage.keyboard.up("Shift");
    await expect(liaPage.locator("#gridKeyStatus")).toHaveText("Move canceled.");
    await expect(liaPage.locator(".tile.dragging")).toHaveCount(0);
    await expect(liaPage.locator("dialog[open]")).toHaveCount(0);
    await expect(liaPage.locator("#settingsMenu")).toBeHidden();
  }
  expect(context.pages()).toHaveLength(pages);
  expect(await cells(liaPage)).toEqual(before);
  await details(liaPage, "gamma").click();
  await expect(liaPage.locator("#tileDialog"), "the next click works").toBeVisible();
});

test("a key waiting for a save does not take over a mouse drag", async ({ liaPage }) => {
  await seedGrid(liaPage, GRID);
  await liaPage.evaluate(() => {
    const save = storageSetItems;
    const released = new Promise((resolve) => { window.releaseSave = resolve; });
    storageSetItems = async (...args) => { await released; return save(...args); };
  });
  const box = await link(liaPage, "gamma").locator(".icon-art").boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await link(liaPage, "alpha").focus();
  await move(liaPage, "ArrowDown");
  await liaPage.keyboard.down("Shift");
  await liaPage.keyboard.press("ArrowDown");
  await liaPage.mouse.move(x, y);
  await liaPage.mouse.down();
  await liaPage.mouse.move(x + 20, y + 20, { steps: 3 });
  await liaPage.evaluate(() => window.releaseSave());
  await expect.poll(async () => (await cells(liaPage)).alpha).toEqual([0, 2]);
  await expect(liaPage.locator('.tile.dragging[data-id="gamma"]:not(.is-keyboard-held)')).toHaveCount(1);
  await liaPage.mouse.move(x, y);
  await liaPage.mouse.up();
  await liaPage.keyboard.up("Shift");
  expect(await cells(liaPage)).toEqual({ alpha: [0, 2], beta: [2, 1], gamma: [5, 1], delta: [1, 3] });
});

test("a grid larger than the window scrolls to the focused and the held shortcut", async ({ liaPage }) => {
  await seedGrid(liaPage, [["near", 0, 0], ["far", 24, 0]], { columns: 25, rows: 25 });
  await liaPage.keyboard.press("ArrowDown");
  await liaPage.keyboard.press("ArrowRight");
  await expect(link(liaPage, "far")).toBeInViewport({ ratio: 1 });
  await liaPage.keyboard.down("Shift");
  for (let index = 0; index < 20; index += 1) await liaPage.keyboard.press("ArrowDown");
  await expect(link(liaPage, "far")).toBeInViewport({ ratio: 1 });
  await liaPage.keyboard.up("Shift");
  await expect.poll(async () => (await cells(liaPage)).far).toEqual([24, 20]);
});

test("holding an arrow on a larger grid keeps the focused and the held shortcut in view", async ({ liaPage }) => {
  await seedGrid(liaPage, Array.from({ length: 24 }, (_, y) => [`row-${y}`, 0, y]), { columns: 25, rows: 25 });
  // Each repeat leaves too little time for a smooth scroll to catch up, so the
  // target cell is checked in the same task as the press.
  const hiddenSteps = (shiftKey, key, count) => liaPage.evaluate(async ({ shiftKey, key, count }) => {
    const hidden = [];
    for (let index = 0; index < count; index += 1) {
      document.activeElement.dispatchEvent(new KeyboardEvent("keydown", {
        key, shiftKey, repeat: index > 0, bubbles: true, cancelable: true
      }));
      const { cell, gap } = gridMetrics();
      const y = keyboardDrag() ? keyboardDrag().held.place.y : findTile(document.activeElement.closest(".tile").dataset.id).y;
      const top = grid.getBoundingClientRect().top + y * (cell + gap);
      const board = boardWrap.getBoundingClientRect();
      if (index && (top < board.top || top + cell > board.top + boardWrap.clientHeight)) hidden.push(y);
      await new Promise((resolve) => { setTimeout(resolve, 33); });
    }
    return hidden;
  }, { shiftKey, key, count });
  await link(liaPage, "row-0").focus();
  expect(await hiddenSteps(false, "ArrowDown", 23)).toEqual([]);
  await expect(link(liaPage, "row-23")).toBeFocused();
  expect(await hiddenSteps(true, "ArrowUp", 23)).toEqual([]);
  await liaPage.keyboard.press("Escape");
});

test("quick jumps, a cancel, and a failed save all keep focus in view on a larger grid", async ({ liaPage }) => {
  await seedGrid(liaPage, [["near", 0, 0], ["far", 24, 0]], { columns: 25, rows: 25 });
  await link(liaPage, "near").focus();
  await liaPage.keyboard.press("End");
  await liaPage.waitForTimeout(100);
  await liaPage.keyboard.press("Home");
  // A scroll still under way would carry on past this.
  await liaPage.waitForTimeout(700);
  await expect(link(liaPage, "near")).toBeInViewport({ ratio: 0.99 });

  const holdDown = async () => {
    await liaPage.keyboard.down("Shift");
    for (let index = 0; index < 20; index += 1) await liaPage.keyboard.press("ArrowDown");
    expect(await liaPage.evaluate(() => boardWrap.scrollTop)).toBeGreaterThan(500);
  };
  await holdDown();
  await liaPage.keyboard.press("Escape");
  await liaPage.keyboard.up("Shift");
  await expect(link(liaPage, "near")).toBeInViewport({ ratio: 0.99 });

  await liaPage.evaluate(() => {
    storageSetItems = async () => { throw namedError("StorageError", "Synthetic move failure"); };
  });
  await holdDown();
  await liaPage.keyboard.up("Shift");
  await expect(problems(liaPage)).toHaveCount(1);
  await expect(link(liaPage, "near")).toBeInViewport({ ratio: 0.99 });
});

test("moving a selection wider than the window keeps the focused shortcut in view", async ({ liaPage }) => {
  await seedGrid(liaPage, Array.from({ length: 20 }, (_, x) => [`col-${x}`, x, 0]), { columns: 25, rows: 8 });
  await liaPage.evaluate(() => setSelection(new Set(state.tiles.map(({ id }) => id))));
  await link(liaPage, "col-19").focus();
  await liaPage.keyboard.down("Shift");
  await liaPage.keyboard.press("ArrowRight");
  await expect(liaPage.locator(".tile.is-keyboard-held")).toHaveCount(20);
  await expect(link(liaPage, "col-19")).toBeInViewport({ ratio: 0.99 });
  await liaPage.keyboard.press("Escape");
  await liaPage.keyboard.up("Shift");
});

test("profiles reorder from a handle, and the menu keeps focus there", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    state.profilesEnabled = true;
    updateProfilesVisibility();
    await handleAddProfile();
    await handleAddProfile();
  });
  await liaPage.locator("#profilesButton").click();
  const ids = () => liaPage.evaluate(() => state.profiles.map(({ id }) => id));
  const [first, second, third] = await ids();
  await liaPage.locator(".profile-drag-handle").first().focus();
  await liaPage.keyboard.down("Shift");
  await liaPage.keyboard.press("ArrowDown");
  await liaPage.keyboard.press("Escape");
  await liaPage.keyboard.up("Shift");
  await expect(liaPage.locator("#profilesMenu")).toBeVisible();
  await expect(liaPage.locator(".profile-row.is-settling")).toHaveCount(0);
  expect(await ids()).toEqual([first, second, third]);

  await liaPage.locator(".profile-drag-handle").first().focus();
  await move(liaPage, "ArrowDown", "ArrowDown");
  await expect.poll(ids).toEqual([second, third, first]);
  await expect(liaPage.locator(".profile-drag-handle").nth(2)).toBeFocused();
});

test("a mouse drag leaves no focus on the shortcut", async ({ liaPage }) => {
  await seedGrid(liaPage, GRID);
  const box = await link(liaPage, "gamma").locator(".icon-art").boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  await liaPage.mouse.move(x, y);
  await liaPage.mouse.down();
  await liaPage.mouse.move(x, y - stride, { steps: 5 });
  await liaPage.mouse.up();
  await expect.poll(async () => (await cells(liaPage)).gamma).toEqual([5, 0]);
  expect(await liaPage.evaluate(() => document.activeElement === document.body)).toBe(true);
});

test("another tab's rename cancels a held profile and keeps focus on its handle", async ({ liaPage, context }) => {
  await liaPage.evaluate(async () => {
    state.profilesEnabled = true;
    updateProfilesVisibility();
    await handleAddProfile();
  });
  const other = await context.newPage();
  await other.goto(liaPage.url());
  await other.locator("#controlBar:not(.is-loading)").waitFor();
  await liaPage.bringToFront();
  await liaPage.locator("#profilesButton").click();
  const id = await liaPage.evaluate(() => state.profiles[0].id);
  const handle = liaPage.locator(`.profile-row[data-profile-id="${id}"] .profile-drag-handle`);
  await handle.focus();
  await liaPage.keyboard.down("Shift");
  await liaPage.keyboard.press("ArrowDown");
  await expect(liaPage.locator(".profile-row.is-lifted")).toHaveCount(1);
  await other.evaluate(async (profileId) => {
    const index = (await chrome.storage.local.get("liaProfilesIndex:v3"))["liaProfilesIndex:v3"];
    const profiles = index.profiles || index;
    profiles.find((profile) => profile.id === profileId).name = "Renamed elsewhere";
    await chrome.storage.local.set({ "liaProfilesIndex:v3": index });
  }, id);
  await expect(liaPage.locator(`.profile-row[data-profile-id="${id}"]`)).toContainText("Renamed elsewhere");
  await expect(liaPage.locator("#gridKeyStatus")).toHaveText("Move canceled.");
  await expect(handle).toBeFocused();
  await liaPage.keyboard.up("Shift");
});
