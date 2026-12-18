const { test, expect } = require("./fixtures.cjs");
const { readActiveProfile } = require("./page-helpers.cjs");

// Copy to: copies shortcuts from the open profile into another profile, from
// the shortcut editor or the selection bar.
const PRIMARY = process.platform === "darwin" ? "Meta" : "Control";

// Enables profiles and creates Work and Home after the open (Default) profile.
// Returns the three profile IDs.
async function setupProfiles(page) {
  const ids = await page.evaluate(async () => {
    await storageSet("liaProfilesEnabled:v1", true);
    state.profilesEnabled = true;
    updateProfilesVisibility();
    const source = state.activeProfileId;
    await handleAddProfile();
    const work = state.activeProfileId;
    await renameProfile(work, "Work");
    await handleAddProfile();
    const home = state.activeProfileId;
    await renameProfile(home, "Home");
    await switchProfile(source);
    return { source, work, home };
  });
  await expect(page.locator("#profilesContainer")).toBeVisible();
  return ids;
}

// Lays out monogram shortcuts named by ID at [column, row] offsets from the
// row below Search.
async function seedSource(page, layout) {
  await page.evaluate(async (layout) => {
    const search = defaultSearchPosition(state.settings);
    await saveTiles(layout.map(([id, dx, dy, url]) => ({
      id, title: id, url: url || `https://${id}.example/`, iconMode: "monogram",
      monogramColor: "#1967d2", x: search.x + dx, y: search.y + 1 + dy
    })));
    renderTiles();
  }, layout);
}

// Writes another profile's shortcuts the way any profile writer does.
async function setProfileTiles(page, profileId, tiles) {
  await page.evaluate(async ({ profileId, tiles }) => {
    const before = await loadProfileRecord(profileId);
    await saveProfileRecords([{ ...before, tiles }], { baselineProfiles: [before] });
  }, { profileId, tiles });
}

async function storedProfile(page, profileId) {
  return page.evaluate(async (id) => {
    const key = `liaProfile:v2:${id}`;
    return (await chrome.storage.local.get(key))[key];
  }, profileId);
}

// The cells a context-menu add would fill next, in order, for that profile.
async function nextFreeCells(page, profileId, count) {
  return page.evaluate(async ({ profileId, count }) => {
    const profile = await loadProfileRecord(profileId);
    const settings = sanitizeSettings(profile.settings);
    const tiles = [...profile.tiles];
    const cells = [];
    for (let index = 0; index < count; index += 1) {
      const cell = findOpenPositionForProfile(tiles, settings,
        sanitizeSearchWidget(profile.searchWidget, settings),
        sanitizeNotesWidget(profile.notesWidget, settings));
      cells.push(cell);
      tiles.push({ ...cell });
    }
    return cells;
  }, { profileId, count });
}

