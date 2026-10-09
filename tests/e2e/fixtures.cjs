const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test: base, chromium } = require("@playwright/test");

const extensionPath = path.resolve(__dirname, "../..");

const test = base.extend({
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

  liaPage: async ({ context, extensionId }, use) => {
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
    await use(page);
  }
});

module.exports = {
  expect: test.expect,
  test
};
