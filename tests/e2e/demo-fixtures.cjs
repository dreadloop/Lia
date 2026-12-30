// Serves a fresh build of the web demo to an ordinary page. Lia is not
// installed here. Any request that leaves the demo's own address is recorded.

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test: base, expect } = require("@playwright/test");
const { buildDemo } = require("../../scripts/build-demo.cjs");
const { serveDemo } = require("../../scripts/serve-demo.cjs");

const test = base.extend({
  demoUrl: [async ({}, use) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "lia-demo-"));
    const server = await serveDemo(buildDemo(path.join(directory, "site")), 0);
    try {
      await use(`http://localhost:${server.address().port}/`);
    } finally {
      server.closeAllConnections();
      server.close();
      fs.rmSync(directory, { recursive: true, force: true });
    }
  }, { scope: "worker" }],

  // The full browser gives pages a `chrome` object, as a visitor's does. The
  // default headless shell does not, which hides failures to replace it.
  channel: ["chromium", { scope: "worker" }],

  viewport: { width: 1440, height: 900 },
  colorScheme: "light",
  permissions: ["clipboard-read", "clipboard-write"],

  // Addresses the demo asked for outside itself. Sites opened in a new tab are
  // recorded too, and never load.
  outside: async ({}, use) => use([]),

  demo: async ({ context, page, demoUrl, outside }, use) => {
    const problems = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(message.text());
    });
    await context.route((url) => /^https?:$/.test(url.protocol) && !url.href.startsWith(demoUrl), (route) => {
      outside.push(route.request().url());
      return route.fulfill({ status: 200, contentType: "text/html", body: "Outside" });
    });
    await page.goto(demoUrl);
    await expect(page.locator("#demoWindow")).toHaveClass(/is-ready/);
    await use(page);
    expect(problems).toEqual([]);
  }
});

module.exports = { expect, test };
