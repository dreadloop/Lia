const { test, expect } = require("./fixtures.cjs");
const { addShortcut, revealControls, problems } = require("./page-helpers.cjs");

// Newly added shortcuts show a dot before their label until they are seen.
// The unseen IDs live in one installation-local key.
const UNSEEN_KEY = "liaUnseenShortcuts:v1";
const PRIMARY = process.platform === "darwin" ? "Meta" : "Control";

// Headless pages always report themselves visible. Tests that need a mark to
// stay unseen hide the page the way a background tab is hidden.
async function setPageVisible(page, visible) {
  await page.evaluate((visible) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (visible ? "visible" : "hidden") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => !visible });
    document.dispatchEvent(new Event("visibilitychange"));
  }, visible);
}

async function openLia(context, extensionId, { hidden = false } = {}) {
  const page = await context.newPage();
  if (hidden) {
    await page.addInitScript(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    });
  }
  await page.goto(`chrome-extension://${extensionId}/newtab.html`);
  await page.locator("#controlBar:not(.is-loading)").waitFor();
  return page;
}

const storedUnseen = (page) => page.evaluate(async (key) => (await chrome.storage.local.get(key))[key], UNSEEN_KEY);
const newIds = (page) => page.locator(".tile.is-new").evaluateAll((tiles) => tiles.map((tile) => tile.dataset.id).sort());
const tileIds = (page) => page.evaluate(() => state.tiles.map((tile) => tile.id).sort());
const tileFor = (page, title) => page.locator(".tile", { has: page.locator(".tile-title", { hasText: title }) });

// Lays out shortcuts named by ID at [column, row] offsets from the row below
// Search. Seeding is not an add, so none of them is marked.
async function seed(page, layout) {
  await page.evaluate(async (layout) => {
    const search = defaultSearchPosition(state.settings);
    await saveTiles(layout.map(([id, dx, dy]) => ({
      id, title: `Title ${id}`, url: `https://${id}.example/`, iconMode: "monogram",
      monogramColor: "#1967d2", x: search.x + dx, y: search.y + 1 + dy
    })));
    renderTiles();
  }, layout);
}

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

