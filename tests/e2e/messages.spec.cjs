const { test, expect } = require("./fixtures.cjs");
const { DIALOG_STORAGE_PROBLEM, STORAGE_PROBLEM, dialogError, openShortcutEditor, problems } = require("./page-helpers.cjs");

// Lia's own messages: under a field, in the open dialog, as a notification,
// or in a small dialog. fixtures.cjs fails a test that opens a browser dialog.

const TINY_GRID = { columns: 5, rows: 2 };

async function fillGrid(page) {
  await page.evaluate(async ({ columns, rows }) => {
    for (const [name, value] of [["columns", columns], ["rows", rows]]) {
      const input = settingsElement(`${name}Input`);
      input.value = String(value);
      await updateGridDimension(name, input);
    }
    const taken = searchCellKeys(state.searchWidget);
    const tiles = [];
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < columns; x += 1) {
        if (!taken.has(positionKey(x, y))) {
          tiles.push({ id: crypto.randomUUID(), title: `S${x}`, url: `https://s${x}-${y}.test/`, image: "", iconMode: "monogram", x, y });
        }
      }
    }
    await saveTiles(tiles);
    renderTiles();
  }, TINY_GRID);
}

const failWrites = (page) => page.evaluate(() => {
  window.originalSave = saveProfileRecord;
  saveProfileRecord = async () => { throw namedError("StorageError", "Synthetic failure"); };
});

test("a bad link says why under the field, and typing clears it", async ({ liaPage }) => {
  await liaPage.locator("#addTileButton").click();
  const input = liaPage.locator("#urlPromptInput");
  await liaPage.keyboard.press("Enter");
  const error = liaPage.locator("#urlPromptInputError");
  await expect(error).toHaveText("Enter a web address.");
  await input.fill("ftp://files.example.com");
  await expect(error).toHaveText("");
  await expect(input).not.toHaveAttribute("aria-invalid");
  await liaPage.keyboard.press("Enter");
  await expect(error).toHaveText("Shortcuts can only open http:// and https:// links.");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(input).toHaveAccessibleDescription(/http:\/\/ and https:\/\//);
  await expect(input).toBeFocused();
  // Closing the dialog forgets the message.
  await liaPage.keyboard.press("Escape");
  await liaPage.locator("#addTileButton").click();
  await expect(error).toHaveText("");
});

test("Save marks every wrong field and starts at the first", async ({ liaPage }) => {
  await openShortcutEditor(liaPage, "https://example.test/");
  const dialog = liaPage.locator("#tileDialog");
  await liaPage.locator("#sourceImage").check({ force: true });
  await liaPage.locator("#tileImage").fill("example.com/icon.png");
  await liaPage.locator("#tileTitle").fill(" ");
  await liaPage.locator("#tileUrl").fill("hello world");
  const top = (await dialog.boundingBox()).y;
  await liaPage.locator("#saveTileButton").click();
  await expect(liaPage.locator("#tileTitleError")).toHaveText("Enter a name.");
  await expect(liaPage.locator("#tileUrlError")).toHaveText("This isn't a web address. Try one like example.com.");
  await expect(liaPage.locator("#tileImageField .image-field-hint")).toHaveText("Enter an image link that starts with http:// or https://.");
  await expect(liaPage.locator("#tileTitle")).toBeFocused();
  // The dialog grows downward, so nothing moves under the pointer.
  expect((await dialog.boundingBox()).y).toBeCloseTo(top, 0);
});

test("a message never pushes a dialog's buttons out of a short window", async ({ liaPage }) => {
  await liaPage.setViewportSize({ width: 1180, height: 640 });
  await liaPage.locator("#searchConfigButton").click();
  await liaPage.locator("#searchEngineSelect").selectOption("custom");
  await liaPage.locator("#customSearchUrl").fill("https://example.com/search");
  await liaPage.locator("#saveSearchConfigButton").click();
  await expect(liaPage.locator("#customSearchUrlError")).not.toBeEmpty();
  await expect(liaPage.locator("#saveSearchConfigButton")).toBeInViewport({ ratio: 1 });
});

test("a failed save shows in the open dialog, and the next attempt clears it", async ({ liaPage }) => {
  await openShortcutEditor(liaPage, "https://example.test/");
  await failWrites(liaPage);
  await liaPage.locator("#saveTileButton").click();
  await expect(dialogError(liaPage)).toHaveText(DIALOG_STORAGE_PROBLEM);
  await expect(problems(liaPage)).toHaveCount(0);
  // The keyboard can try again from where it was.
  await expect(liaPage.locator("#saveTileButton")).toBeFocused();
  await liaPage.evaluate(() => { saveProfileRecord = originalSave; });
  await liaPage.keyboard.press("Enter");
  await expect(liaPage.locator("#tileDialog")).toBeHidden();
  await expect(liaPage.locator(".tile")).toHaveCount(1);
});

test("a full grid offers Change grid size, which opens Settings at the sliders", async ({ liaPage }) => {
  await fillGrid(liaPage);
  await liaPage.evaluate(() => setAutoHideControlBarEnabled(true));
  await liaPage.locator("#addTileButton").focus();
  await liaPage.keyboard.press("Enter");
  const notification = liaPage.locator("#profileCopyNotification");
  await expect(notification).toContainText("The grid is full.");
  await expect(liaPage.locator("dialog[open]")).toHaveCount(0);
  await expect(problems(liaPage)).toHaveCount(0);
  await liaPage.locator("#profileCopyActionButton").focus();
  await liaPage.keyboard.press("Enter");
  await expect(notification).toBeHidden();
  await expect(liaPage.locator("#columnsInput")).toBeInViewport();
  await expect(liaPage.locator("#columnsInput")).toBeFocused();
});

test("a failure stays, never repeats, and no more than three show", async ({ liaPage }) => {
  await liaPage.evaluate(() => { for (const text of ["one", "two", "three", "one"]) showProblemNotification(text); });
  await expect(problems(liaPage)).toHaveText(["two", "three", "one"]);
  const bottoms = await liaPage.locator(".problem-notification").evaluateAll((elements) => elements.map((element) => element.style.getPropertyValue("--notice-stack")));
  expect(bottoms.at(-1)).toBe("0px");
  await expect(liaPage.locator("#problemStatus")).toHaveText("one two three");
  await liaPage.evaluate(() => showProblemNotification("four"));
  await expect(problems(liaPage)).toHaveText(["three", "one", "four"]);
  await expect(liaPage.locator("#problemStatus")).toHaveText("four");
  // Results come and go beside it.
  await liaPage.evaluate(() => showProfileCopyNotification("Copied 1 shortcut."));
  await expect(liaPage.locator("#profileCopyNotification")).toBeHidden({ timeout: 6000 });
  await expect(problems(liaPage)).toHaveCount(3);
  // Closing one is not a click outside an open menu.
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".problem-notification button").last().click();
  await expect(problems(liaPage)).toHaveText(["three", "one"]);
  await expect(liaPage.locator("#settingsMenu")).toBeVisible();
});

