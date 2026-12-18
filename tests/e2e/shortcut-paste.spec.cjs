const { test, expect } = require("./fixtures.cjs");
const { readActiveProfile } = require("./page-helpers.cjs");

// Keyboard copy and paste: Cmd/Ctrl+C copies a selection; Cmd/Ctrl+V on the
// page pastes Lia's full copy, or plain-text links, into the open profile.
const PRIMARY = process.platform === "darwin" ? "Meta" : "Control";
const SESSION_KEY = "liaShortcutClipboard:v1";

const toast = (page) => page.locator("#profileCopyMessage");

async function setupProfiles(page) {
  const ids = await page.evaluate(async () => {
    await storageSet("liaProfilesEnabled:v1", true);
    state.profilesEnabled = true;
    updateProfilesVisibility();
    const source = state.activeProfileId;
    await handleAddProfile();
    const work = state.activeProfileId;
    await renameProfile(work, "Work");
    await switchProfile(source);
    return { source, work };
  });
  await expect(page.locator("#profilesContainer")).toBeVisible();
  return ids;
}

// Lays out shortcuts named by ID at [column, row] offsets from the row below
// Search, with titles that differ from what a link paste would derive.
async function seed(page, layout) {
  await page.evaluate(async (layout) => {
    const search = defaultSearchPosition(state.settings);
    await saveTiles(layout.map(([id, dx, dy, extra = {}]) => ({
      id, title: `Title ${id}`, url: `https://${id}.example/`, iconMode: "monogram",
      monogramColor: "#1967d2", x: search.x + dx, y: search.y + 1 + dy, ...extra
    })));
    renderTiles();
  }, layout);
}

async function storeUploadedIcon(page) {
  return page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    canvas.getContext("2d").fillRect(0, 0, 32, 32);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    return storeProfileAssetBlob(blob);
  });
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

async function grantClipboard(page) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
}

const readClipboard = (page) => page.evaluate(() => navigator.clipboard.readText());
const writeClipboard = (page, text) => page.evaluate((value) => navigator.clipboard.writeText(value), text);

// The page itself has focus, as after a click on empty board space.
async function focusPage(page) {
  await page.evaluate(() => document.activeElement?.blur());
}

const copyKeys = (page) => page.keyboard.press("ControlOrMeta+KeyC");
const pasteKeys = (page) => page.keyboard.press("ControlOrMeta+KeyV");

const titles = (page) => page.evaluate(() => state.tiles.map((tile) => tile.title));

test("a copied selection pastes into another profile with its titles and uploaded icon", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  const { source, work } = await setupProfiles(liaPage);
  const ref = await storeUploadedIcon(liaPage);
  await seed(liaPage, [
    ["beta", 2, 0],
    ["alpha", 0, 0, { iconMode: "", image: ref, monogramColor: "#e00000", pendingAddRequestId: "queued-1" }],
    ["gamma", 0, 1]
  ]);
  const sourceBefore = await readActiveProfile(liaPage);

  await chordClick(liaPage, "gamma", "beta", "alpha");
  await expect(liaPage.locator("#selectionCount")).toHaveText("3 selected");
  await copyKeys(liaPage);
  // URLs only, one per line, in reading order.
  expect(await readClipboard(liaPage)).toBe("https://alpha.example/\nhttps://beta.example/\nhttps://gamma.example/");
  await expect(toast(liaPage)).toHaveText("Copied 3 shortcuts.");
  await expect(liaPage.locator("#profileCopyStatus")).toHaveText("Copied 3 shortcuts.");
  // The notification announces it; the selection's own region stays quiet.
  await expect(liaPage.locator("#selectionStatus")).not.toHaveText(/Copied/);
  await expect(liaPage.locator(".tile.is-selected")).toHaveCount(3);
  const stored = await liaPage.evaluate(async (key) => (await chrome.storage.session.get(key))[key], SESSION_KEY);
  expect(stored.shortcuts.map((shortcut) => shortcut.title)).toEqual(["Title alpha", "Title beta", "Title gamma"]);
  expect(stored.shortcuts.some((shortcut) => "pendingAddRequestId" in shortcut)).toBe(false);
  // Nothing about the session copy reaches local storage.
  expect(await liaPage.evaluate(async (key) => (await chrome.storage.local.get(key))[key], SESSION_KEY)).toBeUndefined();

  await liaPage.evaluate((id) => switchProfile(id), work);
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Pasted 3 shortcuts.");
  await expect(liaPage.locator("#profileCopyStatus")).toHaveText("Pasted 3 shortcuts.");
  const pasted = (await readActiveProfile(liaPage)).tiles;
  expect(pasted.map((tile) => tile.title)).toEqual(["Title alpha", "Title beta", "Title gamma"]);
  const alpha = pasted[0];
  const original = sourceBefore.tiles.find((tile) => tile.id === "alpha");
  const { id: _id, x: _x, y: _y, pendingAddRequestId: _pending, ...fields } = original;
  expect(alpha).toEqual({ ...fields, id: alpha.id, x: alpha.x, y: alpha.y });
  expect(new Set(pasted.map((tile) => tile.id)).size).toBe(3);
  expect(pasted.some((tile) => ["alpha", "beta", "gamma"].includes(tile.id))).toBe(false);
  await expect.poll(() => liaPage.locator(`.tile[data-id="${alpha.id}"] .icon-art`).evaluate((icon) => (
    icon.style.backgroundImage.includes("blob:")
  ))).toBe(true);
  // The source profile is untouched; pasting selects nothing.
  await liaPage.evaluate((id) => switchProfile(id), source);
  expect(await readActiveProfile(liaPage)).toEqual(sourceBefore);
  await expect(liaPage.locator(".tile.is-selected")).toHaveCount(0);
});