async function chordClick(page, ...locators) {
  await page.keyboard.down(PRIMARY);
  await page.keyboard.down("Alt");
  for (const locator of locators) {
    const box = await locator.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
  await page.keyboard.up("Alt");
  await page.keyboard.up(PRIMARY);
}

async function bulkAdd(page, urls) {
  await revealControls(page);
  await page.locator("#addTileButton").click();
  await page.locator("#bulkAddButton").click();
  await page.locator("#bulkUrlsInput").fill(urls.join("\n"));
  await page.locator("#bulkAddSubmitButton").click();
  await expect(page.locator("#bulkAddDialog")).not.toBeVisible();
}

async function openEditorFor(page, tile) {
  await tile.hover();
  await tile.locator(".tile-edit").click();
  await expect(page.locator("#tileDialog")).toHaveAttribute("open", "");
}

async function closeEditor(page) {
  await page.keyboard.press("Escape");
  await expect(page.locator("#tileDialog")).not.toHaveAttribute("open", "");
}

test.describe("marking", () => {
  test.beforeEach(async ({ liaPage }) => {
    await setPageVisible(liaPage, false);
  });

  test("Add shortcut marks the new shortcut, and screen readers hear New", async ({ liaPage }) => {
    await addShortcut(liaPage, "https://single.example/", "Single");
    const tile = tileFor(liaPage, "Single");
    await expect(tile).toHaveClass(/is-new/);
    const id = await tile.getAttribute("data-id");
    await expect.poll(() => storedUnseen(liaPage)).toEqual([id]);
    const link = tile.locator(".tile-link");
    await expect(link).toHaveAttribute("aria-describedby", "tileNewDescription");
    await expect(link).toHaveAccessibleName("Single");
    await expect(link).toHaveAccessibleDescription("New");
    // The dot sits in the label's line, before the text, and not on the icon.
    const dot = await tile.locator(".tile-title").evaluate((title) => getComputedStyle(title, "::before").content);
    expect(dot).toBe('""');
  });

  test("bulk add marks every shortcut it adds", async ({ liaPage }) => {
    await bulkAdd(liaPage, ["https://one.example/", "https://two.example/"]);
    await expect(liaPage.locator(".tile.is-new")).toHaveCount(2);
    await expect.poll(async () => (await storedUnseen(liaPage))?.length).toBe(2);
  });

  test("Duplicate marks the copy", async ({ liaPage }) => {
    await seed(liaPage, [["alpha", 0, 0]]);
    await openEditorFor(liaPage, liaPage.locator('.tile[data-id="alpha"]'));
    await liaPage.locator("#duplicateTileButton").click();
    await expect(liaPage.locator(".tile")).toHaveCount(2);
    const ids = await newIds(liaPage);
    expect(ids).toHaveLength(1);
    expect(ids[0]).not.toBe("alpha");
    await expect.poll(() => storedUnseen(liaPage)).toEqual(ids);
  });

  test("a link drop marks the dropped shortcut", async ({ liaPage }) => {
    await liaPage.evaluate(() => {
      const rect = grid.getBoundingClientRect();
      const { cell } = gridMetrics();
      const point = { x: rect.left + cell / 2, y: rect.top + cell / 2 };
      const dataTransfer = new DataTransfer();
      dataTransfer.setData("text/uri-list", "https://dropped.example/");
      for (const type of ["dragenter", "dragover", "drop"]) {
        grid.dispatchEvent(new DragEvent(type, { dataTransfer, clientX: point.x, clientY: point.y, bubbles: true, cancelable: true }));
      }
    });
    await expect(liaPage.locator(".tile.is-new")).toHaveCount(1);
    await expect.poll(async () => (await storedUnseen(liaPage))?.length).toBe(1);
  });

  test("a context-menu add marks its shortcut, also when queued while no Lia page was open", async ({ liaPage }) => {
    const profileId = await liaPage.evaluate(() => state.activeProfileId);
    await liaPage.evaluate(async (profileId) => {
      await chrome.storage.local.set({ "liaPendingAddRequests:v1": [
        { id: "live-request", title: "Live add", url: "https://live.example/", profileId }
      ] });
    }, profileId);
    await expect(tileFor(liaPage, "Live add")).toHaveClass(/is-new/);

    // This page stops draining, so the next request waits for a fresh page.
    await liaPage.evaluate(async (profileId) => {
      processPendingAddRequests = async () => {};
      await chrome.storage.local.set({ "liaPendingAddRequests:v1": [
        { id: "queued-request", title: "Queued add", url: "https://queued.example/", profileId }
      ] });
    }, profileId);
    await liaPage.addInitScript(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    });
    await liaPage.reload();
    await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
    // The queued add joins the first render with its dot; the unseen live
    // add keeps its dot after the reload too.
    await expect(tileFor(liaPage, "Queued add")).toHaveClass(/is-new/);
    await expect(tileFor(liaPage, "Live add")).toHaveClass(/is-new/);
    await expect.poll(async () => (await storedUnseen(liaPage))?.length).toBe(2);
  });

  test("Paste marks every pasted shortcut and keeps the selection", async ({ liaPage }) => {
    await liaPage.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await seed(liaPage, [["alpha", 0, 0]]);
    await chordClick(liaPage, liaPage.locator('.tile[data-id="alpha"]'));
    await liaPage.evaluate(() => navigator.clipboard.writeText("https://p1.example/\nhttps://p2.example/\nhttps://p3.example/"));
    await liaPage.keyboard.press("ControlOrMeta+KeyV");
    await expect(liaPage.locator("#profileCopyMessage")).toHaveText("Pasted 3 shortcuts.");
    await expect(liaPage.locator(".tile.is-new")).toHaveCount(3);
    await expect(liaPage.locator('.tile[data-id="alpha"]')).toHaveClass(/is-selected/);
    await expect.poll(async () => (await storedUnseen(liaPage))?.length).toBe(3);
  });

  test("Copy to marks the copies, which show their dots on switching there", async ({ liaPage }) => {
    const { work } = await setupProfiles(liaPage);
    await seed(liaPage, [["alpha", 0, 0]]);
    await openEditorFor(liaPage, liaPage.locator('.tile[data-id="alpha"]'));
    await liaPage.locator("#copyTileButton").click();
    await liaPage.getByRole("menuitem", { name: "Work" }).click();
    await expect(liaPage.locator("#profileCopyMessage")).toHaveText("Copied 1 shortcut to Work.");
    // The source shortcut is not new.
    await expect(liaPage.locator(".tile.is-new")).toHaveCount(0);
    const stored = await storedUnseen(liaPage);
    expect(stored).toHaveLength(1);
    await liaPage.evaluate((id) => switchProfile(id), work);
    await expect(liaPage.locator(`.tile[data-id="${stored[0]}"]`)).toHaveClass(/is-new/);
  });
});

