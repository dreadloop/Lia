const { test, expect } = require("./fixtures.cjs");

// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

test("URL prompt padding stays open after required-field validation", async ({ liaPage }) => {
  await liaPage.evaluate(() => openUrlPrompt());
  const modal = liaPage.locator("#urlPromptDialog");
  await modal.getByRole("button", { name: "Next", exact: true }).click();
  expect(await liaPage.locator("#urlPromptInput").evaluate(input => input.validity.valueMissing)).toBe(true);
  const bounds = await modal.boundingBox();
  await liaPage.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height - 8);
  await expect(modal).toBeVisible();
  await liaPage.mouse.click(bounds.x - 20, bounds.y + bounds.height / 2);
  await expect(modal).toBeHidden();
});

test("URL fields fade the edge that hides scrolled text", async ({ liaPage }) => {
  await liaPage.evaluate(() => openUrlPrompt());
  const input = liaPage.locator("#urlPromptInput");
  const fades = () => input.evaluate(element => {
    const style = getComputedStyle(element);
    return [style.getPropertyValue("--scroll-fade-start"), style.getPropertyValue("--scroll-fade-end")];
  });
  await input.fill("short.example");
  await expect.poll(fades).toEqual(["0px", "0px"]);
  // Typing leaves the caret at the end, so the hidden text is at the start.
  await input.fill(`https://example.com/${"long-path-segment/".repeat(6)}icon.png`);
  await expect.poll(fades).toEqual(["24px", "0px"]);
  await input.press("Home");
  await expect.poll(fades).toEqual(["0px", "24px"]);
});

test("the search bar's end fade stops short of its clear button", async ({ liaPage }) => {
  const input = liaPage.locator("#searchInput");
  const inset = () => input.evaluate(element => getComputedStyle(element).getPropertyValue("--fade-inset-end"));
  const fadeEnd = () => input.evaluate(element => getComputedStyle(element).getPropertyValue("--scroll-fade-end"));
  await input.fill(`a long draft ${"that keeps going ".repeat(6)}`);
  await input.press("Home");
  await input.blur();
  // Chrome keeps the hidden clear button's space while a draft exists.
  await expect.poll(inset).toBe("26px");
  await expect.poll(fadeEnd).toBe("24px");
  await input.fill("");
  await expect.poll(inset).toBe("0px");
});

test("a same-profile refresh restores and cancels an active shortcut drag", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").first();
  const original = await tile.boundingBox();
  await liaPage.mouse.move(original.x + 30, original.y + 30);
  await liaPage.mouse.down();
  await liaPage.mouse.move(original.x + 170, original.y + 30, { steps: 5 });
  await expect(tile).toHaveClass(/dragging/);
  await liaPage.evaluate(() => commitProfileView(state.activeProfile, prepareProfileView(state.activeProfile)));
  await expect(tile).not.toHaveClass(/dragging/);
  await expect.poll(async () => (await tile.boundingBox()).x).toBeCloseTo(original.x, 1);
  await expect.poll(async () => (await tile.boundingBox()).y).toBeCloseTo(original.y, 1);
  await liaPage.mouse.move(1, 1);
  await liaPage.mouse.up();
  expect(await liaPage.evaluate(() => state.dragging)).toBeNull();
});

test("releasing a shortcut outside the grid leaves the next details click usable", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").first();
  const bounds = await tile.boundingBox();
  await liaPage.mouse.move(bounds.x + 30, bounds.y + 30);
  await liaPage.mouse.down();
  await liaPage.mouse.move(1, 1, { steps: 8 });
  await liaPage.mouse.up();
  await expect(tile).not.toHaveClass(/dragging/);
  await tile.hover();
  await tile.locator(".tile-edit").click();
  await expect(liaPage.locator("#tileDialog")).toBeVisible();
});

test("a profile switch cancels both widget drag snapshots without saving their destinations", async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const source = state.activeProfileId;
    await handleAddProfile();
    const destination = state.activeProfileId;
    await switchProfile(source);
    const searchBefore = { ...state.searchWidget };
    handleSearchPointerDown({ button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    handleSearchPointerMove({ pointerId: 1, clientX: 100, clientY: 0, preventDefault() {} });
    await switchProfile(destination);
    await handleSearchPointerUp({ pointerId: 1, clientX: 100, clientY: 0, preventDefault() {} });
    await persistWidgetLayout(profile => ({ notesWidget: { ...profile.notesWidget, enabled: true } }));
    const notesBefore = { ...state.notesWidget };
    handleNotesPointerDown({ button: 0, pointerId: 2, clientX: 0, clientY: 0 });
    handleNotesPointerMove({ pointerId: 2, clientX: 100, clientY: 0 });
    await switchProfile(source);
    await handleNotesPointerUp({ pointerId: 2, clientX: 100, clientY: 0, preventDefault() {} });
    const storedSearch = (await storageGet(profileRecordKey(source))).searchWidget;
    const storedNotes = (await storageGet(profileRecordKey(destination))).notesWidget;
    return { searchCancelled: state.searchDragging === null, notesCancelled: state.notesDragging === null,
      searchUnmoved: storedSearch.x === searchBefore.x && storedSearch.y === searchBefore.y,
      notesUnmoved: storedNotes.x === notesBefore.x && storedNotes.y === notesBefore.y };
  });
  expect(result).toEqual({ searchCancelled: true, notesCancelled: true, searchUnmoved: true, notesUnmoved: true });
});

