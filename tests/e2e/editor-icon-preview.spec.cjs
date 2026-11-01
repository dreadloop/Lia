const { test, expect } = require("./fixtures.cjs");

// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

test("cached icon refresh follows Online features while retaining the preview", async ({ context, liaPage }, testInfo) => {
  const image = "https://icons.example/offline-preview.png";
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  let requests = 0;
  await context.route(image, async route => {
    requests += 1;
    await route.fulfill({ contentType: "image/png", body: png });
  });
  const openPreview = () => liaPage.evaluate(image => openEditor({ ...state.tiles[0], image }), image);
  await openPreview();
  const preview = liaPage.locator("#dialogIconPreview");
  const action = liaPage.locator("#dialogIconActionButton");
  await expect.poll(() => preview.evaluate(el => el.style.backgroundImage)).toContain("blob:");
  // Keep the icon referenced by a saved shortcut when the editor closes.
  await liaPage.getByRole("button", { name: "Save", exact: true }).click();
  await expect(liaPage.locator("#tileDialog")).toBeHidden();
  await openPreview();
  await expect(action).toBeEnabled();
  const cachedPreview = await preview.evaluate(el => el.style.backgroundImage);
  const cachedRequests = requests;

  // Exercise revocation from another tab while the editor remains open.
  const other = await context.newPage();
  await other.goto(liaPage.url());
  const setConsent = consent => other.evaluate(consent => chrome.storage.local.set({
    "liaConnectedFeaturesConsent:v1": consent
  }), consent);
  await setConsent("declined");
  await expect(action).toBeDisabled();
  await expect(action).toHaveAttribute("aria-disabled", "true");
  expect(await preview.evaluate(el => el.style.backgroundImage)).toBe(cachedPreview);
  await liaPage.evaluate(() => handleEditorIconRefresh());
  expect(requests).toBe(cachedRequests);

  await liaPage.getByRole("button", { name: "Cancel", exact: true }).click();
  await openPreview();
  await expect(action).toBeDisabled();
  expect(await preview.evaluate(el => el.style.backgroundImage)).toBe(cachedPreview);
  await liaPage.screenshot({ path: testInfo.outputPath("offline-cached-preview.png") });

  await setConsent("accepted");
  await expect(action).toBeEnabled();
  await expect(action).toHaveAttribute("aria-disabled", "false");
  await action.click();
  await expect(preview).toHaveAttribute("data-refresh-state", "successful");
  expect(requests).toBe(cachedRequests + 1);
});

test("reopening shortcut details before the close event keeps the new session", async ({ context, liaPage }) => {
  const image = "https://icons.example/reopen-preview.png";
  await context.route(image, (route) => route.fulfill({
    contentType: "image/png",
    body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64")
  }));
  // The dialog's close event is queued as a task, so it fires after the reopen.
  await liaPage.evaluate((image) => {
    openEditor({ ...state.tiles[0], image });
    closeEditor();
    openEditor({ ...state.tiles[0], image });
  }, image);
  await expect(liaPage.locator("#tileDialog")).toBeVisible();
  await expect(liaPage.locator("#dialogIconActionButton")).toBeEnabled();
  await expect(liaPage.locator("body")).toHaveClass(/modal-open/);
});

test("offline favicon retry is disabled while monogram color remains available", async ({ liaPage }) => {
  await liaPage.locator(".tile").filter({ hasText: "Wikipedia" }).locator(".tile-edit").click();
  const retry = liaPage.locator("#dialogIconRetryButton");
  const color = liaPage.getByRole("button", { name: "Change monogram color", exact: true });
  await expect(retry).toBeVisible();
  await expect(retry).toBeEnabled();
  await liaPage.evaluate(() => setConnectedFeaturesConsent("declined"));
  await expect(retry).toBeDisabled();
  await expect(retry).toHaveAttribute("aria-disabled", "true");
  await expect(color).toBeEnabled();
  await expect(color).toHaveAttribute("aria-disabled", "false");
  await liaPage.getByRole("radio", { name: "Monogram", exact: true }).click();
  await expect(retry).toBeHidden();
  await expect(color).toBeEnabled();
});