async function chordClick(page, ...ids) {
  await page.keyboard.down(PRIMARY);
  await page.keyboard.down("Alt");
  for (const id of ids) {
    const box = await page.locator(`.tile[data-id="${id}"]`).boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
  await page.keyboard.up("Alt");
  await page.keyboard.up(PRIMARY);
}

async function openEditorFor(page, id) {
  await page.locator(`.tile[data-id="${id}"]`).hover();
  await page.locator(`.tile[data-id="${id}"] .tile-edit`).click();
  await expect(page.locator("#tileDialog")).toHaveAttribute("open", "");
}

const menu = (page) => page.getByRole("menu", { name: "Copy to profile" });
const toast = (page) => page.locator("#profileCopyMessage");

test("Copy to in the editor copies one shortcut into another profile's first free cell", async ({ liaPage }) => {
  const { source, work } = await setupProfiles(liaPage);
  await seedSource(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
  await liaPage.evaluate(async () => {
    const tile = findTile("beta");
    await saveTiles(state.tiles.map((entry) => entry === tile
      ? { ...entry, iconMode: "favicon", monogramColor: "#e00000", lastImageUrl: "https://beta.example/icon.png", pendingAddRequestId: "queued-1" }
      : entry));
  });
  const sourceBefore = await readActiveProfile(liaPage);
  const [expectedCell] = await nextFreeCells(liaPage, work, 1);

  await openEditorFor(liaPage, "beta");
  await expect(liaPage.locator("#duplicateTileButton")).toBeVisible();
  const copyButton = liaPage.getByRole("button", { name: "Copy to", exact: true });
  // The third left-hand action must still fit beside Cancel and Save.
  expect(await liaPage.locator("#tileDialog .dialog-actions").evaluate((actions) =>
    actions.scrollWidth <= actions.clientWidth
      && actions.getBoundingClientRect().right <= actions.closest("form").getBoundingClientRect().right + 0.5)).toBe(true);
  await copyButton.click();
  await expect(copyButton).toHaveAttribute("aria-expanded", "true");
  // Other profiles only, in the Profiles menu order.
  await expect(menu(liaPage).getByRole("menuitem")).toHaveText(["Work", "Home"]);
  await menu(liaPage).getByRole("menuitem", { name: "Work" }).click();

  await expect(liaPage.locator("#tileDialog")).not.toHaveAttribute("open", "");
  await expect(toast(liaPage)).toHaveText("Copied 1 shortcut to Work.");
  expect(await readActiveProfile(liaPage)).toEqual(sourceBefore);
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(source);

  const destination = await storedProfile(liaPage, work);
  expect(destination.tiles).toHaveLength(1);
  const [copy] = destination.tiles;
  const original = sourceBefore.tiles.find((tile) => tile.id === "beta");
  const { id: _id, x: _x, y: _y, pendingAddRequestId: _pending, ...fields } = original;
  expect(copy).toEqual({ ...fields, id: copy.id, ...expectedCell });
  expect(copy.id).not.toBe("beta");
  expect(copy.title).toBe("beta");
  const index = await liaPage.evaluate(async () => (await chrome.storage.local.get("liaProfilesIndex:v3"))["liaProfilesIndex:v3"]);
  expect(await liaPage.evaluate(() => state.profiles)).toEqual(index);
});

// The left- and right-hand actions' boxes, to show a label swap moves nothing.
function actionBoxes(page) {
  return page.locator("#tileDialog .dialog-actions .text-button:not([hidden])").evaluateAll((buttons) =>
    buttons.map((button) => {
      const { x, y, width, height } = button.getBoundingClientRect();
      return { id: button.id || button.textContent.trim(), x, y, width, height };
    }));
}

test("with unsaved edits, Copy to reads Save to and copies the edited shortcut, leaving this one as saved", async ({ liaPage }) => {
  const { work } = await setupProfiles(liaPage);
  await seedSource(liaPage, [["alpha", 0, 0]]);
  const sourceBefore = await readActiveProfile(liaPage);
  const [expectedCell] = await nextFreeCells(liaPage, work, 1);

  await openEditorFor(liaPage, "alpha");
  const dialog = liaPage.locator("#tileDialog");
  const copyButton = dialog.getByRole("button", { name: "Copy to", exact: true });
  await expect(copyButton).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Duplicate", exact: true })).toBeVisible();
  const before = await actionBoxes(liaPage);

  await liaPage.locator("#tileTitle").fill("Alpha notes");
  const saveTo = dialog.getByRole("button", { name: "Save to", exact: true });
  await expect(saveTo).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Save new", exact: true })).toBeVisible();
  // The new labels take the old ones' places: nothing in the row moves.
  expect(await actionBoxes(liaPage)).toEqual(before);

  // Undoing the edit brings the old labels back.
  await liaPage.locator("#tileTitle").fill("alpha");
  await expect(copyButton).toBeVisible();
  await expect(saveTo).toHaveCount(0);

  await liaPage.locator("#tileTitle").fill("Alpha notes");
  await liaPage.locator("#tileUrl").fill("alpha.example/notes");
  await saveTo.click();
  const saveMenu = liaPage.getByRole("menu", { name: "Save to profile" });
  await expect(saveMenu.getByRole("menuitem")).toHaveText(["Work", "Home"]);
  await saveMenu.getByRole("menuitem", { name: "Work" }).click();

  await expect(dialog).not.toHaveAttribute("open", "");
  await expect(toast(liaPage)).toHaveText("Saved to Work. Your shortcut here is unchanged.");
  expect(await readActiveProfile(liaPage)).toEqual(sourceBefore);
  const [copy] = (await storedProfile(liaPage, work)).tiles;
  expect(copy).toMatchObject({ title: "Alpha notes", url: "https://alpha.example/notes", ...expectedCell });
  expect(copy.id).not.toBe("alpha");
});

test("Save to that stores nothing keeps the editor open with its edits", async ({ liaPage }) => {
  const { work, home } = await setupProfiles(liaPage);
  await seedSource(liaPage, [["alpha", 0, 0]]);
  await setProfileTiles(liaPage, work, [{
    id: "kept", title: "kept", url: "https://alpha.example/", iconMode: "monogram", x: 0, y: 0
  }]);
  const workBefore = await storedProfile(liaPage, work);
  const sourceBefore = await readActiveProfile(liaPage);

  await openEditorFor(liaPage, "alpha");
  const dialog = liaPage.locator("#tileDialog");
  await liaPage.locator("#tileTitle").fill("Alpha notes");
  const alerts = [];
  liaPage.on("dialog", async (alert) => {
    alerts.push(alert.message());
    await alert.accept();
  });

  // Work already has the link.
  await dialog.getByRole("button", { name: "Save to", exact: true }).click();
  await liaPage.getByRole("menu", { name: "Save to profile" }).getByRole("menuitem", { name: "Work" }).click();
  await expect.poll(() => alerts).toEqual(["Work already has this link. Nothing was saved there."]);
  await expect(dialog).toHaveAttribute("open", "");
  await expect(liaPage.locator("#tileTitle")).toHaveValue("Alpha notes");
  await expect(dialog.getByRole("button", { name: "Save to", exact: true })).toBeEnabled();

  // Home has no room.
  await liaPage.evaluate(async (home) => {
    const profile = await loadProfileRecord(home);
    const settings = sanitizeSettings(profile.settings);
    const blocked = new Set([
      ...searchCellKeys(sanitizeSearchWidget(profile.searchWidget, settings)),
      ...notesCellKeys(sanitizeNotesWidget(profile.notesWidget, settings))
    ]);
    const tiles = [];
    for (let y = 0; y < settings.rows; y += 1) {
      for (let x = 0; x < settings.columns; x += 1) {
        if (!blocked.has(positionKey(x, y))) {
          tiles.push({ id: `h${x}-${y}`, title: "h", url: `https://h${x}-${y}.example/`, iconMode: "monogram", x, y });
        }
      }
    }
    await saveProfileRecords([{ ...profile, tiles }], { baselineProfiles: [profile] });
  }, home);
  const homeBefore = await storedProfile(liaPage, home);
  await dialog.getByRole("button", { name: "Save to", exact: true }).click();
  await liaPage.getByRole("menu", { name: "Save to profile" }).getByRole("menuitem", { name: "Home" }).click();
  await expect.poll(() => alerts.length).toBe(2);
  expect(alerts[1]).toBe("Home has no room for this shortcut.");
  await expect(dialog).toHaveAttribute("open", "");
  await expect(liaPage.locator("#tileTitle")).toHaveValue("Alpha notes");

  expect(await storedProfile(liaPage, work)).toEqual(workBefore);
  expect(await storedProfile(liaPage, home)).toEqual(homeBefore);
  expect(await readActiveProfile(liaPage)).toEqual(sourceBefore);
});

test("Copy to in the selection bar copies a group in reading order, skips duplicates, and keeps the selection", async ({ liaPage }) => {
  const { work } = await setupProfiles(liaPage);
  await seedSource(liaPage, [["alpha", 2, 1], ["beta", 0, 0], ["gamma", 1, 2], ["delta", 3, 0]]);
  // Work already has delta's URL, written differently.
  const [existingCell] = await nextFreeCells(liaPage, work, 1);
  await setProfileTiles(liaPage, work, [
    { id: "existing", title: "Existing", url: "https://DELTA.example", iconMode: "monogram", ...existingCell }
  ]);
  const cells = await nextFreeCells(liaPage, work, 3);
  const sourceBefore = await readActiveProfile(liaPage);
  const viewBefore = await liaPage.locator(".tile").evaluateAll((tiles) => tiles.map((tile) => tile.dataset.id));

  await chordClick(liaPage, "alpha", "beta", "gamma", "delta");
  await expect(liaPage.locator("#selectionCount")).toHaveText("4 selected");
  const copyButton = liaPage.locator("#copySelectionButton");
  await expect(copyButton).toBeVisible();
  await copyButton.click();
  // From the bar, the menu ends at the bar's right edge.
  const [menuBox, barBox] = await Promise.all([
    menu(liaPage).boundingBox(), liaPage.locator("#selectionBar").boundingBox()
  ]);
  expect(Math.abs((menuBox.x + menuBox.width) - (barBox.x + barBox.width))).toBeLessThan(1);
  await menu(liaPage).getByRole("menuitem", { name: "Work" }).click();

  await expect(toast(liaPage)).toHaveText("Copied 3 shortcuts to Work. 1 already in Work.");
  const destination = await storedProfile(liaPage, work);
  expect(destination.tiles.map(({ title, x, y }) => [title, x, y])).toEqual([
    ["Existing", existingCell.x, existingCell.y],
    ["beta", cells[0].x, cells[0].y],
    ["alpha", cells[1].x, cells[1].y],
    ["gamma", cells[2].x, cells[2].y]
  ]);
  // The open profile, its view, and the selection stay as they were.
  expect(await readActiveProfile(liaPage)).toEqual(sourceBefore);
  expect(await liaPage.locator(".tile").evaluateAll((tiles) => tiles.map((tile) => tile.dataset.id))).toEqual(viewBefore);
  await expect(liaPage.locator("#selectionCount")).toHaveText("4 selected");
  await expect(liaPage.locator(".tile.is-selected")).toHaveCount(4);
  await expect(copyButton).toBeFocused();
});

test("a copied uploaded icon keeps its asset after the original is deleted", async ({ liaPage }) => {
  const { work } = await setupProfiles(liaPage);
  const { ref, key } = await liaPage.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    canvas.getContext("2d").fillRect(0, 0, 32, 32);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    const ref = await storeProfileAssetBlob(blob);
    await saveTiles([{ id: "uploaded", title: "Uploaded", url: "https://uploaded.example/", image: ref, x: 0, y: 0 }]);
    renderTiles();
    return { ref, key: profileAssetStorageKey(profileAssetId(ref)) };
  });

  await openEditorFor(liaPage, "uploaded");
  await liaPage.locator("#copyTileButton").click();
  await menu(liaPage).getByRole("menuitem", { name: "Work" }).click();
  await expect(toast(liaPage)).toHaveText("Copied 1 shortcut to Work.");
  const index = await liaPage.evaluate(async () => (await chrome.storage.local.get("liaProfilesIndex:v3"))["liaProfilesIndex:v3"]);
  expect(index.find((summary) => summary.id === work).assetRefs).toEqual([ref]);

  await openEditorFor(liaPage, "uploaded");
  await liaPage.locator("#deleteTileButton").click();
  await expect(liaPage.locator('.tile[data-id="uploaded"]')).toHaveCount(0);
  // Dismissing Undo runs the cleanup that would delete an unreferenced asset.
  await liaPage.locator("#shortcutUndoDismissButton").click();
  await liaPage.evaluate(() => cleanupProfileAssets());
  expect(await liaPage.evaluate((key) => storageGet(key), key)).not.toBeNull();

  await liaPage.evaluate((id) => switchProfile(id), work);
  const copy = liaPage.locator(".tile").filter({ hasText: "Uploaded" });
  await expect(copy).toHaveCount(1);
  expect(await liaPage.evaluate(() => state.tiles[0].image)).toBe(ref);
  await expect.poll(() => copy.locator(".icon-art").evaluate((icon) => (
    icon.style.backgroundImage.includes("blob:")
  ))).toBe(true);
});

