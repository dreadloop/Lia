const fs = require("node:fs");

const { test, expect } = require("./fixtures.cjs");

// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });


const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);

function hexToRgb(hex) {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
  return `rgb(${channels[0]}, ${channels[1]}, ${channels[2]})`;
}

async function revealControls(page) {
  const controlBar = page.locator("#controlBar");
  if (!await controlBar.evaluate((bar) => bar.classList.contains("is-auto-hiding"))) {
    await expect(controlBar).toBeVisible();
    return;
  }
  const viewport = page.viewportSize() || { width: 1280, height: 720 };
  await page.mouse.move(viewport.width - 1, Math.round(viewport.height / 2));
  await expect(controlBar).toHaveClass(/is-revealed/);
}

async function readActiveProfile(page) {
  return page.evaluate(async () => {
    const active = await chrome.storage.local.get("liaActiveProfileId:v1");
    const profileId = active["liaActiveProfileId:v1"];
    const recordKey = `liaProfile:v2:${profileId}`;
    const record = await chrome.storage.local.get(recordKey);
    return record[recordKey];
  });
}

async function storedTileByTitle(page, title) {
  const profile = await readActiveProfile(page);
  return profile.tiles.find((tile) => tile.title === title);
}

async function openNewShortcutEditor(page, url) {
  await revealControls(page);
  await page.locator("#addTileButton").click();
  await page.locator("#urlPromptInput").fill(url);
  await page.getByRole("button", { name: /Next/ }).click();
  await expect(page.locator("#tileDialog")).toHaveAttribute("open", "");
}

async function openExistingEditor(page, title) {
  await page.locator(".tile").filter({ hasText: title }).locator(".tile-edit").click();
  await expect(page.locator("#tileDialog")).toHaveAttribute("open", "");
}

async function saveEditor(page) {
  await page.locator("#saveTileButton").click();
  await expect(page.locator("#tileDialog")).not.toHaveAttribute("open", "");
}

async function cancelEditor(page) {
  await page.locator("#tileDialog").getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator("#tileDialog")).not.toHaveAttribute("open", "");
}

// Simulates a native color-picker choice without opening a real picker. The
// implementation opens the picker via input.showPicker(); setting the value
// and dispatching input mirrors the picker's committed draft update.
async function simulateColorChoice(page, color) {
  await stubMonogramPicker(page);
  await page.locator("#dialogIconActionButton").click();
  await page.locator("#monogramColorInput").evaluate((input, value) => {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, color);
}

async function stubMonogramPicker(page) {
  await page.evaluate(() => {
    const input = document.querySelector("#monogramColorInput");
    globalThis.monogramPickerCalls = 0;
    input.showPicker = () => { globalThis.monogramPickerCalls += 1; };
  });
}

async function monogramPickerCalls(page) {
  return page.evaluate(() => globalThis.monogramPickerCalls || 0);
}

async function gridMonogramFill(page, title) {
  return page.locator(".tile").filter({ hasText: title }).locator(".icon-art").evaluate(
    (art) => getComputedStyle(art).backgroundColor
  );
}

test("the editor offers a Monogram source without a new visible color row", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "monogram-row.test");
  await expect(liaPage.getByRole("radio", { name: "Monogram" })).toBeVisible();
  await expect(liaPage.locator("#sourceMonogram")).toHaveAttribute("value", "monogram");
  const colorInput = liaPage.locator("#monogramColorInput");
  await expect(colorInput).toHaveAttribute("aria-hidden", "true");
  await expect(colorInput).toHaveAttribute("tabindex", "-1");
  await expect(colorInput).toHaveCSS("opacity", "0");
  await expect(colorInput).toHaveAttribute("type", "color");
  // No visible custom-color row was added to the dialog.
  await expect(liaPage.locator("#tileDialog").getByText("Custom color")).toHaveCount(0);
  await cancelEditor(liaPage);
});

test("an explicit monogram saves without an image and renders its custom color", async ({ context, liaPage }) => {
  let faviconRequests = 0;
  await context.route("**/s2/favicons*", async (route) => {
    faviconRequests += 1;
    await route.abort();
  });

  await openNewShortcutEditor(liaPage, "mono-save.test");
  await liaPage.locator("#tileTitle").fill("Mono Save");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  faviconRequests = 0;
  await stubMonogramPicker(liaPage);
  await simulateColorChoice(liaPage, "#224466");
  await saveEditor(liaPage);

  const tile = await storedTileByTitle(liaPage, "Mono Save");
  expect(tile).toMatchObject({ image: "", iconMode: "monogram", monogramColor: "#224466" });
  // An explicit monogram never fetches remote icons.
  expect(faviconRequests).toBe(0);

  const art = liaPage.locator(".tile").filter({ hasText: "Mono Save" }).locator(".icon-art");
  await expect(art).toHaveAttribute("data-fallback-letter", "M");
  await expect.poll(() => gridMonogramFill(liaPage, "Mono Save")).toBe(hexToRgb("#224466"));

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  expect(await storedTileByTitle(liaPage, "Mono Save")).toMatchObject({
    image: "", iconMode: "monogram", monogramColor: "#224466"
  });
  await expect(art).toHaveAttribute("data-fallback-letter", "M");
  await expect.poll(() => gridMonogramFill(liaPage, "Mono Save")).toBe(hexToRgb("#224466"));
});

