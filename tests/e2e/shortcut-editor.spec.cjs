const { test, expect } = require("./fixtures.cjs");
const { revealControls, addShortcut, openShortcutEditor, readActiveProfile, syntheticPngUpload } = require("./page-helpers.cjs");

// Adding and editing shortcuts: title autofill, icon previews, uploads, and Undo.
// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

test("shortcut title autofill reads the bounded user-requested page", async ({ liaPage }) => {
  const url = "https://title-autofill.test/page";
  await liaPage.route(url, (route) => route.fulfill({
    status: 200,
    contentType: "text/html; charset=utf-8",
    body: "<!doctype html><title>Fetched page title</title>"
  }));

  await openShortcutEditor(liaPage, url);
  await expect(liaPage.locator("#tileTitle")).toHaveValue("Fetched page title");
  await expect(liaPage.locator("#titleAutofillStatus")).toBeHidden();
  expect(await liaPage.evaluate(() => chrome.runtime.getManifest().permissions)).toEqual([
    "storage",
    "contextMenus",
    "unlimitedStorage",
    "search"
  ]);
});

test("shortcut title autofill reads a title behind large inline scripts", async ({ liaPage }) => {
  const url = "https://late-title-autofill.test/page";
  const scripts = `<script>${"x".repeat(1_000_000)}</script>`;
  await liaPage.route(url, (route) => route.fulfill({
    status: 200,
    contentType: "text/html; charset=utf-8",
    body: `<!doctype html><head>${scripts}<title>Late page title</title></head>`
  }));

  await openShortcutEditor(liaPage, url);
  await expect(liaPage.locator("#tileTitle")).toHaveValue("Late page title");
});

test("shortcut title autofill stops reading at the response limit", async ({ liaPage }) => {
  const url = "https://oversized-title-autofill.test/page";
  const scripts = `<script>${"x".repeat(2_100_000)}</script>`;
  let served = false;
  await liaPage.route(url, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: `<!doctype html><head>${scripts}<title>Unreachable title</title></head>`
    });
    served = true;
  });

  await openShortcutEditor(liaPage, url);
  await expect.poll(() => served).toBe(true);
  await expect(liaPage.locator("#titleAutofillStatus")).toBeHidden();
  await expect(liaPage.locator("#tileTitle")).not.toHaveValue("Unreachable title");
});

test("shortcut title autofill never overwrites a user edit", async ({ liaPage }) => {
  const url = "https://slow-title-autofill.test/page";
  let releaseFetch;
  const fetchReleased = new Promise(resolve => { releaseFetch = resolve; });
  let releaseResponse;
  const responseReleased = new Promise((resolve) => { releaseResponse = resolve; });
  await liaPage.route(url, async (route) => {
    await fetchReleased;
    await route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><title>Late fetched title</title>"
    }).catch(() => {});
    releaseResponse();
  });

  try {
    await openShortcutEditor(liaPage, url);
    await liaPage.locator("#tileTitle").fill("My title");
    await expect(liaPage.locator("#titleAutofillStatus")).toBeHidden();
  } finally {
    releaseFetch();
  }
  await responseReleased;
  await expect(liaPage.locator("#tileTitle")).toHaveValue("My title");
});

test("closing the shortcut editor cancels title autofill", async ({ liaPage }) => {
  const url = "https://cancel-title-autofill.test/page";
  let releaseFetch;
  const fetchReleased = new Promise(resolve => { releaseFetch = resolve; });
  let requestStarted;
  const fetchStarted = new Promise(resolve => { requestStarted = resolve; });
  await liaPage.route(url, async (route) => {
    requestStarted();
    await fetchReleased;
    await route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><title>Cancelled title</title>"
    }).catch(() => {});
  });

  try {
    await openShortcutEditor(liaPage, url);
    await fetchStarted;
    await liaPage.getByRole("button", { name: "Close", exact: true }).click();
    await expect(liaPage.locator("#tileDialog")).not.toHaveAttribute("open", "");
    await expect(liaPage.locator("#titleAutofillStatus")).toBeHidden();
  } finally {
    releaseFetch();
  }
});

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
  // Chromium can stop that scroll 1px short when the text width is
  // fractional, so check several lengths: on Linux 4 and 6 segments hit it,
  // on macOS 3, 7 and 8 did.
  for (const segments of [3, 4, 5, 6, 7, 8]) {
    await input.fill(`https://example.com/${"long-path-segment/".repeat(segments)}icon.png`);
    await expect.poll(fades, { message: `${segments} segments` }).toEqual(["24px", "0px"]);
  }
  await input.press("Home");
  await expect.poll(fades).toEqual(["0px", "24px"]);
});

