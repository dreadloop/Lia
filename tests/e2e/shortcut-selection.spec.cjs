const { test, expect } = require("./fixtures.cjs");
const { readActiveProfile } = require("./page-helpers.cjs");

// Holding the selection chord (Cmd+Option on macOS, Ctrl+Alt elsewhere)
// selects shortcuts; a plain drag from a selected shortcut moves the group.
// Headless Chromium reports the host platform, so the chord follows it.
const PRIMARY = process.platform === "darwin" ? "Meta" : "Control";

// Lays out shortcuts named by ID at [column, row] offsets from the row below
// Search, and returns that origin cell.
async function seedGrid(page, layout) {
  return page.evaluate(async (layout) => {
    const search = defaultSearchPosition(state.settings);
    const origin = { x: search.x, y: search.y + 1 };
    const tiles = layout.map(([id, dx, dy]) => ({
      id, title: id, url: `https://${id}.example/`, iconMode: "monogram",
      x: origin.x + dx, y: origin.y + dy
    }));
    await saveTiles(tiles);
    renderTiles();
    return origin;
  }, layout);
}

async function center(page, id) {
  const box = await page.locator(`.tile[data-id="${id}"]`).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function stride(page) {
  return page.evaluate(() => state.layout.cell + state.layout.gap);
}

async function holdChord(page, { shift = false } = {}) {
  await page.keyboard.down(PRIMARY);
  await page.keyboard.down("Alt");
  if (shift) await page.keyboard.down("Shift");
}

async function releaseChord(page, { shift = false } = {}) {
  if (shift) await page.keyboard.up("Shift");
  await page.keyboard.up("Alt");
  await page.keyboard.up(PRIMARY);
}

async function chordClick(page, ...ids) {
  await holdChord(page);
  for (const id of ids) {
    const point = await center(page, id);
    await page.mouse.click(point.x, point.y);
  }
  await releaseChord(page);
}

async function drag(page, from, to, { steps = 8, beforeRelease } = {}) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  if (beforeRelease) await beforeRelease();
  await page.mouse.up();
}

async function selectedIds(page) {
  return page.locator(".tile.is-selected").evaluateAll((tiles) => tiles.map((tile) => tile.dataset.id).sort());
}

async function storedPositions(page) {
  const profile = await readActiveProfile(page);
  return Object.fromEntries(profile.tiles.map(({ id, x, y }) => [id, [x, y]]));
}

function shifted(origin, cells) {
  return Object.fromEntries(Object.entries(cells).map(([id, [dx, dy]]) => [id, [origin.x + dx, origin.y + dy]]));
}

test("holding the chord arms every shortcut, and a chord click toggles one without opening it", async ({ liaPage, context }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0], ["gamma", 2, 0]]);
  const startUrl = liaPage.url();
  const boardWrap = liaPage.locator(".board-wrap");
  const betaMark = liaPage.locator('.tile[data-id="beta"] .tile-select-mark');

  await liaPage.mouse.move(5, 5);
  await holdChord(liaPage);
  await expect(boardWrap).toHaveClass(/is-selection-armed/);
  await expect(boardWrap).toHaveCSS("cursor", "crosshair");
  await expect(betaMark).toHaveCSS("opacity", "1");

  for (const id of ["alpha", "gamma"]) {
    const point = await center(liaPage, id);
    await liaPage.mouse.click(point.x, point.y);
  }
  // The details button belongs to the shortcut: a chord click selects too.
  const betaTile = liaPage.locator('.tile[data-id="beta"]');
  await betaTile.hover();
  await betaTile.locator(".tile-edit").click({ modifiers: [PRIMARY, "Alt"] });
  await expect.poll(() => selectedIds(liaPage)).toEqual(["alpha", "beta", "gamma"]);
  await expect(liaPage.locator("#selectionStatus")).toHaveText("3 shortcuts selected");
  await expect(liaPage.locator("#selectionBar")).toBeVisible();
  await expect(liaPage.locator("#selectionCount")).toHaveText("3 selected");

  const alpha = await center(liaPage, "alpha");
  await liaPage.mouse.click(alpha.x, alpha.y);
  await expect.poll(() => selectedIds(liaPage)).toEqual(["beta", "gamma"]);
  await expect(liaPage.locator("#selectionStatus")).toHaveText("2 shortcuts selected");
  await releaseChord(liaPage);

  // Releasing keeps the selection but hides the empty circles.
  await expect(boardWrap).not.toHaveClass(/is-selection-armed/);
  await expect(liaPage.locator('.tile[data-id="alpha"] .tile-select-mark')).toHaveCSS("opacity", "0");
  await expect(betaMark).toHaveCSS("opacity", "1");
  await expect(liaPage.locator('.tile[data-id="beta"] .tile-link')).toHaveAttribute("aria-describedby", "tileSelectedDescription");
  expect(await selectedIds(liaPage)).toEqual(["beta", "gamma"]);
  expect(liaPage.url()).toBe(startUrl);
  expect(context.pages()).toHaveLength(1);
  await expect(liaPage.locator("#tileDialog")).not.toHaveAttribute("open", "");
});

