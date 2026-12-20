const { test, expect } = require("./fixtures.cjs");
const { readActiveProfile } = require("./page-helpers.cjs");

// Restore defaults in Notes settings, which matches the one in Search settings.
test.use({ seedShortcuts: true });

async function layout(page, candidate) {
  await page.evaluate(async (candidate) => {
    await persistWidgetLayout(candidate);
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
  }, candidate);
}

function dialogRadio(page, group, name) {
  return page.locator("#notesConfigDialog")
    .getByRole("group", { name: group, exact: true })
    .getByRole("radio", { name, exact: true });
}

async function storedNotes(page) {
  const { colorMode, customColor, textSize, width, height, text } = (await readActiveProfile(page)).notesWidget;
  return { colorMode, customColor, textSize, width, height, text };
}

test("Restore defaults picks Auto, Default text, and 3×3, and only Save applies them", async ({ liaPage }) => {
  const { searchWidget, settings } = await liaPage.evaluate(() => ({ searchWidget: state.searchWidget, settings: state.settings }));
  await layout(liaPage, {
    tiles: [],
    searchWidget: { ...searchWidget, x: settings.columns - 5, y: settings.rows - 1, width: 5 },
    notesWidget: {
      enabled: true, x: 0, y: 0, width: 4, height: 4,
      colorMode: "custom", customColor: "#3f6f8f", textSize: "large"
    }
  });
  await liaPage.locator("#notesInput").fill("keep this note");
  await expect.poll(async () => (await readActiveProfile(liaPage)).notesWidget.text).toBe("keep this note");
  const customized = await storedNotes(liaPage);
  const card = liaPage.locator("#notesWidget");

  await liaPage.locator("#notesConfigButton").click();
  await liaPage.locator("#resetNotesConfigButton").click();
  await expect(dialogRadio(liaPage, "Background", "Auto")).toBeChecked();
  await expect(dialogRadio(liaPage, "Text", "Default")).toBeChecked();
  await expect(liaPage.locator("#notesCustomColorField")).toBeHidden();
  await expect(liaPage.locator("#notesWidthValue")).toHaveText("3");
  await expect(liaPage.locator("#notesHeightValue")).toHaveText("3");
  await expect(liaPage.locator("#notesSizeStatus")).toHaveText("");
  await expect(liaPage.locator("#notesSizeAnnouncement")).toHaveText("Width 3. Height 3.");
  // The card behind the dialog previews the defaults; nothing is saved yet.
  await expect(card).toHaveAttribute("data-text-size", "default");
  await expect(liaPage.locator("#notesInput")).toHaveCSS("font-size", "14px");
  await expect.poll(() => liaPage.evaluate(() => notesWidget.style.getPropertyValue("--notes-rows"))).toBe("3");
  expect(await storedNotes(liaPage)).toEqual(customized);

  await liaPage.getByRole("button", { name: "Cancel" }).filter({ visible: true }).click();
  await expect(liaPage.locator("#notesConfigDialog")).toBeHidden();
  await expect(card).toHaveAttribute("data-text-size", "large");
  await expect.poll(() => liaPage.evaluate(() => notesWidget.style.getPropertyValue("--notes-rows"))).toBe("4");
  expect(await storedNotes(liaPage)).toEqual(customized);

  await liaPage.locator("#notesConfigButton").click();
  await expect(dialogRadio(liaPage, "Background", "Custom")).toBeChecked();
  await liaPage.locator("#resetNotesConfigButton").click();
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesConfigDialog")).toBeHidden();
  // The custom color stays stored for the next time Custom is picked.
  await expect.poll(() => storedNotes(liaPage)).toEqual({
    colorMode: "default", customColor: "#3f6f8f", textSize: "default", width: 3, height: 3, text: "keep this note"
  });

  await liaPage.locator("#notesConfigButton").click();
  await dialogRadio(liaPage, "Background", "Custom").check();
  await expect(liaPage.locator("#notesCustomColorInput")).toHaveValue("#3f6f8f");
});

