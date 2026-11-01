const { test, expect } = require("./fixtures.cjs");

const IMAGE_FIELD_HINT = "Paste or drop an image, or choose a file.";

async function revealControls(page) {
  const controlBar = page.locator("#controlBar");
  if (await controlBar.evaluate((bar) => bar.classList.contains("is-auto-hiding"))) {
    const viewport = page.viewportSize() || { width: 1280, height: 720 };
    await page.mouse.move(viewport.width - 1, Math.round(viewport.height / 2));
  }
  await expect(controlBar).toBeVisible();
}

async function openNewShortcutEditor(page, url) {
  await revealControls(page);
  await page.locator("#addTileButton").click();
  await page.locator("#urlPromptInput").fill(url);
  await page.getByRole("button", { name: /Next/ }).click();
  await expect(page.locator("#tileDialog")).toHaveAttribute("open", "");
  await page.getByRole("radio", { name: "Image" }).check({ force: true });
}

async function openBackgroundImageSettings(page) {
  await revealControls(page);
  await page.locator("#settingsButton").click();
  await page.locator("#bgTypeSelect").selectOption("image");
}

async function readActiveProfile(page) {
  return page.evaluate(async () => {
    const active = await chrome.storage.local.get("liaActiveProfileId:v1");
    const recordKey = `liaProfile:v2:${active["liaActiveProfileId:v1"]}`;
    return (await chrome.storage.local.get(recordKey))[recordKey];
  });
}

// Puts a real PNG on the system clipboard, so a paste carries it the way the
// keyboard shortcut and Chrome's context-menu Paste both do.
async function copyImageToClipboard(page, color = "#3c7ee0") {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(async (fill) => {
    const canvas = document.createElement("canvas");
    canvas.width = 40;
    canvas.height = 30;
    const context = canvas.getContext("2d");
    context.fillStyle = fill;
    context.fillRect(0, 0, 40, 30);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
  }, color);
}

async function copyTextToClipboard(page, text) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate((value) => navigator.clipboard.writeText(value), text);
}

async function dispatchFileEvent(page, selector, type, file) {
  await page.locator(selector).evaluate((element, { type, file }) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(file.bytes)], file.name, { type: file.type }));
    const init = { bubbles: true, cancelable: true };
    const event = type === "paste"
      ? new ClipboardEvent("paste", { ...init, clipboardData: transfer })
      : new DragEvent(type, { ...init, dataTransfer: transfer });
    element.dispatchEvent(event);
  }, { type, file });
}

function pngFile(name = "icon.png") {
  return {
    name,
    type: "image/png",
    bytes: [...Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64"
    )]
  };
}

test("a pasted icon saves as a local image, and clearing it saves the monogram", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "https://pasted-icon.test/");
  await liaPage.locator("#tileTitle").fill("Pasted icon");
  await copyImageToClipboard(liaPage);
  await liaPage.locator("#tileImage").focus();
  await liaPage.keyboard.press("ControlOrMeta+V");
  await expect(liaPage.locator("#tileImageName")).toHaveText("Custom image 40 × 30");
  await expect(liaPage.locator("#tileImageField .image-field-chip")).toHaveClass(/has-thumbnail/);
  await expect(liaPage.getByRole("button", { name: "Clear image" })).toBeVisible();
  await liaPage.locator("#saveTileButton").click();
  await expect(liaPage.locator("#tileDialog")).not.toHaveAttribute("open", "");

  let tile = (await readActiveProfile(liaPage)).tiles.find((candidate) => candidate.title === "Pasted icon");
  expect(tile.image).toMatch(/^lia-asset:/);

  await liaPage.locator(".tile", { hasText: "Pasted icon" }).hover();
  await liaPage.locator(".tile", { hasText: "Pasted icon" }).locator(".tile-edit").click();
  await expect(liaPage.getByRole("radio", { name: "Image" })).toBeChecked();
  // A saved icon reads the same as it did before saving.
  await expect(liaPage.locator("#tileImageName")).toHaveText("Custom image 40 × 30");
  await expect(liaPage.locator("#tileImageField .image-field-chip")).toHaveClass(/has-thumbnail/);
  await liaPage.getByRole("button", { name: "Clear image" }).click();
  await expect(liaPage.locator("#tileImageField .image-field-chip")).toBeHidden();
  await expect(liaPage.locator("#tileImage")).toBeFocused();
  await liaPage.locator("#saveTileButton").click();
  await expect(liaPage.locator("#tileDialog")).not.toHaveAttribute("open", "");

  tile = (await readActiveProfile(liaPage)).tiles.find((candidate) => candidate.title === "Pasted icon");
  expect(tile.image).toBe("");
  expect(tile.iconMode).toBe("monogram");
});

