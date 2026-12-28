const { test, expect } = require("./fixtures.cjs");
const { readActiveProfile } = require("./page-helpers.cjs");

// Cmd+Z on macOS and Ctrl+Z elsewhere press the Undo notification's button,
// except in text fields, which keep their own undo.
test.use({ seedShortcuts: true });

const UNDO = "ControlOrMeta+z";

async function deleteShortcut(page, title) {
  await page.evaluate((title) => openEditor(state.tiles.find((tile) => tile.title === title)), title);
  await page.locator("#deleteTileButton").click();
  await expect(page.locator("#shortcutUndoNotification")).toBeVisible();
  await expect(page.locator(".tile", { hasText: title })).toHaveCount(0);
}

const tile = (page, title) => page.locator(".tile", { hasText: title });

// A press that must change nothing is checked after any save it could have
// started, so the check cannot pass before a restore lands.
async function pressUndoExpectingNothing(page) {
  await page.keyboard.press(UNDO);
  await page.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await activeProfileSaveOperation;
  });
}

// Runs the notification's real timer out early instead of waiting five seconds.
async function letUndoNotificationFade(page) {
  // Hover and focus pause the timer, as they do for people.
  await page.mouse.move(1, 1);
  await page.evaluate(() => {
    document.activeElement?.blur();
    startShortcutUndoTimer(30);
  });
  await expect(page.locator("#shortcutUndoNotification")).toBeHidden();
}

test("the undo key restores a deleted shortcut and leaves focus where it was", async ({ liaPage }) => {
  await deleteShortcut(liaPage, "GitHub");
  const youtube = tile(liaPage, "YouTube").locator(".tile-link");
  await youtube.focus();

  await liaPage.keyboard.press(UNDO);
  await expect(tile(liaPage, "GitHub")).toHaveCount(1);
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
  await expect(liaPage.locator("#shortcutUndoStatus")).toHaveText("Restored GitHub.");
  await expect(youtube).toBeFocused();
  await expect.poll(async () => (await readActiveProfile(liaPage)).tiles.some((entry) => entry.title === "GitHub"))
    .toBe(true);

  // With nothing left to undo, the key changes nothing.
  await liaPage.keyboard.press(UNDO);
  await expect(liaPage.locator(".tile")).toHaveCount(5);
});

test("the undo key waits while a profile row is held", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    await storageSet(PROFILES_ENABLED_KEY, true);
    state.profilesEnabled = true;
    updateProfilesVisibility();
    const [first] = state.profiles;
    await handleAddProfile();
    await switchProfile(first.id);
  });
  await expect(liaPage.locator(".tile")).toHaveCount(5);
  await deleteShortcut(liaPage, "GitHub");
  await liaPage.locator("#profilesButton").click();
  await liaPage.locator(".profile-drag-handle").first().hover();
  await liaPage.mouse.down();
  await liaPage.mouse.move(300, 300, { steps: 3 });
  await expect.poll(() => liaPage.evaluate(() => Boolean(state.profileDragging?.lifted))).toBe(true);
  await pressUndoExpectingNothing(liaPage);
  await expect(tile(liaPage, "GitHub")).toHaveCount(0);
  await liaPage.mouse.up();
  await expect.poll(() => liaPage.evaluate(() => state.profileDragging)).toBeNull();
  await liaPage.keyboard.press(UNDO);
  await expect(tile(liaPage, "GitHub")).toHaveCount(1);
});

test("the undo key from the notification itself moves focus to what it restored", async ({ liaPage }) => {
  await deleteShortcut(liaPage, "GitHub");
  await liaPage.locator("#shortcutUndoButton").focus();
  await liaPage.keyboard.press(UNDO);
  await expect(tile(liaPage, "GitHub").locator(".tile-link")).toBeFocused();
});

test("Notes and Search keep their own undo while a delete can be undone", async ({ liaPage }) => {
  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator(".settings-row").filter({ hasText: "Notes" }).locator("label.switch").click();
  await expect(liaPage.locator("#notesWidget")).toBeVisible();
  await liaPage.keyboard.press("Escape");
  await deleteShortcut(liaPage, "GitHub");

  const notes = liaPage.locator("#notesInput");
  await notes.click();
  await liaPage.keyboard.type("draft");
  await liaPage.keyboard.press(UNDO);
  await expect(notes).toHaveValue("");

  const search = liaPage.locator("#searchInput");
  await search.click();
  await liaPage.keyboard.type("query");
  await liaPage.keyboard.press(UNDO);
  await expect(search).toHaveValue("");

  await expect(tile(liaPage, "GitHub")).toHaveCount(0);
  await expect(liaPage.locator("#shortcutUndoButton")).toBeVisible();
});