test("a selection copied in one tab pastes with its titles in another tab", async ({ liaPage, context, extensionId }) => {
  await grantClipboard(liaPage);
  const { work } = await setupProfiles(liaPage);
  await seed(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
  await chordClick(liaPage, "alpha", "beta");
  await copyKeys(liaPage);

  const other = await context.newPage();
  await other.goto(`chrome-extension://${extensionId}/newtab.html`);
  await other.locator("#controlBar:not(.is-loading)").waitFor();
  await other.evaluate((id) => switchProfile(id), work);
  await other.bringToFront();
  await focusPage(other);
  await pasteKeys(other);
  await expect(toast(other)).toHaveText("Pasted 2 shortcuts.");
  expect(await titles(other)).toEqual(["Title alpha", "Title beta"]);
});

test("plain-text links from outside Lia paste into the first free cells", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  await seed(liaPage, [["alpha", 0, 0]]);
  const before = await readActiveProfile(liaPage);
  await writeClipboard(liaPage, "  news.example \n\nhttps://Docs.example/guide\n");
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Pasted 2 shortcuts.");

  const { tiles } = await readActiveProfile(liaPage);
  expect(tiles.slice(0, 1)).toEqual(before.tiles);
  const added = tiles.slice(1);
  expect(added.map(({ title, url }) => [title, url])).toEqual([
    ["news.example", "https://news.example/"],
    ["docs.example", "https://docs.example/guide"]
  ]);
  const expectedCells = await liaPage.evaluate(() => {
    const occupied = new Set([
      ...searchCellKeys(state.searchWidget), ...notesCellKeys(state.notesWidget), positionKey(state.tiles[0].x, state.tiles[0].y)
    ]);
    const cells = [];
    for (let y = 0; y < state.settings.rows && cells.length < 2; y += 1) {
      for (let x = 0; x < state.settings.columns && cells.length < 2; x += 1) {
        if (!occupied.has(positionKey(x, y))) cells.push({ x, y });
      }
    }
    return cells;
  });
  expect(added.map(({ x, y }) => ({ x, y }))).toEqual(expectedCells);
  expect(added[0].image).toBe("https://www.google.com/s2/favicons?domain=news.example&sz=128");
});

test("text that is not all links pastes nothing", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  await seed(liaPage, [["alpha", 0, 0]]);
  const before = await readActiveProfile(liaPage);
  for (const text of ["news.example\nnot a link", "hello", "", "mailto:someone@example.com"]) {
    await writeClipboard(liaPage, text);
    await focusPage(liaPage);
    await pasteKeys(liaPage);
    await expect(toast(liaPage)).toHaveText("Only links can be pasted as shortcuts.");
    await liaPage.evaluate(() => dismissProfileCopyNotification({ immediate: true }));
  }
  expect(await readActiveProfile(liaPage)).toEqual(before);
});

test("more lines than the largest grid holds, or an overlong line, paste nothing", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  await seed(liaPage, [["alpha", 0, 0]]);
  const before = await readActiveProfile(liaPage);
  const lines = Array.from({ length: 626 }, (_, index) => `site${index}.example`).join("\n");
  for (const [text, message] of [
    [lines, "Too many lines to paste. Lia can hold up to 625 shortcuts."],
    [`https://example.com/${"a".repeat(8192)}`, "Only links can be pasted as shortcuts."]
  ]) {
    await writeClipboard(liaPage, text);
    await focusPage(liaPage);
    await pasteKeys(liaPage);
    await expect(toast(liaPage)).toHaveText(message);
    await liaPage.evaluate(() => dismissProfileCopyNotification({ immediate: true }));
  }
  expect(await readActiveProfile(liaPage)).toEqual(before);
});