test("a change another tab makes to the destination during a copy is kept", async ({ liaPage }) => {
  const { work } = await setupProfiles(liaPage);
  await seedSource(liaPage, [["alpha", 0, 0]]);
  const [firstCell, secondCell] = await nextFreeCells(liaPage, work, 2);
  // Another writer adds a shortcut to Work right after the copy reads it.
  await liaPage.evaluate(({ work, firstCell }) => {
    const read = storageGetItems;
    let interfered = false;
    globalThis.storageGetItems = async (keys) => {
      const result = await read(keys);
      const recordKey = `liaProfile:v2:${work}`;
      if (!interfered && keys.includes(recordKey) && keys.includes("liaProfilesIndex:v3")) {
        interfered = true;
        const record = result[recordKey];
        await chrome.storage.local.set({ [recordKey]: {
          ...record,
          tiles: [...record.tiles, { id: "other-tab", title: "Other tab", url: "https://other.example/", iconMode: "monogram", ...firstCell }]
        } });
      }
      return result;
    };
  }, { work, firstCell });

  await openEditorFor(liaPage, "alpha");
  await liaPage.locator("#copyTileButton").click();
  await menu(liaPage).getByRole("menuitem", { name: "Work" }).click();
  await expect(toast(liaPage)).toHaveText("Copied 1 shortcut to Work.");
  const destination = await storedProfile(liaPage, work);
  expect(destination.tiles.map(({ title, x, y }) => [title, x, y])).toEqual([
    ["Other tab", firstCell.x, firstCell.y],
    ["alpha", secondCell.x, secondCell.y]
  ]);
});