test("keyboard access to the monogram color button opens the picker and live-updates the draft", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "mono-picker.test");
  await liaPage.locator("#tileTitle").fill("Mono Picker");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();

  const preview = liaPage.locator("#dialogIconPreview");
  const action = liaPage.locator("#dialogIconActionButton");
  await expect(action).toHaveAttribute("aria-label", "Change monogram color");
  await expect(action).toBeEnabled();

  await stubMonogramPicker(liaPage);
  await liaPage.keyboard.press("Shift+Tab");
  await liaPage.keyboard.press("Shift+Tab");
  await liaPage.keyboard.press("Shift+Tab");
  await expect(action).toBeFocused();
  await expect(action.locator(".dialog-icon-action-color-glyph")).toBeVisible();
  await expect(preview.locator(".dialog-icon-refresh-overlay")).toHaveCSS("opacity", "0");
  await action.press("Enter");
  await expect.poll(() => monogramPickerCalls(liaPage)).toBe(1);

  await simulateColorChoice(liaPage, "#7a1f3d");
  await expect.poll(() => preview.evaluate((element) => getComputedStyle(element).backgroundColor))
    .toBe(hexToRgb("#7a1f3d"));
  await expect(action).toHaveAttribute("aria-label", "Change monogram color");
  // The draft is not committed until Save.
  await cancelEditor(liaPage);
  expect(await storedTileByTitle(liaPage, "Mono Picker")).toBeUndefined();
});

test("a favicon fallback offers recoloring while a loaded favicon keeps refresh", async ({ context, liaPage }) => {
  // With remote icons blocked, the Favicon source shows its monogram fallback,
  // which offers the same recolor action as the explicit Monogram source.
  await openNewShortcutEditor(liaPage, "mono-fallback.test");
  await liaPage.locator("#tileTitle").fill("Fallback Tint");
  const preview = liaPage.locator("#dialogIconPreview");
  const action = liaPage.locator("#dialogIconActionButton");
  await expect(action).toHaveAttribute("aria-label", "Change monogram color");
  await stubMonogramPicker(liaPage);
  await action.click();
  await expect.poll(() => monogramPickerCalls(liaPage)).toBe(1);
  await simulateColorChoice(liaPage, "#0e6b4a");
  await saveEditor(liaPage);
  expect(await storedTileByTitle(liaPage, "Fallback Tint")).toMatchObject({
    iconMode: "", monogramColor: "#0e6b4a"
  });
  await expect.poll(() => gridMonogramFill(liaPage, "Fallback Tint")).toBe(hexToRgb("#0e6b4a"));

  // With a successfully fetched icon, the preview keeps its Refresh behavior.
  const iconUrl = "https://icons.test/mono-refresh.png";
  await context.route(iconUrl, async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: PNG_1PX });
  });
  await openExistingEditor(liaPage, "Fallback Tint");
  await liaPage.getByRole("radio", { name: "Image", exact: true }).click();
  await liaPage.locator("#tileImage").fill(iconUrl);
  await expect.poll(() => preview.evaluate((element) => element.style.backgroundImage)).toContain("blob:");
  await expect(action).toHaveAttribute("aria-label", "Refresh icon");
  await expect(preview).toHaveAttribute("data-refresh-state", "idle");
  await expect(preview).not.toHaveAttribute("data-icon-action", "color");
  await cancelEditor(liaPage);
});

test("Cancel discards a custom color draft", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "mono-cancel.test");
  await liaPage.locator("#tileTitle").fill("Mono Cancel");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  await simulateColorChoice(liaPage, "#224466");
  await saveEditor(liaPage);

  await openExistingEditor(liaPage, "Mono Cancel");
  await expect(liaPage.getByRole("radio", { name: "Monogram" })).toBeChecked();
  await simulateColorChoice(liaPage, "#aa2211");
  await cancelEditor(liaPage);

  expect(await storedTileByTitle(liaPage, "Mono Cancel")).toMatchObject({ monogramColor: "#224466" });
  await expect.poll(() => gridMonogramFill(liaPage, "Mono Cancel")).toBe(hexToRgb("#224466"));

  await openExistingEditor(liaPage, "Mono Cancel");
  await simulateColorChoice(liaPage, "#aa2211");
  await expect(liaPage.locator("#dialogIconActionButton")).toHaveAttribute("aria-label", "Change monogram color");
  await cancelEditor(liaPage);
});

