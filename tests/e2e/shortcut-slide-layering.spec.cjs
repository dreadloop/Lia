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

// Holds the next transform slide of the element at the given share of the
// way. Slides last 140ms, and a loaded machine can finish one before the page
// dispatches its transitionrun event, which leaves nothing to hold. So the
// element's transitions are stretched first; the easing is unchanged, so the
// held position matches the same share of a real slide.
async function holdNextSlide(page, selector, fraction) {
  await page.evaluate(({ selector, fraction }) => {
    const element = document.querySelector(selector);
    element.style.transitionDuration = "60s";
    element.addEventListener("transitionrun", function hold(event) {
      if (event.target !== element || event.propertyName !== "transform") return;
      element.removeEventListener("transitionrun", hold);
      for (const animation of element.getAnimations()) {
        if (animation.transitionProperty !== "transform") continue;
        animation.pause();
        animation.currentTime = animation.effect.getComputedTiming().duration * fraction;
        globalThis.heldSlide = true;
      }
    });
  }, { selector, fraction });
}

// Lets the held slide land and puts the element's own transitions back.
async function finishHeldSlide(page, selector) {
  await page.evaluate((selector) => {
    const element = document.querySelector(selector);
    for (const animation of element.getAnimations()) animation.finish();
    element.style.removeProperty("transition-duration");
  }, selector);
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
    await holdNextSlide(liaPage, `.tile[data-id="${ids.below}"]`, 40 / 140);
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
    await finishHeldSlide(liaPage, `.tile[data-id="${ids.below}"]`);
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
  await holdNextSlide(liaPage, "#searchWidget", 30 / 140);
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
  await finishHeldSlide(liaPage, "#searchWidget");
  await expect(search).not.toHaveClass(/is-sliding/);
});

// Notes 2×2 in the top-left corner with one shortcut beside it, or Search 4
// wide in the top row with one shortcut at its right end. Growing the widget
// one column to the right covers the shortcut, whose nearest free cell is the
// next one along.
async function placeBesideWidget(page, widget) {
  const id = await page.evaluate(async (widget) => {
    const width = widget === "notes" ? 2 : 4;
    const id = crypto.randomUUID();
    await persistWidgetLayout({
      tiles: [{
        id, title: "Beside", url: "https://beside.example/",
        iconMode: "monogram", image: "", x: width, y: 0
      }],
      searchWidget: { ...state.searchWidget, enabled: widget === "search", x: 0, y: 0, width: 4 },
      notesWidget: { ...state.notesWidget, enabled: widget === "notes", x: 0, y: 0, width: 2, height: 2 }
    });
    suppressPositionTransitionsUntilPaint();
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
    return id;
  }, widget);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return id;
}

for (const { widget, selector } of [
  { widget: "Search", selector: "#searchWidget" },
  { widget: "Notes", selector: "#notesWidget" }
]) {
  for (const end of ["release", "Escape"]) {
    test(`a shortcut slips out from under ${widget} while its edge is dragged, through ${end}`, async ({ liaPage }) => {
      const id = await placeBesideWidget(liaPage, widget.toLowerCase());
      const tile = `.tile[data-id="${id}"]`;
      // Whether the widget's layer is over the shortcut's right now.
      const widgetOnTop = () => liaPage.evaluate(({ tile, selector }) => {
        const layer = (element) => Number(getComputedStyle(document.querySelector(element)).zIndex);
        return document.querySelector(tile).classList.contains("is-sliding") && layer(selector) > layer(tile);
      }, { tile, selector });
      const { edge, stride } = await liaPage.evaluate((selector) => {
        const box = document.querySelector(selector === "#searchWidget" ? "#searchForm" : selector).getBoundingClientRect();
        const { cell, gap } = gridMetrics();
        return { edge: { x: box.right - 2, y: box.top + box.height / 2 }, stride: cell + gap };
      }, selector);
      await holdNextSlide(liaPage, tile, 0.2);
      await liaPage.mouse.move(edge.x, edge.y);
      await liaPage.mouse.down();
      await liaPage.mouse.move(edge.x + stride, edge.y, { steps: 8 });
      await expect.poll(() => liaPage.evaluate(() => globalThis.heldSlide === true)).toBe(true);
      await expect(liaPage.locator(selector)).toHaveClass(/is-resizing/);
      expect(await widgetOnTop()).toBe(true);

      if (end === "release") await liaPage.mouse.up();
      else await liaPage.keyboard.press("Escape");
      await expect(liaPage.locator(selector)).not.toHaveClass(/is-resizing/);
      expect(await widgetOnTop()).toBe(true);

      // Once it lands, the widget returns to its resting layer.
      await finishHeldSlide(liaPage, tile);
      await expect(liaPage.locator(selector)).not.toHaveClass(/is-resize-raised/);
      await expect(liaPage.locator(tile)).not.toHaveClass(/is-sliding/);
      if (end === "Escape") await liaPage.mouse.up();
    });
  }
}

const layerOf = (page, selector) => page.evaluate(
  (selector) => Number(getComputedStyle(document.querySelector(selector)).zIndex), selector
);

// Drags the widget's right edge one column to the right and keeps holding it.
async function growRight(page, selector) {
  const { x, y, stride } = await page.evaluate((selector) => {
    const box = document.querySelector(selector === "#searchWidget" ? "#searchForm" : selector).getBoundingClientRect();
    const { cell, gap } = gridMetrics();
    return { x: box.right - 2, y: box.top + box.height / 2, stride: cell + gap };
  }, selector);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + stride, y, { steps: 8 });
  await expect(page.locator(selector)).toHaveClass(/is-resizing/);
}

