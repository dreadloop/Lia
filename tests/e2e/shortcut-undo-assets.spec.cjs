const { test, expect } = require("./fixtures.cjs");

const pollOptions = { timeout: 15_000 };

async function seedSharedUploadedIcon(page) {
  // Setup uses a generated image and two references to its durable original.
  // Deletion, dismissal, and restoration below use the production controls.
  return page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    const context = canvas.getContext("2d");
    context.fillStyle = "#247ad1";
    context.fillRect(0, 0, 32, 32);
    context.fillStyle = "#d1a724";
    context.fillRect(4, 4, 12, 20);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    const ref = await storeProfileAssetBlob(blob);
    await saveTiles([
      { id: "undo-first", title: "Synthetic first", url: "https://example.test/first", image: ref, x: 0, y: 0 },
      { id: "undo-last", title: "Synthetic last", url: "https://example.test/last", image: ref, x: 1, y: 0 }
    ]);
    renderTiles();
    const key = profileAssetStorageKey(profileAssetId(ref));
    return { ref, key, record: await storageGet(key) };
  });
}

async function openSecondTab(context, firstPage) {
  const secondPage = await context.newPage();
  await secondPage.goto(firstPage.url());
  await secondPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(secondPage.locator(".tile")).toHaveCount(2);
  return secondPage;
}

async function deleteShortcut(page, id) {
  await page.locator(`[data-id="${id}"] .tile-edit`).click();
  await page.locator("#deleteTileButton").click();
  await expect(page.locator(`[data-id="${id}"]`)).toHaveCount(0);
  await expect(page.locator("#shortcutUndoButton")).toBeVisible();
  // Focus pauses the real five-second timer, preserving the Undo opportunity
  // without changing production timing or racing a slow browser runner.
  await page.locator("#shortcutUndoButton").focus();
}

async function deleteBothTabs(first, second) {
  await deleteShortcut(first, "undo-first");
  await expect(second.locator('[data-id="undo-first"]')).toHaveCount(0);
  await deleteShortcut(second, "undo-last");
  await expect(first.locator(".tile")).toHaveCount(0);
}

async function durableRecord(page, key) {
  return page.evaluate(key => storageGet(key), key);
}

async function dismissOlderUndoAndWaitForCleanup(first, second, source) {
  await first.locator("#shortcutUndoDismissButton").click();
  await expect.poll(() => durableRecord(second, source.key), pollOptions).toBeNull();
  await expect(second.locator("#shortcutUndoButton")).toBeVisible();
}

async function expectDurableRestoration(page, source) {
  await expect(page.locator('[data-id="undo-last"]')).toHaveCount(1);
  await expect.poll(() => durableRecord(page, source.key), pollOptions).toEqual(source.record);
  const tile = await page.evaluate(async () => {
    const profile = await storageGet(profileRecordKey(state.activeProfileId));
    return profile.tiles.find(tile => tile.id === "undo-last");
  });
  expect(tile.image).toBe(source.ref);
}

test("another tab's older Undo cleanup cannot lose a restorable uploaded original", async ({ liaPage, context }) => {
  const source = await seedSharedUploadedIcon(liaPage);
  const second = await openSecondTab(context, liaPage);
  await deleteBothTabs(liaPage, second);
  await dismissOlderUndoAndWaitForCleanup(liaPage, second, source);

  await second.locator("#shortcutUndoButton").click();
  await expectDurableRestoration(second, source);
  await expect(second.locator("#shortcutUndoNotification")).toBeHidden();

  // Cache Storage is disposable. Reload must reconstruct the icon from its
  // exact original durable record after all read-through copies are removed.
  await second.evaluate(async () => {
    await Promise.all((await caches.keys()).map(name => caches.delete(name)));
  });
  await second.reload();
  await second.locator("#controlBar:not(.is-loading)").waitFor();
  await expectDurableRestoration(second, source);
  await expect.poll(() => second.locator('[data-id="undo-last"] .icon-art').evaluate(icon => (
    icon.style.backgroundImage.includes("blob:")
  )), pollOptions).toBe(true);
  expect(await second.evaluate(async ref => {
    const image = await createImageBitmap(await readProfileAssetBlob(ref));
    try { return { width: image.width, height: image.height }; }
    finally { image.close(); }
  }, source.ref)).toEqual({ width: 32, height: 32 });
});