test("an icon field keeps typing out of a local image and accepts only URL text", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "https://icon-text.test/");
  await dispatchFileEvent(liaPage, "#tileImage", "paste", pngFile());
  await expect(liaPage.locator("#tileImageName")).toHaveText("Custom image 1 × 1");

  await liaPage.locator("#tileImage").focus();
  await liaPage.keyboard.type("abc");
  await expect(liaPage.locator("#tileImage")).toHaveValue("");
  await expect(liaPage.locator("#tileImageName")).toHaveText("Custom image 1 × 1");

  await copyTextToClipboard(liaPage, "not a link");
  await liaPage.keyboard.press("ControlOrMeta+V");
  await expect(liaPage.locator("#tileImageHint")).toHaveText("Paste an image or an HTTP(S) image URL.");
  await expect(liaPage.locator("#tileImageName")).toHaveText("Custom image 1 × 1");

  await copyTextToClipboard(liaPage, "https://icons.example/replacement.png");
  await liaPage.keyboard.press("ControlOrMeta+V");
  await expect(liaPage.locator("#tileImageField .image-field-chip")).toBeHidden();
  await expect(liaPage.locator("#tileImage")).toHaveValue("https://icons.example/replacement.png");
  await expect(liaPage.locator("#tileImageHint")).toHaveText(IMAGE_FIELD_HINT);
});

async function editShortcut(page, title) {
  await revealControls(page);
  const tile = page.locator(".tile", { hasText: title });
  await tile.hover();
  await tile.locator(".tile-edit").click();
  await expect(page.locator("#tileDialog")).toHaveAttribute("open", "");
}

async function saveShortcut(page) {
  await page.locator("#saveTileButton").click();
  await expect(page.locator("#tileDialog")).not.toHaveAttribute("open", "");
}

test("an icon URL comes back after the shortcut is saved on another source", async ({ liaPage }) => {
  const iconUrl = "https://icons.example/remembered.png";
  await openNewShortcutEditor(liaPage, "https://remembered-icon.test/");
  await liaPage.locator("#tileTitle").fill("Remembered");
  await liaPage.locator("#tileImage").fill(iconUrl);
  await saveShortcut(liaPage);

  await editShortcut(liaPage, "Remembered");
  await liaPage.getByRole("radio", { name: "Favicon" }).check({ force: true });
  await saveShortcut(liaPage);
  const tile = (await readActiveProfile(liaPage)).tiles.find((candidate) => candidate.title === "Remembered");
  expect(tile.image).not.toBe(iconUrl);
  expect(tile.lastImageUrl).toBe(iconUrl);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await editShortcut(liaPage, "Remembered");
  await expect(liaPage.getByRole("radio", { name: "Favicon" })).toBeChecked();
  await liaPage.getByRole("radio", { name: "Image" }).check({ force: true });
  await expect(liaPage.locator("#tileImage")).toHaveValue(iconUrl);
  await saveShortcut(liaPage);
  const restored = (await readActiveProfile(liaPage)).tiles.find((candidate) => candidate.title === "Remembered");
  expect(restored.image).toBe(iconUrl);
  expect(restored).not.toHaveProperty("lastImageUrl");

  // Clearing the field forgets the URL, as it does for a background.
  await editShortcut(liaPage, "Remembered");
  await liaPage.locator("#tileImageField").getByRole("button", { name: "Clear image" }).click();
  await liaPage.getByRole("radio", { name: "Monogram" }).check({ force: true });
  await saveShortcut(liaPage);
  const cleared = (await readActiveProfile(liaPage)).tiles.find((candidate) => candidate.title === "Remembered");
  expect(cleared).not.toHaveProperty("lastImageUrl");
  await editShortcut(liaPage, "Remembered");
  await liaPage.getByRole("radio", { name: "Image" }).check({ force: true });
  await expect(liaPage.locator("#tileImage")).toHaveValue("");
});