test("a destination that keeps changing reports the conflict and copies nothing", async ({ liaPage }) => {
  const { work } = await setupProfiles(liaPage);
  await seedSource(liaPage, [["alpha", 0, 0]]);
  await liaPage.evaluate(({ work }) => {
    const read = storageGetItems;
    let writes = 0;
    globalThis.storageGetItems = async (keys) => {
      const result = await read(keys);
      const recordKey = `liaProfile:v2:${work}`;
      if (keys.includes(recordKey) && keys.includes("liaProfilesIndex:v3")) {
        const record = result[recordKey];
        writes += 1;
        await chrome.storage.local.set({ [recordKey]: { ...record, name: `Work ${writes}` } });
      }
      return result;
    };
  }, { work });
  const dialogs = [];
  liaPage.on("dialog", async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.accept();
  });

  await openEditorFor(liaPage, "alpha");
  await liaPage.locator("#copyTileButton").click();
  await menu(liaPage).getByRole("menuitem", { name: "Work" }).click();
  await expect.poll(() => dialogs).toEqual([
    "Lia changed in another tab. This change was not saved. Wait for this page to update, then try again."
  ]);
  expect((await storedProfile(liaPage, work)).tiles).toEqual([]);
  // The editor stays open for another try.
  await expect(liaPage.locator("#tileDialog")).toHaveAttribute("open", "");
  await expect(liaPage.locator("#copyTileButton")).toBeEnabled();
});