test("a chord box replaces the selection, Shift adds to it, and widgets are never selected", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0], ["gamma", 2, 0], ["delta", 0, 1], ["epsilon", 1, 1]]);
  const size = await stride(liaPage);
  await chordClick(liaPage, "gamma");

  // The box starts on top of a shortcut and still draws a box.
  const alpha = await center(liaPage, "alpha");
  const epsilon = await center(liaPage, "epsilon");
  await holdChord(liaPage);
  await drag(liaPage, alpha, epsilon, {
    beforeRelease: async () => {
      await expect(liaPage.locator("#selectionMarquee")).toBeVisible();
      expect(await selectedIds(liaPage)).toEqual(["alpha", "beta", "delta", "epsilon"]);
    }
  });
  await releaseChord(liaPage);
  await expect(liaPage.locator("#selectionMarquee")).toBeHidden();
  expect(await selectedIds(liaPage)).toEqual(["alpha", "beta", "delta", "epsilon"]);
  await expect(liaPage.locator("#selectionStatus")).toHaveText("4 shortcuts selected");

  // Shift adds; the box also crosses Search, which is never selected.
  const gamma = await center(liaPage, "gamma");
  await holdChord(liaPage, { shift: true });
  await drag(liaPage, { x: gamma.x + size / 3, y: gamma.y - size * 1.2 }, { x: gamma.x, y: gamma.y });
  await releaseChord(liaPage, { shift: true });
  expect(await selectedIds(liaPage)).toEqual(["alpha", "beta", "delta", "epsilon", "gamma"]);
  await expect(liaPage.locator("#searchWidget")).not.toHaveClass(/is-selected/);
  await expect(liaPage.locator(".is-selected")).toHaveCount(5);
});

test("a chord click on empty space ends the selection, but not with Shift or on a widget", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator(".settings-row").filter({ hasText: "Notes" }).locator("label.switch").click();
  await liaPage.keyboard.press("Escape");
  await expect(liaPage.locator("#notesWidget")).toBeVisible();
  const size = await stride(liaPage);
  const alpha = await center(liaPage, "alpha");
  const beta = await center(liaPage, "beta");
  const empty = { x: alpha.x, y: alpha.y + size };
  expect(await liaPage.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)
    .closest(".board-wrap") && !document.elementFromPoint(x, y).closest(".tile, .search-widget, .notes-widget")), empty)).toBe(true);
  await chordClick(liaPage, "alpha", "beta");

  await holdChord(liaPage, { shift: true });
  await liaPage.mouse.click(empty.x, empty.y);
  await releaseChord(liaPage, { shift: true });
  expect(await selectedIds(liaPage)).toEqual(["alpha", "beta"]);

  await holdChord(liaPage);
  for (const id of ["#searchWidget", "#notesWidget"]) {
    const box = await liaPage.locator(id).boundingBox();
    await liaPage.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    expect(await selectedIds(liaPage)).toEqual(["alpha", "beta"]);
  }

  await liaPage.mouse.click(empty.x, empty.y);
  expect(await selectedIds(liaPage)).toEqual([]);
  await expect(liaPage.locator("#selectionBar")).toBeHidden();
  await expect(liaPage.locator("#selectionStatus")).toHaveText("Selection cleared");

  // The keys are still held, so the next click starts a new selection.
  await expect(liaPage.locator(".board-wrap")).toHaveClass(/is-selection-armed/);
  await liaPage.mouse.click(beta.x, beta.y);
  expect(await selectedIds(liaPage)).toEqual(["beta"]);
  await releaseChord(liaPage);
});

test("a drag or pan that ends where it started keeps the selection", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0], ["gamma", 3, 1]]);
  const before = await storedPositions(liaPage);
  const size = await stride(liaPage);
  await chordClick(liaPage, "alpha", "beta");
  const alpha = await center(liaPage, "alpha");
  await drag(liaPage, alpha, { x: alpha.x + size * 2, y: alpha.y + size }, {
    beforeRelease: () => liaPage.mouse.move(alpha.x, alpha.y, { steps: 8 })
  });
  await expect(liaPage.locator(".tile.is-dragging")).toHaveCount(0);
  expect(await selectedIds(liaPage)).toEqual(["alpha", "beta"]);
  expect(await storedPositions(liaPage)).toEqual(before);

  const empty = { x: alpha.x + size * 4, y: alpha.y + size * 2 };
  await drag(liaPage, empty, { x: empty.x - size, y: empty.y }, {
    beforeRelease: () => liaPage.mouse.move(empty.x, empty.y, { steps: 8 })
  });
  expect(await selectedIds(liaPage)).toEqual(["alpha", "beta"]);
  await expect(liaPage.locator("#selectionBar")).toBeVisible();
});

