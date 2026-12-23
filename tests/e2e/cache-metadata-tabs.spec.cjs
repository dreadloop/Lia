const { test, expect } = require("./fixtures.cjs");

const HOST = "https://icons.example";
const PNG_1PX_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const ICON_METADATA_KEY = "liaIconCacheMetadata:v2";
const BACKGROUND_METADATA_KEY = "liaBackgroundCacheMetadata:v2";

async function routeIcons(context) {
  const hits = {};
  await context.route(`${HOST}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    hits[pathname] = (hits[pathname] || 0) + 1;
    return route.fulfill({ status: 200, contentType: "image/png", body: Buffer.from(PNG_1PX_BASE64, "base64") });
  });
  return hits;
}

async function openTabs(liaPage, context, extensionId, count) {
  const tabs = [liaPage];
  while (tabs.length < count) {
    const tab = await context.newPage();
    await tab.goto(`chrome-extension://${extensionId}/newtab.html`);
    await tab.locator("#controlBar:not(.is-loading)").waitFor();
    tabs.push(tab);
  }
  // The startup maintenance pass reconciles the cache once. Let it finish so a
  // later reconcile cannot stand in for the cross-tab sharing under test.
  await Promise.all(tabs.map(async (tab) => {
    await tab.waitForFunction(() => !state.iconCacheMaintenanceScheduled);
    await tab.waitForTimeout(700);
  }));
  return tabs;
}

const storedKeys = (page, key) => page.evaluate((storageKey) => new Promise((resolve) => {
  chrome.storage.local.get(storageKey, (items) => resolve(Object.keys(items[storageKey] || {}).sort()));
}), key);

const cachedKeys = (page) => page.evaluate(() => Object.keys(state.iconCache).sort());

const responseKeys = (page, cacheName) => page.evaluate(async (name) => (
  (await (await caches.open(name)).keys()).map((request) => request.url).sort()
), cacheName);

const addShortcut = (page, image) => page.evaluate(async (iconUrl) => {
  const position = defaultSearchPosition(state.settings);
  const tile = {
    id: crypto.randomUUID(), title: "Icon check", url: "https://site.example/", monogramColor: "#1967d2",
    image: iconUrl, x: position.x, y: position.y + 1
  };
  const profile = sanitizeProfileRecord({ ...state.activeProfile, tiles: [tile] }, state.activeProfileId);
  await saveTiles(profile.tiles);
  renderTiles();
}, image);

// Puts a valid icon response into Cache Storage and this tab's metadata, then
// asks for a save, without touching any shortcut.
const seedCachedIcon = (page, iconUrl, base64 = PNG_1PX_BASE64) => page.evaluate(async ({ url, data }) => {
  const blob = new Blob([Uint8Array.from(atob(data), (character) => character.charCodeAt(0))], { type: "image/png" });
  await (await getIconResponseCache()).put(url, new Response(blob, {
    headers: { "content-type": "image/png", [ICON_CACHE_BYTE_SIZE_HEADER]: String(blob.size) }
  }));
  state.iconCache[url] = { cachedAt: Date.now(), byteSize: blob.size, contentType: "image/png", static: true };
  scheduleIconCacheSave();
}, { url: iconUrl, data: base64 });

test("an icon downloaded in one tab ends up cached in every tab and in storage", async ({ liaPage, context, extensionId }) => {
  await routeIcons(context);
  const tabs = await openTabs(liaPage, context, extensionId, 3);
  const iconUrl = `${HOST}/shortcut.png`;
  await addShortcut(tabs[0], iconUrl);

  for (const tab of tabs) await expect.poll(() => cachedKeys(tab)).toContain(iconUrl);
  await expect.poll(() => storedKeys(tabs[0], ICON_METADATA_KEY)).toContain(iconUrl);
  // Every tab has saved or merged by now; none may have dropped the entry.
  await tabs[0].waitForTimeout(1_000);
  for (const tab of tabs) expect(await cachedKeys(tab)).toContain(iconUrl);
  expect(await storedKeys(tabs[0], ICON_METADATA_KEY)).toContain(iconUrl);

  await tabs[1].reload();
  await tabs[1].locator("#controlBar:not(.is-loading)").waitFor();
  await tabs[1].waitForFunction(() => !state.iconCacheMaintenanceScheduled);
  await tabs[1].waitForTimeout(1_500);
  expect(await responseKeys(tabs[1], "lia-icons-v2")).toContain(iconUrl);
  expect(await cachedKeys(tabs[1])).toContain(iconUrl);
});

