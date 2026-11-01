const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  // Each test launches its own browser with a disposable profile, so files
  // run in parallel. Tests within a file stay in order: some measure timing or
  // layout and fail under the extra load of splitting them.
  workers: 6,
  timeout: 30_000,
  expect: {
    timeout: 8_000
  },
  reporter: process.env.CI ? [["line"], ["html", { open: "never" }]] : "line",
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure"
  }
});