test("shortcut details focuses Name only when opened from the keyboard", async ({ liaPage }) => {
  const editButton = liaPage.locator(".tile").filter({ hasText: "Wikipedia" }).locator(".tile-edit");
  const dialog = liaPage.locator("#tileDialog");
  const title = liaPage.locator("#tileTitle");

  await editButton.click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toBeFocused();
  await liaPage.keyboard.press("Tab");
  await expect(title).toBeFocused();
  await liaPage.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  // A frame after a pointer-opened dialog closes, Lia blurs its opener.
  await expect(editButton).not.toBeFocused();

  await editButton.focus();
  await liaPage.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await expect(title).toBeFocused();
});

test("shortcut details paints an atlas-backed preview without a fallback frame", async ({ liaPage }, testInfo) => {
  const result = await liaPage.evaluate(async () => {
    const image = "https://icons.example/preview.png";
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 32;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "red";
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = "blue";
    ctx.fillRect(32, 0, 32, 32);
    const blob = await new Promise(resolve => canvas.toBlob(resolve));
    const objectUrl = URL.createObjectURL(blob);
    await warmIconDecode(objectUrl);
    state.iconCache[image] = { cachedAt: Date.now() };
    replaceActiveIconAtlas({
      objectUrl, fingerprint: "preview-fixture",
      plan: { columns: 2, rows: 1, iconSize: 32 },
      cellByUrl: new Map([[image, { column: 1, row: 0 }]])
    });
    const fallbackLetters = [];
    const observer = new MutationObserver(records => {
      fallbackLetters.push(...records.filter(record => record.attributeName === "data-fallback-letter" && record.oldValue !== null));
    });
    observer.observe(dialogIconPreview, { attributes: true, attributeFilter: ["data-fallback-letter"], attributeOldValue: true });
    openEditor({ ...state.tiles[0], image });
    const immediate = {
      image: dialogIconPreview.style.backgroundImage,
      size: dialogIconPreview.style.backgroundSize,
      position: dialogIconPreview.style.backgroundPosition,
      source: dialogIconPreview.dataset.remoteIconUrl,
      timer: editorIconPreviewDebounceTimer,
      individualDecoded: Boolean(state.iconCache[image].objectUrl),
      letter: dialogIconPreview.dataset.fallbackLetter
    };
    await new Promise(resolve => requestAnimationFrame(resolve));
    observer.disconnect();
    return { ...immediate, objectUrl, flashedFallback: fallbackLetters.length > 0 };
  });
  expect(result.image).toContain(result.objectUrl);
  expect(result.size).toBe("168px 84px");
  expect(result.position).toBe("-84px 0px");
  expect(result.source).toBe("https://icons.example/preview.png");
  expect(result.timer).toBe(0);
  expect(result.individualDecoded).toBe(false);
  expect(result.flashedFallback).toBe(false);
  expect(result.letter).toBeUndefined();
  await expect(liaPage.locator("#dialogIconActionButton")).toHaveAttribute("aria-label", "Refresh icon");
  await expect(liaPage.locator("#dialogIconPreview")).toHaveAttribute("data-refresh-state", "idle");
  await expect(liaPage.locator("#tileTitle")).toBeFocused();
  await liaPage.screenshot({ path: testInfo.outputPath("atlas-preview.png") });

  const replacement = await liaPage.evaluate(async () => {
    const previous = state.activeIconAtlas;
    const objectUrl = previous.objectUrl;
    // A distinct validated atlas object URL can replace the active derivative.
    const nextUrl = URL.createObjectURL(await (await fetch(objectUrl)).blob());
    await warmIconDecode(nextUrl);
    replaceActiveIconAtlas({ ...previous, objectUrl: nextUrl, fingerprint: "replacement-fixture" });
    return { image: dialogIconPreview.style.backgroundImage,
      fingerprint: dialogIconPreview.dataset.iconAtlasFingerprint, nextUrl, objectUrl };
  });
  expect(replacement.image).toContain(replacement.nextUrl);
  expect(replacement.fingerprint).toBe("replacement-fixture");

  // Changing the source must clear the atlas crop and retain the normal debounce.
  await liaPage.locator("#tileImage").fill("https://icons.example/other.png");
  const changed = await liaPage.locator("#dialogIconPreview").evaluate(el => ({
    image: el.style.backgroundImage, size: el.style.backgroundSize,
    position: el.style.backgroundPosition, atlas: el.dataset.iconAtlasFingerprint,
    letter: el.dataset.fallbackLetter
  }));
  expect(changed.image).toBe("none");
  expect(changed.letter).toBe("G");
  expect(changed.size).toBe("");
  expect(changed.position).toBe("");
  expect(changed.atlas).toBeUndefined();
});
