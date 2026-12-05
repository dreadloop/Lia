const { test, expect } = require("./fixtures.cjs");

// The worker downloads a context-menu add's favicon while no Lia page is open,
// so the next new tab paints it in the first frame instead of a monogram.

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);
const HOST = "prefetch.test";
const ICON_URL = `https://www.google.com/s2/favicons?domain=${HOST}&sz=128`;

async function routeFavicon(context) {
  const hits = [];
  await context.route(`https://www.google.com/s2/favicons?domain=${HOST}*`, (route) => {
    hits.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "image/png", body: PNG_1PX });
  });
  return hits;
}

function serviceWorker(context) {
  return context.serviceWorkers()[0];
}

// Runs the worker's click path for an "Add page to Lia" on the test host.
function addFromContextMenu(context, profileId) {
  return serviceWorker(context).evaluate(async ({ host, profileId }) => {
    const url = `https://${host}/`;
    await enqueuePendingAddRequest({ id: "prefetch-add", title: "Prefetched", url, profileId });
    await prefetchShortcutIcon(url);
  }, { host: HOST, profileId });
}

function readStagedIcon(context) {
  return serviceWorker(context).evaluate(async (url) => {
    const cache = await caches.open("lia-icon-prefetch-v1");
    return Boolean(await cache.match(url));
  }, ICON_URL);
}

// Opens a new tab that records the added tile's icon at the first render.
async function openNewTab(context, extensionId) {
  const page = await context.newPage();
  await page.addInitScript(() => {
    const mark = performance.mark.bind(performance);
    performance.mark = (name, ...rest) => {
      if (name === "lia:render-end") {
        const tile = [...document.querySelectorAll(".tile")]
          .find((element) => element.textContent.includes("Prefetched"));
        const icon = tile?.querySelector(".icon-art");
        globalThis.firstRenderIcon = !icon ? "missing"
          : icon.dataset.fallbackLetter ? "fallback" : icon.style.backgroundImage;
      }
      return mark(name, ...rest);
    };
  });
  await page.goto(`chrome-extension://${extensionId}/newtab.html`);
  await page.locator("#controlBar:not(.is-loading)").waitFor();
  await page.waitForFunction(() => globalThis.firstRenderIcon);
  return page;
}

test("a context-menu add made with no Lia page open renders with its favicon in the first frame", async ({
  liaPage, context, extensionId
}) => {
  const hits = await routeFavicon(context);
  const profileId = await liaPage.evaluate(() => state.activeProfileId);
  await liaPage.close();
  await addFromContextMenu(context, profileId);
  expect(hits).toHaveLength(1);
  expect(await readStagedIcon(context)).toBe(true);

  const page = await openNewTab(context, extensionId);
  expect(await page.evaluate(() => globalThis.firstRenderIcon)).toMatch(/^url\("blob:/);
  // The page adopted the staged bytes instead of downloading them again.
  expect(hits).toHaveLength(1);
  expect(await readStagedIcon(context)).toBe(false);
  await expect.poll(() => page.evaluate(async (url) => (
    await chrome.storage.local.get("liaIconCacheMetadata:v2")
  )["liaIconCacheMetadata:v2"]?.[url]?.static, ICON_URL)).toBe(true);
  await expect.poll(() => page.evaluate(async () => (
    await chrome.storage.local.get("liaPendingAddRequests:v1")
  )["liaPendingAddRequests:v1"])).toEqual([]);
  await page.reload();
  await expect(page.getByText("Prefetched", { exact: true })).toHaveCount(1);
});

test("the worker leaves the favicon to an open Lia new tab", async ({ liaPage, context }) => {
  const hits = await routeFavicon(context);
  const profileId = await liaPage.evaluate(() => state.activeProfileId);
  await liaPage.close();
  // Open Lia through the browser's new-tab override, as a user would.
  const newTab = await context.newPage();
  await newTab.goto("chrome://newtab/");
  await newTab.locator("#controlBar:not(.is-loading)").waitFor();
  await addFromContextMenu(context, profileId);
  await expect(newTab.getByText("Prefetched", { exact: true })).toBeVisible();
  expect(await readStagedIcon(context)).toBe(false);
  // Only the page's own download reached the network.
  await expect.poll(() => hits.length).toBe(1);
});

test("rejected staged bytes fall back to the monogram and a normal download", async ({
  liaPage, context, extensionId
}) => {
  const hits = await routeFavicon(context);
  const profileId = await liaPage.evaluate(() => state.activeProfileId);
  await liaPage.close();
  await serviceWorker(context).evaluate(async ({ host, profileId, iconUrl }) => {
    await enqueuePendingAddRequest({ id: "prefetch-add", title: "Prefetched", url: `https://${host}/`, profileId });
    const cache = await caches.open("lia-icon-prefetch-v1");
    await cache.put(iconUrl, new Response("not an image", {
      headers: { "content-type": "image/png", "x-lia-fetched-at": String(Date.now()) }
    }));
  }, { host: HOST, profileId, iconUrl: ICON_URL });

  const page = await openNewTab(context, extensionId);
  expect(await page.evaluate(() => globalThis.firstRenderIcon)).toBe("fallback");
  expect(await readStagedIcon(context)).toBe(false);
  await expect.poll(() => hits.length).toBe(1);
  await expect.poll(() => page.locator(".tile", { hasText: "Prefetched" }).locator(".icon-art")
    .evaluate((element) => element.style.backgroundImage)).toMatch(/^url\("blob:/);
});
