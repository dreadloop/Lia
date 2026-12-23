const { test, expect } = require("./fixtures.cjs");

const SIZES = [["Small", "small", "11px"], ["Default", "default", "14px"], ["Large", "large", "17px"], ["Extra large", "extra-large", "20px"]];

async function enableNotes(page) {
  await page.locator("#widgetsButton").click();
  await page.locator(".settings-row").filter({ hasText: "Notes" }).locator("label.switch").click();
  await expect(page.locator("#notesWidget")).toBeVisible();
  await page.keyboard.press("Escape");
}

function textGroup(page) {
  return page.locator("#notesConfigDialog").getByRole("group", { name: "Text", exact: true });
}

function storedTextSize(page) {
  return page.evaluate(async () => ({
    live: state.notesWidget.textSize,
    committed: state.activeProfile.notesWidget.textSize,
    stored: (await storageGet(profileRecordKey(state.activeProfileId))).notesWidget.textSize
  }));
}

test("Notes text size previews on the sharp card, cancels, and saves without touching the draft", async ({ liaPage }) => {
  await enableNotes(liaPage);
  const input = liaPage.locator("#notesInput");
  await input.fill("Today\n- Renew car registration");
  await expect(input).toHaveCSS("font-size", "14px");
  await liaPage.locator("#notesConfigButton").click();
  const group = textGroup(liaPage);
  await expect(group.getByRole("radio")).toHaveCount(4);
  await expect(group.getByRole("radio", { name: "Default", exact: true })).toBeChecked();

  // While the dialog is open, the page shell's overlay dims and blurs the
  // board and the card sits above it, so the preview can be read.
  const layers = () => liaPage.evaluate(() => ({
    overlay: getComputedStyle(document.querySelector(".page-shell"), "::after").display,
    overlayZ: Number(getComputedStyle(document.querySelector(".page-shell"), "::after").zIndex),
    notesZ: Number(getComputedStyle(notesWidgetElement).zIndex),
    backdrop: getComputedStyle(notesConfigDialog, "::backdrop").backgroundColor
  }));
  const open = await layers();
  expect(open.overlay).toBe("block");
  expect(open.notesZ).toBeGreaterThan(open.overlayZ);
  expect(open.backdrop).toBe("rgba(0, 0, 0, 0)");

  for (const [name, , size] of SIZES) {
    await group.getByRole("radio", { name, exact: true }).check();
    await expect(input).toHaveCSS("font-size", size);
  }
  expect(await storedTextSize(liaPage)).toEqual({ live: "default", committed: "default", stored: "default" });
  await liaPage.keyboard.press("Escape");
  await expect(input).toHaveCSS("font-size", "14px");
  expect((await layers()).overlay).toBe("none");

  await liaPage.locator("#notesConfigButton").click();
  await expect(group.getByRole("radio", { name: "Default", exact: true })).toBeChecked();
  await group.getByRole("radio", { name: "Small", exact: true }).check();
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesConfigDialog")).toBeHidden();
  await expect(input).toHaveCSS("font-size", "11px");
  expect(await storedTextSize(liaPage)).toEqual({ live: "small", committed: "small", stored: "small" });
  await expect(input).toHaveValue("Today\n- Renew car registration");

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(input).toHaveCSS("font-size", "11px");
  await expect(input).toHaveValue("Today\n- Renew car registration");
  await liaPage.locator("#notesConfigButton").click();
  await expect(group.getByRole("radio", { name: "Small", exact: true })).toBeChecked();
});

test("Notes text sizes move with arrow keys and their Aa samples share one baseline", async ({ liaPage }) => {
  await enableNotes(liaPage);
  await liaPage.locator("#notesConfigButton").click();
  const group = textGroup(liaPage);
  await group.getByRole("radio", { name: "Default", exact: true }).focus();
  await liaPage.keyboard.press("ArrowRight");
  await expect(group.getByRole("radio", { name: "Large", exact: true })).toBeChecked();
  await liaPage.keyboard.press("ArrowRight");
  await expect(group.getByRole("radio", { name: "Extra large", exact: true })).toBeChecked();
  await expect(liaPage.locator("#notesInput")).toHaveCSS("font-size", "20px");

  // A zero-size inline block's bottom edge sits on its line's baseline.
  const samples = await liaPage.evaluate(() => [...document.querySelectorAll(".notes-text-size-glyph")].map((glyph) => {
    const probe = document.createElement("b");
    probe.style.cssText = "display:inline-block;width:0;height:0";
    glyph.append(probe);
    const baseline = probe.getBoundingClientRect().bottom;
    probe.remove();
    return { baseline, size: getComputedStyle(glyph).fontSize };
  }));
  expect(samples.map(({ size }) => size)).toEqual(SIZES.map(([, , size]) => size));
  for (const { baseline } of samples) expect(Math.abs(baseline - samples[0].baseline)).toBeLessThan(0.5);
});