test.describe("never marking", () => {
  test.beforeEach(async ({ liaPage }) => {
    await setPageVisible(liaPage, false);
  });

  test("a configuration import marks nothing, even shortcuts that were unseen when exported", async ({ liaPage }) => {
    await addShortcut(liaPage, "https://exported.example/", "Exported");
    await expect(liaPage.locator(".tile.is-new")).toHaveCount(1);
    await liaPage.evaluate(async () => {
      const incoming = structuredClone(state.activeProfile);
      incoming.tiles.push({ id: "imported-tile", title: "Imported", url: "https://imported.example/", image: "", x: 0, y: 0 });
      await applyImportedConfig({
        profiles: [incoming], activeProfileId: incoming.id, profilesEnabled: false,
        controlBarPosition: state.controlBarPosition, autoHideControlBar: false
      });
    });
    await expect(liaPage.locator(".tile")).toHaveCount(2);
    await expect(liaPage.locator(".tile.is-new")).toHaveCount(0);
    await expect.poll(() => storedUnseen(liaPage)).toEqual([]);
  });

  test("a profile duplicate marks nothing", async ({ liaPage }) => {
    await addShortcut(liaPage, "https://original.example/", "Original");
    await expect(liaPage.locator(".tile.is-new")).toHaveCount(1);
    await liaPage.evaluate(() => handleDuplicateProfile(state.activeProfileId));
    await expect.poll(() => liaPage.evaluate(() => state.profiles.length)).toBe(2);
    await expect(liaPage.locator(".tile")).toHaveCount(1);
    expect(await liaPage.evaluate(() => state.profiles.findIndex((profile) => profile.id === state.activeProfileId))).toBe(1);
    await expect(liaPage.locator(".tile.is-new")).toHaveCount(0);
  });

  test("Undo brings no dot back, after the editor's Delete or a group delete in another tab", async ({ liaPage }) => {
    await addShortcut(liaPage, "https://undo.example/", "Undo me");
    const tile = tileFor(liaPage, "Undo me");
    await expect(tile).toHaveClass(/is-new/);
    await openEditorFor(liaPage, tile);
    await liaPage.locator("#deleteTileButton").click();
    await liaPage.locator("#shortcutUndoButton").click();
    await expect(tile).toHaveCount(1);
    await expect(tile).not.toHaveClass(/is-new/);

    await bulkAdd(liaPage, ["https://g1.example/", "https://g2.example/"]);
    await expect(liaPage.locator(".tile.is-new")).toHaveCount(2);
    // A group deleted in another tab, then restored by its Undo there.
    const ids = await newIds(liaPage);
    await liaPage.evaluate(async (ids) => {
      const before = state.activeProfile;
      const removed = { ...before, tiles: before.tiles.filter((tile) => !ids.includes(tile.id)) };
      await saveProfileRecords([removed], { baselineProfiles: [before] });
      await processExternalStorageChanges({ [profileRecordKey(state.activeProfileId)]: { newValue: true } });
    }, ids);
    await expect(liaPage.locator(".tile")).toHaveCount(1);
    await liaPage.evaluate(async (ids) => {
      const before = state.activeProfile;
      const restored = { ...before, tiles: [...before.tiles, ...ids.map((id, index) => ({
        id, title: id, url: `https://${index}.restored.example/`, image: "", x: index, y: 0
      }))] };
      await saveProfileRecords([restored], { baselineProfiles: [before] });
      await processExternalStorageChanges({ [profileRecordKey(state.activeProfileId)]: { newValue: true } });
    }, ids);
    await expect(liaPage.locator(".tile")).toHaveCount(3);
    await expect(liaPage.locator(".tile.is-new")).toHaveCount(0);
    await expect.poll(() => storedUnseen(liaPage)).toEqual([]);
  });

  test("moves and drags of seeded shortcuts mark nothing", async ({ liaPage }) => {
    await seed(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
    const alpha = await liaPage.locator('.tile[data-id="alpha"]').boundingBox();
    await liaPage.mouse.move(alpha.x + alpha.width / 2, alpha.y + alpha.height / 2);
    await liaPage.mouse.down();
    await liaPage.mouse.move(alpha.x + alpha.width / 2, alpha.y + alpha.height * 2.5, { steps: 8 });
    await liaPage.mouse.up();
    await expect.poll(() => liaPage.evaluate(() => state.tiles.find((tile) => tile.id === "alpha").y))
      .not.toBe(await liaPage.evaluate(() => defaultSearchPosition(state.settings).y + 1));
    await expect(liaPage.locator(".tile.is-new")).toHaveCount(0);
    expect(await storedUnseen(liaPage)).toBeUndefined();
  });
});

test("a shortcut counts as seen after a second on screen in a visible tab and keeps its dot until a profile switch or reload", async ({ liaPage }) => {
  await setPageVisible(liaPage, false);
  await addShortcut(liaPage, "https://seen.example/", "Seen");
  const tile = tileFor(liaPage, "Seen");
  await expect.poll(async () => (await storedUnseen(liaPage))?.length).toBe(1);
  // Hidden, time does not count.
  await liaPage.waitForTimeout(1300);
  expect(await storedUnseen(liaPage)).toHaveLength(1);

  await setPageVisible(liaPage, true);
  await liaPage.waitForTimeout(400);
  expect(await storedUnseen(liaPage)).toHaveLength(1);
  await expect.poll(() => storedUnseen(liaPage), { timeout: 3000 }).toEqual([]);
  await expect(tile).toHaveClass(/is-new/);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator(".tile.is-new")).toHaveCount(0);
});