test("a plain click ends the selection and otherwise does what it always does", async ({ liaPage, context }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0], ["gamma", 2, 0]]);
  const gamma = await center(liaPage, "gamma");

  await chordClick(liaPage, "alpha");
  const grid = await liaPage.locator("#grid").boundingBox();
  await liaPage.mouse.click(grid.x + 10, gamma.y);
  expect(await selectedIds(liaPage)).toEqual([]);
  await expect(liaPage.locator("#selectionBar")).toBeHidden();
  await expect(liaPage.locator("#selectionStatus")).toHaveText("Selection cleared");

  await chordClick(liaPage, "alpha");
  await liaPage.keyboard.press("Escape");
  expect(await selectedIds(liaPage)).toEqual([]);

  // A modifier click on an unselected shortcut opens its background tab.
  await chordClick(liaPage, "alpha", "beta");
  const backgroundTab = context.waitForEvent("page");
  await liaPage.locator('.tile[data-id="gamma"] .tile-link').click({ modifiers: [PRIMARY] });
  await backgroundTab;
  expect(await selectedIds(liaPage)).toEqual([]);

  // A plain click on a selected shortcut opens it.
  await chordClick(liaPage, "alpha", "beta");
  const opened = liaPage.waitForRequest("https://beta.example/");
  const beta = await center(liaPage, "beta");
  await liaPage.mouse.click(beta.x, beta.y);
  await opened;
});

test("dragging a selected shortcut moves the group, previews every target, and Undo puts it back", async ({ liaPage }) => {
  // Row: alpha beta _ gamma delta. Moving alpha and beta three cells right
  // lands on gamma and delta, which take the two vacated cells.
  const origin = await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0], ["gamma", 3, 0], ["delta", 4, 0], ["bystander", 0, 1]]);
  const size = await stride(liaPage);
  const before = await storedPositions(liaPage);
  await chordClick(liaPage, "alpha", "beta");

  const alpha = await center(liaPage, "alpha");
  await drag(liaPage, alpha, { x: alpha.x + size * 3, y: alpha.y }, {
    beforeRelease: async () => {
      await expect(liaPage.locator("#groupDropPreview > span:not([hidden])")).toHaveCount(2);
      await expect(liaPage.locator("#groupDropPreview")).not.toHaveClass(/is-invalid/);
      // Each member lands as a slot the size of its icon.
      const icon = await liaPage.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--icon").trim());
      expect(await liaPage.locator("#groupDropPreview > span").first()
        .evaluate((span) => [getComputedStyle(span).width, getComputedStyle(span).height]))
        .toEqual([icon, icon]);
      await expect(liaPage.locator(".tile.will-move")).toHaveCount(2);
      await expect(liaPage.locator(".tile.dragging")).toHaveCount(2);
    }
  });

  const moved = shifted(origin, { alpha: [3, 0], beta: [4, 0], gamma: [0, 0], delta: [1, 0], bystander: [0, 1] });
  await expect.poll(() => storedPositions(liaPage)).toEqual(moved);
  await expect(liaPage.locator("#groupDropPreview > span")).toHaveCount(0);
  expect(await selectedIds(liaPage)).toEqual(["alpha", "beta"]);
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Moved 2 shortcuts and 2 others");
  // The toast sits above the selection bar instead of covering it.
  const toast = await liaPage.locator("#shortcutUndoNotification").boundingBox();
  const bar = await liaPage.locator("#selectionBar").boundingBox();
  expect(toast.y + toast.height).toBeLessThanOrEqual(bar.y);

  await liaPage.evaluate(() => {
    globalThis.undoTransformTransitions = [];
    shortcutList.addEventListener("transitionrun", (event) => {
      if (event.target.matches(".tile") && event.propertyName === "transform") {
        globalThis.undoTransformTransitions.push(event.target.dataset.id);
      }
    });
  });
  await liaPage.locator("#shortcutUndoButton").click();
  await expect.poll(() => storedPositions(liaPage)).toEqual(before);
  expect(await selectedIds(liaPage)).toEqual(["alpha", "beta"]);
  // Every shortcut slides back from the moved layout, not just the group.
  await expect.poll(() => liaPage.evaluate(() => [...new Set(globalThis.undoTransformTransitions)].sort()))
    .toEqual(["alpha", "beta", "delta", "gamma"]);
  await expect.poll(async () => (await center(liaPage, "alpha")).x).toBeCloseTo(alpha.x, 0);
});