test("a failed monogram save keeps the committed color", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "mono-failure.test");
  await liaPage.locator("#tileTitle").fill("Mono Failure");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  await simulateColorChoice(liaPage, "#224466");
  await saveEditor(liaPage);

  await openExistingEditor(liaPage, "Mono Failure");
  await simulateColorChoice(liaPage, "#b26b00");
  const failure = await liaPage.evaluate(async () => {
    const write = storageSetItems;
    storageSetItems = async () => { throw namedError("StorageError", "Synthetic monogram save failure"); };
    try {
      await handleSave({ preventDefault() {} });
    } catch (error) {
      return error.name;
    } finally {
      storageSetItems = write;
    }
  });
  expect(failure).toBe("StorageError");
  // Persistence precedes commit: the dialog stays open on a write failure.
  await expect(liaPage.locator("#tileDialog")).toHaveAttribute("open", "");
  expect(await storedTileByTitle(liaPage, "Mono Failure")).toMatchObject({ monogramColor: "#224466" });
  expect(await liaPage.evaluate(() => {
    const committed = state.activeProfile.tiles.find((tile) => tile.title === "Mono Failure");
    return committed?.monogramColor;
  })).toBe("#224466");
  await saveEditor(liaPage);
  expect(await storedTileByTitle(liaPage, "Mono Failure")).toMatchObject({ monogramColor: "#b26b00" });
});

test("a custom color survives source switches, renames, and URL changes", async ({ context, liaPage }) => {
  await openNewShortcutEditor(liaPage, "mono-persist.test");
  await liaPage.locator("#tileTitle").fill("Persist Mono");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  await simulateColorChoice(liaPage, "#1a73e8");
  await saveEditor(liaPage);

  // Switching away and back retains the custom color draft.
  await openExistingEditor(liaPage, "Persist Mono");
  const iconUrl = "https://icons.test/dormant-monogram.png";
  await context.route(iconUrl, route => route.fulfill({ status: 200, contentType: "image/png", body: PNG_1PX }));
  await liaPage.getByRole("radio", { name: "Image", exact: true }).click();
  await liaPage.locator("#tileImage").fill(iconUrl);
  await expect(liaPage.locator("#dialogIconActionButton")).toHaveAttribute("aria-label", "Refresh icon");
  await saveEditor(liaPage);
  expect(await storedTileByTitle(liaPage, "Persist Mono")).toMatchObject({
    iconMode: "", monogramColor: "#1a73e8", image: iconUrl
  });
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await openExistingEditor(liaPage, "Persist Mono");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  await expect(liaPage.locator("#dialogIconPreview")).toHaveCSS("background-color", hexToRgb("#1a73e8"));
  await saveEditor(liaPage);

  // Renaming updates the letter but keeps the custom fill.
  await openExistingEditor(liaPage, "Persist Mono");
  await liaPage.locator("#tileTitle").fill("Renamed Mono");
  await saveEditor(liaPage);
  const renamed = liaPage.locator(".tile").filter({ hasText: "Renamed Mono" }).locator(".icon-art");
  await expect(renamed).toHaveAttribute("data-fallback-letter", "R");
  await expect.poll(() => gridMonogramFill(liaPage, "Renamed Mono")).toBe(hexToRgb("#1a73e8"));

  // Moving to a new hostname keeps the explicit custom fill.
  await openExistingEditor(liaPage, "Renamed Mono");
  await liaPage.locator("#tileUrl").fill("https://other-host.example/page");
  await saveEditor(liaPage);
  expect(await storedTileByTitle(liaPage, "Renamed Mono")).toMatchObject({
    iconMode: "monogram", monogramColor: "#1a73e8", image: ""
  });
  await expect.poll(() => gridMonogramFill(liaPage, "Renamed Mono")).toBe(hexToRgb("#1a73e8"));

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  expect(await storedTileByTitle(liaPage, "Renamed Mono")).toMatchObject({
    iconMode: "monogram", monogramColor: "#1a73e8", image: ""
  });
});