async function openOtherTab(page, context) {
  const other = await context.newPage();
  await other.goto(page.url());
  await other.locator("#controlBar:not(.is-loading)").waitFor();
  return other;
}

function setNotesAppearance(page, changes) {
  return page.evaluate((changes) => persistWidgetLayout({ notesWidget: { ...state.notesWidget, ...changes } }), changes);
}

test("an open Notes settings dialog follows another tab's appearance and never saves over it", async ({ liaPage, context }) => {
  await enableNotes(liaPage);
  await liaPage.locator("#notesConfigButton").click();
  const group = textGroup(liaPage);
  const input = liaPage.locator("#notesInput");
  const status = liaPage.locator("#notesSizeStatus");
  const other = await openOtherTab(liaPage, context);

  // An untouched dialog follows silently.
  await setNotesAppearance(other, { textSize: "large" });
  await expect(group.getByRole("radio", { name: "Large", exact: true })).toBeChecked();
  await expect(input).toHaveCSS("font-size", "17px");
  await expect(status).toHaveText("");

  // An edited one resets to what the other tab saved and says why.
  await group.getByRole("radio", { name: "Small", exact: true }).check();
  await expect(input).toHaveCSS("font-size", "11px");
  await setNotesAppearance(other, { colorMode: "yellow" });
  await expect(status).toHaveText("Notes changed in another tab, so its settings were reset.");
  await expect(group.getByRole("radio", { name: "Large", exact: true })).toBeChecked();
  await expect(liaPage.locator("#notesConfigDialog").getByRole("radio", { name: "Yellow", exact: true })).toBeChecked();
  await expect(input).toHaveCSS("font-size", "17px");
  await expect(liaPage.locator("#notesWidget")).toHaveAttribute("data-background", "yellow");

  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesConfigDialog")).toBeHidden();
  const stored = await other.evaluate(async () => (await storageGet(profileRecordKey(state.activeProfileId))).notesWidget);
  expect([stored.textSize, stored.colorMode]).toEqual(["large", "yellow"]);
  await other.close();
});

test("another tab's Notes text save keeps the open dialog's preview", async ({ liaPage, context }) => {
  await enableNotes(liaPage);
  await liaPage.locator("#notesConfigButton").click();
  await textGroup(liaPage).getByRole("radio", { name: "Extra large", exact: true }).check();
  const other = await openOtherTab(liaPage, context);
  await other.locator("#notesInput").fill("Edited in the other tab");
  await other.evaluate(() => flushNotesDraft());
  await expect(liaPage.locator("#notesInput")).toHaveValue("Edited in the other tab");
  await expect(liaPage.locator("#notesInput")).toHaveCSS("font-size", "20px");
  await expect(textGroup(liaPage).getByRole("radio", { name: "Extra large", exact: true })).toBeChecked();
  await expect(liaPage.locator("#notesSizeStatus")).toHaveText("");
  await other.close();
});

test("another tab's profile switch closes Notes and Search settings so neither saves into the new profile", async ({ liaPage, context }) => {
  await enableNotes(liaPage);
  const firstId = await liaPage.evaluate(() => state.activeProfileId);
  const other = await openOtherTab(liaPage, context);
  const switchOther = (id, create) => other.evaluate(({ id, create }) => switchProfile(id, create ? {
    persistProfiles: [{
      id, name: "Work", tiles: [],
      settings: createDefaultSettings(),
      searchWidget: createDefaultSearchWidget(DEFAULT_SETTINGS),
      notesWidget: { ...createDefaultNotesWidget(DEFAULT_SETTINGS), enabled: true, textSize: "small" }
    }]
  } : {}), { id, create });

  await liaPage.locator("#notesConfigButton").click();
  await textGroup(liaPage).getByRole("radio", { name: "Extra large", exact: true }).check();
  await switchOther("e2e-work-profile", true);
  await expect.poll(() => liaPage.evaluate(() => state.activeProfileId)).toBe("e2e-work-profile");
  await expect(liaPage.locator("#notesConfigDialog")).toBeHidden();
  await expect(liaPage.locator("#notesInput")).toHaveCSS("font-size", "11px");

  await liaPage.locator("#searchConfigButton").click();
  await expect(liaPage.locator("#searchConfigDialog")).toBeVisible();
  await switchOther(firstId, false);
  await expect.poll(() => liaPage.evaluate(() => state.activeProfileId)).toBe(firstId);
  await expect(liaPage.locator("#searchConfigDialog")).toBeHidden();
  const work = await liaPage.evaluate(async () => (await storageGet(profileRecordKey("e2e-work-profile"))).notesWidget.textSize);
  expect(work).toBe("small");
  await other.close();
});