test("a completed profile switch clears seen dots and moved dots and keeps unseen ones", async ({ liaPage }) => {
  const { work, source } = await setupProfiles(liaPage);
  await seed(liaPage, [["seen", 0, 0], ["unseen", 1, 0], ["moved", 2, 0], ["both", 3, 0]]);
  await liaPage.evaluate(() => markNewShortcuts(["seen"]));
  await expect.poll(() => liaPage.evaluate(() => seenNewShortcutIds.has("seen"))).toBe(true);
  await setPageVisible(liaPage, false);
  await liaPage.evaluate(() => {
    markNewShortcuts(["unseen", "both"]);
    markMovedShortcuts(["moved", "both"]);
  });
  const marks = () => liaPage.evaluate(() => Object.fromEntries(["new", "moved"].map((kind) =>
    [kind, [...document.querySelectorAll(`.tile.is-${kind}`)].map((tile) => tile.dataset.id).sort()])));
  const before = { new: ["both", "seen", "unseen"], moved: ["moved"] };
  expect(await marks()).toEqual(before);

  // A failed save, a cancelled switch, and a refresh of the open profile are
  // not completed switches.
  const failure = await liaPage.evaluate(async (work) => {
    const originals = [saveProfileRecords, saveProfilesIndex];
    saveProfileRecords = saveProfilesIndex = async () => { throw namedError("StorageError", "Synthetic failure"); };
    try {
      return await switchProfile(work).then(() => null, (error) => error.message);
    } finally {
      [saveProfileRecords, saveProfilesIndex] = originals;
    }
  }, work);
  expect(failure).toBe("Synthetic failure");
  expect(await marks()).toEqual(before);
  const cancelled = await liaPage.evaluate(async ({ work, source }) => {
    const pending = switchProfile(work);
    await switchProfile(source);
    return pending;
  }, { work, source });
  expect(cancelled).toBe(false);
  expect(await marks()).toEqual(before);
  await liaPage.evaluate(() => commitProfileView(state.activeProfile, prepareProfileView(state.activeProfile)));
  expect(await marks()).toEqual(before);

  expect(await liaPage.evaluate((id) => switchProfile(id), work)).toBe(true);
  expect(await liaPage.evaluate((id) => switchProfile(id), source)).toBe(true);
  expect(await marks()).toEqual({ new: ["both", "unseen"], moved: [] });
  // Touching the blue dot reveals no amber one behind it.
  await liaPage.evaluate(() => clearNewShortcuts(["both"]));
  expect(await marks()).toEqual({ new: ["unseen"], moved: [] });
});