test("text pastes into the shortcut name stay native", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "https://native-paste.test/");
  await copyTextToClipboard(liaPage, "Pasted name");
  await liaPage.locator("#tileTitle").fill("");
  await liaPage.locator("#tileTitle").focus();
  await liaPage.keyboard.press("ControlOrMeta+V");
  await expect(liaPage.locator("#tileTitle")).toHaveValue("Pasted name");
});

test("a rejected icon reports in the field and keeps the current image", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "https://rejected-icon.test/");
  await liaPage.locator("#tileFile").setInputFiles({
    name: "first.png", mimeType: "image/png", buffer: Buffer.from(pngFile().bytes)
  });
  await expect(liaPage.locator("#tileImageName")).toHaveText("Custom image 1 × 1");

  await liaPage.locator("#tileFile").setInputFiles({
    name: "animated.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a")
  });
  await expect(liaPage.locator("#tileImageHint")).toHaveText("Use a static PNG, JPEG, WebP, or ICO icon.");
  await expect(liaPage.locator("#tileImageHint")).toHaveAttribute("data-tone", "error");
  await expect(liaPage.locator("#tileImageName")).toHaveText("Custom image 1 × 1");
});

test("a file dropped on the icon field becomes the local image", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "https://dropped-icon.test/");
  await dispatchFileEvent(liaPage, "#tileImageField", "dragover", pngFile("dropped.png"));
  await expect(liaPage.locator("#tileImageField")).toHaveClass(/is-dragging/);
  await dispatchFileEvent(liaPage, "#tileImageField", "drop", pngFile("dropped.png"));
  await expect(liaPage.locator("#tileImageField")).not.toHaveClass(/is-dragging/);
  await expect(liaPage.locator("#tileImageName")).toHaveText("Custom image 1 × 1");
});

test("a pasted background replaces the URL and clearing it forgets both", async ({ liaPage }) => {
  await openBackgroundImageSettings(liaPage);
  await liaPage.locator("#bgUrlInput").fill("https://example.com/private-wallpaper.jpg");
  await liaPage.locator("#bgUrlInput").blur();
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings.lastBgUrl)
    .toBe("https://example.com/private-wallpaper.jpg");

  await copyImageToClipboard(liaPage);
  await liaPage.locator("#bgUrlInput").focus();
  await liaPage.keyboard.press("ControlOrMeta+V");
  await expect(liaPage.locator("#bgImageName")).toHaveText("Custom image 40 × 30");
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings)
    .toMatchObject({ bgType: "upload", lastBgUrl: "" });
  const assetRef = (await readActiveProfile(liaPage)).settings.bgVal;
  expect(assetRef).toMatch(/^lia-asset:/);
  await expect(liaPage.locator("#bgTypeSelect")).toHaveValue("image");

  await liaPage.locator("#bgImageField").getByRole("button", { name: "Clear image" }).click();
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings)
    .toMatchObject({ bgType: "url", bgVal: "", lastBgUrl: "" });
  await expect(liaPage.locator("#bgImageField .image-field-chip")).toBeHidden();
  await expect.poll(() => liaPage.evaluate(async (ref) => {
    const key = `liaProfileAsset:v1:${ref.slice("lia-asset:v1:".length).split(":")[0]}`;
    return Object.keys(await chrome.storage.local.get(key)).length;
  }, assetRef)).toBe(0);

  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await liaPage.locator("#bgTypeSelect").selectOption("image");
  await expect(liaPage.locator("#bgUrlInput")).toHaveValue("");
});

