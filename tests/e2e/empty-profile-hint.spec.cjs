const { test, expect } = require("./fixtures.cjs");
const { problems, STORAGE_PROBLEM } = require("./page-helpers.cjs");

const key = "liaEmptyProfileHintDismissed:v1";
const hint = page => page.locator("#emptyProfileHint");
const ready = page => page.locator("#controlBar:not(.is-loading)").waitFor();

async function layout(page, candidate) {
  await page.evaluate(async candidate => {
    await persistWidgetLayout(candidate);
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
  }, candidate);
}

test("fresh profiles are empty and the hint joins the first complete render", async ({ liaPage }) => {
  await expect(liaPage.locator(".tile")).toHaveCount(0);
  await expect(hint(liaPage)).toBeVisible();
  await expect(liaPage.locator(".empty-profile-hint-text")).toHaveText(
    "Add shortcuts with the Add shortcut button or by right-clicking any webpage. You can also drop or paste links here."
  );
  await expect(liaPage.locator("#emptyProfileHintChip svg")).toHaveCount(1);
  await liaPage.addInitScript(() => {
    window.hintFrames = [];
    new MutationObserver(() => {
      const tip = document.querySelector("#emptyProfileHint");
      if (!tip) return;
      const rendered = performance.getEntriesByName("lia:render-end", "mark").length > 0;
      if (!hintFrames.some(frame => frame.rendered === rendered)) {
        hintFrames.push({ rendered, hidden: tip.hidden });
      }
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  await liaPage.reload();
  await ready(liaPage);
  expect(await liaPage.evaluate(() => hintFrames)).toEqual([
    { rendered: false, hidden: true }, { rendered: true, hidden: false }
  ]);
});

test("adding, deleting, and undoing a shortcut update the hint", async ({ liaPage }) => {
  await liaPage.locator("#addTileButton").click();
  await liaPage.locator("#urlPromptInput").fill("https://example.test/");
  await liaPage.getByRole("button", { name: "Next", exact: true }).click();
  await liaPage.locator("#saveTileButton").click();
  await expect(liaPage.locator(".tile")).toHaveCount(1);
  await expect(hint(liaPage)).toBeHidden();
  await liaPage.locator(".tile-edit").click();
  await liaPage.locator("#deleteTileButton").click();
  await expect(liaPage.locator(".tile")).toHaveCount(0);
  await expect(hint(liaPage)).toBeVisible();
  await liaPage.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(liaPage.locator(".tile")).toHaveCount(1);
  await expect(hint(liaPage)).toBeHidden();
});

test("the fixed row yields to Search and Notes and follows grid size", async ({ liaPage }) => {
  const original = await hint(liaPage).boundingBox();
  await layout(liaPage, { searchWidget: { x: 0, y: 0 } });
  expect(await hint(liaPage).boundingBox()).toEqual(original);
  const position = await liaPage.evaluate(() => defaultSearchPosition(state.settings));
  await layout(liaPage, { searchWidget: { x: position.x, y: position.y + 1 } });
  await expect(hint(liaPage)).toBeHidden();
  await layout(liaPage, { searchWidget: { enabled: false } });
  await expect(hint(liaPage)).toBeVisible();
  await layout(liaPage, { notesWidget: { enabled: true, x: position.x, y: position.y } });
  await expect(hint(liaPage)).toBeHidden();
  await layout(liaPage, { notesWidget: { x: 0, y: position.y } });
  await expect(hint(liaPage)).toBeVisible();
  await layout(liaPage, { notesWidget: { enabled: false } });
  await liaPage.evaluate(async () => {
    const input = settingsElement("rowsInput");
    input.value = "9";
    await updateGridDimension("rows", input);
  });
  const geometry = await liaPage.evaluate(() => {
    const tip = emptyProfileHint.getBoundingClientRect();
    const board = grid.getBoundingClientRect();
    const row = defaultSearchPosition(state.settings).y + 1;
    const { cell, gap } = gridMetrics();
    return { actual: tip.y + tip.height / 2 - board.y, expected: row * (cell + gap) + cell / 2,
      center: tip.x + tip.width / 2, gridCenter: board.x + board.width / 2 };
  });
  expect(geometry.actual).toBeCloseTo(geometry.expected, 1);
  expect(geometry.center).toBeCloseTo(geometry.gridCenter, 1);
});

test("the tip never runs under Notes beside its five columns", async ({ liaPage }) => {
  await layout(liaPage, { notesWidget: { enabled: true } });
  await expect(hint(liaPage)).toBeVisible();
  const boxes = await liaPage.evaluate(() => {
    const row = defaultSearchPosition(state.settings).y + 1;
    const range = document.createRange();
    range.selectNodeContents(emptyProfileHint);
    const text = range.getBoundingClientRect();
    return { text: { left: text.left, right: text.right }, notes: notesWidgetElement.getBoundingClientRect(), row,
      notesRows: [state.notesWidget.y, state.notesWidget.y + state.notesWidget.height] };
  });
  // The default Notes position shares the tip's row, so they sit side by side.
  expect(boxes.notesRows[0]).toBeLessThanOrEqual(boxes.row);
  expect(boxes.notesRows[1]).toBeGreaterThan(boxes.row);
  expect(boxes.text.left >= boxes.notes.right || boxes.text.right <= boxes.notes.left).toBe(true);
});

test("dismissal persists across reload, profiles, and tabs without entering exports", async ({ liaPage, context }) => {
  const original = await liaPage.evaluate(() => state.activeProfileId);
  const other = await context.newPage();
  await other.goto(liaPage.url());
  await ready(other);
  await expect(hint(other)).toBeVisible();
  await liaPage.bringToFront();
  await liaPage.getByRole("button", { name: "Dismiss tip" }).click();
  await expect(hint(liaPage)).toBeHidden();
  await expect(hint(other)).toBeHidden();
  expect(await liaPage.evaluate(key => storageGet(key), key)).toBe(true);
  await liaPage.reload();
  await ready(liaPage);
  await expect(hint(liaPage)).toBeHidden();
  await liaPage.evaluate(() => handleAddProfile());
  await expect(hint(liaPage)).toBeHidden();
  await liaPage.evaluate(id => switchProfile(id), original);
  await expect(hint(liaPage)).toBeHidden();
  const payload = await liaPage.evaluate(async () => {
    const download = downloadExport;
    let payload;
    downloadExport = value => { payload = value; };
    try { await exportConfig(); } finally { downloadExport = download; }
    return payload;
  });
  expect(JSON.stringify(payload)).not.toContain(key);
  await liaPage.evaluate(async ({ payload, key }) => {
    importKind = "config";
    void handleImportFile(new File([JSON.stringify({ ...payload, [key]: false })], "synthetic.json", { type: "application/json" }));
  }, { payload, key });
  await liaPage.locator("#importConfirmDialog").getByRole("button", { name: "Replace everything" }).click();
  await expect(liaPage.locator("#profileCopyNotification")).toContainText("Configuration imported");
  await expect(hint(liaPage)).toBeHidden();
  expect(await liaPage.evaluate(key => storageGet(key), key)).toBe(true);
  await other.close();
});

test("failed dismissal keeps the hint visible and allows retry", async ({ liaPage }) => {
  await liaPage.evaluate(() => {
    const write = storageSetItems;
    window.restoreHintWrite = () => { storageSetItems = write; };
    storageSetItems = items => {
      if (!(EMPTY_PROFILE_HINT_DISMISSED_KEY in items)) return write(items);
      return new Promise((resolve, reject) => {
        window.rejectHintWrite = () => reject(namedError("StorageError", "Synthetic storage failure"));
      });
    };
  });
  const dismiss = liaPage.getByRole("button", { name: "Dismiss tip" });
  await dismiss.click();
  await expect(dismiss).toBeDisabled();
  await expect(hint(liaPage)).toBeVisible();
  const rejectedWrite = liaPage.evaluate(() => { rejectHintWrite(); });
  await rejectedWrite;
  await expect(problems(liaPage)).toHaveText([STORAGE_PROBLEM]);
  await expect(dismiss).toBeEnabled();
  await expect(hint(liaPage)).toBeVisible();
  expect(await liaPage.evaluate(key => storageGet(key), key)).not.toBe(true);
  await liaPage.evaluate(() => restoreHintWrite());
  await dismiss.click();
  await expect(hint(liaPage)).toBeHidden();
});

test("the visual chip highlights Add and reveals auto-hidden controls without activation", async ({ liaPage }) => {
  const chip = liaPage.locator("#emptyProfileHintChip");
  const add = liaPage.locator("#addTileButton");
  expect(await chip.evaluate(node => ({ tag: node.tagName, tabIndex: node.tabIndex, role: node.getAttribute("role") })))
    .toEqual({ tag: "SPAN", tabIndex: -1, role: null });
  await liaPage.evaluate(() => setAutoHideControlBarEnabled(true));
  await expect(liaPage.locator("#controlBar")).not.toHaveClass(/is-revealed/);
  await chip.hover();
  await expect(add).toHaveClass(/is-hint-highlighted/);
  await expect(liaPage.locator("#controlBar")).toHaveClass(/is-revealed/);
  await chip.click();
  await expect(liaPage.locator("#urlPromptDialog")).toBeHidden();
  expect(await chip.evaluate(node => document.activeElement === node)).toBe(false);
  await liaPage.mouse.move(1, 1);
  await expect(add).not.toHaveClass(/is-hint-highlighted/);
  await expect(liaPage.locator("#controlBar")).not.toHaveClass(/is-revealed/);
  await liaPage.evaluate(() => setAutoHideControlBarEnabled(false));
  await liaPage.getByRole("button", { name: "Dismiss tip" }).focus();
  await expect(liaPage.getByRole("button", { name: "Dismiss tip" })).toBeFocused();
  await liaPage.keyboard.press("Enter");
  await expect(hint(liaPage)).toBeHidden();
});

test("profile switches commit the hint with the destination grid", async ({ liaPage }) => {
  const emptyId = await liaPage.evaluate(() => state.activeProfileId);
  await liaPage.evaluate(async () => {
    await handleAddProfile();
    await saveTiles([{ id: "synthetic", title: "Example", url: "https://example.test/", image: "", x: 0, y: 0 }]);
    renderTiles();
  });
  await expect(hint(liaPage)).toBeHidden();
  await liaPage.evaluate(() => {
    window.hintSwitchFrames = [];
    new MutationObserver(() => hintSwitchFrames.push({
      count: document.querySelectorAll(".tile").length, hidden: emptyProfileHint.hidden
    })).observe(grid, { subtree: true, childList: true, attributes: true });
  });
  await liaPage.evaluate(id => switchProfile(id), emptyId);
  await expect(hint(liaPage)).toBeVisible();
  const frames = await liaPage.evaluate(() => hintSwitchFrames);
  expect(frames.some(frame => frame.count === 0 && !frame.hidden)).toBe(true);
  expect(frames.every(frame => frame.hidden === (frame.count > 0))).toBe(true);
});

test("the tip remains readable across themes, styles, and narrow grids", async ({ liaPage, context }, testInfo) => {
  testInfo.annotations.push({ type: "browser", description: context.browser().version() });
  for (const theme of ["light", "dark"]) {
    await liaPage.evaluate(theme => setTheme(theme), theme);
    for (const style of ["glass", "opaque"]) {
      await liaPage.evaluate(async style => {
        const input = document.querySelector(`input[name="glassMode"][value="${style}"]`);
        input.checked = true;
        input.dispatchEvent(new Event("change", { bubbles: true }));
        await activeProfileSaveOperation;
      }, style);
      await expect(liaPage.locator("html")).toHaveAttribute("data-glass", style);
      await expect(hint(liaPage)).toBeVisible();
      await liaPage.screenshot({ animations: "disabled", path: testInfo.outputPath(`${theme}-${style}.png`) });
    }
  }
  await liaPage.setViewportSize({ width: 500, height: 720 });
  await liaPage.evaluate(async () => {
    const input = settingsElement("columnsInput");
    input.value = "5";
    await updateGridDimension("columns", input);
  });
  expect(await liaPage.evaluate(() => state.settings.columns)).toBe(5);
  await expect(hint(liaPage)).toBeVisible();
  await liaPage.screenshot({ animations: "disabled", path: testInfo.outputPath("narrow.png") });
});

test("a widget drag follows the snapped drop target and cancellation restores the hint", async ({ liaPage }) => {
  const handle = await liaPage.locator("#searchConfigButton").boundingBox();
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  const x = handle.x + handle.width / 2;
  const y = handle.y + handle.height / 2;
  await liaPage.mouse.move(x, y);
  await liaPage.mouse.down();
  await liaPage.mouse.move(x, y + stride * 0.2, { steps: 8 });
  await expect(hint(liaPage)).toBeVisible();
  await liaPage.mouse.move(x, y + stride * 0.6, { steps: 8 });
  await expect(hint(liaPage)).toBeHidden();
  await liaPage.mouse.move(x, y + stride * 1.6, { steps: 8 });
  await expect(hint(liaPage)).toBeVisible();
  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
  await expect(hint(liaPage)).toBeVisible();
});

test("an invalid widget drop keeps the hint on the committed position", async ({ liaPage }) => {
  const position = await liaPage.evaluate(() => defaultSearchPosition(state.settings));
  await layout(liaPage, { searchWidget: { enabled: true, x: position.x, y: position.y + 1 } });
  await layout(liaPage, { notesWidget: { enabled: true, x: 0, y: 0 } });
  await expect(hint(liaPage)).toBeHidden();

  const handle = liaPage.locator("#searchConfigButton");
  await handle.hover();
  const box = await handle.boundingBox();
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await liaPage.mouse.move(x, y);
  await liaPage.mouse.down();
  // Target (0, 1) overlaps the Notes footprint, so the drop is invalid.
  await liaPage.mouse.move(x - position.x * stride, y - position.y * stride, { steps: 8 });
  await expect(liaPage.locator("#grid")).toHaveClass(/has-invalid-drop-target/);
  expect(await liaPage.evaluate(() => state.searchDragging?.dropTarget)).toBe(null);
  await expect(hint(liaPage)).toBeHidden();
  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
  await expect(hint(liaPage)).toBeHidden();
});

test("a completed widget drop keeps the hint consistent with the committed position", async ({ liaPage }) => {
  const position = await liaPage.evaluate(() => defaultSearchPosition(state.settings));
  const handle = liaPage.locator("#searchConfigButton");
  await handle.hover();
  const box = await handle.boundingBox();
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await expect(hint(liaPage)).toBeVisible();
  await liaPage.mouse.move(x, y);
  await liaPage.mouse.down();
  await liaPage.mouse.move(x, y + stride, { steps: 8 });
  await expect(hint(liaPage)).toBeHidden();
  expect(await liaPage.evaluate(() => state.searchDragging?.dropTarget))
    .toEqual({ x: position.x, y: position.y + 1 });
  await liaPage.mouse.up();
  await expect.poll(() => liaPage.evaluate(() => state.searchWidget.y)).toBe(position.y + 1);
  await expect(hint(liaPage)).toBeHidden();
  await expect(liaPage.locator("#grid")).not.toHaveClass(/is-drop-previewing/);
});

test("a Notes drag follows its snapped drop target", async ({ liaPage }) => {
  const geometry = await liaPage.evaluate(() => {
    const position = defaultSearchPosition(state.settings);
    const hintRow = position.y + 1;
    return {
      x: position.x,
      startY: 0,
      overlapY: hintRow - DEFAULT_NOTES_WIDGET_HEIGHT + 1,
      height: DEFAULT_NOTES_WIDGET_HEIGHT,
      rows: gridBounds().rows,
      startClearsHintRow: DEFAULT_NOTES_WIDGET_HEIGHT <= hintRow
    };
  });
  expect(geometry.startClearsHintRow).toBe(true);
  expect(geometry.overlapY).toBeGreaterThan(0);
  expect(geometry.overlapY + geometry.height).toBeLessThanOrEqual(geometry.rows);

  await layout(liaPage, { searchWidget: { enabled: false } });
  await layout(liaPage, { notesWidget: { enabled: true, x: geometry.x, y: geometry.startY } });
  await expect(hint(liaPage)).toBeVisible();

  const handle = liaPage.locator("#notesConfigButton");
  await handle.hover();
  const box = await handle.boundingBox();
  const stride = await liaPage.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await liaPage.mouse.move(x, y);
  await liaPage.mouse.down();
  await liaPage.mouse.move(x, y + stride * 0.2, { steps: 8 });
  await expect(hint(liaPage)).toBeVisible();
  await liaPage.mouse.move(x, y + stride * (geometry.overlapY - geometry.startY), { steps: 8 });
  await expect(hint(liaPage)).toBeHidden();
  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
  await expect(hint(liaPage)).toBeVisible();
});

test("stored dismissal accepts only true at startup and across tabs", async ({ liaPage, context }) => {
  const other = await context.newPage();
  await other.goto(liaPage.url());
  await ready(other);
  for (const value of ["true", 1, true, false]) {
    await other.evaluate(({ key, value }) => chrome.storage.local.set({ [key]: value }), { key, value });
    if (value === true) await expect(hint(liaPage)).toBeHidden();
    else await expect(hint(liaPage)).toBeVisible();
    await liaPage.reload();
    await ready(liaPage);
    if (value === true) await expect(hint(liaPage)).toBeHidden();
    else await expect(hint(liaPage)).toBeVisible();
  }
  await other.close();
});