test("a shortcut scrolled less than half into view does not count as seen", async ({ liaPage }) => {
  await setPageVisible(liaPage, false);
  await addShortcut(liaPage, "https://edge.example/", "Edge");
  const tile = tileFor(liaPage, "Edge");
  // Push the board so that only a third of the shortcut's cell stays on screen.
  await tile.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const board = document.querySelector(".page-shell") || document.body;
    board.style.transform = `translateY(${-rect.top - rect.height * 2 / 3}px)`;
  });
  const visibleShare = await tile.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return Math.max(0, rect.bottom) / rect.height;
  });
  expect(visibleShare).toBeGreaterThan(0.2);
  expect(visibleShare).toBeLessThan(0.45);
  await setPageVisible(liaPage, true);
  await liaPage.waitForTimeout(1500);
  expect(await storedUnseen(liaPage)).toHaveLength(1);

  // Fully back in view, it counts.
  await tile.evaluate(() => { (document.querySelector(".page-shell") || document.body).style.transform = ""; });
  await expect.poll(() => storedUnseen(liaPage), { timeout: 3000 }).toEqual([]);
});

test.describe("immediate clears", () => {
  test.beforeEach(async ({ liaPage }) => {
    await setPageVisible(liaPage, false);
  });

  test("dragging a new shortcut clears its dot and its stored ID", async ({ liaPage }) => {
    await addShortcut(liaPage, "https://dragged.example/", "Dragged");
    const tile = tileFor(liaPage, "Dragged");
    await expect.poll(async () => (await storedUnseen(liaPage))?.length).toBe(1);
    const box = await tile.boundingBox();
    await liaPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await liaPage.mouse.down();
    await liaPage.mouse.move(box.x + box.width / 2 + box.width * 1.2, box.y + box.height / 2, { steps: 8 });
    await liaPage.mouse.up();
    await expect(tile).not.toHaveClass(/is-new/);
    await expect(tile.locator(".tile-link")).not.toHaveAttribute("aria-describedby", /tileNewDescription/);
    await expect.poll(() => storedUnseen(liaPage)).toEqual([]);
  });

  test("opening the editor clears the dot at once", async ({ liaPage }) => {
    await addShortcut(liaPage, "https://edited.example/", "Edited");
    const tile = tileFor(liaPage, "Edited");
    await setPageVisible(liaPage, true);
    const classes = await tile.evaluate((element) => {
      openEditor(findTile(element.dataset.id));
      return element.className;
    });
    expect(classes).not.toContain("is-new");
    await closeEditor(liaPage);
    await expect.poll(() => storedUnseen(liaPage)).toEqual([]);
  });

  test("chord-selecting clears every selected shortcut, and a modifier click clears too", async ({ liaPage, context }) => {
    await bulkAdd(liaPage, ["https://s1.example/", "https://s2.example/", "https://s3.example/"]);
    await expect(liaPage.locator(".tile.is-new")).toHaveCount(3);
    const tiles = liaPage.locator(".tile");
    await chordClick(liaPage, tiles.nth(0), tiles.nth(1));
    await expect(liaPage.locator(".tile.is-new")).toHaveCount(1);
    await expect.poll(async () => (await storedUnseen(liaPage))?.length).toBe(1);
    await liaPage.keyboard.press("Escape");

    // A modifier click opens the last one in a background tab.
    const backgroundTab = context.waitForEvent("page");
    await liaPage.locator(".tile.is-new .tile-link").click({ modifiers: [PRIMARY] });
    await backgroundTab;
    await expect(liaPage.locator(".tile.is-new")).toHaveCount(0);
    await expect.poll(() => storedUnseen(liaPage)).toEqual([]);
  });

  test("selecting drops the dot at once", async ({ liaPage }) => {
    await seed(liaPage, [["alpha", 0, 0]]);
    await setPageVisible(liaPage, true);
    const classes = await liaPage.evaluate(() => {
      markNewShortcuts(["alpha"]);
      setSelection(["alpha"]);
      return tileElements.get("alpha").className;
    });
    expect(classes).toContain("is-selected");
    expect(classes).not.toContain("is-new");
  });

  test("a clear during the mark's own write still removes the stored ID", async ({ liaPage }) => {
    await liaPage.evaluate((key) => {
      const original = storageGet;
      storageGet = async (name) => {
        if (name === key) await new Promise((resolve) => setTimeout(resolve, 1500));
        return original(name);
      };
    }, UNSEEN_KEY);
    await addShortcut(liaPage, "https://in-flight.example/", "In flight");
    const tile = tileFor(liaPage, "In flight");
    await tile.evaluate((element) => openEditor(findTile(element.dataset.id)));
    await closeEditor(liaPage);
    await expect.poll(() => storedUnseen(liaPage), { timeout: 6000 }).toEqual([]);
  });

  test("a middle click opens and clears", async ({ liaPage, context }) => {
    await addShortcut(liaPage, "https://middle.example/", "Middle");
    const tile = tileFor(liaPage, "Middle");
    const backgroundTab = context.waitForEvent("page");
    await tile.locator(".tile-link").click({ button: "middle" });
    await backgroundTab;
    await expect(tile).not.toHaveClass(/is-new/);
  });

  test("opening the browser's menu on a shortcut clears it, by right-click or the menu key", async ({ liaPage }) => {
    await bulkAdd(liaPage, ["https://right.example/", "https://key.example/"]);
    await expect(liaPage.locator(".tile.is-new")).toHaveCount(2);
    await expect.poll(async () => (await storedUnseen(liaPage))?.length).toBe(2);
    const [right, key] = [liaPage.locator(".tile").nth(0), liaPage.locator(".tile").nth(1)];
    await right.locator(".tile-link").click({ button: "right" });
    await expect(right).not.toHaveClass(/is-new/);
    await expect(key).toHaveClass(/is-new/);
    await key.locator(".tile-link").focus();
    await liaPage.keyboard.press("ContextMenu");
    await expect(key).not.toHaveClass(/is-new/);
    await expect.poll(() => storedUnseen(liaPage)).toEqual([]);
  });
});