test("shortcut changes persist across reloads", async ({ liaPage }) => {
  await addShortcut(liaPage, "example.test", "Testing example");
  await expect(liaPage.locator(".tile")).toHaveCount(6);
  await expect(liaPage.getByText("Testing example", { exact: true })).toBeVisible();

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator(".tile")).toHaveCount(6);

  const tile = liaPage.locator(".tile").filter({ hasText: "Testing example" });
  await tile.locator(".tile-edit").click();
  await expect(liaPage.locator("#dialogTitle")).toHaveText("Shortcut details");
  await expect(liaPage.locator("#saveTileButton")).toHaveText("Save");
  await liaPage.locator("#tileTitle").fill("Renamed example");
  await liaPage.locator("#saveTileButton").click();
  await expect(liaPage.getByText("Renamed example", { exact: true })).toBeVisible();

  await liaPage.locator(".tile").filter({ hasText: "Renamed example" }).locator(".tile-edit").click();
  await liaPage.locator("#deleteTileButton").click();
  await expect(liaPage.locator(".tile")).toHaveCount(5);
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeVisible();
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText('Deleted "Renamed example"');
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden({ timeout: 7_000 });

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator(".tile")).toHaveCount(5);
});

test("remote icon previews show result glyphs and retain the current icon on failure", async ({
  context,
  liaPage
}) => {
  const iconUrl = "https://icons.test/shortcut.png";
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64"
  );
  let failRequests = false;
  let requestCount = 0;
  await context.route(iconUrl, async (route) => {
    requestCount += 1;
    if (failRequests) {
      await route.abort();
      return;
    }
    await route.fulfill({ status: 200, contentType: "image/png", body: png });
  });

  await liaPage.locator(".tile").filter({ hasText: "Wikipedia" }).locator(".tile-edit").click();
  const preview = liaPage.locator("#dialogIconPreview");
  const action = liaPage.locator("#dialogIconActionButton");
  await expect(action).toBeEnabled();
  await expect(action).toHaveAttribute("aria-label", "Change monogram color");
  await liaPage.getByRole("radio", { name: "Image", exact: true }).click();
  await liaPage.locator("#tileImage").fill(iconUrl);
  await expect.poll(() => requestCount).toBe(1);
  await expect(preview).toHaveAttribute("data-refresh-state", "idle");
  await expect(action).toBeEnabled();
  await expect(action).toHaveAttribute("aria-label", "Refresh icon");
  await expect.poll(() => preview.evaluate((element) => element.style.backgroundImage))
    .toContain("blob:");

  const retainedBackground = await preview.evaluate((element) => element.style.backgroundImage);
  failRequests = true;
  await action.click();
  await expect(preview).toHaveAttribute("data-refresh-state", "failed");
  // The progress and result overlay still covers the whole preview.
  const overlayGeometry = await preview.evaluate((element) => {
    const overlay = element.querySelector(".dialog-icon-refresh-overlay");
    const previewRect = element.getBoundingClientRect();
    const overlayRect = overlay.getBoundingClientRect();
    return {
      preview: [previewRect.x, previewRect.y, previewRect.width, previewRect.height],
      overlay: [overlayRect.x, overlayRect.y, overlayRect.width, overlayRect.height]
    };
  });
  expect(overlayGeometry.overlay).toEqual(overlayGeometry.preview);
  await expect(preview.locator(".dialog-icon-refresh-overlay")).toHaveCSS("opacity", "1");
  await expect(action).toHaveAttribute("aria-disabled", "true");
  await expect(liaPage.locator("#iconRefreshStatus")).toHaveText("Icon refresh failed. Try again.");
  await expect.poll(() => preview.evaluate((element) => element.style.backgroundImage))
    .toBe(retainedBackground);

  await expect(preview).toHaveAttribute("data-refresh-state", "idle", { timeout: 3_000 });
  failRequests = false;
  await action.click();
  await expect.poll(() => requestCount).toBe(3);
  await expect(liaPage.locator("#iconRefreshStatus")).toHaveText("Icon refreshed.");
  await expect(preview).toHaveAttribute("data-refresh-state", "successful");
  await expect(preview).toHaveAttribute("data-refresh-state", "idle", { timeout: 3_000 });

  // A local image has no remote source, so there is nothing to refresh.
  await liaPage.locator("#tileFile").setInputFiles(syntheticPngUpload());
  await expect(liaPage.locator("#tileImageName")).toHaveText("Custom image 1 × 1");
  await expect(action).toBeDisabled();
  await expect(preview).toHaveAttribute("data-refresh-state", "unavailable");
});