test("a failed Undo batch preserves its uploaded snapshot and retries without a partial restore", async ({ liaPage, context }) => {
  const source = await seedSharedUploadedIcon(liaPage);
  const second = await openSecondTab(context, liaPage);
  await deleteBothTabs(liaPage, second);
  await dismissOlderUndoAndWaitForCleanup(liaPage, second, source);

  await second.evaluate(key => {
    globalThis.undoWriteOriginal = storageSetItems;
    globalThis.undoFailedBatches = [];
    storageSetItems = async items => {
      const restoring = Object.values(items).some(value => value?.tiles?.some(tile => tile.id === "undo-last"));
      if (restoring) {
        undoFailedBatches.push({ containsOriginal: Object.hasOwn(items, key) });
        throw new Error("Synthetic Undo batch failure");
      }
      return undoWriteOriginal(items);
    };
  }, source.key);
  try {
    await second.locator("#shortcutUndoButton").click();
    await expect(second.locator("#shortcutUndoButton")).toHaveText("Try again");
    await second.locator("#shortcutUndoButton").focus();
    await expect(second.locator(".tile")).toHaveCount(0);
    expect(await durableRecord(second, source.key)).toBeNull();
    expect(await second.evaluate(async () => {
      const stored = await storageGet(profileRecordKey(state.activeProfileId));
      return {
        stored: stored.tiles,
        committed: state.activeProfile.tiles,
        live: state.tiles
      };
    })).toEqual({ stored: [], committed: [], live: [] });
    expect(await second.evaluate(() => undoFailedBatches)).toEqual([{ containsOriginal: true }]);
  } finally {
    await second.evaluate(() => { storageSetItems = undoWriteOriginal; });
  }

  await second.locator("#shortcutUndoButton").click();
  await expectDurableRestoration(second, source);
});

test("closing the final Undo keeps an uploaded original until the board changes", async ({ liaPage }) => {
  const source = await seedSharedUploadedIcon(liaPage);
  await deleteShortcut(liaPage, "undo-first");
  await deleteShortcut(liaPage, "undo-last");
  expect(await durableRecord(liaPage, source.key)).toEqual(source.record);
  await liaPage.locator("#shortcutUndoDismissButton").click();
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
  await liaPage.evaluate(() => cleanupProfileAssets());
  expect(await durableRecord(liaPage, source.key)).toEqual(source.record);
  await liaPage.evaluate(() => saveTiles([
    { id: "later", title: "Later", url: "https://example.test/later", image: "", x: 0, y: 0 }
  ]));
  await expect.poll(() => durableRecord(liaPage, source.key), pollOptions).toBeNull();
  await expect.poll(() => liaPage.evaluate(async ref => {
    const cache = await getProfileAssetCache();
    return Boolean(await cache.match(profileAssetRequestUrl(profileAssetId(ref))));
  }, source.ref), pollOptions).toBe(false);
});

test("Undo waits for in-flight uploaded cleanup and restores after the deletion finishes", async ({ liaPage, context }) => {
  const source = await seedSharedUploadedIcon(liaPage);
  const second = await openSecondTab(context, liaPage);
  await deleteBothTabs(liaPage, second);
  await liaPage.evaluate(key => {
    globalThis.undoRemoveOriginal = storageRemoveItems;
    globalThis.undoCleanupReachedRemove = false;
    globalThis.undoCleanupGate = new Promise(resolve => { globalThis.releaseUndoCleanup = resolve; });
    storageRemoveItems = async keys => {
      if (keys.includes(key)) {
        undoCleanupReachedRemove = true;
        await undoCleanupGate;
      }
      return undoRemoveOriginal(keys);
    };
  }, source.key);
  try {
    await liaPage.locator("#shortcutUndoDismissButton").click();
    await expect.poll(() => liaPage.evaluate(() => undoCleanupReachedRemove), pollOptions).toBe(true);
    await second.locator("#shortcutUndoButton").click();
    await expect.poll(() => second.evaluate(async () => (
      (await navigator.locks.query()).pending.some(lock => lock.name === "lia-profile-store")
    )), pollOptions).toBe(true);
    await expect(second.locator(".tile")).toHaveCount(0);
    expect(await durableRecord(second, source.key)).toEqual(source.record);
  } finally {
    await liaPage.evaluate(() => {
      storageRemoveItems = undoRemoveOriginal;
      releaseUndoCleanup();
    });
  }
  await expectDurableRestoration(second, source);
});