test("a cleared background URL does not return when Image is chosen again", async ({ liaPage }) => {
  await openBackgroundImageSettings(liaPage);
  await liaPage.locator("#bgUrlInput").fill("https://example.com/remembered.jpg");
  await liaPage.locator("#bgUrlInput").blur();
  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await liaPage.locator("#bgTypeSelect").selectOption("image");
  await expect(liaPage.locator("#bgUrlInput")).toHaveValue("https://example.com/remembered.jpg");

  await liaPage.locator("#bgImageField").getByRole("button", { name: "Clear image" }).click();
  await expect(liaPage.locator("#bgUrlInput")).toHaveValue("");
  await expect(liaPage.locator("#bgUrlInput")).toBeFocused();
  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await liaPage.locator("#bgTypeSelect").selectOption("image");
  await expect(liaPage.locator("#bgUrlInput")).toHaveValue("");
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings.lastBgUrl).toBe("");
});

test("a rejected background reports in the field and keeps the current one", async ({ liaPage }) => {
  await openBackgroundImageSettings(liaPage);
  await liaPage.locator("#bgUploadInput").setInputFiles({
    name: "kept.png", mimeType: "image/png", buffer: Buffer.from(pngFile().bytes)
  });
  await expect(liaPage.locator("#bgImageName")).toHaveText("Custom image 1 × 1");
  const before = (await readActiveProfile(liaPage)).settings;

  await dispatchFileEvent(liaPage, "#bgUrlInput", "paste", { name: "notes.txt", type: "text/plain", bytes: [104, 105] });
  await expect(liaPage.locator("#bgImageHint")).toHaveText(/Use a static PNG, JPEG, or WebP background/);
  await expect(liaPage.locator("#bgImageName")).toHaveText("Custom image 1 × 1");
  expect((await readActiveProfile(liaPage)).settings).toEqual(before);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.locator("#bgTypeSelect")).toHaveValue("image");
  // The chip reads the same after a reload as when the image was added.
  await expect(liaPage.locator("#bgImageName")).toHaveText("Custom image 1 × 1");
  await expect(liaPage.locator("#bgImageField .image-field-chip")).toHaveClass(/has-thumbnail/);
  await expect(liaPage.locator("#bgImageHint")).toHaveText(IMAGE_FIELD_HINT);
});

// Pastes a 5K PNG with a fine dark texture, like a wallpaper copied with
// Chrome's Copy Image. As a PNG it is about 16 MB, over the 10 MB stored limit.
async function pasteLargePng(page, { transparent = false } = {}) {
  return page.locator("#bgUrlInput").evaluate(async (input, transparent) => {
    const width = 5120;
    const height = 2880;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    const pixels = context.createImageData(width, height);
    let seed = 1;
    for (let index = 0, pixel = 0; index < pixels.data.length; index += 4, pixel += 1) {
      const x = pixel % width;
      const y = (pixel / width) | 0;
      seed = (seed * 1_103_515_245 + 12_345) >>> 0;
      const value = 20 + 18 * Math.sin(x * 0.05 + Math.sin(y * 0.03) * 4) + (seed >>> 28);
      pixels.data[index] = pixels.data[index + 1] = pixels.data[index + 2] = value;
      pixels.data[index + 3] = transparent && x < width / 2 ? 128 : 255;
    }
    context.putImageData(pixels, 0, 0);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], "image.png", { type: "image/png" }));
    input.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: transfer }));
    return blob.size;
  }, transparent);
}