test("editor preview debounces keystrokes and fetches only the stabilized URL", async ({
  context,
  liaPage
}) => {
  const partialUrl = "https://icons.test/partial.png";
  const secondUrl = "https://icons.test/second.png";
  const finalUrl = "https://icons.test/shortcut.png";
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64"
  );
  const counts = { [partialUrl]: 0, [secondUrl]: 0, [finalUrl]: 0 };
  for (const url of Object.keys(counts)) {
    await context.route(url, async (route) => {
      counts[url] += 1;
      await route.fulfill({ status: 200, contentType: "image/png", body: png });
    });
  }

  await liaPage.locator(".tile").filter({ hasText: "Wikipedia" }).locator(".tile-edit").click();
  const preview = liaPage.locator("#dialogIconPreview");
  await liaPage.getByRole("radio", { name: "Image", exact: true }).click();

  const tileImage = liaPage.locator("#tileImage");
  // Type all three in one task; separate fills can land more than one debounce
  // interval apart on a slow machine.
  await tileImage.evaluate((input, urls) => {
    for (const url of urls) {
      input.value = url;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }, [partialUrl, secondUrl, finalUrl]);

  await expect.poll(() => counts[finalUrl]).toBe(1);
  expect(counts[partialUrl]).toBe(0);
  expect(counts[secondUrl]).toBe(0);
  await expect.poll(() => preview.evaluate((element) => element.style.backgroundImage))
    .toContain("blob:");
});

test("a deleted shortcut can be undone and remains restored after reload", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").filter({ hasText: "Wikipedia" });
  await tile.locator(".tile-edit").click();
  await liaPage.locator("#deleteTileButton").click();
  await expect(liaPage.locator(".tile")).toHaveCount(4);

  await liaPage.locator("#shortcutUndoButton").click();
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
  await expect(liaPage.locator(".tile")).toHaveCount(5);
  await expect(liaPage.getByText("Wikipedia", { exact: true })).toBeVisible();

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator(".tile")).toHaveCount(5);
  await expect(liaPage.getByText("Wikipedia", { exact: true })).toBeVisible();
});

test("a deletion notification can be dismissed with an exit animation", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").filter({ hasText: "Wikipedia" });
  await tile.locator(".tile-edit").click();
  await liaPage.locator("#deleteTileButton").click();
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeVisible();
  // Focus pauses the notification's five-second timer. Otherwise a slow
  // machine can let it close by itself before the Dismiss click below.
  await liaPage.locator("#shortcutUndoButton").focus();

  // The exit animation lasts 140ms, often less than one round trip to the
  // page, so record the class when it changes instead of polling for it.
  await liaPage.evaluate(() => {
    window.undoLeftWithAnimation = false;
    new MutationObserver(() => {
      if (shortcutUndoNotification.classList.contains("is-leaving")) window.undoLeftWithAnimation = true;
    }).observe(shortcutUndoNotification, { attributes: true, attributeFilter: ["class"] });
  });
  await liaPage.locator("#shortcutUndoDismissButton").click();
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
  expect(await liaPage.evaluate(() => window.undoLeftWithAnimation)).toBe(true);
  await expect(liaPage.locator(".tile")).toHaveCount(4);
});