test("offline favicon fallback colors synchronize to another Lia tab", async ({ context, liaPage }) => {
  await liaPage.evaluate(() => chrome.storage.local.set({ "liaConnectedFeaturesConsent:v1": "declined" }));
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  const other = await context.newPage();
  await other.goto(liaPage.url());
  await other.locator("#controlBar:not(.is-loading)").waitFor();
  await openExistingEditor(liaPage, "Wikipedia");
  await simulateColorChoice(liaPage, "#ffedbb");
  await saveEditor(liaPage);
  await expect.poll(() => gridMonogramFill(other, "Wikipedia")).toBe(hexToRgb("#ffedbb"));
  const art = other.locator(".tile").filter({ hasText: "Wikipedia" }).locator(".icon-art");
  await expect.poll(() => art.evaluate(el => getComputedStyle(el, "::before").color)).toBe("rgb(0, 0, 0)");
  await other.close();
});

test("an automatic monogram still follows its hostname", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "https://auto-color.test/home");
  await liaPage.locator("#tileTitle").fill("Auto Color");
  await saveEditor(liaPage);

  const before = await storedTileByTitle(liaPage, "Auto Color");
  expect(before.monogramColor || "").toBe("");
  const automaticFill = await gridMonogramFill(liaPage, "Auto Color");
  const expectedAutomatic = await liaPage.evaluate(
    () => globalThis.LiaFallbackIconPolicy.fallbackIconFor("Auto Color", "https://auto-color.test/home").color
  );
  expect(automaticFill).toBe(hexToRgb(expectedAutomatic));

  // Renaming changes only the letter; the hostname-derived fill is unchanged.
  await openExistingEditor(liaPage, "Auto Color");
  await liaPage.locator("#tileTitle").fill("Renamed Auto");
  await saveEditor(liaPage);
  const renamedArt = liaPage.locator(".tile").filter({ hasText: "Renamed Auto" }).locator(".icon-art");
  await expect(renamedArt).toHaveAttribute("data-fallback-letter", "R");
  await expect.poll(() => gridMonogramFill(liaPage, "Renamed Auto")).toBe(automaticFill);

  // A new hostname recomputes the automatic fill.
  await openExistingEditor(liaPage, "Renamed Auto");
  await liaPage.locator("#tileUrl").fill("https://changed-host.example/other");
  await saveEditor(liaPage);
  const expectedChanged = await liaPage.evaluate(
    () => globalThis.LiaFallbackIconPolicy.fallbackIconFor("Renamed Auto", "https://changed-host.example/other").color
  );
  await expect.poll(() => gridMonogramFill(liaPage, "Renamed Auto")).toBe(hexToRgb(expectedChanged));
});

test("configuration export and import preserve explicit monogram fields", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "mono-roundtrip.test");
  await liaPage.locator("#tileTitle").fill("Mono Roundtrip");
  // The Image field's URL is remembered while Monogram is chosen.
  await liaPage.getByRole("radio", { name: "Image" }).click();
  await liaPage.locator("#tileImage").fill("https://icons.example/roundtrip.png");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  await simulateColorChoice(liaPage, "#5b4bdb");
  await liaPage.locator("#monogramTextInput").pressSequentially("qZ");
  await liaPage.locator("#monogramField label.switch").click();
  await saveEditor(liaPage);

  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#importExportButton").click();
  const downloadPromise = liaPage.waitForEvent("download");
  await liaPage.locator("#exportConfigButton").click();
  const download = await downloadPromise;
  const exportPath = await download.path();
  expect(exportPath).toBeTruthy();
  const payload = JSON.parse(fs.readFileSync(exportPath, "utf8"));
  const exported = payload.profiles
    .flatMap((profile) => profile.tiles)
    .find((tile) => tile.title === "Mono Roundtrip");
  expect(exported).toMatchObject({
    image: "", iconMode: "monogram", monogramColor: "#5b4bdb", lastImageUrl: "https://icons.example/roundtrip.png",
    monogramText: "qZ", monogramFill: false
  });

  // Remove the tile so the import visibly restores it.
  await liaPage.locator(".tile").filter({ hasText: "Mono Roundtrip" }).locator(".tile-edit").click();
  await liaPage.locator("#deleteTileButton").click();
  await expect(liaPage.locator(".tile").filter({ hasText: "Mono Roundtrip" })).toHaveCount(0);

  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#importExportButton").click();
  await liaPage.locator("#importConfigButton").click();
  await liaPage.locator("#importFileInput").setInputFiles(exportPath);
  await liaPage.locator("#importConfirmDialog").getByRole("button", { name: "Replace everything" }).click();

  await expect(liaPage.locator(".tile").filter({ hasText: "Mono Roundtrip" })).toHaveCount(1);
  expect(await storedTileByTitle(liaPage, "Mono Roundtrip")).toMatchObject({
    image: "", iconMode: "monogram", monogramColor: "#5b4bdb", lastImageUrl: "https://icons.example/roundtrip.png",
    monogramText: "qZ", monogramFill: false
  });
  const restored = liaPage.locator(".tile").filter({ hasText: "Mono Roundtrip" }).locator(".icon-art");
  await expect(restored).toHaveAttribute("data-fallback-letter", "qZ");
  await expect(restored).toHaveAttribute("data-monogram-fill", "off");
});