test("every failed change on the page is reported, also after the first message was closed", async ({ liaPage }) => {
  const change = () => liaPage.evaluate(() => saveTiles([]).catch(reportStorageChangeError));
  await failWrites(liaPage);
  await change();
  await expect(problems(liaPage)).toHaveText([STORAGE_PROBLEM]);
  await liaPage.locator(".problem-notification button").click();
  await expect(problems(liaPage)).toHaveCount(0);
  await change();
  await expect(problems(liaPage)).toHaveText([STORAGE_PROBLEM]);
});

test("newer failures don't push out the stored notice about pages that were not added", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    await storePendingNotice([{ id: "r1", title: "Weather" }]);
  });
  const notice = '"Weather" was not added because the grid is full.';
  await expect(problems(liaPage)).toHaveText([notice]);
  await liaPage.evaluate(() => { for (const text of ["one", "two", "three"]) showProblemNotification(text); });
  await expect(problems(liaPage)).toHaveText([notice, "two", "three"]);
  // Failures in one frame are announced together, and each names its button.
  await expect(liaPage.locator("#problemStatus")).toHaveText("one two three");
  await liaPage.getByRole("button", { name: `Dismiss notification: ${notice}` }).click();
  await expect(problems(liaPage)).toHaveText(["two", "three"]);
  await expect.poll(() => liaPage.evaluate(() => storageGet(PENDING_NOTICE_KEY))).toBeFalsy();
});