test("a destination without enough room copies nothing and says how many fit", async ({ liaPage }) => {
  const { work } = await setupProfiles(liaPage);
  await seedSource(liaPage, [["alpha", 0, 0], ["beta", 1, 0], ["gamma", 2, 0]]);
  const free = await liaPage.evaluate(async (id) => {
    const profile = await loadProfileRecord(id);
    const settings = sanitizeSettings(profile.settings);
    const blocked = new Set([
      ...searchCellKeys(sanitizeSearchWidget(profile.searchWidget, settings)),
      ...notesCellKeys(sanitizeNotesWidget(profile.notesWidget, settings))
    ]);
    const cells = [];
    for (let y = 0; y < settings.rows; y += 1) {
      for (let x = 0; x < settings.columns; x += 1) {
        if (!blocked.has(positionKey(x, y))) cells.push({ x, y });
      }
    }
    return cells;
  }, work);
  // Leaves one free cell in Work.
  const filler = free.slice(1).map((cell, index) => ({
    id: `fill-${index}`, title: `Fill ${index}`, url: `https://fill-${index}.example/`, iconMode: "monogram", ...cell
  }));
  await setProfileTiles(liaPage, work, filler);
  const before = await storedProfile(liaPage, work);

  await chordClick(liaPage, "alpha", "beta", "gamma");
  await liaPage.locator("#copySelectionButton").click();
  await menu(liaPage).getByRole("menuitem", { name: "Work" }).click();
  await expect(toast(liaPage)).toHaveText("Work has room for 1 of 3 shortcuts.");
  expect(await storedProfile(liaPage, work)).toEqual(before);
  await expect(liaPage.locator("#selectionCount")).toHaveText("3 selected");
});