test("the preview's action button shows its action and hover adds no overlay", async ({ context, liaPage }, testInfo) => {
  await openNewShortcutEditor(liaPage, "badge-hint.test");
  await liaPage.locator("#tileTitle").fill("Badge Hint");
  const preview = liaPage.locator("#dialogIconPreview");
  const action = liaPage.locator("#dialogIconActionButton");
  const overlay = preview.locator(".dialog-icon-refresh-overlay");
  await expect(action).toBeVisible();
  await expect(action).toHaveAttribute("aria-label", "Change monogram color");
  await expect(action.locator(".dialog-icon-action-color-glyph")).toBeVisible();
  await expect(action.locator(".dialog-icon-action-refresh-glyph")).toBeHidden();
  await preview.hover();
  await expect(overlay).toHaveCSS("opacity", "0");
  await expect(preview).toHaveAttribute("data-fallback-letter", "B");
  await liaPage.locator("#tileDialog").screenshot({ path: testInfo.outputPath("action-color.png") });

  // Clicking the preview itself no longer acts; only the button does.
  await stubMonogramPicker(liaPage);
  await preview.click({ position: { x: 20, y: 20 } });
  expect(await monogramPickerCalls(liaPage)).toBe(0);
  await action.click();
  await expect.poll(() => monogramPickerCalls(liaPage)).toBe(1);

  const iconUrl = "https://icons.test/badge-refresh.png";
  await context.route(iconUrl, async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: PNG_1PX });
  });
  await liaPage.getByRole("radio", { name: "Image", exact: true }).click();
  await liaPage.locator("#tileImage").fill(iconUrl);
  await expect(preview).toHaveAttribute("data-refresh-state", "idle");
  await expect(action).toHaveAttribute("aria-label", "Refresh icon");
  await expect(action.locator(".dialog-icon-action-refresh-glyph")).toBeVisible();
  await expect(action.locator(".dialog-icon-action-color-glyph")).toBeHidden();
  await action.hover();
  await expect(overlay).toHaveCSS("opacity", "0");
  await liaPage.locator("#tileDialog").screenshot({ path: testInfo.outputPath("action-refresh.png") });

  // A local image has nothing to refresh, so the button is removed.
  await liaPage.locator("#tileFile").setInputFiles({
    name: "icon.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64"
    )
  });
  await expect(action).toBeHidden();
  await cancelEditor(liaPage);
});

test("pressing the color button again dismisses the open picker", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "picker-toggle.test");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  const action = liaPage.locator("#dialogIconActionButton");
  const pickerOpen = () => liaPage.locator("#monogramColorInput").evaluate((input) => input.matches(":open"));

  await action.click();
  await expect.poll(pickerOpen).toBe(true);
  await action.click();
  await expect.poll(pickerOpen).toBe(false);
  await action.click();
  await expect.poll(pickerOpen).toBe(true);

  // After the picker is dismissed elsewhere, one press reopens it.
  await liaPage.locator("#tileTitle").click();
  await expect.poll(pickerOpen).toBe(false);
  await action.click();
  await expect.poll(pickerOpen).toBe(true);

  await action.click();
  await expect.poll(pickerOpen).toBe(false);
  await action.focus();
  await liaPage.keyboard.press("Enter");
  await expect.poll(pickerOpen).toBe(true);
  // A key that closes the picker from inside it leaves the next press able to reopen it.
  // Chrome's chooser on Linux can ignore a key pressed just after it opens, so
  // press again only while it is still open.
  await expect(async () => {
    if (await pickerOpen()) await liaPage.keyboard.press("Enter");
    await expect.poll(pickerOpen, { timeout: 1_000 }).toBe(false);
  }).toPass();
  await action.focus();
  await liaPage.keyboard.press("Enter");
  await expect.poll(pickerOpen).toBe(true);
  await action.click();
  await expect.poll(pickerOpen).toBe(false);
  await cancelEditor(liaPage);
});