test("a pasted link as long as the URL limit pastes", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  const longest = `https://example.com/${"a".repeat(8192 - "https://example.com/".length)}`;
  await writeClipboard(liaPage, longest);
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Pasted 1 shortcut.");
  expect((await readActiveProfile(liaPage)).tiles.some((tile) => tile.url === longest)).toBe(true);
});

test("duplicates are skipped and counted", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  await seed(liaPage, [["alpha", 0, 0]]);
  await writeClipboard(liaPage, "ALPHA.example\nnew.example\nhttps://new.example/");
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Pasted 1 shortcut. 2 already added.");
  expect(await titles(liaPage)).toEqual(["Title alpha", "new.example"]);

  await liaPage.evaluate(() => dismissProfileCopyNotification({ immediate: true }));
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("3 already added.");
  expect(await titles(liaPage)).toEqual(["Title alpha", "new.example"]);
});

test("too little room pastes nothing", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  // Fill every free cell but two.
  await liaPage.evaluate(async () => {
    const occupied = new Set([...searchCellKeys(state.searchWidget), ...notesCellKeys(state.notesWidget)]);
    const free = [];
    for (let y = 0; y < state.settings.rows; y += 1) {
      for (let x = 0; x < state.settings.columns; x += 1) {
        if (!occupied.has(positionKey(x, y))) free.push({ x, y });
      }
    }
    await saveTiles(free.slice(2).map(({ x, y }, index) => ({
      id: `fill-${index}`, title: `Fill ${index}`, url: `https://fill-${index}.example/`, iconMode: "monogram", x, y
    })));
    renderTiles();
  });
  const before = await readActiveProfile(liaPage);
  await writeClipboard(liaPage, ["a", "b", "c", "d", "e"].map((name) => `${name}.example`).join("\n"));
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Room for 2 of 5 shortcuts. Increase the grid size.");
  expect(await readActiveProfile(liaPage)).toEqual(before);
});

test("Search, Notes, and the editor keep native copy and paste", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  await seed(liaPage, [["alpha", 0, 2]]);
  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator(".settings-row").filter({ hasText: "Notes" }).locator("label.switch").click();
  await expect(liaPage.locator("#notesWidget")).toBeVisible();
  await liaPage.keyboard.press("Escape");
  await chordClick(liaPage, "alpha");
  await expect(liaPage.locator(".tile.is-selected")).toHaveCount(1);
  const before = await readActiveProfile(liaPage);

  for (const selector of ["#searchInput", "#notesInput"]) {
    const field = liaPage.locator(selector);
    await field.fill("typed.example");
    await field.selectText();
    await copyKeys(liaPage);
    expect(await readClipboard(liaPage)).toBe("typed.example");
    await field.fill("");
    await pasteKeys(liaPage);
    await expect(field).toHaveValue("typed.example");
    await field.fill("");
  }

  await liaPage.locator('.tile[data-id="alpha"]').hover();
  await liaPage.locator('.tile[data-id="alpha"] .tile-edit').click();
  await expect(liaPage.locator("#tileDialog")).toHaveAttribute("open", "");
  await liaPage.locator("#tileTitle").fill("");
  await pasteKeys(liaPage);
  await expect(liaPage.locator("#tileTitle")).toHaveValue("typed.example");
  await liaPage.keyboard.press("Escape");
  await expect(liaPage.locator("#tileDialog")).not.toHaveAttribute("open", "");

  // A paste into a field never adds shortcuts.
  expect((await readActiveProfile(liaPage)).tiles).toEqual(before.tiles);
  await expect(toast(liaPage)).toBeHidden();
});

test("Cmd/Ctrl+C with nothing selected leaves the clipboard and Lia's copy alone", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  await seed(liaPage, [["alpha", 0, 0]]);
  await writeClipboard(liaPage, "unchanged");
  await focusPage(liaPage);
  await copyKeys(liaPage);
  expect(await readClipboard(liaPage)).toBe("unchanged");
  expect(await liaPage.evaluate(async (key) => (await chrome.storage.session.get(key))[key], SESSION_KEY)).toBeUndefined();
  await expect(liaPage.locator("#selectionStatus")).toHaveText("");
  await expect(toast(liaPage)).toBeHidden();
});