const waitForHeldSlide = (page) => expect
  .poll(() => page.evaluate(() => globalThis.heldSlide === true)).toBe(true);

// Notes 2×2 in the top-left corner with Search 4 wide right beside it.
async function placeWidgetsSideBySide(page) {
  await page.evaluate(async () => {
    await persistWidgetLayout({
      tiles: [],
      searchWidget: { ...state.searchWidget, enabled: true, x: 2, y: 0, width: 4 },
      notesWidget: { ...state.notesWidget, enabled: true, x: 0, y: 0, width: 2, height: 2 }
    });
    suppressPositionTransitionsUntilPaint();
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
  });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

test("a widget pushed by an edge drag stays under the resized one after release", async ({ liaPage }) => {
  await placeWidgetsSideBySide(liaPage);
  await holdNextSlide(liaPage, "#searchWidget", 0.2);
  await growRight(liaPage, "#notesWidget");
  await waitForHeldSlide(liaPage);
  await liaPage.mouse.up();
  await expect(liaPage.locator("#notesWidget")).not.toHaveClass(/is-resizing/);
  await expect(liaPage.locator("#searchWidget")).toHaveClass(/is-sliding/);
  expect(await layerOf(liaPage, "#notesWidget")).toBeGreaterThan(await layerOf(liaPage, "#searchWidget"));
  await finishHeldSlide(liaPage, "#searchWidget");
  await expect(liaPage.locator("#notesWidget")).not.toHaveClass(/is-resize-raised/);
});

test("a widget pushed by an edge drag slides home under the resized one after Escape", async ({ liaPage }) => {
  await placeWidgetsSideBySide(liaPage);
  await growRight(liaPage, "#notesWidget");
  await expect(liaPage.locator("#searchWidget")).toHaveClass(/is-pushed/);
  await expect(liaPage.locator("#searchWidget")).not.toHaveClass(/is-sliding/);
  await holdNextSlide(liaPage, "#searchWidget", 0.2);
  await liaPage.keyboard.press("Escape");
  await waitForHeldSlide(liaPage);
  expect(await layerOf(liaPage, "#notesWidget")).toBeGreaterThan(await layerOf(liaPage, "#searchWidget"));
  await finishHeldSlide(liaPage, "#searchWidget");
  await expect(liaPage.locator("#notesWidget")).not.toHaveClass(/is-resize-raised/);
  await liaPage.mouse.up();
});

test("a widget moved before its own resize settles stays over the drop target", async ({ liaPage }) => {
  // The shortcut held mid-slide keeps Notes raised after the release.
  const id = await placeBesideWidget(liaPage, "notes");
  const tile = `.tile[data-id="${id}"]`;
  await holdNextSlide(liaPage, tile, 0.2);
  await growRight(liaPage, "#notesWidget");
  await waitForHeldSlide(liaPage);
  await liaPage.mouse.up();
  await expect(liaPage.locator("#notesWidget")).toHaveClass(/is-resize-raised/);

  const handle = await liaPage.locator("#notesConfigButton").boundingBox();
  await liaPage.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await liaPage.mouse.down();
  await liaPage.mouse.move(handle.x + handle.width / 2, handle.y + 120, { steps: 6 });
  await expect(liaPage.locator("#notesWidget")).toHaveClass(/dragging/);
  // Over the drop target, which shares the raised layer.
  expect(await layerOf(liaPage, "#notesWidget")).toBe(6);
  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
});

test("a widget still raised from its own resize goes under the next one resized", async ({ liaPage }) => {
  // Notes covers the first shortcut, which slides below it because the second
  // one fills the next cell. Search then pushes Notes only onto the second, so
  // the first one's held slide goes on and keeps Notes raised.
  const id = await liaPage.evaluate(() => crypto.randomUUID());
  await placeWidgetsSideBySide(liaPage);
  await liaPage.evaluate(async (id) => {
    const shortcut = (id, x) => ({
      id, title: "Beside", url: `https://beside-${x}.example/`,
      iconMode: "monogram", image: "", x, y: 1
    });
    await persistWidgetLayout({
      tiles: [shortcut(id, 6), shortcut(crypto.randomUUID(), 7)],
      searchWidget: { ...state.searchWidget, x: 0 },
      notesWidget: { ...state.notesWidget, x: 4 }
    });
    suppressPositionTransitionsUntilPaint();
    renderSearchWidget();
    renderNotesWidget();
    renderTiles();
  }, id);
  await liaPage.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const tile = `.tile[data-id="${id}"]`;
  await holdNextSlide(liaPage, tile, 0.2);
  await growRight(liaPage, "#notesWidget");
  await waitForHeldSlide(liaPage);
  await liaPage.mouse.up();
  await expect(liaPage.locator("#notesWidget")).toHaveClass(/is-resize-raised/);

  await growRight(liaPage, "#searchWidget");
  await expect(liaPage.locator("#notesWidget")).toHaveClass(/is-pushed/);
  expect(await layerOf(liaPage, "#searchWidget")).toBeGreaterThan(await layerOf(liaPage, "#notesWidget"));
  await liaPage.keyboard.press("Escape");
  await liaPage.mouse.up();
});
