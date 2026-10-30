const { test, expect } = require("./fixtures.cjs");

const CLEANUP_KEY = "liaProfileAssetCleanup:v1";
const pollOptions = { timeout: 20_000 };

async function seedUploadedIcons(page) {
  // Generated images stand in for uploads. Tiles "gone" and "kept" own one
  // each; "shared-a" and "shared-b" share a third. Deletion uses the real UI.
  return page.evaluate(async () => {
    const makeRef = async (color) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 16;
      const context = canvas.getContext("2d");
      context.fillStyle = color;
      context.fillRect(0, 0, 16, 16);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      return storeProfileAssetBlob(blob);
    };
    const refs = { gone: await makeRef("#d12424"), kept: await makeRef("#24d124"), shared: await makeRef("#2424d1") };
    await saveTiles([
      { id: "gone", title: "Synthetic gone", url: "https://example.test/gone", image: refs.gone, x: 0, y: 0 },
      { id: "kept", title: "Synthetic kept", url: "https://example.test/kept", image: refs.kept, x: 1, y: 0 },
      { id: "shared-a", title: "Synthetic shared A", url: "https://example.test/a", image: refs.shared, x: 2, y: 0 },
      { id: "shared-b", title: "Synthetic shared B", url: "https://example.test/b", image: refs.shared, x: 3, y: 0 }
    ]);
    renderTiles();
    return Object.fromEntries(Object.entries(refs).map(([name, ref]) => [name, {
      ref, key: profileAssetStorageKey(profileAssetId(ref))
    }]));
  });
}

async function deleteShortcut(page, id) {
  await page.locator(`[data-id="${id}"] .tile-edit`).click();
  await page.locator("#deleteTileButton").click();
  await expect(page.locator(`[data-id="${id}"]`)).toHaveCount(0);
  await expect(page.locator("#shortcutUndoButton")).toBeVisible();
}

const read = (page, key) => page.evaluate(key => storageGet(key), key);

test("a page closed before idle cleanup leaves no unused uploads after the next startup", async ({ liaPage, context, extensionId }) => {
  const assets = await seedUploadedIcons(liaPage);
  // Closing the page before its idle callback is the normal new-tab case. Make
  // that deterministic: idle time never arrives in this page.
  await liaPage.evaluate(() => { globalThis.requestIdleCallback = () => 0; });
  await deleteShortcut(liaPage, "gone");
  await deleteShortcut(liaPage, "shared-a");

  // Delete-time recording is what makes closing now safe.
  await expect.poll(() => read(liaPage, CLEANUP_KEY), pollOptions)
    .toEqual(expect.arrayContaining([assets.gone.ref, assets.shared.ref]));
  expect(await read(liaPage, assets.gone.key)).not.toBeNull();

  const holder = await context.newPage();
  await liaPage.close();
  await holder.goto(`chrome-extension://${extensionId}/newtab.html`);
  await holder.locator("#controlBar:not(.is-loading)").waitFor();

  await expect.poll(() => read(holder, assets.gone.key), pollOptions).toBeNull();
  await expect.poll(() => read(holder, CLEANUP_KEY), pollOptions).toBeNull();
  // Referenced uploads survive, and a ref that is still referenced leaves the list.
  expect(await read(holder, assets.kept.key)).not.toBeNull();
  expect(await read(holder, assets.shared.key)).not.toBeNull();
  await expect(holder.locator('[data-id="shared-b"]')).toHaveCount(1);
});