for (const [name, size] of [["Default", "default"], ["Extra large", "extra-large"]]) {
  test(`at ${name} text, the Notes save-error row never covers the line being typed`, async ({ liaPage }) => {
    await liaPage.evaluate(async (textSize) => {
      await persistWidgetLayout({ notesWidget: { ...state.notesWidget, enabled: true, width: 2, height: 2, textSize } });
      renderNotesWidget();
      renderTiles();
    }, size);
    const input = liaPage.locator("#notesInput");
    await input.fill(Array.from({ length: 24 }, (_, line) => `Line ${line + 1} of a long note`).join("\n"));
    await liaPage.evaluate(() => flushNotesDraft());
    await input.focus();
    await liaPage.keyboard.press("ControlOrMeta+End");
    await liaPage.evaluate(() => {
      globalThis.originalNotesSave = saveProfileRecord;
      saveProfileRecord = async () => { throw new Error("injected Notes failure"); };
    });
    await liaPage.keyboard.type(" unsaved");
    await expect(liaPage.locator("#notesSaveStatus")).toBeVisible({ timeout: 5_000 });
    const caretClear = () => liaPage.evaluate(() => {
      const status = notesSaveStatus.getBoundingClientRect();
      const field = notesInput.getBoundingClientRect();
      // With the caret at the end, the last line ends at the bottom of the
      // scrolled content, less the bottom padding the error row reserves.
      const contentBottom = field.top + notesInput.scrollHeight - notesInput.scrollTop
        - parseFloat(getComputedStyle(notesInput).paddingBottom);
      return contentBottom <= status.top + 1;
    });
    expect(await caretClear()).toBe(true);
    await liaPage.keyboard.type(" MORE");
    expect(await caretClear()).toBe(true);
    await liaPage.evaluate(() => { saveProfileRecord = originalNotesSave; });
  });
}

test("the Notes text box ends above the save-error row, also when scrolled to the top", async ({ liaPage }) => {
  for (const [width, height] of [[2, 2], [3, 3]]) {
    await liaPage.evaluate(async ([width, height]) => {
      await persistWidgetLayout({ notesWidget: { ...state.notesWidget, enabled: true, width, height } });
      renderNotesWidget();
      renderTiles();
      globalThis.originalNotesSave ??= saveProfileRecord;
      saveProfileRecord = async () => { throw new Error("injected Notes failure"); };
    }, [width, height]);
    await liaPage.locator("#notesInput").fill(`A draft that cannot be saved at ${width}`);
    await expect(liaPage.locator("#notesSaveStatus")).toBeVisible({ timeout: 5_000 });
    const boxes = await liaPage.evaluate(() => ({
      text: notesInput.getBoundingClientRect(), row: notesSaveStatus.getBoundingClientRect()
    }));
    expect(boxes.text.bottom).toBeLessThanOrEqual(boxes.row.top);
    expect(boxes.text.height).toBeGreaterThan(80);
    await liaPage.evaluate(() => { saveProfileRecord = originalNotesSave; });
    await liaPage.getByRole("button", { name: "Retry saving Notes" }).click();
    await expect(liaPage.locator("#notesSaveStatus")).toBeHidden();
  }
});

test("Notes settings fits a short window with Save and Cancel in view", async ({ liaPage }) => {
  await enableNotes(liaPage);
  for (const [width, height] of [[640, 360], [800, 420]]) {
    await liaPage.setViewportSize({ width, height });
    for (const kind of ["notes", "search"]) {
      await liaPage.locator(`#${kind}ConfigButton`).click();
      const dialog = liaPage.locator(`#${kind}ConfigDialog`);
      await expect(dialog).toBeVisible();
      const fits = await dialog.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const actions = element.querySelector(".dialog-actions").getBoundingClientRect();
        return actions.bottom <= box.bottom && box.bottom <= innerHeight && element.scrollHeight <= element.clientHeight;
      });
      expect(fits, `${kind} at ${width}×${height}`).toBe(true);
      await liaPage.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
  }
});