for (const failureType of ['StorageError', 'DataLimitError']) {
  test(`bulk-add ${failureType} reports failure and retains the draft`, async ({ liaPage }) => {
    const baseline = await readActiveProfile(liaPage);
    const messages = [];
    liaPage.on('dialog', async dialog => { messages.push(dialog.message()); await dialog.accept(); });
    await liaPage.evaluate(failureType => {
      window.auditUnhandled = [];
      window.addEventListener('unhandledrejection', event => window.auditUnhandled.push(String(event.reason)));
      const fail = () => { throw namedError(failureType, 'Synthetic bulk-add failure'); };
      if (failureType === 'StorageError') saveProfileRecord = async () => fail();
      else assertActiveProfileWithinStorageLimit = fail;
    }, failureType);
    await revealControls(liaPage);
    await liaPage.locator('#addTileButton').click();
    await liaPage.locator('#bulkAddButton').click();
    await liaPage.locator('#bulkUrlsInput').fill('https://bulk-failure.test/');
    await liaPage.locator('#bulkAddSubmitButton').click();
    await expect.poll(() => messages.length).toBe(1);
    await expect(liaPage.locator('#bulkAddDialog')).toBeVisible();
    await expect(liaPage.locator('#bulkUrlsInput')).toHaveValue('https://bulk-failure.test/');
    await expect(liaPage.locator('#bulkAddSubmitButton')).toBeEnabled();
    expect(await readActiveProfile(liaPage)).toEqual(baseline);
    expect(await liaPage.evaluate(() => state.tiles)).toEqual(baseline.tiles);
    expect(await liaPage.evaluate(() => window.auditUnhandled)).toEqual([]);
    await liaPage.reload();
    await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
    expect(await readActiveProfile(liaPage)).toEqual(baseline);
  });
}

test('closing the editor while an uploaded icon saves discards the shortcut before the close event', async ({ liaPage }) => {
  await openShortcutEditor(liaPage, 'https://close-race.test');
  await liaPage.locator('#tileTitle').fill('Closed race');
  await liaPage.getByRole('radio', { name: 'Image', exact: true }).click();
  await liaPage.locator('#tileFile').setInputFiles(syntheticPngUpload());
  await liaPage.waitForFunction(() => Boolean(editorLocalIcon?.blob));
  await liaPage.evaluate(() => {
    const original = storeProfileAssetBlob;
    // Store first, then hold the result, so releasing it resumes the save
    // within the same task.
    storeProfileAssetBlob = async (...args) => {
      const ref = await original(...args);
      await new Promise(resolve => { globalThis.releaseIconUpload = resolve; });
      return ref;
    };
    const cleanup = scheduleProfileAssetCleanup;
    scheduleProfileAssetCleanup = ref => { globalThis.abandonedIcon = ref; cleanup(ref); };
  });
  await liaPage.locator('#saveTileButton').click();
  await liaPage.waitForFunction(() => Boolean(globalThis.releaseIconUpload));
  // Escape closes the dialog at once, but its close event is queued as a task.
  await liaPage.evaluate(() => { dialog.close(); releaseIconUpload(); });
  await liaPage.waitForFunction(() => Boolean(globalThis.abandonedIcon));
  await liaPage.reload();
  await expect(liaPage.locator('.tile')).toHaveCount(5);
  expect((await readActiveProfile(liaPage)).tiles.some(tile => tile.title === 'Closed race')).toBe(false);
});

for (const cancel of [false, true]) {
  test(`uploaded shortcut ${cancel ? 'cancels safely' : 'ignores repeated submissions and uses current placement'}`, async ({ liaPage }) => {
    await openShortcutEditor(liaPage, 'https://upload-race.test');
    await liaPage.locator('#tileTitle').fill('Uploaded race');
    await liaPage.getByRole('radio', { name: 'Image', exact: true }).click();
    await liaPage.locator('#tileFile').setInputFiles(syntheticPngUpload());
    await liaPage.waitForFunction(() => Boolean(editorLocalIcon?.blob));
    await liaPage.evaluate(() => {
      const original = storeProfileAssetBlob;
      globalThis.uploadCalls = 0;
      storeProfileAssetBlob = async (...args) => {
        uploadCalls++;
        await new Promise(resolve => { globalThis.releaseIconUpload = resolve; });
        return original(...args);
      };
      const cleanup = scheduleProfileAssetCleanup;
      scheduleProfileAssetCleanup = ref => { globalThis.abandonedIcon = ref; cleanup(ref); };
    });
    await liaPage.locator('#saveTileButton').click();
    await liaPage.waitForFunction(() => Boolean(globalThis.releaseIconUpload));
    await expect(liaPage.locator('#saveTileButton')).toBeDisabled();
    await liaPage.evaluate(() => form.requestSubmit());
    if (cancel) await liaPage.keyboard.press('Escape');
    else await liaPage.evaluate(async () => {
      await saveTiles([...state.tiles, { id: 'intervening', title: 'Intervening add',
        url: 'https://intervening.test', image: '', ...findOpenPosition() }]);
      renderTiles();
    });
    await liaPage.evaluate(() => releaseIconUpload());
    if (cancel) await liaPage.waitForFunction(() => Boolean(globalThis.abandonedIcon));
    else await expect(liaPage.locator('#tileDialog')).not.toHaveAttribute('open', '');
    expect(await liaPage.evaluate(() => uploadCalls)).toBe(1);
    await liaPage.reload();
    await expect(liaPage.locator('.tile')).toHaveCount(cancel ? 5 : 7);
    const profile = await readActiveProfile(liaPage);
    expect(new Set(profile.tiles.map(tile => `${tile.x}:${tile.y}`)).size).toBe(profile.tiles.length);
    if (!cancel) expect(profile.tiles.find(tile => tile.title === 'Uploaded race').image).toMatch(/^lia-asset:/);
  });
}