test("an open dialog keeps the undo key", async ({ liaPage }) => {
  await deleteShortcut(liaPage, "GitHub");
  await liaPage.evaluate(() => openEditor(state.tiles[0]));
  await liaPage.locator("#tileDialog [data-close-dialog]").first().focus();
  await pressUndoExpectingNothing(liaPage);
  await expect(tile(liaPage, "GitHub")).toHaveCount(0);
});

test("the undo key undoes a grid change with Settings open and keeps it open", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  const columns = liaPage.locator("#columnsInput");
  const before = (await readActiveProfile(liaPage)).settings.columns;
  // A grid one column narrower than the seeded row moves its last shortcut.
  const rowEnd = await liaPage.evaluate(() => Math.max(...state.tiles.map((entry) => entry.x)) + 1);
  await columns.evaluate((slider, value) => {
    slider.value = String(value);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    slider.dispatchEvent(new Event("change", { bubbles: true }));
  }, rowEnd - 1);
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText(/^Moved 1 shortcut/);
  await columns.focus();

  await liaPage.keyboard.press(UNDO);
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings.columns).toBe(before);
  await expect(liaPage.locator("#settingsMenu")).toBeVisible();
  await expect(columns).toBeFocused();
  await expect(liaPage.locator("#shortcutUndoStatus")).toHaveText("Grid size and layout restored.");
});

test("the Undo button names its key", async ({ liaPage }) => {
  await deleteShortcut(liaPage, "GitHub");
  const isMac = await liaPage.evaluate(() => /mac/i.test(currentPlatform()));
  const button = liaPage.locator("#shortcutUndoButton");
  await expect(button).toHaveAttribute("title", isMac ? "Undo (\u2318Z)" : "Undo (Ctrl+Z)");
  await expect(button).toHaveAttribute("aria-keyshortcuts", isMac ? "Meta+Z" : "Control+Z");
  await expect(button).toHaveText("Undo");
});

test("the undo key still restores a delete after its notification fades", async ({ liaPage }) => {
  await deleteShortcut(liaPage, "GitHub");
  await letUndoNotificationFade(liaPage);

  await liaPage.keyboard.press(UNDO);
  await expect(tile(liaPage, "GitHub")).toHaveCount(1);
  // Nothing on screen named the delete, so a notice says what came back.
  await expect(liaPage.locator("#profileCopyMessage")).toHaveText('Restored "GitHub".');
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
  await expect.poll(async () => (await readActiveProfile(liaPage)).tiles.some((entry) => entry.title === "GitHub"))
    .toBe(true);

  await liaPage.keyboard.press(UNDO);
  await expect(liaPage.locator(".tile")).toHaveCount(5);
});

test("a faded Undo ends once the board changes", async ({ liaPage }) => {
  await deleteShortcut(liaPage, "GitHub");
  await letUndoNotificationFade(liaPage);
  // Any later change, here a moved shortcut, leaves the delete alone.
  await liaPage.evaluate(async () => {
    const google = state.tiles.find((entry) => entry.title === "Google");
    await saveTiles(state.tiles.map((entry) => (entry === google ? { ...entry, y: entry.y + 1 } : entry)));
    renderTiles();
  });
  const prevented = await liaPage.evaluate(() => {
    const event = new KeyboardEvent("keydown", {
      key: "z", code: "KeyZ", bubbles: true, cancelable: true,
      metaKey: /mac/i.test(currentPlatform()), ctrlKey: !/mac/i.test(currentPlatform())
    });
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(prevented).toBe(false);
  await expect(tile(liaPage, "GitHub")).toHaveCount(0);
  // Moving Google back does not revive it.
  await liaPage.evaluate(async () => {
    const google = state.tiles.find((entry) => entry.title === "Google");
    await saveTiles(state.tiles.map((entry) => (entry === google ? { ...entry, y: entry.y - 1 } : entry)));
    renderTiles();
  });
  await pressUndoExpectingNothing(liaPage);
  await expect(tile(liaPage, "GitHub")).toHaveCount(0);
});

for (const [name, close] of [
  ["the close button", (page) => page.locator("#shortcutUndoDismissButton").click()],
  ["Escape", (page) => page.keyboard.press("Escape")]
]) {
  test(`closing the notification with ${name} keeps its Undo for the key`, async ({ liaPage }) => {
    await deleteShortcut(liaPage, "GitHub");
    await liaPage.locator("#shortcutUndoButton").focus();
    await close(liaPage);
    await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
    await liaPage.keyboard.press(UNDO);
    await expect(tile(liaPage, "GitHub")).toHaveCount(1);
    await expect(liaPage.locator("#profileCopyMessage")).toHaveText('Restored "GitHub".');
  });
}

test("closing a notification whose board has moved on ends its Undo", async ({ liaPage }) => {
  await deleteShortcut(liaPage, "GitHub");
  await liaPage.locator("#shortcutUndoButton").focus();
  await liaPage.evaluate(() => saveTiles(state.tiles.map((entry) => (
    entry.title === "Google" ? { ...entry, y: entry.y + 1 } : entry
  ))));
  await liaPage.keyboard.press("Escape");
  expect(await liaPage.evaluate(() => pendingShortcutDeletion)).toBeNull();
});

test("the undo key still undoes a grid change after its notification fades", async ({ liaPage }) => {
  const before = (await readActiveProfile(liaPage)).settings.columns;
  const rowEnd = await liaPage.evaluate(() => Math.max(...state.tiles.map((entry) => entry.x)) + 1);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#columnsInput").evaluate((slider, value) => {
    slider.value = String(value);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    slider.dispatchEvent(new Event("change", { bubbles: true }));
  }, rowEnd - 1);
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText(/^Moved 1 shortcut/);
  await liaPage.keyboard.press("Escape");
  await letUndoNotificationFade(liaPage);

  await liaPage.keyboard.press(UNDO);
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings.columns).toBe(before);
  await expect(liaPage.locator("#profileCopyMessage")).toHaveText("Restored the grid size and layout.");
});