test("past 625 unseen shortcuts the oldest IDs drop first", async ({ liaPage }) => {
  await setPageVisible(liaPage, false);
  const old = Array.from({ length: 625 }, (_value, index) => `old-${index}`);
  await liaPage.evaluate(async ({ key, old }) => { await chrome.storage.local.set({ [key]: old }); }, { key: UNSEEN_KEY, old });
  await addShortcut(liaPage, "https://newest.example/", "Newest");
  const id = await tileFor(liaPage, "Newest").getAttribute("data-id");
  await expect.poll(async () => (await storedUnseen(liaPage))?.at(-1)).toBe(id);
  const stored = await storedUnseen(liaPage);
  expect(stored).toHaveLength(625);
  expect(stored[0]).toBe("old-1");
});

test("a failed mark write is silent and the add still succeeds", async ({ liaPage }) => {
  await setPageVisible(liaPage, false);
  await liaPage.evaluate((key) => {
    const original = storageSet;
    storageSet = (name, value) => (name === key
      ? Promise.reject(namedError("StorageError", "Quota exceeded"))
      : original(name, value));
  }, UNSEEN_KEY);
  await addShortcut(liaPage, "https://quiet.example/", "Quiet");
  await expect(tileFor(liaPage, "Quiet")).toHaveClass(/is-new/);
  await liaPage.waitForTimeout(300);
  await expect(problems(liaPage)).toHaveCount(0);
  expect(await storedUnseen(liaPage)).toBeUndefined();
  expect(await liaPage.evaluate(() => state.tiles.some((tile) => tile.title === "Quiet"))).toBe(true);
});

test("a failed mark write is tried once more", async ({ liaPage }) => {
  await setPageVisible(liaPage, false);
  await liaPage.evaluate((key) => {
    const original = storageSet;
    let failed = false;
    storageSet = (name, value) => {
      if (name !== key || failed) return original(name, value);
      failed = true;
      return Promise.reject(namedError("StorageError", "Busy"));
    };
  }, UNSEEN_KEY);
  await addShortcut(liaPage, "https://retried.example/", "Retried");
  const id = await tileFor(liaPage, "Retried").getAttribute("data-id");
  await expect.poll(() => storedUnseen(liaPage), { timeout: 4000 }).toEqual([id]);
});