test("a paste after a profile switch lands in the open profile", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  const { source, work } = await setupProfiles(liaPage);
  await seed(liaPage, [["alpha", 0, 0]]);
  await chordClick(liaPage, "alpha");
  await copyKeys(liaPage);
  await liaPage.keyboard.press("Escape");
  const sourceBefore = await readActiveProfile(liaPage);

  await liaPage.evaluate((id) => switchProfile(id), work);
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Pasted 1 shortcut.");
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(work);
  expect(await titles(liaPage)).toEqual(["Title alpha"]);
  const sourceAfter = await liaPage.evaluate(async (id) => {
    const key = `liaProfile:v2:${id}`;
    return (await chrome.storage.local.get(key))[key];
  }, source);
  expect(sourceAfter).toEqual(sourceBefore);
});

test("a pasted uploaded icon whose asset was cleaned up falls back to the favicon", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  const { work } = await setupProfiles(liaPage);
  const ref = await storeUploadedIcon(liaPage);
  await seed(liaPage, [["alpha", 0, 0, { iconMode: "", image: ref }]]);
  await chordClick(liaPage, "alpha");
  await copyKeys(liaPage);

  await liaPage.keyboard.press("Delete");
  await expect(liaPage.locator('.tile[data-id="alpha"]')).toHaveCount(0);
  await liaPage.locator("#shortcutUndoDismissButton").click();
  const key = await liaPage.evaluate((ref) => profileAssetStorageKey(profileAssetId(ref)), ref);
  await liaPage.evaluate(() => cleanupProfileAssets());
  expect(await liaPage.evaluate((key) => storageGet(key), key)).toBeNull();

  await liaPage.evaluate((id) => switchProfile(id), work);
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Pasted 1 shortcut.");
  const [pasted] = (await readActiveProfile(liaPage)).tiles;
  expect(pasted.title).toBe("Title alpha");
  expect(pasted.image).toBe("https://www.google.com/s2/favicons?domain=alpha.example&sz=128");
  const index = await liaPage.evaluate(async () => (await chrome.storage.local.get("liaProfilesIndex:v3"))["liaProfilesIndex:v3"]);
  expect(index.find((summary) => summary.id === work).assetRefs).toEqual([]);
});

test("a damaged or oversized session copy is ignored and the text pastes as links", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  const text = "https://alpha.example/";
  const damaged = [
    { text, shortcuts: [{ id: "x", title: "Evil", url: "javascript:alert(1)", x: 0, y: 0 }] },
    { text, shortcuts: Array.from({ length: 626 }, (_, index) => ({ id: `s${index}`, title: "Many", url: text, x: 0, y: 0 })) },
    { text, shortcuts: "not a list" }
  ];
  for (const value of damaged) {
    await liaPage.evaluate(async ({ key, value }) => {
      await saveTiles([]);
      renderTiles();
      await chrome.storage.session.set({ [key]: value });
    }, { key: SESSION_KEY, value });
    await writeClipboard(liaPage, text);
    await focusPage(liaPage);
    await pasteKeys(liaPage);
    await expect(toast(liaPage)).toHaveText("Pasted 1 shortcut.");
    const [tile] = (await readActiveProfile(liaPage)).tiles;
    // A link paste derives the title from the host; nothing from the entry.
    expect(tile.title).toBe("alpha.example");
    expect(tile.url).toBe(text);
    await liaPage.evaluate(() => dismissProfileCopyNotification({ immediate: true }));
  }
});

test("a session copy keeps its names but never inline image bytes or a bogus asset", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  const text = "https://alpha.example/\nhttps://beta.example/";
  await liaPage.evaluate(async ({ key, text }) => {
    await chrome.storage.session.set({ [key]: { text, shortcuts: [
      { id: "a", title: "Inline", url: "https://alpha.example/", image: "data:image/png;base64,AAAA", x: 0, y: 0 },
      // A reference that claims a huge uploaded icon that does not exist.
      { id: "b", title: "Bogus", url: "https://beta.example/", image: "lia-asset:v1:missing:999999999", x: 1, y: 0 }
    ] } });
  }, { key: SESSION_KEY, text });
  await writeClipboard(liaPage, text);
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  // The bogus asset's size must not trip the storage limit before it falls back.
  await expect(toast(liaPage)).toHaveText("Pasted 2 shortcuts.");
  const tiles = (await readActiveProfile(liaPage)).tiles;
  expect(tiles.map(({ title, image }) => [title, image])).toEqual([
    ["Inline", ""],
    ["Bogus", "https://www.google.com/s2/favicons?domain=beta.example&sz=128"]
  ]);
});

