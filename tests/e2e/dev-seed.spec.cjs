const { test, expect } = require("./fixtures.cjs");
const { seedLia } = require("../../scripts/dev-seed.cjs");

// `npm run dev:fresh -- --seed` must keep loading against the current app.
test("the development seed fills a usable layout", async ({ liaPage }) => {
  const result = await seedLia(liaPage);
  expect(result).toEqual({ profiles: ["Default", "Work"], shortcuts: 16, notes: expect.any(Boolean) });
  await expect(liaPage.locator(".tile")).toHaveCount(16);
  await expect(liaPage.locator("#onboardingDialog")).toBeHidden();

  const layout = await liaPage.evaluate(() => ({
    search: defaultSearchPosition(state.settings),
    notes: state.notesWidget,
    tiles: state.tiles.map(({ x, y }) => ({ x, y }))
  }));
  // Notes, when shown, sits left of the shortcuts, clear of the control bar's default right edge.
  if (layout.notes.enabled) {
    expect(layout.notes.x + layout.notes.width).toBeLessThanOrEqual(Math.min(...layout.tiles.map(({ x }) => x)));
  }
});