test("saves from different tabs keep each other's cached icons", async ({ liaPage, context, extensionId }) => {
  await routeIcons(context);
  const tabs = await openTabs(liaPage, context, extensionId, 3);
  const urls = tabs.map((_tab, index) => `${HOST}/seed-${index}.png`);

  // Seed one entry per tab, then save from all of them at the same moment.
  await Promise.all(tabs.map((tab, index) => seedCachedIcon(tab, urls[index])));
  await expect.poll(() => storedKeys(tabs[0], ICON_METADATA_KEY)).toEqual(expect.arrayContaining(urls));
  for (const tab of tabs) await expect.poll(() => cachedKeys(tab)).toEqual(expect.arrayContaining(urls));

  // A second round of saves from every tab must not shrink the stored union.
  await Promise.all(tabs.map((tab) => tab.evaluate(() => scheduleIconCacheSave())));
  await tabs[0].waitForTimeout(1_000);
  expect(await storedKeys(tabs[0], ICON_METADATA_KEY)).toEqual(expect.arrayContaining(urls));
  expect(await responseKeys(tabs[2], "lia-icons-v2")).toEqual(expect.arrayContaining(urls));
});

test("a tab reuses a response another tab cached instead of downloading it again", async ({ liaPage, context, extensionId }) => {
  const hits = await routeIcons(context);
  const tabs = await openTabs(liaPage, context, extensionId, 3);
  const iconUrl = `${HOST}/shared.png`;

  // Download the icon once through the real pipeline, with no shortcut yet, so
  // the other tabs cannot start their own request.
  await tabs[0].evaluate(async (url) => {
    state.activeIconViewUrls.add(url);
    await queueIconRefresh(url);
    state.activeIconViewUrls.delete(url);
  }, iconUrl);
  expect(hits["/shared.png"]).toBe(1);
  for (const tab of tabs) await expect.poll(() => cachedKeys(tab)).toContain(iconUrl);

  await addShortcut(tabs[0], iconUrl);
  for (const tab of tabs.slice(1)) {
    await expect.poll(() => tab.evaluate(() => state.tiles.length)).toBe(1);
    await expect.poll(() => tab.locator(".tile .icon-art").first()
      .evaluate((element) => element.style.backgroundImage)).toContain("blob:");
  }
  expect(hits["/shared.png"], "only the first tab downloaded the icon").toBe(1);
});

test("background reconciliation keeps a response that stored metadata still lists", async ({ liaPage, context, extensionId }) => {
  const [first, second] = await openTabs(liaPage, context, extensionId, 2);
  const backgroundUrl = "https://backgrounds.example/saved.jpg";
  await first.evaluate(async (url) => {
    const blob = new Blob([new Uint8Array(8)], { type: "image/jpeg" });
    await (await getBackgroundResponseCache()).put(url, new Response(blob, { headers: { "content-type": "image/jpeg" } }));
    state.backgroundCache[url] = { cachedAt: Date.now(), byteSize: blob.size, contentType: "image/jpeg" };
    scheduleBackgroundCacheSave();
  }, backgroundUrl);
  await expect.poll(() => storedKeys(second, BACKGROUND_METADATA_KEY)).toContain(backgroundUrl);
  await expect.poll(() => second.evaluate(() => Object.keys(state.backgroundCache))).toContain(backgroundUrl);

  // Make the second tab unaware of the entry, as before it hears of the write,
  // and reconcile the way its maintenance pass would.
  await second.evaluate((url) => { delete state.backgroundCache[url]; }, backgroundUrl);
  await second.evaluate(() => reconcileBackgroundCache());
  expect(await responseKeys(second, "lia-backgrounds-v2")).toContain(backgroundUrl);

  // A response nobody lists is still removed.
  const orphanUrl = "https://backgrounds.example/orphan.jpg";
  await second.evaluate(async (url) => {
    await (await getBackgroundResponseCache()).put(url, new Response(new Blob([new Uint8Array(8)], { type: "image/jpeg" })));
    await reconcileBackgroundCache();
  }, orphanUrl);
  expect(await responseKeys(second, "lia-backgrounds-v2")).not.toContain(orphanUrl);
});
