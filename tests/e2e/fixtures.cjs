const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test: base, chromium } = require("@playwright/test");

const extensionPath = path.resolve(__dirname, "../..");

async function seedShortcutFixtures(page) {
  await page.evaluate(async () => {
    const position = defaultSearchPosition(state.settings);
    const tiles = [
      ["Google", "https://www.google.com/", "#1967d2"],
      ["YouTube", "https://www.youtube.com/", "#e00000"],
      ["Wikipedia", "https://www.wikipedia.org/", "#ffffff"],
      ["GitHub", "https://github.com/", "#4a525c"],
      ["Reddit", "https://www.reddit.com/", "#d93a00"]
    ].map(([title, url, monogramColor], index) => ({
      id: crypto.randomUUID(), title, url, monogramColor,
      image: faviconForUrl(new URL(url)), x: position.x + index, y: position.y + 1
    }));
    const profile = sanitizeProfileRecord({ ...state.activeProfile, tiles }, state.activeProfileId);
    await saveTiles(profile.tiles);
    renderTiles();
  });
}

const test = base.extend({
  seedShortcuts: [false, { option: true }],
  context: async ({}, use) => {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lia-e2e-"));
    let context;
    try {
      context = await chromium.launchPersistentContext(userDataDir, {
        channel: "chromium",
        headless: true,
        args: [
          `--disable-extensions-except=${extensionPath}`,
          `--load-extension=${extensionPath}`
        ]
      });
      const pageErrors = [];
      const trackPageErrors = (page) => {
        page.on("pageerror", (error) => pageErrors.push(error));
        // Lia shows its own messages, never the browser's alert or confirm.
        page.on("dialog", async (dialog) => {
          pageErrors.push(new Error(`Browser ${dialog.type()}: ${dialog.message()}`));
          await dialog.dismiss();
        });
      };
      context.pages().forEach(trackPageErrors);
      context.on("page", trackPageErrors);
      await context.route(/^https?:\/\//, (route) => route.abort());
      await use(context);
      if (pageErrors.length) {
        throw new Error(`Uncaught page error: ${pageErrors.map((error) => error.message).join("; ")}`);
      }
    } finally {
      try {
        await context?.close();
      } finally {
        fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      }
    }
  },

  extensionId: async ({ context }, use) => {
    let [serviceWorker] = context.serviceWorkers();
    if (!serviceWorker) {
      try {
        serviceWorker = await context.waitForEvent("serviceworker", { timeout: 10_000 });
      } catch (error) {
        throw new Error("Lia's extension service worker did not start within 10 seconds. Check the manifest and background script startup.", { cause: error });
      }
    }
    await use(new URL(serviceWorker.url()).host);
  },

  liaPage: async ({ context, extensionId, seedShortcuts }, use) => {
    const page = context.pages()[0] || await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/newtab.html`);
    await page.locator("#controlBar:not(.is-loading)").waitFor();
    await page.evaluate(() => new Promise((resolve, reject) => {
      chrome.storage.local.set({
        "liaConnectedFeaturesConsent:v1": "accepted",
        "liaOnboardingStatus:v1": "completed"
      }, () => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve();
      });
    }));
    await page.reload();
    await page.locator("#controlBar:not(.is-loading)").waitFor();
    if (seedShortcuts) {
      await seedShortcutFixtures(page);
    }
    await use(page);
  }
});

module.exports = {
  seedShortcutFixtures,
  expect: test.expect,
  test
};