test("a copy whose full copy cannot be kept says only the links will paste, once", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  await seed(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
  // An older full copy with the same text must not stand in for this one.
  await liaPage.evaluate(async (key) => {
    await chrome.storage.session.set({ [key]: { text: "https://alpha.example/\nhttps://beta.example/", shortcuts: [] } });
    chrome.storage.session.set = () => Promise.reject(new Error("Session storage is full."));
    globalThis.announced = [];
    new MutationObserver(() => announced.push(profileCopyStatus.textContent))
      .observe(profileCopyStatus, { childList: true, characterData: true, subtree: true });
  }, SESSION_KEY);
  await chordClick(liaPage, "alpha", "beta");
  await copyKeys(liaPage);
  const linksOnly = "Copied 2 shortcuts as links. Their names and icons won't paste.";
  await expect(toast(liaPage)).toHaveText(linksOnly);
  expect(await readClipboard(liaPage)).toBe("https://alpha.example/\nhttps://beta.example/");
  expect(await liaPage.evaluate(async (key) => (await chrome.storage.session.get(key))[key], SESSION_KEY)).toBeUndefined();
  // Screen readers hear the result once, never a "Copied" that turns out wrong.
  expect(await liaPage.evaluate(() => announced.filter(Boolean))).toEqual([linksOnly]);
});

test("an older copy whose write fails late never erases a newer copy", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  await seed(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
  await liaPage.evaluate(() => {
    const set = chrome.storage.session.set.bind(chrome.storage.session);
    let calls = 0;
    let failFirst;
    chrome.storage.session.set = (items) => {
      calls += 1;
      // The first write hangs, then fails just after the second one lands.
      if (calls === 1) return new Promise((_, reject) => { failFirst = reject; });
      return set(items).then(() => setTimeout(() => failFirst(new Error("Session storage is full.")), 50));
    };
  });
  await chordClick(liaPage, "alpha");
  await copyKeys(liaPage);
  await chordClick(liaPage, "beta");
  await copyKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Copied 2 shortcuts.");
  await liaPage.waitForTimeout(300);
  await expect(toast(liaPage)).toHaveText("Copied 2 shortcuts.");
  const stored = await liaPage.evaluate(async (key) => (await chrome.storage.session.get(key))[key], SESSION_KEY);
  expect(stored.shortcuts.map((shortcut) => shortcut.title)).toEqual(["Title alpha", "Title beta"]);
});

test("a paste keeps an active selection in the same profile", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  await seed(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
  await chordClick(liaPage, "alpha", "beta");
  await writeClipboard(liaPage, "gamma.example");
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Pasted 1 shortcut.");
  expect(await liaPage.evaluate(() => selectedTileIds().sort())).toEqual(["alpha", "beta"]);
  await expect(liaPage.locator("#selectionCount")).toHaveText("2 selected");
  await expect(liaPage.locator(".tile.is-selected")).toHaveCount(2);
});

test("a repeated paste while one is saving is ignored", async ({ liaPage }) => {
  await seed(liaPage, [["alpha", 0, 0]]);
  await liaPage.evaluate(() => {
    for (let index = 0; index < 3; index += 1) {
      const transfer = new DataTransfer();
      transfer.setData("text/plain", "one.example\ntwo.example");
      document.body.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: transfer }));
    }
  });
  await expect(toast(liaPage)).toHaveText("Pasted 2 shortcuts.");
  await liaPage.waitForTimeout(300);
  await expect(toast(liaPage)).toHaveText("Pasted 2 shortcuts.");
  expect(await titles(liaPage)).toEqual(["Title alpha", "one.example", "two.example"]);
});

test("a paste pressed while a profile switch loads goes to the profile it opens", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  const { source, work } = await setupProfiles(liaPage);
  await writeClipboard(liaPage, "late.example");
  // Hold the switch while it loads its profile, before it joins the save
  // queue, then paste.
  await liaPage.evaluate((work) => {
    const load = loadProfileRecord;
    globalThis.switchReachedLoad = new Promise((resolve) => {
      globalThis.loadProfileRecord = async (id) => {
        globalThis.loadProfileRecord = load;
        resolve();
        await new Promise((release) => { globalThis.releaseSwitch = release; });
        return load(id);
      };
    });
    globalThis.switchDone = switchProfile(work);
  }, work);
  await liaPage.evaluate(() => switchReachedLoad);
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await liaPage.evaluate(() => { releaseSwitch(); return switchDone; });
  await expect(toast(liaPage)).toHaveText("Pasted 1 shortcut.");
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(work);
  expect(await titles(liaPage)).toEqual(["late.example"]);
  const sourceRecord = await liaPage.evaluate((id) => loadProfileRecord(id), source);
  expect(sourceRecord.tiles).toEqual([]);
});