test("Copy to is hidden while profiles are off or only one profile exists", async ({ liaPage }) => {
  await seedSource(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
  await chordClick(liaPage, "alpha");
  await expect(liaPage.locator("#selectionBar")).toBeVisible();
  await expect(liaPage.locator("#copySelectionButton")).toBeHidden();

  // Profiles on, but no other profile yet.
  await liaPage.evaluate(async () => {
    await storageSet("liaProfilesEnabled:v1", true);
    state.profilesEnabled = true;
    updateProfilesVisibility();
  });
  await expect(liaPage.locator("#copySelectionButton")).toBeHidden();
  await liaPage.keyboard.press("Escape");

  await setupProfiles(liaPage);
  await chordClick(liaPage, "alpha");
  await expect(liaPage.locator("#copySelectionButton")).toBeVisible();
  await openEditorFor(liaPage, "beta");
  await expect(liaPage.locator("#copyTileButton")).toBeVisible();
  const editorWidth = async () => (await liaPage.locator("#tileDialog").boundingBox()).width;
  const widthWithCopy = await editorWidth();
  await liaPage.locator("#tileDialog").getByRole("button", { name: "Cancel" }).click();

  await liaPage.evaluate(async () => {
    await storageSet("liaProfilesEnabled:v1", false);
    state.profilesEnabled = false;
    updateProfilesVisibility();
  });
  // Opening the editor ended the selection.
  await chordClick(liaPage, "alpha");
  await expect(liaPage.locator("#selectionBar")).toBeVisible();
  await expect(liaPage.locator("#copySelectionButton")).toBeHidden();
  await openEditorFor(liaPage, "beta");
  await expect(liaPage.locator("#duplicateTileButton")).toBeVisible();
  // Turning profiles on or off never resizes the editor.
  expect(await editorWidth()).toBe(widthWithCopy);
  await expect(liaPage.locator("#copyTileButton")).toBeHidden();
});

test("a destination that cannot be read is listed but disabled", async ({ liaPage }) => {
  const { work, home } = await setupProfiles(liaPage);
  await seedSource(liaPage, [["alpha", 0, 0]]);
  await liaPage.evaluate((id) => chrome.storage.local.set({ [`liaProfile:v2:${id}`]: "damaged" }), work);

  await openEditorFor(liaPage, "alpha");
  await liaPage.locator("#copyTileButton").click();
  const damaged = menu(liaPage).getByRole("menuitem", { name: "Work, could not be read" });
  await expect(damaged).toHaveAttribute("aria-disabled", "true");
  // Focus starts on the first profile that can be read.
  await expect(menu(liaPage).getByRole("menuitem", { name: "Home" })).toBeFocused();
  // Playwright refuses to click an aria-disabled item without force.
  await damaged.click({ force: true });
  await expect(menu(liaPage)).toBeVisible();
  await expect(liaPage.locator("#profileCopyNotification")).toBeHidden();
  expect(await storedProfile(liaPage, work)).toBe("damaged");
  expect((await storedProfile(liaPage, home)).tiles).toEqual([]);
});

test("the menu works from the keyboard, and Escape closes only the menu", async ({ liaPage }) => {
  const { home } = await setupProfiles(liaPage);
  await seedSource(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);

  // Editor: Escape returns focus to Copy to and leaves the editor open.
  await openEditorFor(liaPage, "alpha");
  const copyButton = liaPage.locator("#copyTileButton");
  await copyButton.focus();
  await liaPage.keyboard.press("Enter");
  const work = menu(liaPage).getByRole("menuitem", { name: "Work" });
  const homeItem = menu(liaPage).getByRole("menuitem", { name: "Home" });
  await expect(work).toBeFocused();
  await liaPage.keyboard.press("ArrowDown");
  await expect(homeItem).toBeFocused();
  await liaPage.keyboard.press("ArrowDown");
  await expect(work).toBeFocused();
  await liaPage.keyboard.press("End");
  await expect(homeItem).toBeFocused();
  await liaPage.keyboard.press("Home");
  await expect(work).toBeFocused();
  await liaPage.keyboard.press("Escape");
  await expect(menu(liaPage)).toBeHidden();
  await expect(copyButton).toBeFocused();
  await expect(copyButton).toHaveAttribute("aria-expanded", "false");
  await expect(liaPage.locator("#tileDialog")).toHaveAttribute("open", "");

  // Tab closes the menu and continues from Copy to.
  await liaPage.keyboard.press("Enter");
  await expect(work).toBeFocused();
  await liaPage.keyboard.press("Tab");
  await expect(menu(liaPage)).toBeHidden();
  await expect(liaPage.locator("#tileDialog").getByRole("button", { name: "Cancel" })).toBeFocused();

  // Enter on a profile copies and closes the editor.
  await copyButton.focus();
  await liaPage.keyboard.press("Enter");
  await liaPage.keyboard.press("End");
  await liaPage.keyboard.press("Enter");
  await expect(toast(liaPage)).toHaveText("Copied 1 shortcut to Home.");
  await expect(liaPage.locator("#tileDialog")).not.toHaveAttribute("open", "");
  expect((await storedProfile(liaPage, home)).tiles.map((tile) => tile.title)).toEqual(["alpha"]);

  // Selection bar: Escape in the menu keeps the selection.
  await chordClick(liaPage, "alpha", "beta");
  const barButton = liaPage.locator("#copySelectionButton");
  await barButton.focus();
  await liaPage.keyboard.press("Enter");
  await expect(work).toBeFocused();
  // The / search shortcut leaves an open menu alone.
  await liaPage.keyboard.press("/");
  await expect(work).toBeFocused();
  await liaPage.keyboard.press("Escape");
  await expect(menu(liaPage)).toBeHidden();
  await expect(barButton).toBeFocused();
  await expect(liaPage.locator("#selectionCount")).toHaveText("2 selected");
});

test("the menu closes when a drag starts, and another tab's profile switch closes the editor", async ({ liaPage }) => {
  const { work } = await setupProfiles(liaPage);
  await seedSource(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);

  // A group drag closes the menu, which would cover drop cells.
  await chordClick(liaPage, "alpha", "beta");
  await liaPage.locator("#copySelectionButton").click();
  await expect(menu(liaPage)).toBeVisible();
  const box = await liaPage.locator('.tile[data-id="alpha"]').boundingBox();
  await liaPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await liaPage.mouse.down();
  await liaPage.mouse.move(box.x + box.width / 2, box.y + box.height * 2, { steps: 6 });
  await expect(menu(liaPage)).toBeHidden();
  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();

  // Another tab makes Work the active profile while the editor's menu lists it.
  await openEditorFor(liaPage, "beta");
  await liaPage.locator("#copyTileButton").click();
  await expect(menu(liaPage).getByRole("menuitem", { name: "Work" })).toBeVisible();
  // A save or copy still in flight has disabled the editor's controls.
  await liaPage.evaluate(() => setTileEditorSaving(true));
  await liaPage.evaluate((id) => chrome.storage.local.set({ "liaActiveProfileId:v1": id }), work);
  await expect.poll(() => liaPage.evaluate(() => state.activeProfileId)).toBe(work);
  await expect(menu(liaPage)).toBeHidden();
  await expect(liaPage.locator("#tileDialog")).toBeHidden();

  // The next editor opens ready to use.
  await liaPage.evaluate(() => openEditor());
  await expect(liaPage.locator("#tileDialog")).toBeVisible();
  await expect(liaPage.locator("#saveTileButton")).toBeEnabled();
});

// The rendered color a few pixels inside a row's left edge, past the inset
// focus ring and before the text.
async function rowFill(page, row) {
  const png = await row.screenshot({ animations: "disabled" });
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    return [...context.getImageData(6, Math.floor(image.height / 2), 1, 1).data].slice(0, 3);
  }, png.toString("base64"));
}