test("a selected shortcut dropped forward on another slides the displaced shortcut", async ({ liaPage }) => {
  const origin = await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
  const size = await stride(liaPage);
  await chordClick(liaPage, "alpha");
  const alpha = await center(liaPage, "alpha");
  await drag(liaPage, alpha, { x: alpha.x + size, y: alpha.y }, {
    beforeRelease: async () => {
      await liaPage.evaluate(() => {
        globalThis.selectedSwapTransitions = [];
        shortcutList.addEventListener("transitionrun", (event) => {
          if (event.target.matches(".tile") && event.propertyName === "transform") {
            globalThis.selectedSwapTransitions.push(event.target.dataset.id);
          }
        });
      });
    }
  });
  await expect.poll(() => liaPage.evaluate(() => globalThis.selectedSwapTransitions)).toContain("beta");
  await expect.poll(() => storedPositions(liaPage)).toEqual(shifted(origin, { alpha: [1, 0], beta: [0, 0] }));
});

test("a group move into empty cells offers no Undo", async ({ liaPage }) => {
  const origin = await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
  const size = await stride(liaPage);
  await chordClick(liaPage, "alpha", "beta");
  const alpha = await center(liaPage, "alpha");
  await drag(liaPage, alpha, { x: alpha.x + size * 2, y: alpha.y + size });
  await expect.poll(() => storedPositions(liaPage)).toEqual(shifted(origin, { alpha: [2, 1], beta: [3, 1] }));
  // The toast would appear after the save resolves, so wait for the whole move.
  await liaPage.evaluate(() => state.groupMoveOperation);
  expect(await selectedIds(liaPage)).toEqual(["alpha", "beta"]);
  // Checked once: a retrying assertion would also pass after the toast's own timeout.
  expect(await liaPage.locator("#shortcutUndoNotification").isHidden()).toBe(true);
});

test("a group drop off the grid or onto Search snaps back without saving", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
  const size = await stride(liaPage);
  const before = await storedPositions(liaPage);
  await chordClick(liaPage, "alpha", "beta");

  const alpha = await center(liaPage, "alpha");
  // One row up puts both shortcuts on Search.
  await drag(liaPage, alpha, { x: alpha.x, y: alpha.y - size }, {
    beforeRelease: () => expect(liaPage.locator("#groupDropPreview")).toHaveClass(/is-invalid/)
  });
  await expect.poll(async () => (await center(liaPage, "alpha")).y).toBeCloseTo(alpha.y, 0);
  expect(await storedPositions(liaPage)).toEqual(before);

  // Far enough right that beta would leave the grid while alpha stays on it.
  const columns = await liaPage.evaluate(() => state.settings.columns);
  const origin = await liaPage.evaluate(() => defaultSearchPosition(state.settings));
  const toEdge = columns - 1 - origin.x;
  await drag(liaPage, alpha, { x: alpha.x + size * toEdge, y: alpha.y }, {
    beforeRelease: () => expect(liaPage.locator("#groupDropPreview")).toHaveClass(/is-invalid/)
  });
  await expect.poll(async () => (await center(liaPage, "alpha")).x).toBeCloseTo(alpha.x, 0);
  expect(await storedPositions(liaPage)).toEqual(before);
  expect(await selectedIds(liaPage)).toEqual(["alpha", "beta"]);
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
});

test("a plain drag from an unselected shortcut ends the selection and moves only that shortcut", async ({ liaPage }) => {
  const origin = await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0], ["gamma", 2, 0]]);
  const size = await stride(liaPage);
  await chordClick(liaPage, "alpha", "beta");
  const gamma = await center(liaPage, "gamma");
  await drag(liaPage, gamma, { x: gamma.x, y: gamma.y + size });
  expect(await selectedIds(liaPage)).toEqual([]);
  await expect.poll(() => storedPositions(liaPage)).toEqual(shifted(origin, { alpha: [0, 0], beta: [1, 0], gamma: [2, 1] }));
});