async function readStoredBackground(page) {
  const assetRef = (await readActiveProfile(page)).settings.bgVal;
  return page.evaluate(async (ref) => {
    const key = profileAssetStorageKey(profileAssetId(ref));
    const dataUrl = (await chrome.storage.local.get(key))[key];
    const blob = await (await fetch(dataUrl)).blob();
    const bitmap = await createImageBitmap(blob);
    const context = new OffscreenCanvas(1, 1).getContext("2d");
    context.drawImage(bitmap, 0, 0);
    return {
      type: blob.type,
      size: blob.size,
      width: bitmap.width,
      height: bitmap.height,
      cornerAlpha: context.getImageData(0, 0, 1, 1).data[3]
    };
  }, assetRef);
}

test("a pasted image over 10 MB is stored as a full-size JPEG", async ({ liaPage }) => {
  await openBackgroundImageSettings(liaPage);
  expect(await pasteLargePng(liaPage)).toBeGreaterThan(10_000_000);

  await expect(liaPage.locator("#bgImageName")).toHaveText("Custom image 5120 × 2880");
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings.bgType).toBe("upload");
  await expect(liaPage.locator("#bgImageHint")).toHaveText(IMAGE_FIELD_HINT);
  const stored = await readStoredBackground(liaPage);
  expect(stored).toMatchObject({ type: "image/jpeg", width: 5120, height: 2880, cornerAlpha: 255 });
  expect(stored.size).toBeLessThanOrEqual(10_000_000);

  // After a reload Lia paints a screen-sized copy, but the chip still
  // reports the stored original.
  // The copy's metadata saves on a short timer; reload only once it is stored.
  await expect.poll(() => liaPage.evaluate(async () => Object.keys(
    (await chrome.storage.local.get("liaBackgroundDerivativeMetadata:v1"))["liaBackgroundDerivativeMetadata:v1"] || {}
  ).length)).toBeGreaterThan(0);
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  expect(await liaPage.evaluate(() => state.displayedBackgroundDerivative?.width)).toBeLessThan(5120);
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.locator("#bgImageName")).toHaveText("Custom image 5120 × 2880");
  await expect(liaPage.locator("#bgImageField .image-field-chip")).toHaveClass(/has-thumbnail/);
});

test("a pasted image over 10 MB with transparency keeps it as WebP", async ({ liaPage }) => {
  await openBackgroundImageSettings(liaPage);
  expect(await pasteLargePng(liaPage, { transparent: true })).toBeGreaterThan(10_000_000);

  // WebP takes over a second to encode at this size, so the status is visible.
  await expect(liaPage.locator("#bgStatus")).toHaveText("Processing image…");
  await expect(liaPage.locator("#bgImageName")).toHaveText("Custom image 5120 × 2880", { timeout: 15_000 });
  await expect(liaPage.locator("#bgStatus")).toBeHidden();
  const stored = await readStoredBackground(liaPage);
  expect(stored).toMatchObject({ type: "image/webp", width: 5120, height: 2880 });
  expect(stored.cornerAlpha).toBeLessThan(255);
  expect(stored.size).toBeLessThanOrEqual(10_000_000);
});

test("an image over 100 MB is rejected before Lia reads it", async ({ liaPage }) => {
  await openBackgroundImageSettings(liaPage);
  const before = (await readActiveProfile(liaPage)).settings;
  await liaPage.locator("#bgUrlInput").evaluate((input) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(100_000_001)], "huge.png", { type: "image/png" }));
    input.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: transfer }));
  });
  await expect(liaPage.locator("#bgImageHint"))
    .toHaveText("Use a static PNG, JPEG, or WebP background no larger than 100 MB.");
  expect((await readActiveProfile(liaPage)).settings).toEqual(before);
});

test("a file dropped beside an image field does not replace Lia", async ({ liaPage }) => {
  await openNewShortcutEditor(liaPage, "https://missed-drop.test/");
  const prevented = await liaPage.locator("#tileTitle").evaluate((input) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(["x"], "stray.png", { type: "image/png" }));
    const event = new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer });
    input.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(prevented).toBe(true);
  await expect(liaPage.locator("#tileImageField .image-field-chip")).toBeHidden();
});
