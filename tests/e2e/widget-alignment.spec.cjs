const { test, expect } = require("./fixtures.cjs");

// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

test("widget edges align with shortcut icons across grid and icon sizes", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    await persistWidgetLayout(profile => ({
      tiles: profile.tiles.slice(0, 3).map((tile, index) => ({ ...tile, x: index * 2, y: 0 })),
      searchWidget: { ...profile.searchWidget, enabled: true, x: 0, y: 1 },
      notesWidget: { ...profile.notesWidget, enabled: true, x: 0, y: 2 }
    }));
    renderTiles();
    renderSearchWidget();
    renderNotesWidget();
  });

  for (const width of [1440, 720]) {
    await liaPage.setViewportSize({ width, height: 1000 });
    for (const iconSize of [50, 100, 200]) {
      await liaPage.evaluate(iconSize => {
        state.settings.iconSize = iconSize;
        handleResize();
      }, iconSize);
      // Allow the ordinary position transition to finish before measuring.
      await expect.poll(() => liaPage.evaluate(() => {
        const icons = [...document.querySelectorAll(".tile .icon-art")].map(el => el.getBoundingClientRect());
        const search = document.querySelector("#searchForm").getBoundingClientRect();
        const notes = document.querySelector("#notesWidget").getBoundingClientRect();
        return [search.left - icons[0].left, search.right - icons[2].right,
          notes.left - icons[0].left, notes.right - icons[1].right]
          .every(delta => Math.abs(delta) < 0.5);
      })).toBe(true);
    }
  }
});