test("Delete removes the whole selection and one Undo restores every shortcut", async ({ liaPage }) => {
  const origin = await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0], ["gamma", 2, 0], ["delta", 3, 0]]);
  const before = await storedPositions(liaPage);
  await chordClick(liaPage, "alpha", "gamma", "delta");
  await liaPage.keyboard.press("Delete");

  await expect(liaPage.locator(".tile")).toHaveCount(1);
  await expect.poll(() => storedPositions(liaPage)).toEqual(shifted(origin, { beta: [1, 0] }));
  await expect(liaPage.locator("#selectionBar")).toBeHidden();
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Deleted 3 shortcuts");
  await expect(liaPage.locator("#shortcutUndoStatus")).toHaveText("Deleted 3 shortcuts. Undo is available for five seconds.");

  await liaPage.locator("#shortcutUndoButton").click();
  await expect.poll(() => storedPositions(liaPage)).toEqual(before);
  await expect(liaPage.locator(".tile")).toHaveCount(4);
  await expect(liaPage.locator('.tile[data-id="alpha"] .tile-link')).toBeFocused();

  // The selection bar's Delete button does the same, and Backspace works too.
  await chordClick(liaPage, "beta");
  await liaPage.locator("#deleteSelectionButton").click();
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText('Deleted "beta"');
  await chordClick(liaPage, "alpha");
  await liaPage.keyboard.press("Backspace");
  await expect(liaPage.locator(".tile")).toHaveCount(2);
});

// Help tells only Windows and Linux to let go of the keys before Delete.
test("Delete works while the selection keys are still held", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
  const point = await center(liaPage, "alpha");
  await holdChord(liaPage);
  await liaPage.mouse.click(point.x, point.y);
  await liaPage.keyboard.press("Backspace");
  await releaseChord(liaPage);
  await expect(liaPage.locator('.tile[data-id="alpha"]')).toHaveCount(0);
  await expect(liaPage.locator(".tile")).toHaveCount(1);
});

test("group Undo restores uploaded icons under the same asset IDs in the same write as the shortcuts", async ({ liaPage }) => {
  const source = await liaPage.evaluate(async () => {
    const assets = [];
    for (const color of ["#247ad1", "#d1a724"]) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 32;
      const context = canvas.getContext("2d");
      context.fillStyle = color;
      context.fillRect(0, 0, 32, 32);
      const ref = await storeProfileAssetBlob(await new Promise((resolve) => canvas.toBlob(resolve, "image/png")));
      const key = profileAssetStorageKey(profileAssetId(ref));
      assets.push({ ref, key, record: await storageGet(key) });
    }
    await saveTiles([
      { id: "first", title: "First", url: "https://first.example/", image: assets[0].ref, x: 0, y: 4 },
      { id: "second", title: "Second", url: "https://second.example/", image: assets[1].ref, x: 1, y: 4 },
      { id: "plain", title: "Plain", url: "https://plain.example/", iconMode: "monogram", x: 2, y: 4 }
    ]);
    renderTiles();
    return assets;
  });
  await chordClick(liaPage, "first", "second", "plain");
  await liaPage.keyboard.press("Delete");
  await expect(liaPage.locator(".tile")).toHaveCount(0);
  await liaPage.locator("#shortcutUndoButton").focus();

  // Another tab's cleanup could reclaim the originals while Undo is offered.
  await liaPage.evaluate(async (keys) => {
    await storageRemoveItems(keys);
    globalThis.recordedBatches = [];
    const write = storageSetItems;
    storageSetItems = (items) => {
      recordedBatches.push(Object.keys(items));
      return write(items);
    };
  }, source.map(({ key }) => key));

  await liaPage.locator("#shortcutUndoButton").click();
  await expect(liaPage.locator(".tile")).toHaveCount(3);
  const batches = await liaPage.evaluate(() => recordedBatches);
  const restoring = batches.filter((keys) => keys.some((key) => key.startsWith("liaProfile:v2:")));
  expect(restoring).toHaveLength(1);
  for (const { key } of source) expect(restoring[0]).toContain(key);
  for (const { key, record } of source) {
    expect(await liaPage.evaluate((key) => storageGet(key), key)).toEqual(record);
  }
  const profile = await readActiveProfile(liaPage);
  expect(profile.tiles.map(({ id, image }) => [id, image]).filter(([, image]) => image)).toEqual([
    ["first", source[0].ref], ["second", source[1].ref]
  ]);
});

test("a failed group move or delete leaves every shortcut where it was", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0], ["gamma", 3, 0]]);
  const size = await stride(liaPage);
  const before = await storedPositions(liaPage);
  await chordClick(liaPage, "alpha", "beta");
  const alpha = await center(liaPage, "alpha");
  const beta = await center(liaPage, "beta");
  await liaPage.evaluate(() => {
    globalThis.restoreWrite = storageSetItems;
    storageSetItems = async () => { throw namedError("StorageError", "Synthetic group failure"); };
  });
  try {
    await drag(liaPage, alpha, { x: alpha.x + size * 2, y: alpha.y });
    await expect.poll(async () => (await center(liaPage, "alpha")).x).toBeCloseTo(alpha.x, 0);
    await expect.poll(async () => (await center(liaPage, "beta")).x).toBeCloseTo(beta.x, 0);
    expect(await liaPage.evaluate(() => Object.fromEntries(state.tiles.map(({ id, x, y }) => [id, [x, y]]))))
      .toEqual(before);
    await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();

    await liaPage.keyboard.press("Delete");
    await expect(liaPage.locator(".tile")).toHaveCount(3);
    expect(await selectedIds(liaPage)).toEqual(["alpha", "beta"]);
    await expect(liaPage.locator("#deleteSelectionButton")).toBeEnabled();
  } finally {
    await liaPage.evaluate(() => { storageSetItems = restoreWrite; });
  }
  expect(await storedPositions(liaPage)).toEqual(before);
});