test("a failed Online features choice shows only in its dialog, or as a notification from Settings", async ({ liaPage }) => {
  const failConsent = () => liaPage.evaluate(() => {
    window.originalSet = storageSet;
    storageSet = async () => { throw namedError("StorageError", "Synthetic failure"); };
  });
  const allowConsent = () => liaPage.evaluate(() => { storageSet = originalSet; });
  await liaPage.evaluate(() => {
    state.connectedFeaturesConsent = CONNECTED_FEATURES_DECLINED;
    showConnectedFeaturesDialog();
  });
  const accept = liaPage.locator("#acceptConnectedFeaturesButton");
  await failConsent();
  await accept.click();
  await expect(liaPage.locator("#connectedFeaturesError")).toHaveText("Lia could not save this choice. Try again.");
  await expect(problems(liaPage)).toHaveCount(0);
  await expect(accept).toBeFocused();
  await allowConsent();
  await liaPage.keyboard.press("Enter");
  await expect(liaPage.locator("#connectedFeaturesDialog")).toBeHidden();
  await expect(problems(liaPage)).toHaveCount(0);

  await failConsent();
  await liaPage.evaluate(() => setConnectedFeaturesConsent(CONNECTED_FEATURES_DECLINED));
  await expect(problems(liaPage)).toHaveText([STORAGE_PROBLEM]);
});

for (const [name, button, save] of [
  ["Search settings", "#searchConfigButton", "#saveSearchConfigButton"],
  ["Notes settings", "#notesConfigButton", "#saveNotesConfigButton"]
]) {
  test(`${name} keeps focus on Save after a failed save`, async ({ liaPage }) => {
    await liaPage.evaluate(() => showNotesWidgetToggle.click());
    await liaPage.locator(button).click();
    await failWrites(liaPage);
    await liaPage.locator(save).click();
    await expect(dialogError(liaPage)).toHaveText(DIALOG_STORAGE_PROBLEM);
    await expect(liaPage.locator(save)).toBeFocused();
  });
}

test("a widget that does not fit says why under its switch", async ({ liaPage }) => {
  await fillGrid(liaPage);
  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator("label.switch:has(#showNotesWidgetToggle)").click();
  await expect(liaPage.locator("#showNotesWidgetToggleError")).toContainText(/^Notes needs a free \d+×\d+ area\./);
  await expect(liaPage.locator("#showNotesWidgetToggle")).not.toBeChecked();
  await liaPage.keyboard.press("Escape");
  await liaPage.locator("#widgetsButton").click();
  await expect(liaPage.locator("#showNotesWidgetToggleError")).toBeEmpty();
});

test("an Undo that fails keeps Try again on screen and reports once", async ({ liaPage }) => {
  await openShortcutEditor(liaPage, "https://example.test/");
  await liaPage.locator("#saveTileButton").click();
  await liaPage.locator(".tile-edit").click();
  // A fake clock skips past the notification's five seconds below.
  await liaPage.clock.install();
  await liaPage.locator("#deleteTileButton").click();
  await failWrites(liaPage);
  await liaPage.locator("#shortcutUndoButton").click();
  await expect(liaPage.locator("#shortcutUndoButton")).toHaveText("Try again");
  await expect(liaPage.locator("#shortcutUndoNotification .problem-mark")).toBeVisible();
  await expect(problems(liaPage)).toHaveCount(0);
  await liaPage.mouse.move(5, 5);
  await liaPage.clock.fastForward(6000);
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeVisible();
  await liaPage.evaluate(() => { saveProfileRecord = originalSave; });
  await liaPage.locator("#shortcutUndoButton").click();
  await expect(liaPage.locator(".tile")).toHaveCount(1);
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
});

test("repaired data is explained once the page has rendered, and only Close or Escape dismisses it", async ({ liaPage }) => {
  await liaPage.evaluate(() => chrome.storage.local.set({ "liaProfilesIndex:v3": "damaged" }));
  await liaPage.reload();
  const notice = liaPage.getByRole("alertdialog", { name: "Lia repaired damaged data" });
  await expect(notice).toBeVisible();
  await expect(liaPage.locator("#searchWidget")).toBeVisible();
  await liaPage.mouse.click(5, 5);
  await expect(notice).toBeVisible();
  await liaPage.keyboard.press("Escape");
  await expect(notice).toBeHidden();
});