test("a paste while the open profile is deleted goes to the profile that replaces it", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  const { source, work } = await setupProfiles(liaPage);
  await liaPage.evaluate((id) => switchProfile(id), work);
  await writeClipboard(liaPage, "late.example");
  // Hold the delete inside its storage write, after it took its place in the
  // save queue, then paste.
  await liaPage.evaluate((work) => {
    const write = storageSetItems;
    globalThis.deleteReachedWrite = new Promise((resolve) => {
      globalThis.storageSetItems = async (items) => {
        globalThis.storageSetItems = write;
        resolve();
        await new Promise((release) => { globalThis.releaseDelete = release; });
        return write(items);
      };
    });
    globalThis.deleteDone = handleDeleteProfile(work);
  }, work);
  await liaPage.evaluate(() => deleteReachedWrite);
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await liaPage.evaluate(() => { releaseDelete(); return deleteDone; });
  await expect(toast(liaPage)).toHaveText("Pasted 1 shortcut.");
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(source);
  expect(await titles(liaPage)).toEqual(["late.example"]);
});

test("text highlighted after a selection starts is copied as text", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  await seed(liaPage, [["alpha", 0, 0]]);
  const highlight = () => liaPage.evaluate(() => {
    showProfileCopyNotification("Highlight me");
    const range = document.createRange();
    range.selectNodeContents(profileCopyMessage);
    document.getSelection().removeAllRanges();
    document.getSelection().addRange(range);
    document.activeElement?.blur();
  });

  // A highlight made before the selection is cleared when it starts.
  await highlight();
  await chordClick(liaPage, "alpha");
  expect(await liaPage.evaluate(() => document.getSelection().toString())).toBe("");
  await copyKeys(liaPage);
  expect(await readClipboard(liaPage)).toBe("https://alpha.example/");

  // A highlight made afterward wins.
  await highlight();
  await copyKeys(liaPage);
  expect(await readClipboard(liaPage)).toBe("Highlight me");
  await expect(liaPage.locator(".tile.is-selected")).toHaveCount(1);
});

test("a failed uploaded-icon check reports the storage error and pastes nothing", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  const text = "https://alpha.example/";
  await liaPage.evaluate(async ({ key, text }) => {
    await chrome.storage.session.set({ [key]: { text, shortcuts: [
      { id: "a", title: "Uploaded", url: text, image: "lia-asset:v1:some-icon:120", x: 0, y: 0 }
    ] } });
    // The browser reports a failed read only through lastError, which the
    // callback checks; this marks the size read as failed.
    const sizeOf = chrome.storage.local.getBytesInUse.bind(chrome.storage.local);
    const report = chromeStorageError;
    let failing = false;
    chrome.storage.local.getBytesInUse = (keys, callback) => sizeOf(keys, (bytes) => {
      failing = true;
      try { callback(bytes); } finally { failing = false; }
    });
    globalThis.chromeStorageError = (operation) => (
      failing ? Object.assign(new Error("Read failed"), { name: "StorageError" }) : report(operation)
    );
  }, { key: SESSION_KEY, text });
  // The alert blocks the page, so it is dismissed as soon as it opens.
  const alerts = [];
  liaPage.on("dialog", (dialog) => {
    alerts.push(dialog.message());
    void dialog.dismiss();
  });
  await writeClipboard(liaPage, text);
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect.poll(() => alerts).toEqual([expect.stringContaining("Lia could not access browser storage.")]);
  expect((await readActiveProfile(liaPage)).tiles).toEqual([]);
});

function routeTitledPages(page, host = /\.example\//) {
  const requested = [];
  return page.route(host, (route) => {
    const { hostname } = new URL(route.request().url());
    requested.push(hostname);
    return route.fulfill({
      status: 200,
      contentType: "text/html",
      body: `<!doctype html><title>Page of ${hostname}</title>`
    });
  }).then(() => requested);
}

test("pasted links take their page titles, a few lookups at a time", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  let inFlight = 0;
  let maxInFlight = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await liaPage.route(/\.example\//, async (route) => {
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await gate;
    const { hostname } = new URL(route.request().url());
    await route.fulfill({ status: 200, contentType: "text/html", body: `<title>Page of ${hostname}</title>` });
    inFlight -= 1;
  });
  const hosts = ["a", "b", "c", "d", "e", "f"].map((name) => `${name}.example`);
  await writeClipboard(liaPage, hosts.join("\n"));
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Pasted 6 shortcuts.");
  await expect.poll(() => inFlight).toBe(4);
  expect(await titles(liaPage)).toEqual(hosts);

  release();
  await expect.poll(() => titles(liaPage)).toEqual(hosts.map((host) => `Page of ${host}`));
  expect(maxInFlight).toBe(4);
  expect((await readActiveProfile(liaPage)).tiles.map((tile) => tile.title))
    .toEqual(hosts.map((host) => `Page of ${host}`));
});