test("a failed favicon behind its monogram fallback offers a retry beside the palette", async ({ context, liaPage }) => {
  const faviconUrl = "https://www.google.com/s2/favicons?domain=retry-fallback.test&sz=128";
  let available = false;
  await context.route(faviconUrl, async (route) => {
    if (!available) return route.abort();
    await route.fulfill({ status: 200, contentType: "image/png", body: PNG_1PX });
  });

  await openNewShortcutEditor(liaPage, "retry-fallback.test");
  const preview = liaPage.locator("#dialogIconPreview");
  const action = liaPage.locator("#dialogIconActionButton");
  const retry = liaPage.locator("#dialogIconRetryButton");
  await expect(retry).toBeVisible();
  await expect(action).toHaveAttribute("aria-label", "Change monogram color");
  await expect(retry).toHaveAttribute("aria-label", "Refresh icon");

  // An explicit monogram has no favicon to retry.
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  await expect(retry).toBeHidden();
  await liaPage.getByRole("radio", { name: "Favicon" }).click();
  await expect(retry).toBeVisible();

  // A failed retry keeps the fallback and the retry.
  await retry.click();
  await expect(preview).toHaveAttribute("data-refresh-state", "failed");
  await expect(retry).toHaveAttribute("aria-disabled", "true");
  await expect(preview).toHaveAttribute("data-refresh-state", "idle", { timeout: 3_000 });
  await expect(retry).toBeVisible();
  await expect(action).toHaveAttribute("aria-label", "Change monogram color");

  available = true;
  await retry.click();
  await expect.poll(() => preview.evaluate((element) => element.style.backgroundImage)).toContain("blob:");
  await expect(retry).toBeHidden();
  await expect(action).toHaveAttribute("aria-label", "Refresh icon");
  await expect(action).toBeFocused();
  await cancelEditor(liaPage);
});

async function monogramGlyph(locator) {
  return locator.evaluate((element) => {
    const glyph = getComputedStyle(element, "::before");
    return {
      ratio: Math.round(parseFloat(glyph.fontSize) / parseFloat(getComputedStyle(element).width) * 100) / 100,
      color: glyph.color,
      background: getComputedStyle(element).backgroundColor
    };
  });
}

test("Monogram mode shows a Characters box and Fill switch beside it", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "mono-row.test");
  await liaPage.locator("#tileTitle").fill("Mono Row");
  const row = liaPage.locator("#monogramField");
  await expect(row).toBeHidden();
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  await expect(row).toBeVisible();

  const box = liaPage.getByRole("textbox", { name: "Characters" });
  const fill = liaPage.getByRole("checkbox", { name: "Fill" });
  await expect(box).toHaveValue("");
  // An empty box is automatic, so it shows the automatic letter muted.
  await expect(box).toHaveAttribute("placeholder", "M");
  await expect(fill).toBeChecked();
  const [boxRect, fillRect] = await Promise.all([box.boundingBox(), liaPage.locator("#monogramFillLabel").boundingBox()]);
  // Fill sits right beside the box, not at the far end of the row.
  expect(fillRect.x - (boxRect.x + boxRect.width)).toBeLessThan(40);
  await expect(box).toHaveCSS("font-size", "18px");
  await expect(box).toHaveCSS("font-weight", "600");

  await liaPage.locator("#tileTitle").fill("Renamed Row");
  await expect(box).toHaveAttribute("placeholder", "R");

  await liaPage.getByRole("radio", { name: "Image", exact: true }).click();
  await expect(row).toBeHidden();
  await liaPage.getByRole("radio", { name: "Favicon" }).click();
  await expect(row).toBeHidden();
  await cancelEditor(liaPage);
});

test("the Characters box keeps two characters as typed, or one emoji", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "mono-typing.test");
  await liaPage.locator("#tileTitle").fill("Mono Typing");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  const box = liaPage.locator("#monogramTextInput");
  const preview = liaPage.locator("#dialogIconPreview");

  await box.pressSequentially("g");
  await expect(box).toHaveValue("g");
  await expect(preview).toHaveAttribute("data-fallback-letter", "g");
  expect((await monogramGlyph(preview)).ratio).toBe(0.6);
  await liaPage.keyboard.type("H");
  await expect(box).toHaveValue("gH");
  await expect(preview).toHaveAttribute("data-fallback-letter", "gH");
  expect((await monogramGlyph(preview)).ratio).toBe(0.46);
  // In a full box a typed character replaces the last one, so a typo is fixed
  // by typing the right letter.
  await liaPage.keyboard.type("m");
  await expect(box).toHaveValue("gm");
  await box.press("Home");
  await liaPage.keyboard.type("W");
  await expect(box).toHaveValue("Wm");
  // The caret stays after the typed character, so Backspace removes it.
  await box.press("Backspace");
  await expect(box).toHaveValue("m");
  await liaPage.keyboard.type("WW");
  await expect(box).toHaveValue("WW");
  // A wide pair shrinks to keep its margin.
  expect((await monogramGlyph(preview)).ratio).toBeLessThan(0.46);
  // A paste keeps its first two characters.
  await liaPage.keyboard.insertText("hub");
  await expect(box).toHaveValue("hu");
  await liaPage.keyboard.insertText("🏦");
  await expect(box).toHaveValue("🏦");
  await expect(preview).toHaveAttribute("data-monogram-emoji", "");
  expect((await monogramGlyph(preview)).ratio).toBe(0.5);

  await box.fill("");
  await expect(preview).toHaveAttribute("data-fallback-letter", "M");
  expect((await monogramGlyph(preview)).ratio).toBe(0.6);
  await cancelEditor(liaPage);
  expect(await storedTileByTitle(liaPage, "Mono Typing")).toBeUndefined();
});

