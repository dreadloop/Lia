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
    image: "", iconMode: "monogram", monogramColor: "#5b4bdb", lastImageUrl: "https://icons.example/roundtrip.png"
  });

  // Remove the tile so the import visibly restores it.
  await liaPage.locator(".tile").filter({ hasText: "Mono Roundtrip" }).locator(".tile-edit").click();
  await liaPage.locator("#deleteTileButton").click();
  await expect(liaPage.locator(".tile").filter({ hasText: "Mono Roundtrip" })).toHaveCount(0);

  liaPage.on("dialog", async (dialog) => dialog.accept());
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#importExportButton").click();
  await liaPage.locator("#importConfigButton").click();
  await liaPage.locator("#importFileInput").setInputFiles(exportPath);

  await expect(liaPage.locator(".tile").filter({ hasText: "Mono Roundtrip" })).toHaveCount(1);
  expect(await storedTileByTitle(liaPage, "Mono Roundtrip")).toMatchObject({
    image: "", iconMode: "monogram", monogramColor: "#5b4bdb", lastImageUrl: "https://icons.example/roundtrip.png"
  });
  await expect.poll(() => gridMonogramFill(liaPage, "Mono Roundtrip")).toBe(hexToRgb("#5b4bdb"));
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