test("an editor whose shortcut another tab deletes becomes an Add that brings it back with the edits", async ({ context, extensionId, liaPage }) => {
  await liaPage.evaluate(async () => {
    await saveTiles([
      { id: "alpha", title: "alpha", url: "https://alpha.example/", iconMode: "monogram", x: 3, y: 3 },
      { id: "beta", title: "beta", url: "https://beta.example/", iconMode: "monogram", x: 4, y: 3 }
    ]);
    renderTiles();
  });
  const second = await context.newPage();
  await second.goto(`chrome-extension://${extensionId}/newtab.html`);
  await second.locator("#controlBar:not(.is-loading)").waitFor();
  await expect.poll(() => second.evaluate(() => state.tiles.map((tile) => tile.id).sort())).toEqual(["alpha", "beta"]);
  const alpha = await second.evaluate(() => state.tiles.find((tile) => tile.id === "alpha"));
  const removeAlpha = () => second.evaluate(async () => {
    await saveTiles(state.tiles.filter((tile) => tile.id !== "alpha"));
    renderTiles();
  });

  await liaPage.locator('.tile[data-id="alpha"]').hover();
  await liaPage.locator('.tile[data-id="alpha"] .tile-edit').click();
  const dialog = liaPage.locator("#tileDialog");
  await expect(dialog).toHaveAttribute("open", "");
  await liaPage.locator("#tileTitle").fill("Alpha notes");
  const notice = dialog.getByRole("status").filter({ hasText: "deleted in another tab" });
  const deleteButton = dialog.getByRole("button", { name: "Delete", exact: true });
  await expect(notice).toBeHidden();

  await removeAlpha();
  await expect(notice).toHaveText("Deleted in another tab. Add brings it back.");
  await expect(dialog.locator("#saveTileButton")).toHaveText("Add");
  await expect(deleteButton).toBeHidden();
  await expect(dialog.locator("#duplicateTileButton")).toBeHidden();
  // The notice takes the footer's left side, so nothing above it moves.
  const actions = await dialog.locator(".dialog-actions").boundingBox();
  const noticeBox = await notice.boundingBox();
  expect(noticeBox.y).toBeGreaterThanOrEqual(actions.y);
  await expect(liaPage.locator("#tileTitle")).toHaveValue("Alpha notes");

  // If the other tab brings it back, the editor edits it again.
  await second.evaluate(async (alpha) => {
    await saveTiles([...state.tiles, alpha]);
    renderTiles();
  }, alpha);
  await expect(notice).toBeHidden();
  await expect(dialog.locator("#saveTileButton")).toHaveText("Save");
  await expect(deleteButton).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Save new", exact: true })).toBeVisible();

  await removeAlpha();
  await expect(dialog.locator("#saveTileButton")).toHaveText("Add");
  await dialog.locator("#saveTileButton").click();
  await expect(dialog).not.toHaveAttribute("open", "");
  const tiles = (await readActiveProfile(liaPage)).tiles;
  expect(tiles.some((tile) => tile.id === "alpha")).toBe(false);
  expect(tiles.find((tile) => tile.title === "Alpha notes"))
    .toMatchObject({ url: "https://alpha.example/", x: 3, y: 3 });
  await second.close();
});