test("a failed add shows no dot and stores no mark", async ({ liaPage }) => {
  await setPageVisible(liaPage, false);
  await liaPage.evaluate(() => {
    saveProfileRecord = async () => { throw namedError("StorageConflictError", "Lia changed in another tab.", "external-storage"); };
  });
  await liaPage.evaluate(() => {
    const rect = grid.getBoundingClientRect();
    const { cell } = gridMetrics();
    const point = { x: rect.left + cell / 2, y: rect.top + cell / 2 };
    const dataTransfer = new DataTransfer();
    dataTransfer.setData("text/uri-list", "https://failed.example/");
    for (const type of ["dragenter", "dragover", "drop"]) {
      grid.dispatchEvent(new DragEvent(type, { dataTransfer, clientX: point.x, clientY: point.y, bubbles: true, cancelable: true }));
    }
  });
  await expect(problems(liaPage)).toHaveText(["Lia changed in another tab."]);
  await expect(liaPage.locator(".tile")).toHaveCount(0);
  expect(await liaPage.evaluate(() => newShortcutIds.size)).toBe(0);
  expect(await storedUnseen(liaPage)).toBeUndefined();
});

test("with labels hidden the dot centers just below the icon", async ({ liaPage }) => {
  await setPageVisible(liaPage, false);
  await addShortcut(liaPage, "https://hidden-label.example/", "Hidden label");
  await liaPage.evaluate(() => { document.body.classList.add("hide-labels"); });
  const tile = tileFor(liaPage, "Hidden label");
  const geometry = await tile.evaluate((element) => {
    const icon = element.querySelector(".icon-art").getBoundingClientRect();
    const cell = element.getBoundingClientRect();
    const dot = getComputedStyle(element.querySelector(".tile-link"), "::after");
    return {
      content: dot.content,
      top: cell.top + parseFloat(dot.top),
      iconBottom: icon.bottom,
      cellBottom: cell.bottom,
      left: cell.left + parseFloat(dot.left),
      iconCenter: icon.left + icon.width / 2
    };
  });
  expect(geometry.content).toBe('""');
  expect(geometry.top).toBeGreaterThan(geometry.iconBottom);
  expect(geometry.top).toBeLessThan(geometry.cellBottom);
  expect(Math.abs(geometry.left - geometry.iconCenter)).toBeLessThan(1);
});

test("a long title truncates after the dot, which stays in view", async ({ liaPage }) => {
  await setPageVisible(liaPage, false);
  await addShortcut(liaPage, "https://long.example/", "A very long shortcut title that cannot fit in its cell");
  const title = liaPage.locator(".tile.is-new .tile-title");
  const fits = await title.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    // The ::before dot is the first thing on the line; the start of the text
    // follows it inside the label's box.
    const text = range.getClientRects()[0];
    return { overflowing: element.scrollWidth > element.clientWidth, textStart: text.left - box.left };
  });
  expect(fits.overflowing).toBe(true);
  expect(fits.textStart).toBeGreaterThan(5);
});

