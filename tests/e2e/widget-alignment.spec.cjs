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

// Search centers on its row's cells, which with labels hidden is also the
// middle of the icons, and Notes spans from the top of the icons in its first
// row to the bottom of those in its last, whether labels show or not.
test("Search centers on its row's cells and Notes matches icon edges, with labels on and off", async ({ liaPage }) => {
  await liaPage.setViewportSize({ width: 1440, height: 1000 });
  await liaPage.evaluate(async () => {
    await persistWidgetLayout(profile => ({
      tiles: profile.tiles.slice(0, 3).map((tile, index) => ({ ...tile, x: 6, y: index + 1 })),
      searchWidget: { ...profile.searchWidget, enabled: true, x: 0, y: 1, width: 5 },
      notesWidget: { ...profile.notesWidget, enabled: true, x: 3, y: 2, width: 3, height: 2 }
    }));
    renderTiles();
    renderSearchWidget();
    renderNotesWidget();
  });

  for (const showLabels of [true, false]) {
    for (const iconSize of [50, 80, 200]) {
      await liaPage.evaluate(({ showLabels, iconSize }) => {
        document.body.classList.toggle("hide-labels", !showLabels);
        state.settings.iconSize = iconSize;
        handleResize();
      }, { showLabels, iconSize });
      await expect.poll(() => liaPage.evaluate(() => {
        const tile = (y) => document.querySelector(`.tile[data-id="${state.tiles.find(tile => tile.y === y).id}"]`);
        const icon = (y) => tile(y).querySelector(".icon-art").getBoundingClientRect();
        const search = document.querySelector("#searchForm").getBoundingClientRect();
        const notes = document.querySelector("#notesWidget").getBoundingClientRect();
        const center = (box) => (box.top + box.bottom) / 2;
        const deltas = [center(search) - center(tile(1).getBoundingClientRect()), notes.top - icon(2).top, notes.bottom - icon(3).bottom];
        if (document.body.classList.contains("hide-labels")) deltas.push(center(search) - center(icon(1)));
        return deltas.map(delta => Math.round(delta * 2) / 2);
      }), `labels ${showLabels ? "on" : "off"}, icon ${iconSize}`).toEqual(showLabels ? [0, 0, 0] : [0, 0, 0, 0]);
    }
  }
});

async function dropTargetAndLanding(page, handle, element, cells) {
  const { cell, gap } = await page.evaluate(() => gridMetrics());
  const stride = cell + gap;
  // The widget slides to a new layout, so measure the handle once it settles.
  await expect.poll(() => page.locator(element).evaluate(widget => widget.getAnimations().length)).toBe(0);
  const box = await page.locator(handle).boundingBox();
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + cells.x * stride, start.y + cells.y * stride, { steps: 8 });
  await expect(page.locator("#grid")).toHaveClass(/has-drop-target/);
  await expect(page.locator("#grid")).not.toHaveClass(/has-invalid-drop-target/);
  // Wait for the target's fade-in scale to finish before measuring it.
  await expect.poll(() => page.locator("#grid").evaluate(grid => getComputedStyle(grid, "::after").transform)).toMatch(/none|matrix\(1, 0, 0, 1, 0, 0\)/);
  const target = await page.locator("#grid").evaluate((grid) => {
    const style = getComputedStyle(grid, "::after");
    return [style.left, style.top, style.width, style.height].map(Number.parseFloat);
  });
  await page.mouse.up();
  await expect(page.locator(element)).not.toHaveClass(/dragging/);
  const readLanding = () => page.evaluate((selector) => {
    const grid = document.querySelector("#grid");
    const gridBox = grid.getBoundingClientRect();
    const box = document.querySelector(selector).getBoundingClientRect();
    return [box.left - gridBox.left - grid.clientLeft, box.top - gridBox.top - grid.clientTop, box.width, box.height];
  }, element === "#searchWidget" ? "#searchForm" : element);
  await expect.poll(async () => (await readLanding()).every((value, index) => Math.abs(value - target[index]) < 0.5)).toBe(true);
  return { target, landing: await readLanding() };
}

// A widget's drop target is the widget's own shape, at the place it lands:
// the Search bar centered on its row's cells, and the Notes card on the icon
// edges.
test("Search and Notes drop targets sit exactly where the widget lands, with labels on and off", async ({ liaPage }) => {
  await liaPage.setViewportSize({ width: 1440, height: 1000 });
  for (const showLabels of [true, false]) {
    await liaPage.evaluate(async (showLabels) => {
      document.body.classList.toggle("hide-labels", !showLabels);
      await persistWidgetLayout(profile => ({
        tiles: profile.tiles.slice(0, 2).map((tile, index) => ({ ...tile, x: 9 + index, y: 4 })),
        searchWidget: { ...profile.searchWidget, enabled: true, x: 0, y: 0, width: 4 },
        notesWidget: { ...profile.notesWidget, enabled: true, x: 5, y: 0, width: 2, height: 2 }
      }));
      renderTiles();
      renderSearchWidget();
      renderNotesWidget();
    }, showLabels);
    await dropTargetAndLanding(liaPage, "#searchConfigButton", "#searchWidget", { x: 1, y: 2 });
    await expect(liaPage.locator("#grid")).toHaveClass(/has-search-target/);
    await dropTargetAndLanding(liaPage, "#notesConfigButton", "#notesWidget", { x: 1, y: 2 });
    await expect(liaPage.locator("#grid")).toHaveClass(/has-notes-target/);
  }
});
