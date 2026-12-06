#!/usr/bin/env node

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("@playwright/test");

const extensionPath = path.resolve(__dirname, "..");
const seed = process.argv.includes("--seed");
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lia-fresh-chromium-"));
let context = null;
let closing = false;

function removeTemporaryProfile() {
  // Chromium can finish a profile write just after Playwright reports the
  // persistent context closed. Recursive rm retries ENOTEMPTY (and related
  // transient errors) when these options are supplied.
  fs.rmSync(userDataDir, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 100
  });
}

async function close() {
  if (closing) return;
  closing = true;
  try {
    await context?.close();
  } finally {
    removeTemporaryProfile();
  }
}

async function main() {
  console.log("Launching Lia in a fresh disposable Chromium profile…");
  console.log(`Temporary profile: ${userDataDir}`);

  context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless: false,
    viewport: null,
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`
    ]
  });

  let [serviceWorker] = context.serviceWorkers();
  if (!serviceWorker) serviceWorker = await context.waitForEvent("serviceworker");
  const extensionId = new URL(serviceWorker.url()).host;
  const page = context.pages()[0] || await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/newtab.html`);
  if (seed) {
    const { seedLia } = require("./dev-seed.cjs");
    const { profiles, shortcuts, notes } = await seedLia(page);
    console.log(`Seeded ${shortcuts} shortcuts${notes ? " and Notes" : ""}; profiles: ${profiles.join(", ")}. Online features are on.`);
  }

  console.log("Lia is open. Close Chromium or press Ctrl+C to clean up the temporary profile.");
  await new Promise((resolve) => context.once("close", resolve));
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    void close().then(() => process.exit(0));
  });
}

// npm can forward a terminal interrupt to the entire process group. Keep a
// synchronous final guard so the disposable profile is still removed while
// Node is exiting, even if Chromium did not finish its normal close event.
process.once("exit", removeTemporaryProfile);

main()
  .catch(async (error) => {
    if (error?.message?.includes("Executable doesn't exist")) {
      console.error("Playwright Chromium is not installed. Run: npx playwright install chromium");
    } else {
      console.error(error);
    }
    await close();
    process.exitCode = 1;
  })
  .finally(async () => {
    if (context) await close();
  });