test.describe("across tabs", () => {
  test("every tab shows another tab's adds; a tab that saw one keeps its dot, other open tabs keep theirs, and later tabs show none", async ({ liaPage, context, extensionId }) => {
    await setPageVisible(liaPage, false);
    const other = await openLia(context, extensionId, { hidden: true });
    await addShortcut(liaPage, "https://shared.example/", "Shared");
    const id = await tileFor(liaPage, "Shared").getAttribute("data-id");
    await expect(other.locator(`.tile[data-id="${id}"]`)).toHaveClass(/is-new/);

    // The first tab sees it: storage drops the ID, both open tabs keep the dot.
    await setPageVisible(liaPage, true);
    await expect.poll(() => storedUnseen(liaPage), { timeout: 3000 }).toEqual([]);
    await expect(tileFor(liaPage, "Shared")).toHaveClass(/is-new/);
    await expect(other.locator(`.tile[data-id="${id}"]`)).toHaveClass(/is-new/);

    const later = await openLia(context, extensionId, { hidden: true });
    await expect(later.locator(`.tile[data-id="${id}"]`)).toHaveCount(1);
    await expect(later.locator(".tile.is-new")).toHaveCount(0);
  });

  test("a tab shows marks another tab made while it was starting", async ({ liaPage, context, extensionId }) => {
    await setPageVisible(liaPage, false);
    await seed(liaPage, [["gap", 0, 0]]);
    const page = await context.newPage();
    // The other tab's write lands right after this tab reads the list, before
    // it listens for changes.
    await page.addInitScript((key) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      const area = chrome.storage.local;
      const get = area.get.bind(area);
      let done = false;
      area.get = (keys, callback) => {
        if (done || !Array.isArray(keys) || !keys.includes(key) || typeof callback !== "function") return get(keys, callback);
        done = true;
        return get(keys, (result) => area.set({ [key]: ["gap"] }, () => callback(result)));
      };
    }, UNSEEN_KEY);
    await page.goto(`chrome-extension://${extensionId}/newtab.html`);
    await page.locator("#controlBar:not(.is-loading)").waitFor();
    await expect(page.locator('.tile[data-id="gap"]')).toHaveClass(/is-new/);
  });

  test("a mark another tab clears before this tab shows it never appears later", async ({ liaPage, context, extensionId }) => {
    await setPageVisible(liaPage, false);
    const other = await openLia(context, extensionId, { hidden: true });
    // A shortcut in a profile this tab is not showing, then deleted and
    // restored by Undo in another tab.
    await liaPage.evaluate((key) => chrome.storage.local.set({ [key]: ["ghost"] }), UNSEEN_KEY);
    await expect.poll(() => other.evaluate(() => newShortcutIds.has("ghost"))).toBe(true);
    await liaPage.evaluate((key) => chrome.storage.local.set({ [key]: [] }), UNSEEN_KEY);
    await expect.poll(() => other.evaluate(() => newShortcutIds.has("ghost"))).toBe(false);
    await seed(other, [["ghost", 0, 0]]);
    await expect(other.locator('.tile[data-id="ghost"]')).toHaveCount(1);
    await expect(other.locator(".tile.is-new")).toHaveCount(0);
  });

  test("a dot another tab clears stays on screen here until a profile switch", async ({ liaPage, context, extensionId }) => {
    await setPageVisible(liaPage, false);
    const { source, work } = await setupProfiles(liaPage);
    const other = await openLia(context, extensionId, { hidden: true });
    await addShortcut(liaPage, "https://drawn.example/", "Drawn");
    const id = await tileFor(liaPage, "Drawn").getAttribute("data-id");
    await expect(tileFor(liaPage, "Drawn")).toHaveClass(/is-new/);

    // The other tab counts the shortcut as seen, which takes it out of storage.
    await expect.poll(() => storedUnseen(liaPage)).toEqual([id]);
    await other.evaluate((key) => chrome.storage.local.set({ [key]: [] }), UNSEEN_KEY);
    await expect.poll(() => liaPage.evaluate(() => storedUnseenShortcutIds.size)).toBe(0);
    await expect(tileFor(liaPage, "Drawn")).toHaveClass(/is-new/);

    await liaPage.evaluate((work) => switchProfile(work), work);
    await liaPage.evaluate((source) => switchProfile(source), source);
    await expect(tileFor(liaPage, "Drawn")).not.toHaveClass(/is-new/);
  });

  test("a dot another tab clears while this tab shows another profile is gone on return", async ({ liaPage, context, extensionId }) => {
    await setPageVisible(liaPage, false);
    const { source, work } = await setupProfiles(liaPage);
    const other = await openLia(context, extensionId, { hidden: true });
    await addShortcut(liaPage, "https://away.example/", "Away");
    const id = await tileFor(liaPage, "Away").getAttribute("data-id");
    await expect.poll(() => storedUnseen(liaPage)).toEqual([id]);
    await liaPage.evaluate((work) => switchProfile(work), work);
    await other.evaluate((key) => chrome.storage.local.set({ [key]: [] }), UNSEEN_KEY);
    await expect.poll(() => liaPage.evaluate(() => storedUnseenShortcutIds.size)).toBe(0);
    await liaPage.evaluate((source) => switchProfile(source), source);
    await expect(tileFor(liaPage, "Away")).toHaveCount(1);
    await expect(tileFor(liaPage, "Away")).not.toHaveClass(/is-new/);
  });

  test("concurrent marks from two tabs merge", async ({ liaPage, context, extensionId }) => {
    await setPageVisible(liaPage, false);
    const other = await openLia(context, extensionId, { hidden: true });
    const [first, second] = await Promise.all([
      liaPage.evaluate(() => { const ids = ["a-1", "a-2", "a-3"]; markNewShortcuts(ids); return ids; }),
      other.evaluate(() => { const ids = ["b-1", "b-2", "b-3"]; markNewShortcuts(ids); return ids; })
    ]);
    await expect.poll(async () => [...(await storedUnseen(liaPage)) || []].sort()).toEqual([...first, ...second].sort());
  });
});