test("another tab's change to a selected shortcut ends the selection; other changes keep it", async ({ liaPage, context }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0], ["gamma", 2, 0]]);
  await chordClick(liaPage, "alpha", "beta");

  const other = await context.newPage();
  await other.goto(liaPage.url());
  await other.locator("#controlBar:not(.is-loading)").waitFor();
  await other.evaluate(async () => {
    await saveTiles(state.tiles.map((tile) => (tile.id === "gamma" ? { ...tile, title: "renamed" } : tile)));
  });
  await expect(liaPage.locator('.tile[data-id="gamma"] .tile-title')).toHaveText("renamed");
  expect(await selectedIds(liaPage)).toEqual(["alpha", "beta"]);

  await other.evaluate(async () => {
    await saveTiles(state.tiles.map((tile) => (tile.id === "beta" ? { ...tile, y: tile.y + 1 } : tile)));
  });
  await expect.poll(() => selectedIds(liaPage)).toEqual([]);
  await expect(liaPage.locator("#selectionBar")).toBeHidden();

  await chordClick(liaPage, "alpha");
  await other.evaluate(async () => { await saveTiles(state.tiles.filter((tile) => tile.id !== "alpha")); });
  await expect(liaPage.locator(".tile")).toHaveCount(2);
  expect(await selectedIds(liaPage)).toEqual([]);
  await expect(liaPage.locator("#selectionBar")).toBeHidden();
  await other.close();
});

test("switching profiles ends the selection", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0]]);
  await chordClick(liaPage, "alpha");
  await liaPage.evaluate(() => handleAddProfile());
  await expect.poll(() => liaPage.evaluate(() => state.selection.size)).toBe(0);
  await expect(liaPage.locator("#selectionBar")).toBeHidden();
});

test("keyboard: the chord with Enter toggles the focused shortcut, and Escape clears", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
  await liaPage.locator('.tile[data-id="beta"] .tile-link').focus();
  await liaPage.keyboard.press(`${PRIMARY}+Alt+Enter`);
  expect(await selectedIds(liaPage)).toEqual(["beta"]);
  await expect(liaPage.locator("#selectionStatus")).toHaveText("1 shortcut selected");
  await liaPage.keyboard.press(`${PRIMARY}+Alt+Enter`);
  expect(await selectedIds(liaPage)).toEqual([]);
  await liaPage.keyboard.press(`${PRIMARY}+Alt+Enter`);
  await liaPage.keyboard.press("Escape");
  expect(await selectedIds(liaPage)).toEqual([]);
  await expect(liaPage.locator("#selectionStatus")).toHaveText("Selection cleared");
  await expect(liaPage.locator('.tile[data-id="beta"] .tile-link')).toBeFocused();
});

test("a chord click leaves a focused field, so Delete removes the selection instead of text", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0], ["gamma", 2, 0]]);
  const search = liaPage.locator("#searchInput");
  await search.fill("hello");
  await chordClick(liaPage, "alpha", "beta");
  await expect(search).not.toBeFocused();
  await liaPage.keyboard.press("Delete");
  await expect(liaPage.locator(".tile")).toHaveCount(1);
  await expect(search).toHaveValue("hello");
});

test("deleting focused shortcuts moves focus to Undo, and undoing a group move returns it to the group", async ({ liaPage }) => {
  // delta sits where the group lands, so the move offers Undo.
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0], ["gamma", 3, 0], ["delta", 2, 1]]);
  const size = await stride(liaPage);
  await liaPage.locator('.tile[data-id="alpha"] .tile-link').focus();
  await liaPage.keyboard.press(`${PRIMARY}+Alt+Enter`);
  await liaPage.keyboard.press("Delete");
  await expect(liaPage.locator("#shortcutUndoButton")).toBeFocused();
  await liaPage.keyboard.press("Enter");
  await expect(liaPage.locator('.tile[data-id="alpha"] .tile-link')).toBeFocused();

  // Undo after the selection has ended still lands focus on the group.
  await chordClick(liaPage, "alpha", "beta");
  const beta = await center(liaPage, "beta");
  await drag(liaPage, beta, { x: beta.x + size, y: beta.y + size });
  await expect(liaPage.locator("#shortcutUndoButton")).toBeVisible();
  const grid = await liaPage.locator("#grid").boundingBox();
  await liaPage.mouse.click(grid.x + 10, beta.y);
  expect(await selectedIds(liaPage)).toEqual([]);
  await liaPage.locator("#shortcutUndoButton").focus();
  await liaPage.keyboard.press("Enter");
  await expect(liaPage.locator('.tile[data-id="alpha"] .tile-link')).toBeFocused();
});