test.describe("importing a configuration", () => {
  test.use({ seedShortcuts: true });

  async function chooseFile(page, overrides = {}) {
    const text = await page.evaluate((extra) => JSON.stringify({
      format: EXPORT_FORMAT, version: EXPORT_VERSION, type: "config", exportedAt: "2026-12-03T12:00:00.000Z",
      profilesEnabled: false, activeProfileId: state.activeProfileId, assets: [],
      profiles: [{ ...state.activeProfile, tiles: state.activeProfile.tiles.slice(0, 2) }], ...extra
    }), overrides);
    await page.evaluate(() => openImportDialog("config"));
    await page.locator("#importFileInput").setInputFiles({ name: "synthetic.json", mimeType: "application/json", buffer: Buffer.from(text) });
  }

  test("cancelling replaces nothing and returns to Import", async ({ liaPage }) => {
    const confirm = liaPage.locator("#importConfirmDialog");
    for (const [how, leave] of [
      ["Enter on Cancel", (page) => page.keyboard.press("Enter")],
      ["Escape", (page) => page.keyboard.press("Escape")],
      ["a click outside", (page) => page.mouse.click(5, 5)]
    ]) {
      await test.step(how, async () => {
        await chooseFile(liaPage);
        await expect(confirm).toBeVisible();
        await expect(liaPage.locator("#importDialog")).toBeHidden();
        await expect(liaPage.locator("#importSummaryNow")).toHaveText("1 profile, 5 shortcuts");
        await expect(liaPage.locator("#importSummaryFile")).toHaveText(/^1 profile, 2 shortcuts, exported Dec\s3,\s2026$/);
        await leave(liaPage);
        await expect(confirm).toBeHidden();
        await expect(liaPage.locator("#importDialog")).toBeVisible();
        await expect(liaPage.locator(".tile")).toHaveCount(5);
        await liaPage.keyboard.press("Escape");
        await expect(liaPage.locator("#importDialog")).toBeHidden();
      });
    }
  });

  test("Export first saves the current configuration and leaves the choice open", async ({ liaPage }) => {
    await chooseFile(liaPage);
    const downloading = liaPage.waitForEvent("download");
    await liaPage.locator("#importExportFirstButton").click();
    const file = JSON.parse(require("node:fs").readFileSync(await (await downloading).path(), "utf8"));
    expect(file.profiles[0].tiles).toHaveLength(5);
    await expect(liaPage.locator("#importExportStatus")).toHaveText("Export created. Check that it's in your downloads before you replace everything.");
    await liaPage.getByRole("button", { name: "Replace everything" }).click();
    await expect(liaPage.locator("dialog[open]")).toHaveCount(0);
    await expect(liaPage.locator(".tile")).toHaveCount(2);
    await expect(liaPage.locator("#profileCopyMessage")).toHaveText("Configuration imported.");
  });

  test("an export that fails says so in the confirmation", async ({ liaPage }) => {
    await chooseFile(liaPage);
    await liaPage.evaluate(() => { downloadExport = () => { throw new Error("Synthetic export failure"); }; });
    await liaPage.locator("#importExportFirstButton").click();
    await expect(liaPage.locator("#importConfirmDialog .dialog-error")).toHaveText("Synthetic export failure");
    await expect(liaPage.locator("#importExportStatus")).toBeEmpty();
    await expect(liaPage.locator("#importConfirmDialog")).toBeVisible();
  });

  test("a file for one profile says where to import it", async ({ liaPage }) => {
    await chooseFile(liaPage, { type: "profile" });
    await expect(dialogError(liaPage)).toHaveText("This file holds one profile, not a full configuration. Import it under One profile instead.");
    await expect(liaPage.locator("#importConfirmDialog")).toBeHidden();
  });
});