test("older Undo cleanup waits for an in-flight restore and preserves the committed original", async ({ liaPage, context }) => {
  const source = await seedSharedUploadedIcon(liaPage);
  const second = await openSecondTab(context, liaPage);
  await deleteBothTabs(liaPage, second);
  await second.evaluate(() => {
    globalThis.undoWriteOriginal = storageSetItems;
    globalThis.undoRestoreReachedWrite = false;
    globalThis.undoRestoreGate = new Promise(resolve => { globalThis.releaseUndoRestore = resolve; });
    storageSetItems = async items => {
      if (Object.values(items).some(value => value?.tiles?.some(tile => tile.id === "undo-last"))) {
        undoRestoreReachedWrite = true;
        await undoRestoreGate;
      }
      return undoWriteOriginal(items);
    };
  });
  await liaPage.evaluate(() => {
    globalThis.undoCleanupOriginal = cleanupProfileAssets;
    globalThis.undoCleanupFinished = false;
    cleanupProfileAssets = async refs => {
      const result = await undoCleanupOriginal(refs);
      undoCleanupFinished = true;
      return result;
    };
  });
  try {
    await second.locator("#shortcutUndoButton").click();
    await expect.poll(() => second.evaluate(() => undoRestoreReachedWrite), pollOptions).toBe(true);
    await liaPage.locator("#shortcutUndoDismissButton").click();
    await expect.poll(() => liaPage.evaluate(async () => (
      (await navigator.locks.query()).pending.some(lock => lock.name === "lia-profile-store")
    )), pollOptions).toBe(true);
    expect(await liaPage.evaluate(() => undoCleanupFinished)).toBe(false);
    await expect(second.locator(".tile")).toHaveCount(0);
  } finally {
    await second.evaluate(() => {
      storageSetItems = undoWriteOriginal;
      releaseUndoRestore();
    });
  }
  await expectDurableRestoration(second, source);
  await expect.poll(() => liaPage.evaluate(() => undoCleanupFinished), pollOptions).toBe(true);
  expect(await durableRecord(second, source.key)).toEqual(source.record);
  await liaPage.evaluate(() => { cleanupProfileAssets = undoCleanupOriginal; });
});

test("dismissing Undo while its restore waits for cleanup cancels the tile and original writes", async ({ liaPage, context }) => {
  const source = await seedSharedUploadedIcon(liaPage);
  const second = await openSecondTab(context, liaPage);
  await deleteBothTabs(liaPage, second);
  await liaPage.evaluate(key => {
    globalThis.undoRemoveOriginal = storageRemoveItems;
    globalThis.undoCleanupReachedRemove = false;
    globalThis.undoCleanupGate = new Promise(resolve => { globalThis.releaseUndoCleanup = resolve; });
    storageRemoveItems = async keys => {
      if (keys.includes(key)) {
        undoCleanupReachedRemove = true;
        await undoCleanupGate;
      }
      return undoRemoveOriginal(keys);
    };
  }, source.key);
  await second.evaluate(key => {
    globalThis.undoWriteOriginal = storageSetItems;
    globalThis.undoRestorationWrites = [];
    storageSetItems = async items => {
      if (Object.hasOwn(items, key)
        || Object.values(items).some(value => value?.tiles?.some(tile => tile.id === "undo-last"))) {
        undoRestorationWrites.push(items);
      }
      return undoWriteOriginal(items);
    };
  }, source.key);
  try {
    await liaPage.locator("#shortcutUndoDismissButton").click();
    await expect.poll(() => liaPage.evaluate(() => undoCleanupReachedRemove), pollOptions).toBe(true);
    await second.locator("#shortcutUndoButton").click();
    await expect.poll(() => second.evaluate(async () => (
      (await navigator.locks.query()).pending.some(lock => lock.name === "lia-profile-store")
    )), pollOptions).toBe(true);
    await second.locator("#shortcutUndoDismissButton").click();
    await expect(second.locator("#shortcutUndoNotification")).toBeHidden();
  } finally {
    await liaPage.evaluate(() => {
      storageRemoveItems = undoRemoveOriginal;
      releaseUndoCleanup();
    });
  }
  // The local queue settles after the canceled locked write. Assertions then
  // cover both durable storage and the live view, without a timing sleep.
  await second.evaluate(() => activeProfileSaveOperation);
  await expect.poll(() => durableRecord(second, source.key), pollOptions).toBeNull();
  await expect(second.locator(".tile")).toHaveCount(0);
  expect(await second.evaluate(async () => {
    const stored = await storageGet(profileRecordKey(state.activeProfileId));
    return { stored: stored.tiles, committed: state.activeProfile.tiles, live: state.tiles, writes: undoRestorationWrites };
  })).toEqual({ stored: [], committed: [], live: [], writes: [] });
  await second.evaluate(() => { storageSetItems = undoWriteOriginal; });
});
