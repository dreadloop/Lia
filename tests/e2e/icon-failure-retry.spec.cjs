const { test, expect } = require("./fixtures.cjs");

const ICON_URL = "https://icons.example/retry.png";
const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);

const addShortcut = (page) => page.evaluate(async (image) => {
  const position = defaultSearchPosition(state.settings);
  const tile = {
    id: crypto.randomUUID(), title: "Retry check", url: "https://site.example/", monogramColor: "#1967d2",
    image, x: position.x, y: position.y + 1
  };
  const profile = sanitizeProfileRecord({ ...state.activeProfile, tiles: [tile] }, state.activeProfileId);
  await saveTiles(profile.tiles);
  renderTiles();
}, ICON_URL);

const failureState = (page) => page.evaluate(() => new Promise((resolve) => {
  chrome.storage.local.get("liaFailedIconUrls:v1", (items) => resolve({
    temporary: state.temporaryIconFailures.size,
    lasting: state.failedIconUrls.size,
    stored: (items["liaFailedIconUrls:v1"] || []).map(([url]) => url)
  }));
}));

const iconImage = (page) => page.locator(".tile .icon-art").first()
  .evaluate((element) => element.style.backgroundImage);

test("a network failure is remembered only in memory and retries when the browser comes back online", async ({ liaPage, context }) => {
  let hits = 0;
  let offline = true;
  // Playwright routes answer before the network layer, so setOffline alone
  // would not fail the request. Aborting reproduces what fetch sees offline.
  await context.route(ICON_URL, (route) => {
    if (offline) return route.abort("internetdisconnected");
    hits += 1;
    return route.fulfill({ status: 200, contentType: "image/png", body: PNG_1PX });
  });

  await context.setOffline(true);
  await addShortcut(liaPage);
  await expect.poll(() => failureState(liaPage)).toMatchObject({ temporary: 1, lasting: 0, stored: [] });
  expect(hits).toBe(0);
  // The backoff, not a reload of storage, keeps the next request away.
  await liaPage.waitForTimeout(500);
  await liaPage.evaluate((url) => queueIconRefresh(url), ICON_URL);
  expect(hits).toBe(0);

  offline = false;
  await context.setOffline(false);
  await expect.poll(() => iconImage(liaPage)).toContain("blob:");
  expect(hits).toBe(1);
  expect(await failureState(liaPage)).toMatchObject({ temporary: 0, lasting: 0, stored: [] });
});

test("a server error backs off in memory and does not survive a reload", async ({ liaPage, context }) => {
  let status = 503;
  let hits = 0;
  await context.route(ICON_URL, (route) => {
    hits += 1;
    return status === 200
      ? route.fulfill({ status, contentType: "image/png", body: PNG_1PX })
      : route.fulfill({ status, body: "unavailable" });
  });

  await addShortcut(liaPage);
  await expect.poll(() => failureState(liaPage)).toMatchObject({ temporary: 1, lasting: 0, stored: [] });
  expect(hits).toBe(1);

  // A new tab has no memory of the failure, so it asks again.
  status = 200;
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect.poll(() => iconImage(liaPage)).toContain("blob:");
  expect(hits).toBe(2);
});

test("a 404 blocks the icon for 24 hours and the online event does not retry it", async ({ liaPage, context }) => {
  let hits = 0;
  await context.route(ICON_URL, (route) => {
    hits += 1;
    return route.fulfill({ status: 404, body: "missing" });
  });

  await addShortcut(liaPage);
  await expect.poll(() => failureState(liaPage)).toMatchObject({ temporary: 0, lasting: 1, stored: [ICON_URL] });
  await liaPage.evaluate(() => dispatchEvent(new Event("online")));
  await liaPage.waitForTimeout(700);
  expect(hits).toBe(1);

  // Past 24 hours the block expires and the next request goes out.
  await liaPage.evaluate((url) => { state.failedIconUrls.set(url, Date.now() - 24 * 60 * 60 * 1000 - 1); }, ICON_URL);
  await liaPage.evaluate((url) => queueIconRefresh(url), ICON_URL);
  await expect.poll(() => hits).toBe(2);
});