test("the bar's Delete button hands focus to Undo, or keeps it after a failed delete", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0], ["gamma", 2, 0]]);
  await chordClick(liaPage, "alpha");
  await liaPage.locator("#deleteSelectionButton").focus();
  await liaPage.evaluate(() => {
    globalThis.restoreWrite = storageSetItems;
    storageSetItems = async () => { throw namedError("StorageError", "Synthetic bar failure"); };
  });
  try {
    await liaPage.keyboard.press("Enter");
    await expect(liaPage.locator("#deleteSelectionButton")).toBeEnabled();
    await expect(liaPage.locator("#deleteSelectionButton")).toBeFocused();
    await expect(liaPage.locator(".tile")).toHaveCount(3);
  } finally {
    await liaPage.evaluate(() => { storageSetItems = restoreWrite; });
  }
  await liaPage.keyboard.press("Enter");
  await expect(liaPage.locator(".tile")).toHaveCount(2);
  await expect(liaPage.locator("#shortcutUndoButton")).toBeFocused();
});

test("the selection bar and its toast stay clear of a control bar docked at the bottom", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0], ["gamma", 3, 0]]);
  await liaPage.evaluate(() => setControlBarPosition("bottom"));
  await expect(liaPage.locator("#controlBar")).toHaveAttribute("data-position", "bottom");
  const size = await stride(liaPage);
  await chordClick(liaPage, "alpha", "beta");
  const alpha = await center(liaPage, "alpha");
  await drag(liaPage, alpha, { x: alpha.x + size * 2, y: alpha.y });
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeVisible();
  const controls = await liaPage.locator("#controlBar").boundingBox();
  const bar = await liaPage.locator("#selectionBar").boundingBox();
  const toast = await liaPage.locator("#shortcutUndoNotification").boundingBox();
  expect(bar.y + bar.height).toBeLessThanOrEqual(controls.y);
  expect(toast.y + toast.height).toBeLessThanOrEqual(bar.y);
});

async function enableTwoProfiles(page) {
  // Profiles on shows Copy to, the bar's widest form.
  await page.evaluate(async () => {
    await storageSet("liaProfilesEnabled:v1", true);
    state.profilesEnabled = true;
    updateProfilesVisibility();
    await handleAddProfile();
    await switchProfile(state.profiles[0].id);
  });
}

// The space between a toast and the selection bar below it, once the toast's
// entry animation has finished.
async function toastGap(page) {
  return page.evaluate(() => {
    const bar = selectionBar.getBoundingClientRect();
    return bar.top - profileCopyNotification.getBoundingClientRect().bottom;
  });
}