test("clicking into the Characters box selects it, so typing starts over", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "mono-select.test");
  await liaPage.locator("#tileTitle").fill("Mono Select");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  const box = liaPage.locator("#monogramTextInput");
  const selection = () => box.evaluate((input) => [input.selectionStart, input.selectionEnd]);
  await box.click();
  await liaPage.keyboard.type("GH");
  await liaPage.locator("#tileTitle").click();

  await box.click();
  expect(await selection()).toEqual([0, 2]);
  // A second click places the caret.
  await box.click({ position: { x: 40, y: 20 } });
  expect(await selection()).toEqual([2, 2]);

  await liaPage.locator("#tileTitle").click();
  await box.click();
  await liaPage.keyboard.type("do");
  await expect(box).toHaveValue("do");
  await cancelEditor(liaPage);
});

test("two characters keep their case, size, and center on the grid and after a reload", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "mono-pair.test");
  await liaPage.locator("#tileTitle").fill("Mono Pair");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  await liaPage.locator("#monogramTextInput").pressSequentially("gp");
  await saveEditor(liaPage);
  expect(await storedTileByTitle(liaPage, "Mono Pair")).toMatchObject({ monogramText: "gp" });

  const art = liaPage.locator(".tile").filter({ hasText: "Mono Pair" }).locator(".icon-art");
  const placement = () => art.evaluate((icon) => {
    const glyph = getComputedStyle(icon, "::before");
    return { letter: icon.dataset.fallbackLetter, translate: glyph.translate, size: glyph.fontSize };
  });
  const before = await placement();
  expect(before.letter).toBe("gp");
  // Lowercase sits higher than the capital baseline would put it.
  expect(parseFloat(before.translate.split(" ")[1])).toBeLessThan(-0.5);
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  expect(await placement()).toEqual(before);
});

test("a custom emoji without fill saves, renders bare at 0.78x, and survives reload", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "mono-emoji.test");
  await liaPage.locator("#tileTitle").fill("Mono Emoji");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  await liaPage.locator("#monogramTextInput").pressSequentially("🏦");
  const action = liaPage.locator("#dialogIconActionButton");
  await expect(action).toBeVisible();
  await liaPage.locator("#monogramField label.switch").click();
  await expect(liaPage.getByRole("checkbox", { name: "Fill" })).not.toBeChecked();
  // Without a fill there is no color to change.
  await expect(action).toBeHidden();
  const preview = liaPage.locator("#dialogIconPreview");
  await expect(preview).toHaveAttribute("data-monogram-fill", "off");
  expect(await monogramGlyph(preview)).toMatchObject({ ratio: 0.78, background: "rgba(0, 0, 0, 0)" });
  await saveEditor(liaPage);

  expect(await storedTileByTitle(liaPage, "Mono Emoji")).toMatchObject({
    image: "", iconMode: "monogram", monogramText: "🏦", monogramFill: false
  });
  const art = liaPage.locator(".tile").filter({ hasText: "Mono Emoji" }).locator(".icon-art");
  await expect(art).toHaveAttribute("data-fallback-letter", "🏦");
  expect(await monogramGlyph(art)).toMatchObject({ ratio: 0.78, background: "rgba(0, 0, 0, 0)" });

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(art).toHaveAttribute("data-fallback-letter", "🏦");
  await expect(art).toHaveAttribute("data-monogram-fill", "off");
  await openExistingEditor(liaPage, "Mono Emoji");
  await expect(liaPage.locator("#monogramTextInput")).toHaveValue("🏦");
  await expect(liaPage.getByRole("checkbox", { name: "Fill" })).not.toBeChecked();
  await expect(action).toBeHidden();
  await cancelEditor(liaPage);
});