test("a pasted link renamed while its title save waits keeps the rename; the others still update", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  // Both titles arrive in the same moment, so they share one save.
  await liaPage.evaluate(() => {
    window.releaseTitles = null;
    const arrived = new Promise((resolve) => { window.releaseTitles = resolve; });
    lookUpShortcutTitle = async (url) => { await arrived; return `Page of ${new URL(url).hostname}`; };
  });
  await writeClipboard(liaPage, "one.example\ntwo.example");
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Pasted 2 shortcuts.");

  // Hold the save queue and queue a rename ahead of the title save, so the
  // rename commits after the title save was prepared but before it runs.
  await liaPage.evaluate(async () => {
    const held = new Promise((resolve) => { window.releaseQueue = resolve; });
    void enqueueActiveProfileSave(() => held);
    const [one] = state.tiles;
    window.renamed = saveTiles(state.tiles.map((tile) => (tile.id === one.id ? { ...tile, title: "My name" } : tile)));
    window.releaseTitles();
    await new Promise((resolve) => setTimeout(resolve, 50));
    window.releaseQueue();
    await window.renamed;
  });
  await expect.poll(() => titles(liaPage)).toEqual(["My name", "Page of two.example"]);
  expect((await readActiveProfile(liaPage)).tiles.map((tile) => tile.title)).toEqual(["My name", "Page of two.example"]);
});

test("a pasted copy of Lia shortcuts keeps its titles and looks nothing up", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  const requested = await routeTitledPages(liaPage);
  const { work } = await setupProfiles(liaPage);
  await seed(liaPage, [["alpha", 0, 0]]);
  await chordClick(liaPage, "alpha");
  await copyKeys(liaPage);
  await liaPage.evaluate((id) => switchProfile(id), work);
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Pasted 1 shortcut.");
  await liaPage.waitForTimeout(300);
  expect(await titles(liaPage)).toEqual(["Title alpha"]);
  expect(requested).toEqual([]);
});

test("with Online features off pasted links keep their hostnames and look nothing up", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  const requested = await routeTitledPages(liaPage);
  await liaPage.evaluate(() => setConnectedFeaturesConsent(CONNECTED_FEATURES_DECLINED));
  await writeClipboard(liaPage, "news.example");
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Pasted 1 shortcut.");
  await liaPage.waitForTimeout(300);
  expect(await titles(liaPage)).toEqual(["news.example"]);
  expect(requested).toEqual([]);
});

test("a failed title save is reported once and saves no later titles", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  const alerts = [];
  liaPage.on("dialog", (dialog) => { alerts.push(dialog.message()); return dialog.dismiss(); });
  await liaPage.evaluate(() => {
    // The first four titles arrive together; the rest arrive after that
    // save has failed.
    const arrived = new Promise((resolve) => { window.releaseTitles = resolve; });
    let calls = 0;
    lookUpShortcutTitle = async (url) => {
      const late = calls++ >= 4;
      await arrived;
      if (late) await new Promise((resolve) => setTimeout(resolve, 200));
      return `Page of ${new URL(url).hostname}`;
    };
  });
  const hosts = ["a", "b", "c", "d", "e", "f", "g", "h"].map((name) => `${name}.example`);
  await writeClipboard(liaPage, hosts.join("\n"));
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Pasted 8 shortcuts.");
  await liaPage.evaluate(() => {
    window.failedWrites = 0;
    saveProfileRecord = async () => {
      window.failedWrites += 1;
      throw Object.assign(new Error("Write failed"), { name: "StorageError" });
    };
    window.releaseTitles();
  });
  await expect.poll(() => alerts.length).toBe(1);
  await liaPage.waitForTimeout(500);
  expect(alerts).toEqual([expect.stringContaining("Lia could not access browser storage.")]);
  expect(await liaPage.evaluate(() => window.failedWrites)).toBe(1);
  expect(await titles(liaPage)).toEqual(hosts);
});

test("overlapping pastes share the limit of four title lookups", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  let inFlight = 0;
  let maxInFlight = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await liaPage.route(/\.example\//, async (route) => {
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await gate;
    const { hostname } = new URL(route.request().url());
    await route.fulfill({ status: 200, contentType: "text/html", body: `<title>Page of ${hostname}</title>` });
    inFlight -= 1;
  });
  const first = ["a", "b", "c"].map((name) => `${name}.example`);
  const second = ["d", "e", "f"].map((name) => `${name}.example`);
  for (const [batch, message] of [[first, "Pasted 3 shortcuts."], [second, "Pasted 3 shortcuts."]]) {
    await writeClipboard(liaPage, batch.join("\n"));
    await focusPage(liaPage);
    await pasteKeys(liaPage);
    await expect(toast(liaPage)).toHaveText(message);
  }
  await expect.poll(() => inFlight).toBe(4);
  await liaPage.waitForTimeout(200);
  expect(inFlight).toBe(4);

  release();
  await expect.poll(() => titles(liaPage)).toEqual([...first, ...second].map((host) => `Page of ${host}`));
  expect(maxInFlight).toBe(4);
});

