const { test, expect } = require("./fixtures.cjs");

// Chromium rejects image decodes that are still pending when a document
// unloads. A tab closed or navigated while it reads cached images must leave
// them for the next tab instead of deleting them as unreadable.

const BACKGROUND_URL = "https://backgrounds.unload.test/photo.png";

// Seeds the active profile with a cached URL background and cached icons, as
// if both had been downloaded earlier. Nothing in this file uses the network.
function seedCachedImages(page, { backgroundSize, iconCount }) {
  return page.evaluate(async ({ backgroundUrl, backgroundSize, iconCount }) => {
    const png = async (width, height, color) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      context.fillStyle = color;
      context.fillRect(0, 0, width, height);
      return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    };
    const values = await chrome.storage.local.get([
      "liaActiveProfileId:v1", "liaHotProfileRecord:v1", "liaProfilesIndex:v3"
    ]);
    const profileId = values["liaActiveProfileId:v1"];
    const profile = values["liaHotProfileRecord:v1"];
    profile.searchWidget.enabled = false;
    profile.notesWidget.enabled = false;
    profile.settings = { ...profile.settings, bgType: "url", bgVal: backgroundUrl };
    profile.tiles = Array.from({ length: iconCount }, (_, index) => ({
      id: `unload-tile-${index}`,
      title: `Site ${index}`,
      url: `https://site-${index}.unload.test/`,
      image: `https://icons.unload.test/${index}.png`,
      x: index % 8,
      y: Math.floor(index / 8)
    }));

    const iconCache = await caches.open("lia-icons-v2");
    const iconMetadata = {};
    for (const [index, tile] of profile.tiles.entries()) {
      const blob = await png(128, 128, `hsl(${index * 31} 70% 45%)`);
      await iconCache.put(tile.image, new Response(blob, { headers: {
        "content-type": "image/png", "x-lia-byte-size": String(blob.size)
      } }));
      iconMetadata[tile.image] = {
        cachedAt: Date.now() + index, byteSize: blob.size, contentType: "image/png", static: true
      };
    }
    const background = await png(backgroundSize.width, backgroundSize.height, "#2457a2");
    await (await caches.open("lia-backgrounds-v2")).put(backgroundUrl, new Response(background, {
      headers: { "content-type": "image/png" }
    }));

    const metadataBytes = new TextEncoder().encode(JSON.stringify(profile)).length;
    await chrome.storage.local.set({
      [`liaProfile:v2:${profileId}`]: profile,
      "liaHotProfileRecord:v1": profile,
      "liaProfilesIndex:v3": values["liaProfilesIndex:v3"].map((entry) => (
        entry.id === profileId ? { ...entry, metadataBytes } : entry)),
      "liaIconCacheMetadata:v2": iconMetadata,
      "liaBackgroundCacheMetadata:v2": {
        [backgroundUrl]: { cachedAt: Date.now(), byteSize: background.size, contentType: "image/png" }
      }
    });
  }, { backgroundUrl: BACKGROUND_URL, backgroundSize, iconCount });
}

// Reads the stored caches from the service worker, so no Lia page is involved.
function storedImages(context) {
  return context.serviceWorkers()[0].evaluate(async () => {
    const keys = async (name) => (await (await caches.open(name)).keys())
      .map((request) => request.url).sort();
    const metadata = await chrome.storage.local.get([
      "liaIconCacheMetadata:v2",
      "liaBackgroundCacheMetadata:v2",
      "liaBackgroundDerivativeMetadata:v1"
    ]);
    const names = (key) => Object.keys(metadata[key] || {}).sort();
    return {
      iconResponses: await keys("lia-icons-v2"),
      backgroundResponses: await keys("lia-backgrounds-v2"),
      iconMetadata: names("liaIconCacheMetadata:v2"),
      backgroundMetadata: names("liaBackgroundCacheMetadata:v2"),
      derivativeMetadata: names("liaBackgroundDerivativeMetadata:v1")
    };
  });
}

// Reloads the tab with every blob image decode held open, then navigates away.
// Like Chromium, the held decodes reject when the document unloads. The
// rejection is queued from a pagehide listener added after Lia's own, matching
// the real order in which the abort follows the pagehide event.
async function unloadDuringCachedImageDecodes(page, expectedDecodes) {
  await page.addInitScript(() => {
    if (location.protocol !== "chrome-extension:") return;
    const decode = HTMLImageElement.prototype.decode;
    globalThis.heldDecodes = 0;
    HTMLImageElement.prototype.decode = function () {
      if (!this.src.startsWith("blob:")) return decode.call(this);
      globalThis.heldDecodes += 1;
      return new Promise((resolve, reject) => {
        addEventListener("pagehide", () => {
          reject(new DOMException("The source image cannot be decoded.", "EncodingError"));
        }, { once: true });
      });
    };
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction((count) => globalThis.heldDecodes >= count, expectedDecodes);
  await expect(page.locator("#controlBar")).toHaveClass(/is-loading/);
  await page.goto("about:blank");
}

async function openLia(context, extensionId) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/newtab.html`);
  await page.locator("#controlBar:not(.is-loading)").waitFor();
  return page;
}

test("a tab that unloads while reading a cached background and icon keeps both", async ({
  liaPage, context, extensionId
}) => {
  // A small background needs no resized copy, so startup reads the original.
  await seedCachedImages(liaPage, { backgroundSize: { width: 64, height: 64 }, iconCount: 1 });
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  const before = await storedImages(context);
  expect(before.backgroundResponses).toEqual([BACKGROUND_URL]);
  expect(before.iconResponses).toEqual(["https://icons.unload.test/0.png"]);

  await unloadDuringCachedImageDecodes(liaPage, 2);
  expect(await storedImages(context)).toEqual(before);

  const next = await openLia(context, extensionId);
  expect(await next.evaluate(() => ({
    background: state.backgroundObjectUrl?.startsWith("blob:"),
    icon: document.querySelector(".tile .icon-art").style.backgroundImage.includes("blob:")
  }))).toEqual({ background: true, icon: true });
});

test("a tab that unloads while reading a resized background and icon atlas keeps both", async ({
  liaPage, context, extensionId
}) => {
  // Lia stores a resized copy of a background larger than the window and an
  // atlas once 16 icons are cached. Startup then reads those instead.
  await seedCachedImages(liaPage, { backgroundSize: { width: 2560, height: 1440 }, iconCount: 16 });
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  // The atlas build waits up to 5 seconds for idle time, then decodes every
  // icon, which takes longer while other test workers load the CPU.
  await expect.poll(async () => {
    const stored = await storedImages(context);
    return {
      atlas: stored.iconResponses.some((url) => url.startsWith("https://lia-icon-atlases.invalid/")),
      derivative: stored.derivativeMetadata.length
    };
  }, { timeout: 20_000 }).toEqual({ atlas: true, derivative: 1 });
  await expect.poll(() => liaPage.evaluate(() => state.backgroundDerivativeTask === null))
    .toBe(true);
  const before = await storedImages(context);

  await unloadDuringCachedImageDecodes(liaPage, 2);
  expect(await storedImages(context)).toEqual(before);

  const next = await openLia(context, extensionId);
  expect(await next.evaluate(() => ({
    atlas: Boolean(state.activeIconAtlas?.objectUrl),
    resizedBackground: Boolean(state.displayedBackgroundDerivative)
  }))).toEqual({ atlas: true, resizedBackground: true });
});
