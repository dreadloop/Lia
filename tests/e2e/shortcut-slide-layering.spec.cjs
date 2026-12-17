const { test, expect } = require("./fixtures.cjs");

// Puts one shortcut in the row above a widget and one in the row below it, in
// the widget's first column, so swapping them slides the lower one across the
// widget.
async function placeAcrossWidget(page, widget) {
  return page.evaluate(async (widget) => {
    if (widget === "notes") {
      showNotesWidgetToggle.checked = true;
      await handleNotesVisibilityChange();
    }
    const box = widget === "notes"
      ? { x: state.notesWidget.x, y: state.notesWidget.y, height: state.notesWidget.height }
      : { x: state.searchWidget.x, y: state.searchWidget.y, height: 1 };
    if (box.y < 1) throw new Error("The widget needs a free row above it.");
    const shortcut = (title, y) => ({
      id: crypto.randomUUID(), title, url: `https://${title.toLowerCase()}.example/`,
      monogramColor: "#2f6fed", image: "", x: box.x, y
    });
    const above = shortcut("Above", box.y - 1);
    const below = shortcut("Below", box.y + box.height);
    const profile = sanitizeProfileRecord({ ...state.activeProfile, tiles: [above, below] }, state.activeProfileId);
    await saveTiles(profile.tiles);
    renderTiles();
    return { above: above.id, below: below.id };
  }, widget);
}

async function centerOf(page, id) {
  const box = await page.locator(`.tile[data-id="${id}"] .icon-art`).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

for (const { widget, selector } of [
  { widget: "Search", selector: "#searchWidget" },
  { widget: "Notes", selector: "#notesWidget" }
]) {
  test(`a shortcut sliding across ${widget} passes above it and settles back under it`, async ({ liaPage }) => {
    const ids = await placeAcrossWidget(liaPage, widget.toLowerCase());
    await expect(liaPage.locator(selector)).toBeVisible();
    const start = await centerOf(liaPage, ids.above);
    const target = await centerOf(liaPage, ids.below);
    await liaPage.mouse.move(start.x, start.y);
    await liaPage.mouse.down();
    await liaPage.mouse.move(target.x, target.y, { steps: 8 });
    await expect(liaPage.locator(`.tile[data-id="${ids.above}"]`)).toHaveClass(/dragging/);
    // The swap slides the lower shortcut up through the widget. Hold its
    // transition where the icon overlaps the widget, then ask the page what
    // is painted on top there.
    await liaPage.evaluate((id) => {
      shortcutList.addEventListener("transitionrun", function hold(event) {
        if (event.target.dataset.id !== id || event.propertyName !== "transform") return;
        shortcutList.removeEventListener("transitionrun", hold);
        for (const animation of event.target.getAnimations()) {
          if (animation.transitionProperty !== "transform") continue;
          animation.pause();
          animation.currentTime = 40;
        }
        globalThis.heldSlide = true;
      });
    }, ids.below);
    await liaPage.mouse.up();
    await expect.poll(() => liaPage.evaluate(() => globalThis.heldSlide === true)).toBe(true);
    const midway = await liaPage.evaluate(({ id, selector }) => {
      const icon = document.querySelector(`.tile[data-id="${id}"] .icon-art`).getBoundingClientRect();
      const widget = document.querySelector(selector).getBoundingClientRect();
      const top = Math.max(icon.top, widget.top);
      const bottom = Math.min(icon.bottom, widget.bottom);
      const left = Math.max(icon.left, widget.left);
      const right = Math.min(icon.right, widget.right);
      const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
      return {
        overlap: bottom - top > 4 && right - left > 4,
        onTop: hit?.closest(".tile")?.dataset.id === id
      };
    }, { id: ids.below, selector });
    expect(midway).toEqual({ overlap: true, onTop: true });

    // Once it lands, the shortcut returns to the resting layer under widgets.
    await liaPage.evaluate((id) => {
      for (const animation of document.querySelector(`.tile[data-id="${id}"]`).getAnimations()) animation.finish();
    }, ids.below);
    await expect(liaPage.locator(`.tile[data-id="${ids.below}"]`)).not.toHaveClass(/is-sliding/);
    const layers = await liaPage.evaluate(({ id, selector }) => ({
      tile: Number(getComputedStyle(document.querySelector(`.tile[data-id="${id}"]`)).zIndex),
      widget: Number(getComputedStyle(document.querySelector(selector)).zIndex)
    }), { id: ids.below, selector });
    expect(layers.tile).toBeLessThan(layers.widget);
  });
}

test("Search sliding home across Notes after a blocked drop passes above Notes", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    showNotesWidgetToggle.checked = true;
    await handleNotesVisibilityChange();
  });
  const search = liaPage.locator("#searchWidget");
  const notes = liaPage.locator("#notesWidget");
  await expect(notes).toBeVisible();
  const handle = await liaPage.locator("#searchConfigButton").boundingBox();
  const notesBox = await notes.boundingBox();
  const searchBox = await search.boundingBox();
  // Move Search so its handle lands over the middle of Notes, a blocked drop.
  const start = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
  const dx = notesBox.x + notesBox.width / 2 - (searchBox.x + searchBox.width);
  await liaPage.mouse.move(start.x, start.y);
  await liaPage.mouse.down();
  await liaPage.mouse.move(start.x + dx, start.y + notesBox.height / 3, { steps: 10 });
  await expect(search).toHaveClass(/dragging/);
  await liaPage.evaluate(() => {
    searchWidget.addEventListener("transitionrun", function hold(event) {
      if (event.target !== searchWidget || event.propertyName !== "transform") return;
      searchWidget.removeEventListener("transitionrun", hold);
      for (const animation of searchWidget.getAnimations()) {
        if (animation.transitionProperty !== "transform") continue;
        animation.pause();
        animation.currentTime = 30;
      }
      globalThis.heldSlide = true;
    });
  });
  await liaPage.mouse.up();
  await expect.poll(() => liaPage.evaluate(() => globalThis.heldSlide === true)).toBe(true);
  const midway = await liaPage.evaluate(() => {
    const moving = searchWidget.getBoundingClientRect();
    const still = notesWidget.getBoundingClientRect();
    const top = Math.max(moving.top, still.top);
    const bottom = Math.min(moving.bottom, still.bottom);
    const left = Math.max(moving.left, still.left);
    const right = Math.min(moving.right, still.right);
    const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    return { overlap: bottom - top > 4 && right - left > 4, onTop: Boolean(hit?.closest("#searchWidget")) };
  });
  expect(midway).toEqual({ overlap: true, onTop: true });
  await liaPage.evaluate(() => searchWidget.getAnimations().forEach((animation) => animation.finish()));
  await expect(search).not.toHaveClass(/is-sliding/);
});