test("Escape cancels a shortcut drag and restores its position", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").first();
  const original = await tile.boundingBox();
  await liaPage.mouse.move(original.x + 30, original.y + 30);
  await liaPage.mouse.down();
  await liaPage.mouse.move(original.x + 180, original.y + 30, { steps: 5 });
  await liaPage.keyboard.press("Escape");
  await expect(tile).not.toHaveClass(/dragging/);
  await expect.poll(async () => (await tile.boundingBox()).x).toBeCloseTo(original.x, 1);
  await liaPage.mouse.move(1, 1);
  await liaPage.mouse.up();
});

test("Escape after a short drag suppresses the release click over the original shortcut", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").first();
  const bounds = await tile.boundingBox();
  await tile.locator(".tile-link").evaluate(link => {
    globalThis.shortcutClicks = 0;
    link.addEventListener("click", event => { event.preventDefault(); globalThis.shortcutClicks++; });
  });
  await liaPage.mouse.move(bounds.x + 30, bounds.y + 30);
  await liaPage.mouse.down();
  await liaPage.mouse.move(bounds.x + 40, bounds.y + 30);
  await expect(tile).toHaveClass(/dragging/);
  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
  expect(await liaPage.evaluate(() => globalThis.shortcutClicks)).toBe(0);
  await tile.hover();
  await tile.locator(".tile-edit").click();
  await expect(liaPage.locator("#tileDialog")).toBeVisible();
});

for (const widget of ["Search", "Notes"]) {
  test(`Escape cannot dismiss ${widget} settings while they save`, async ({ liaPage }) => {
    const lower = widget.toLowerCase();
    await liaPage.evaluate(widget => {
      const pause = original => async (...args) => {
        await new Promise(resolve => { globalThis.releaseConfigSave = resolve; });
        return original(...args);
      };
      if (widget === "Search") {
        persistSearchLayout = pause(persistSearchLayout);
        openSearchConfigDialog();
        searchConfigForm.requestSubmit();
      } else {
        persistWidgetLayout = pause(persistWidgetLayout);
        openNotesConfigDialog();
        notesConfigForm.requestSubmit();
      }
    }, widget);
    await liaPage.waitForFunction(() => typeof globalThis.releaseConfigSave === "function");
    const modal = liaPage.locator(`#${lower}ConfigDialog`);
    await liaPage.keyboard.press("Escape");
    await expect(modal).toBeVisible();
    await liaPage.evaluate(() => releaseConfigSave());
    await expect(modal).toBeHidden();
  });
}

test("a cancelled configuration import keeps the existing view and reports no success", async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const oldProfile = state.activeProfileId;
    const profiles = structuredClone(await loadAllProfileRecords());
    const payload = { format: EXPORT_FORMAT, version: EXPORT_VERSION, type: "config", assets: [], profiles,
      activeProfileId: oldProfile, profilesEnabled: state.profilesEnabled,
      controlBarPosition: state.controlBarPosition, autoHideControlBar: state.autoHideControlBar,
      profileKeyboardShortcutsEnabled: state.profileKeyboardShortcutsEnabled };
    const originalFlush = flushNotesDraft, originalAlert = alert, originalConfirm = confirm;
    const messages = [];
    flushNotesDraft = async () => false;
    globalThis.alert = message => messages.push(message);
    globalThis.confirm = () => true;
    try {
      openImportDialog("config");
      await handleImportFile(new File([JSON.stringify(payload)], "synthetic.json"));
      return { messages, sameProfile: state.activeProfileId === oldProfile, stillOpen: importDialog.open };
    } finally { flushNotesDraft = originalFlush; globalThis.alert = originalAlert; globalThis.confirm = originalConfirm; }
  });
  expect(result).toEqual({ messages: [], sameProfile: true, stillOpen: true });
});