test("on a narrow window the bar keeps every control on screen and its toast above it", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
  await enableTwoProfiles(liaPage);
  await chordClick(liaPage, "alpha", "beta");
  await expect(liaPage.locator("#copySelectionButton")).toBeVisible();
  // The toast closes itself after three seconds, which the window sizes below
  // can outlast on a loaded machine. Focus inside it pauses that timer.
  await liaPage.evaluate(() => {
    showProfileCopyNotification("Copied 2 shortcuts.");
    profileCopyDismissButton.focus();
  });
  await expect(liaPage.locator("#profileCopyNotification")).toBeVisible();
  const buttons = ["#openSelectionButton", "#copySelectionButton", "#deleteSelectionButton"];
  // At 280px Delete wraps to a third row; the larger text stands in for
  // Chrome's minimum font size setting.
  for (const [width, fontSize] of [[600, null], [360, null], [320, null], [280, null], [360, "20px"]]) {
    await liaPage.setViewportSize({ width, height: 640 });
    const style = fontSize
      ? await liaPage.addStyleTag({ content: `.selection-bar, .selection-bar button { font-size: ${fontSize}; }` })
      : null;
    const label = `${width}px${fontSize ? ` at ${fontSize}` : ""}`;
    for (const selector of ["#selectionCount", ...buttons]) {
      const box = await liaPage.locator(selector).boundingBox();
      expect(box.x, `${selector} at ${label}`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${selector} at ${label}`).toBeLessThanOrEqual(width);
    }
    await expect.poll(() => toastGap(liaPage), label).toBeCloseTo(10, 0);
    if (width >= 320 && !fontSize) {
      const rows = new Set();
      for (const selector of buttons) rows.add(Math.round((await liaPage.locator(selector).boundingBox()).y));
      expect(rows.size, `buttons share one row at ${label}`).toBe(1);
    }
    if (style) await style.evaluate((node) => node.remove());
  }
});

test("an open Copy to menu follows the selection bar when the window narrows", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
  await enableTwoProfiles(liaPage);
  await liaPage.setViewportSize({ width: 800, height: 640 });
  await chordClick(liaPage, "alpha", "beta");
  await liaPage.locator("#copySelectionButton").click();
  await expect(liaPage.locator("#copyToMenu")).toBeVisible();
  await liaPage.setViewportSize({ width: 360, height: 640 });
  await expect.poll(async () => {
    const menu = await liaPage.locator("#copyToMenu").boundingBox();
    const bar = await liaPage.locator("#selectionBar").boundingBox();
    return menu.x >= 0 && menu.x + menu.width <= 360 && menu.y + menu.height <= bar.y;
  }).toBe(true);
});

test("the bar counts what a box in progress would select", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0], ["gamma", 2, 0]]);
  await chordClick(liaPage, "gamma");
  const alpha = await center(liaPage, "alpha");
  const beta = await center(liaPage, "beta");
  await holdChord(liaPage, { shift: true });
  await drag(liaPage, alpha, beta, {
    beforeRelease: () => expect(liaPage.locator("#selectionCount")).toHaveText("3 selected")
  });
  await releaseChord(liaPage, { shift: true });
  await expect(liaPage.locator("#selectionStatus")).toHaveText("3 shortcuts selected");
});

test.describe("on Windows and Linux", () => {
  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "platform", { get: () => "Win32" });
      Object.defineProperty(Navigator.prototype, "userAgentData", { get: () => ({ platform: "Windows" }) });
    });
  });

  test("Ctrl+Alt selects, but a focused field shows no feedback and keeps its keys", async ({ liaPage }) => {
    await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
    const boardWrap = liaPage.locator(".board-wrap");
    const alpha = await center(liaPage, "alpha");
    await liaPage.mouse.move(alpha.x, alpha.y);
    await liaPage.keyboard.down("Control");
    await liaPage.keyboard.down("Alt");
    await expect(boardWrap).toHaveClass(/is-selection-armed/);
    await liaPage.mouse.click(alpha.x, alpha.y);
    await liaPage.keyboard.up("Alt");
    await liaPage.keyboard.up("Control");
    expect(await selectedIds(liaPage)).toEqual(["alpha"]);

    // AltGr reports Ctrl+Alt while typing accented characters.
    const search = liaPage.locator("#searchInput");
    await search.fill("caf");
    await liaPage.keyboard.down("Control");
    await liaPage.keyboard.down("Alt");
    await expect(boardWrap).not.toHaveClass(/is-selection-armed/);
    await liaPage.keyboard.up("Alt");
    await liaPage.keyboard.up("Control");
    await liaPage.keyboard.press("Backspace");
    await expect(search).toHaveValue("ca");
    expect(await selectedIds(liaPage)).toEqual(["alpha"]);
    await expect(liaPage.locator(".tile")).toHaveCount(2);
  });
});

test("an open Copy to menu keeps the undo key", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0], ["gamma", 2, 0]]);
  await enableTwoProfiles(liaPage);
  await liaPage.evaluate(() => openEditor(findTile("gamma")));
  await liaPage.locator("#deleteTileButton").click();
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeVisible();
  await chordClick(liaPage, "alpha");
  await liaPage.locator("#copySelectionButton").click();
  const menu = liaPage.locator("#copyToMenu");
  await expect(menu).toBeVisible();
  await menu.locator(".copy-to-option").first().focus();
  await liaPage.keyboard.press("ControlOrMeta+z");
  // After any save the press could have started.
  await liaPage.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await activeProfileSaveOperation;
  });
  await expect(liaPage.locator('.tile[data-id="gamma"]')).toHaveCount(0);
  await expect(menu).toBeVisible();
});

test("a selected shortcut's ring stays clear of its label", async ({ liaPage }) => {
  await seedGrid(liaPage, [["a", 0, 0]]);
  await chordClick(liaPage, "a");
  await expect(liaPage.locator(".tile.is-selected")).toHaveCount(1);
  const gap = await liaPage.evaluate(() => {
    const icon = document.querySelector(".tile.is-selected .icon-art");
    const label = document.querySelector(".tile.is-selected .tile-title");
    const { outlineWidth, outlineOffset } = getComputedStyle(icon);
    const ringBottom = icon.getBoundingClientRect().bottom + parseFloat(outlineWidth) + parseFloat(outlineOffset);
    return label.getBoundingClientRect().top - ringBottom;
  });
  expect(gap).toBeGreaterThan(0.5);
});