test("titles that arrive close together share a save", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  await liaPage.evaluate(() => {
    let calls = 0;
    // Twenty titles, one every 20 ms.
    lookUpShortcutTitle = async (url) => {
      await new Promise((resolve) => setTimeout(resolve, 20 * ++calls));
      return `Page of ${new URL(url).hostname}`;
    };
  });
  const hosts = Array.from({ length: 20 }, (_, index) => `site${index}.example`);
  await writeClipboard(liaPage, hosts.join("\n"));
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Pasted 20 shortcuts.");
  await liaPage.evaluate(() => {
    window.titleSaves = 0;
    const save = saveProfileRecord;
    saveProfileRecord = (...args) => {
      window.titleSaves += 1;
      return save(...args);
    };
  });
  await expect.poll(() => titles(liaPage), { timeout: 5000 }).toEqual(hosts.map((host) => `Page of ${host}`));
  // Without the shared window this took one save per title.
  expect(await liaPage.evaluate(() => window.titleSaves)).toBeLessThanOrEqual(2);
});

test("another tab's change while titles save keeps that change, retries, and shows no alert", async ({ liaPage, context, extensionId }) => {
  await grantClipboard(liaPage);
  const alerts = [];
  liaPage.on("dialog", (dialog) => { alerts.push(dialog.message()); return dialog.dismiss(); });
  await liaPage.evaluate(() => {
    const arrived = new Promise((resolve) => { window.releaseTitles = resolve; });
    lookUpShortcutTitle = async (url) => { await arrived; return `Page of ${new URL(url).hostname}`; };
  });
  await writeClipboard(liaPage, "one.example\ntwo.example");
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Pasted 2 shortcuts.");

  const other = await context.newPage();
  await other.goto(`chrome-extension://${extensionId}/newtab.html`);
  await other.locator("#controlBar:not(.is-loading)").waitFor();

  // Hold this tab's save queue until its title save is queued, then let the
  // other tab rename "one" before that save runs.
  await liaPage.evaluate(async () => {
    const held = new Promise((resolve) => { window.releaseQueue = resolve; });
    void enqueueActiveProfileSave(() => held);
    window.releaseTitles();
    await new Promise((resolve) => setTimeout(resolve, TITLE_FIRST_SAVE_DELAY_MS + 100));
  });
  await other.evaluate(async () => {
    await saveTiles(state.tiles.map((tile) => (tile.url === "https://one.example/" ? { ...tile, title: "Renamed elsewhere" } : tile)));
  });
  await liaPage.evaluate(() => window.releaseQueue());

  await expect.poll(() => titles(liaPage)).toEqual(["Renamed elsewhere", "Page of two.example"]);
  expect((await readActiveProfile(liaPage)).tiles.map((tile) => tile.title)).toEqual(["Renamed elsewhere", "Page of two.example"]);
  expect(alerts).toEqual([]);
});

test("saving a pasted shortcut's other fields in the editor keeps a page title that arrived meanwhile", async ({ liaPage }) => {
  await grantClipboard(liaPage);
  await liaPage.evaluate(() => {
    const arrived = new Promise((resolve) => { window.releaseTitles = resolve; });
    lookUpShortcutTitle = async (url) => { await arrived; return `Page of ${new URL(url).hostname}`; };
  });
  await writeClipboard(liaPage, "one.example");
  await focusPage(liaPage);
  await pasteKeys(liaPage);
  await expect(toast(liaPage)).toHaveText("Pasted 1 shortcut.");
  await liaPage.evaluate(() => openEditor(state.tiles[0]));
  const dialog = liaPage.locator("#tileDialog");
  await expect(dialog.locator("#tileTitle")).toHaveValue("one.example");
  await liaPage.evaluate(() => window.releaseTitles());
  await expect.poll(() => titles(liaPage)).toEqual(["Page of one.example"]);

  await dialog.locator("label:has(#sourceMonogram)").click();
  await dialog.locator("#saveTileButton").click();
  await expect(dialog).toBeHidden();
  const [tile] = (await readActiveProfile(liaPage)).tiles;
  expect([tile.title, tile.iconMode]).toEqual(["Page of one.example", "monogram"]);
});