function contrast(a, b) {
  const luminance = (rgb) => rgb.map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }).reduce((sum, c, index) => sum + c * [0.2126, 0.7152, 0.0722][index], 0);
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

test("the row under the pointer and the focused row stand out in every theme and style", async ({ liaPage }) => {
  await setupProfiles(liaPage);
  await seedSource(liaPage, [["alpha", 0, 0]]);
  for (const colorScheme of ["dark", "light"]) {
    await liaPage.emulateMedia({ colorScheme });
    for (const style of ["Glass", "Opaque"]) {
      await liaPage.locator("#settingsButton").click();
      await liaPage.getByRole("radio", { name: style, exact: true }).check();
      await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.glassMode)).toBe(style.toLowerCase());
      await liaPage.keyboard.press("Escape");
      const label = `${colorScheme} ${style}`;

      await openEditorFor(liaPage, "alpha");
      await liaPage.locator("#copyTileButton").click();
      const work = menu(liaPage).getByRole("menuitem", { name: "Work" });
      const home = menu(liaPage).getByRole("menuitem", { name: "Home" });
      await home.hover();
      // In dark the editor's menu once drew its hover one shade off its own fill.
      expect(contrast(await rowFill(liaPage, home), await rowFill(liaPage, work)), `hover, ${label}`)
        .toBeGreaterThanOrEqual(1.15);

      await liaPage.mouse.move(1, 1);
      await liaPage.keyboard.press("Escape");
      await liaPage.locator("#copyTileButton").focus();
      await liaPage.keyboard.press("Enter");
      await liaPage.keyboard.press("ArrowDown");
      await expect(home).toBeFocused();
      expect(contrast(await rowFill(liaPage, home), await rowFill(liaPage, work)), `focus, ${label}`)
        .toBeGreaterThanOrEqual(1.15);
      await liaPage.keyboard.press("Escape");
      await liaPage.keyboard.press("Escape");
      await expect(liaPage.locator("#tileDialog")).not.toHaveAttribute("open", "");
    }
  }
});