test.describe("Escape and notifications", () => {
  test.use({ seedShortcuts: true });

  test("Escape closes the newest notification, one per press", async ({ liaPage }) => {
    await liaPage.evaluate(() => {
      document.activeElement?.blur();
      for (const text of ["one", "two", "three"]) showProblemNotification(text);
    });
    await liaPage.keyboard.press("Escape");
    await expect(problems(liaPage)).toHaveText(["one", "two"]);

    // Holding the key closes no more than the first press does.
    await liaPage.keyboard.down("Escape");
    await liaPage.keyboard.down("Escape");
    await liaPage.keyboard.down("Escape");
    await liaPage.keyboard.up("Escape");
    await expect(problems(liaPage)).toHaveText(["one"]);
    expect(await liaPage.evaluate(() => document.activeElement === document.body)).toBe(true);

    await liaPage.keyboard.press("Escape");
    await expect(problems(liaPage)).toHaveCount(0);
    // With none left, the key is the browser's again.
    expect(await liaPage.evaluate(() => document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
    ))).toBe(true);
  });

  test("Escape closes the focused notification and keeps focus on the page", async ({ liaPage }) => {
    await liaPage.evaluate(() => {
      for (const text of ["one", "two", "three"]) showProblemNotification(text);
    });
    const close = (name) => liaPage.getByRole("button", { name: `Dismiss notification: ${name}` });
    await close("one").focus();
    await liaPage.keyboard.press("Escape");
    await expect(problems(liaPage)).toHaveText(["two", "three"]);
    await expect(close("three")).toBeFocused();
    await liaPage.keyboard.press("Escape");
    await expect(close("two")).toBeFocused();
    await liaPage.keyboard.press("Escape");
    await expect(problems(liaPage)).toHaveCount(0);
    await expect(liaPage.locator(".tile-link").first()).toBeFocused();
  });

  test("Enter and Space on a close button move to the next notification, and a held Enter closes one", async ({ liaPage }) => {
    await liaPage.evaluate(() => {
      for (const text of ["one", "two", "three"]) showProblemNotification(text);
    });
    const close = (name) => liaPage.getByRole("button", { name: `Dismiss notification: ${name}` });
    await close("one").focus();
    await liaPage.keyboard.down("Enter");
    await expect(close("three")).toBeFocused();
    await liaPage.keyboard.down("Enter");
    await liaPage.keyboard.down("Enter");
    await liaPage.keyboard.up("Enter");
    await expect(problems(liaPage)).toHaveText(["two", "three"]);

    await liaPage.keyboard.press("Space");
    await expect(problems(liaPage)).toHaveText(["two"]);
    await expect(close("two")).toBeFocused();

    // After the last one, another Enter must not open a shortcut.
    await liaPage.keyboard.press("Enter");
    await expect(problems(liaPage)).toHaveCount(0);
    expect(await liaPage.evaluate(() => document.activeElement === document.body)).toBe(true);
  });

  test("clicking a close button with the mouse moves no focus", async ({ liaPage }) => {
    await liaPage.evaluate(() => { for (const text of ["one", "two"]) showProblemNotification(text); });
    await liaPage.getByRole("button", { name: "Dismiss notification: two" }).click();
    await expect(problems(liaPage)).toHaveText(["one"]);
    expect(await liaPage.evaluate(() => document.activeElement === document.body)).toBe(true);
  });

  test("a menu, a selection, a dialog, and a text field use Escape before notifications", async ({ liaPage }) => {
    await liaPage.evaluate(() => showProblemNotification("one"));
    await liaPage.locator("#settingsButton").click();
    await liaPage.keyboard.press("Escape");
    await expect(liaPage.locator("#settingsMenu")).toBeHidden();
    await expect(problems(liaPage)).toHaveCount(1);

    await liaPage.evaluate(() => setSelection([state.tiles[0].id]));
    await liaPage.keyboard.press("Escape");
    expect(await liaPage.evaluate(() => state.selection.size)).toBe(0);
    await expect(problems(liaPage)).toHaveCount(1);

    await liaPage.evaluate(() => openEditor(state.tiles[0]));
    await liaPage.keyboard.press("Escape");
    await expect(liaPage.locator("#tileDialog")).toBeHidden();
    await expect(problems(liaPage)).toHaveCount(1);

    await liaPage.locator("#searchInput").focus();
    await liaPage.keyboard.press("Escape");
    await liaPage.waitForTimeout(200);
    await expect(problems(liaPage)).toHaveCount(1);

    await liaPage.locator(".tile-link").first().focus();
    await liaPage.keyboard.press("Escape");
    await expect(problems(liaPage)).toHaveCount(0);
  });
});
