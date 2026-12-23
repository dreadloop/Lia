const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  // Each test launches its own browser with a disposable profile, so files
  // run in parallel. Tests within a file stay in order: some measure timing or
  // layout and fail under the extra load of splitting them. GitHub's runner for
  // private repositories has two CPU cores; six browsers there time out.
  workers: process.env.CI ? 2 : 6,
  // CI is the release check on a slow two-core runner, where some timing-heavy
  // tests can fail by chance. One retry keeps that from blocking a release; the
  // report lists such tests as flaky. Local runs never retry.
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  expect: {
    timeout: 8_000
  },
  reporter: process.env.CI ? [["line"], ["html", { open: "never" }]] : "line",
  use: {
    // Traces keep page snapshots but not the frame-by-frame film strip, which
    // costs about 10% more CPU on every passing test.
    trace: { mode: "retain-on-failure", screenshots: false, snapshots: true, sources: true },
    screenshot: "only-on-failure"
  }
});