test("a letter without fill keeps 0.6x and takes the label color", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "mono-bare-letter.test");
  await liaPage.locator("#tileTitle").fill("Bare Letter");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  await liaPage.locator("#monogramField label.switch").click();
  await saveEditor(liaPage);

  const stored = await storedTileByTitle(liaPage, "Bare Letter");
  expect(stored).toMatchObject({ monogramText: "", monogramFill: false });
  const art = liaPage.locator(".tile").filter({ hasText: "Bare Letter" });
  const glyph = await monogramGlyph(art.locator(".icon-art"));
  const labelColor = await art.locator(".tile-title").evaluate((label) => getComputedStyle(label).color);
  expect(glyph).toMatchObject({ ratio: 0.6, color: labelColor, background: "rgba(0, 0, 0, 0)" });
});

test("a favicon that fails falls back to the custom character and fill", async ({ context, liaPage }) => {
  await context.route("**/s2/favicons*", (route) => route.abort());
  await openNewShortcutEditor(liaPage, "mono-favicon-fallback.test");
  await liaPage.locator("#tileTitle").fill("Fallback Char");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  await liaPage.locator("#monogramTextInput").pressSequentially("x");
  await liaPage.locator("#monogramField label.switch").click();
  await liaPage.getByRole("radio", { name: "Favicon" }).click();
  await saveEditor(liaPage);

  expect(await storedTileByTitle(liaPage, "Fallback Char")).toMatchObject({
    iconMode: "", monogramText: "x", monogramFill: false
  });
  const art = liaPage.locator(".tile").filter({ hasText: "Fallback Char" }).locator(".icon-art");
  await expect(art).toHaveAttribute("data-fallback-letter", "x");
  await expect(art).toHaveAttribute("data-monogram-fill", "off");
});

test("clearing a custom character returns to the automatic letter, which follows renames", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "mono-clear.test");
  await liaPage.locator("#tileTitle").fill("Clear Char");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  await liaPage.locator("#monogramTextInput").pressSequentially("q");
  await saveEditor(liaPage);
  const tile = liaPage.locator(".tile").filter({ hasText: "Clear Char" }).locator(".icon-art");
  await expect(tile).toHaveAttribute("data-fallback-letter", "q");

  await openExistingEditor(liaPage, "Clear Char");
  await liaPage.locator("#tileTitle").fill("Renamed Char");
  await saveEditor(liaPage);
  const renamed = liaPage.locator(".tile").filter({ hasText: "Renamed Char" }).locator(".icon-art");
  // A custom character does not follow the name.
  await expect(renamed).toHaveAttribute("data-fallback-letter", "q");

  await openExistingEditor(liaPage, "Renamed Char");
  await liaPage.locator("#monogramTextInput").fill("");
  await saveEditor(liaPage);
  expect(await storedTileByTitle(liaPage, "Renamed Char")).toMatchObject({ monogramText: "" });
  await expect(renamed).toHaveAttribute("data-fallback-letter", "R");
});

test("a paste over the selected text keeps the paste's first two characters", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "mono-replace.test");
  await liaPage.locator("#tileTitle").fill("Mono Replace");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  const box = liaPage.locator("#monogramTextInput");
  await box.pressSequentially("B");
  // The paste starts with the character it replaces.
  await box.selectText();
  await liaPage.keyboard.insertText("Bank");
  await expect(box).toHaveValue("Ba");
  // A paste in front of text that starts with the same letter.
  await box.press("Home");
  await liaPage.keyboard.insertText("Box");
  await expect(box).toHaveValue("Bo");
  // A zero-width character draws nothing, so the text stays.
  await box.press("End");
  await liaPage.keyboard.insertText("\u200B");
  await expect(box).toHaveValue("Bo");
  await cancelEditor(liaPage);
});

test("Duplicate copies the custom character and fill", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "mono-duplicate.test");
  await liaPage.locator("#tileTitle").fill("Mono Duplicate");
  await liaPage.getByRole("radio", { name: "Monogram" }).click();
  await liaPage.locator("#monogramTextInput").pressSequentially("🏦");
  await liaPage.locator("#monogramField label.switch").click();
  await saveEditor(liaPage);

  await openExistingEditor(liaPage, "Mono Duplicate");
  await liaPage.locator("#duplicateTileButton").click();
  const arts = liaPage.locator(".tile").filter({ hasText: "Mono Duplicate" }).locator(".icon-art");
  await expect(arts).toHaveCount(2);
  for (const art of await arts.all()) {
    await expect(art).toHaveAttribute("data-fallback-letter", "🏦");
    await expect(art).toHaveAttribute("data-monogram-fill", "off");
  }
  // Duplicate names the copy "Mono Duplicate copy".
  const copies = (await readActiveProfile(liaPage)).tiles.filter((tile) => tile.title.startsWith("Mono Duplicate"));
  expect(copies.map((tile) => tile.title).sort()).toEqual(["Mono Duplicate", "Mono Duplicate copy"]);
  for (const copy of copies) expect(copy).toMatchObject({ monogramText: "🏦", monogramFill: false });
});