test("profile duplication waits for a queued rename", async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const id = state.activeProfileId;
    let release, entered;
    const started = new Promise(resolve => { entered = resolve; });
    const blocker = enqueueProfileIndexMutation(async () => {
      entered();
      await new Promise(resolve => { release = resolve; });
    });
    await started;
    const renaming = renameProfile(id, "Renamed profile");
    const copying = handleDuplicateProfile(id);
    release();
    await Promise.all([blocker, renaming, copying]);
    return state.activeProfile.name;
  });
  expect(result).toBe("Renamed profile copy");
});

test("panning keeps the quick-provider menu attached to its trigger", async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const input = settingsElement("columnsInput");
    input.value = "25";
    await updateGridDimension("columns", input);
    boardWrap.scrollLeft = 0;
    openSearchProviderMenu("search");
    const before = parseFloat(searchProviderMenu.style.left);
    boardWrap.scrollLeft = 100;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { moved: parseFloat(searchProviderMenu.style.left) !== before,
      open: !searchProviderMenu.hidden, scroll: boardWrap.scrollLeft };
  });
  expect(result.scroll).toBeGreaterThan(0);
  expect(result.open).toBe(true);
  expect(result.moved).toBe(true);
});

async function expectColorInputToggles(input) {
  const pickerOpen = () => input.evaluate((element) => element.matches(":open"));
  await input.click();
  await expect.poll(pickerOpen).toBe(true);
  await input.click();
  await expect.poll(pickerOpen).toBe(false);
  // Closing the picker keeps the input in place and focused.
  await expect(input).toBeFocused();
  await input.click();
  await expect.poll(pickerOpen).toBe(true);
  await input.click();
  await expect.poll(pickerOpen).toBe(false);
}

test("pressing an open Settings or Notes color picker again dismisses it", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await expectColorInputToggles(liaPage.locator("#bgColorInput"));
  await liaPage.locator("#labelColorModeSelect").selectOption("custom");
  await expectColorInputToggles(liaPage.locator("#labelCustomColorInput"));
  await liaPage.keyboard.press("Escape");

  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator(".settings-row").filter({ hasText: "Notes" }).locator("label.switch").click();
  await liaPage.keyboard.press("Escape");
  await liaPage.locator("#notesConfigButton").click();
  await liaPage.locator("#notesConfigDialog").getByRole("radio", { name: "Custom", exact: true }).check();
  await expectColorInputToggles(liaPage.locator("#notesCustomColorInput"));
});

test("search and chat provider menus open at the same place under the mode switch", async ({ liaPage }) => {
  const menu = liaPage.locator("#searchProviderMenu");
  const menuLeft = () => menu.evaluate((element) => parseFloat(element.style.left));
  const switchLeft = await liaPage.locator(".search-widget-mode-switch")
    .evaluate((element) => element.getBoundingClientRect().left);

  await liaPage.locator("#searchModeButton").click();
  await expect(menu).toBeVisible();
  const searchLeft = await menuLeft();
  await liaPage.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  await liaPage.locator("#chatModeButton").click();
  await expect(liaPage.locator("#chatModeButton")).toHaveAttribute("aria-pressed", "true");
  await liaPage.locator("#chatModeButton").click();
  await expect(menu).toBeVisible();
  const chatLeft = await menuLeft();

  expect(searchLeft).toBeCloseTo(switchLeft, 1);
  expect(chatLeft).toBeCloseTo(searchLeft, 1);
});

test("background field captions only activate their control over the caption text", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("url");
  const caption = liaPage.locator("label[for=bgUrlInput]");
  const input = liaPage.locator("#bgUrlInput");
  await expect(liaPage.getByRole("textbox", { name: "Image URL", exact: true })).toBeVisible();

  const captionBox = await caption.boundingBox();
  const inputBox = await input.boundingBox();
  expect(captionBox.width).toBeLessThan(inputBox.width / 2);

  await liaPage.mouse.click(inputBox.x + inputBox.width - 8, captionBox.y + captionBox.height / 2);
  await expect(input).not.toBeFocused();

  await caption.click();
  await expect(input).toBeFocused();

  await liaPage.locator("#bgTypeSelect").selectOption("upload");
  const uploadCaption = liaPage.locator("label[for=bgUploadInput]");
  await expect(uploadCaption).toHaveText("Image file");
  const uploadBox = await uploadCaption.boundingBox();
  const textWidth = await uploadCaption.evaluate(label => {
    const range = document.createRange();
    range.selectNodeContents(label);
    return range.getBoundingClientRect().width;
  });
  expect(uploadBox.width).toBeLessThanOrEqual(textWidth + 1);
});