test("Restore defaults slides Search aside when 3×3 would cover it, and Cancel puts it back", async ({ liaPage }) => {
  await layout(liaPage, {
    tiles: [],
    searchWidget: { ...(await liaPage.evaluate(() => state.searchWidget)), x: 0, y: 2, width: 5 },
    notesWidget: { enabled: true, x: 0, y: 0, width: 2, height: 2 }
  });
  await liaPage.locator("#notesConfigButton").click();
  await liaPage.locator("#resetNotesConfigButton").click();
  await expect(liaPage.locator("#notesWidthValue")).toHaveText("3");
  await expect(liaPage.locator("#notesHeightValue")).toHaveText("3");
  await expect(liaPage.locator("#notesSizeStatus")).toHaveText("Moves Search 1 cell down.");
  await expect(liaPage.locator("#notesSizeAnnouncement")).toHaveText("Width 3. Height 3. Moves Search 1 cell down.");
  expect(await liaPage.evaluate(() => state.searchWidget.y)).toBe(2);

  await liaPage.getByRole("button", { name: "Cancel" }).filter({ visible: true }).click();
  await expect(liaPage.locator("#notesConfigDialog")).toBeHidden();
  expect((await readActiveProfile(liaPage)).searchWidget.y).toBe(2);

  await liaPage.locator("#notesConfigButton").click();
  await liaPage.locator("#resetNotesConfigButton").click();
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesConfigDialog")).toBeHidden();
  await expect.poll(async () => {
    const { searchWidget, notesWidget } = await readActiveProfile(liaPage);
    return [notesWidget.width, notesWidget.height, searchWidget.x, searchWidget.y];
  }).toEqual([3, 3, 0, 3]);
});

test("Restore defaults keeps the size and says why when the grid has no room for 3×3", async ({ liaPage }) => {
  // Shortcuts fill every cell outside Search and a 2×2 note, so growing the
  // note would need empty cells the grid doesn't have.
  await liaPage.evaluate(async () => {
    const { columns, rows } = state.settings;
    const searchWidget = { ...state.searchWidget, x: 0, y: rows - 1, width: 5 };
    const notesWidget = { ...state.notesWidget, enabled: true, x: 0, y: 0, width: 2, height: 2, colorMode: "yellow" };
    const tiles = [];
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < columns; x += 1) {
        if ((x < 2 && y < 2) || (y === rows - 1 && x < 5)) continue;
        tiles.push({ id: crypto.randomUUID(), title: `${x}:${y}`, url: `https://example.com/${x}/${y}`, x, y });
      }
    }
    await persistWidgetLayout({ tiles, searchWidget, notesWidget });
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
  });
  await liaPage.locator("#notesConfigButton").click();
  await liaPage.locator("#resetNotesConfigButton").click();
  // The other choices still return to their defaults.
  await expect(dialogRadio(liaPage, "Background", "Auto")).toBeChecked();
  await expect(liaPage.locator("#notesWidthValue")).toHaveText("2");
  await expect(liaPage.locator("#notesHeightValue")).toHaveText("2");
  const reason = "There aren't enough empty cells to return Notes to 3×3.";
  await expect(liaPage.locator("#notesSizeStatus")).toContainText(reason);
  await expect(liaPage.locator("#notesSizeAnnouncement")).toHaveText(`Width 2. Height 2. ${reason}`);

  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesConfigDialog")).toBeHidden();
  await expect.poll(async () => {
    const { notesWidget } = await readActiveProfile(liaPage);
    return [notesWidget.colorMode, notesWidget.width, notesWidget.height];
  }).toEqual(["default", 2, 2]);
});

test("Restore defaults lines up with the fields in Notes and Search settings, as Delete does in the shortcut editor", async ({ liaPage }) => {
  await layout(liaPage, { notesWidget: { enabled: true, x: 0, y: 0, width: 3, height: 3 } });
  // The button's own edge, where its hover fill starts, meets the fields'
  // left edge, as Save's right edge meets theirs on the right.
  const edges = (dialog, left, right) => liaPage.evaluate(([dialog, left, right]) => {
    const box = (element) => element.getBoundingClientRect();
    const fields = box(document.querySelector(`${dialog} fieldset`));
    return {
      left: box(document.querySelector(left)).left - fields.left,
      right: box(document.querySelector(right)).right - fields.right
    };
  }, [dialog, left, right]);

  await liaPage.locator(".tile").first().hover();
  await liaPage.locator(".tile .tile-edit").first().click();
  expect(await edges("#tileDialog", "#deleteTileButton", "#saveTileButton")).toEqual({ left: 0, right: 0 });
  await liaPage.keyboard.press("Escape");

  await liaPage.locator("#notesConfigButton").click();
  expect(await edges("#notesConfigDialog", "#resetNotesConfigButton", "#saveNotesConfigButton")).toEqual({ left: 0, right: 0 });
  await liaPage.keyboard.press("Escape");

  await liaPage.locator("#searchConfigButton").click();
  expect(await edges("#searchConfigDialog", "#resetSearchConfigButton", "#saveSearchConfigButton")).toEqual({ left: 0, right: 0 });
});