test("the search engine menu keeps the undo key", async ({ liaPage }) => {
  await deleteShortcut(liaPage, "GitHub");
  await liaPage.locator("#searchModeButton").click();
  const menu = liaPage.locator("#searchProviderMenu");
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitemradio").first().focus();
  await pressUndoExpectingNothing(liaPage);
  await expect(tile(liaPage, "GitHub")).toHaveCount(0);
  await expect(menu).toBeVisible();
});

test("a faded Undo ends when the board changes, even if the change is reversed before the key", async ({ liaPage }) => {
  await deleteShortcut(liaPage, "GitHub");
  await letUndoNotificationFade(liaPage);
  for (const step of [1, -1]) {
    await liaPage.evaluate(async (step) => {
      const google = state.tiles.find((entry) => entry.title === "Google");
      await saveTiles(state.tiles.map((entry) => (entry === google ? { ...entry, y: entry.y + step } : entry)));
      renderTiles();
    }, step);
  }
  await pressUndoExpectingNothing(liaPage);
  await expect(tile(liaPage, "GitHub")).toHaveCount(0);
  expect(await liaPage.evaluate(() => pendingShortcutDeletion)).toBeNull();
});

test("importing a configuration ends the Undo, whether or not its notification shows", async ({ liaPage }) => {
  // The import repeats the board the delete left, so only the import itself
  // can end the Undo.
  const importSameBoard = () => liaPage.evaluate(async () => {
    const profiles = structuredClone(await loadAllProfileRecords());
    await applyImportedConfig(validateConfigExport({ format: EXPORT_FORMAT, version: EXPORT_VERSION, type: "config",
      assets: [], profiles, activeProfileId: state.activeProfileId }));
  });
  await deleteShortcut(liaPage, "GitHub");
  await letUndoNotificationFade(liaPage);
  await importSameBoard();
  await pressUndoExpectingNothing(liaPage);
  await expect(tile(liaPage, "GitHub")).toHaveCount(0);

  await deleteShortcut(liaPage, "YouTube");
  await importSameBoard();
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
  await pressUndoExpectingNothing(liaPage);
  await expect(tile(liaPage, "YouTube")).toHaveCount(0);
});

test("closing the notification cancels a grid Undo still waiting to save", async ({ liaPage }) => {
  const rowEnd = await liaPage.evaluate(() => Math.max(...state.tiles.map((entry) => entry.x)) + 1);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#columnsInput").evaluate((slider, value) => {
    slider.value = String(value);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    slider.dispatchEvent(new Event("change", { bubbles: true }));
  }, rowEnd - 1);
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText(/^Moved 1 shortcut/);
  const narrowed = (await readActiveProfile(liaPage)).settings.columns;
  // Hold the Undo's write until after the close.
  await liaPage.evaluate(() => {
    const original = saveProfileRecord;
    window.releaseUndoSave = null;
    saveProfileRecord = async (...args) => {
      await new Promise((resolve) => { window.releaseUndoSave = resolve; });
      saveProfileRecord = original;
      return original(...args);
    };
  });
  await liaPage.locator("#shortcutUndoButton").click();
  await liaPage.waitForFunction(() => typeof window.releaseUndoSave === "function");
  await liaPage.locator("#shortcutUndoDismissButton").click();
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
  await liaPage.evaluate(() => window.releaseUndoSave());
  await liaPage.evaluate(() => activeProfileSaveOperation);
  expect((await readActiveProfile(liaPage)).settings.columns).toBe(narrowed);
  expect(await liaPage.evaluate(() => state.settings.columns)).toBe(narrowed);
});
