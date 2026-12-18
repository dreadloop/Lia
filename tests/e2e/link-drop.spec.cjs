const { test, expect } = require("./fixtures.cjs");

async function pointFor(page, x = null, y = null) {
  return page.evaluate(({ x, y }) => {
    const rect = grid.getBoundingClientRect();
    const { cell, gap } = gridMetrics();
    const stride = cell + gap;
    if (!Number.isInteger(x) || !Number.isInteger(y)) {
      const occupied = occupiedGridPositions();
      let found = null;
      for (let row = 0; row < state.settings.rows && !found; row += 1) {
        for (let column = 0; column < state.settings.columns; column += 1) {
          if (!occupied.has(positionKey(column, row))) { found = { x: column, y: row }; break; }
        }
      }
      ({ x, y } = found || { x: 0, y: 0 });
    }
    return { x: rect.left + x * stride + cell / 2, y: rect.top + y * stride + cell / 2 };
  }, { x, y });
}

async function dispatchDrop(page, values, point, targetSelector = "#grid") {
  await page.evaluate(({ values, point, targetSelector }) => {
    const target = document.querySelector(targetSelector);
    const dataTransfer = new DataTransfer();
    for (const [type, value] of Object.entries(values)) dataTransfer.setData(type, value);
    for (const type of ["dragenter", "dragover", "drop"]) {
      target.dispatchEvent(new DragEvent(type, { dataTransfer, clientX: point.x, clientY: point.y, bubbles: true, cancelable: true }));
    }
  }, { values, point, targetSelector });
}

test("dropping a page link adds its title and URL, persists, and clears the preview", async ({ liaPage }) => {
  const point = await pointFor(liaPage);
  await liaPage.evaluate(({ point }) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData("text/uri-list", "https://drop.example/path");
    dataTransfer.setData("text/html", '<a href="https://drop.example/path">  Dropped title  </a>');
    for (const type of ["dragenter", "dragover"]) grid.dispatchEvent(new DragEvent(type, { dataTransfer, clientX: point.x, clientY: point.y, bubbles: true, cancelable: true }));
  }, { point });
  await expect(liaPage.locator("#grid")).toHaveClass(/is-drop-previewing/);
  await expect(liaPage.locator("#grid")).toHaveClass(/has-drop-target/);
  await liaPage.evaluate(({ point }) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData("text/uri-list", "https://drop.example/path");
    dataTransfer.setData("text/html", '<a href="https://drop.example/path">Dropped title</a>');
    grid.dispatchEvent(new DragEvent("drop", { dataTransfer, clientX: point.x, clientY: point.y, bubbles: true, cancelable: true }));
  }, { point });
  const tile = liaPage.locator(".tile");
  await expect(tile).toHaveCount(1);
  await expect(tile.locator(".tile-link")).toHaveAttribute("href", "https://drop.example/path");
  await expect(tile.locator(".tile-title")).toHaveText("Dropped title");
  await expect(liaPage.locator("#emptyProfileHint")).toBeHidden();
  await expect(liaPage.locator("#grid")).not.toHaveClass(/is-drop-previewing/);
  await liaPage.reload();
  await expect(liaPage.locator(".tile-title")).toHaveText("Dropped title");
});

test("plain host fallback title and multiple URI entries use the first link", async ({ liaPage }) => {
  await dispatchDrop(liaPage, { "text/uri-list": "# first\nhttps://first.example/a\nhttps://second.example/" }, await pointFor(liaPage));
  await expect(liaPage.locator(".tile-title")).toHaveText("first.example");
  await expect(liaPage.locator(".tile-link")).toHaveAttribute("href", "https://first.example/a");
});

test("unsupported and non-URL drags do not add shortcuts", async ({ liaPage }) => {
  for (const value of ["javascript:alert(1)", "file:///etc/passwd", "chrome://settings", "just words"]) {
    await dispatchDrop(liaPage, { "text/plain": value }, await pointFor(liaPage));
  }
  await expect(liaPage.locator(".tile")).toHaveCount(0);
});

test("the drop preview slot sits where the new icon will and follows the pointer", async ({ liaPage }) => {
  const readPreview = () => liaPage.evaluate(() => {
    const style = getComputedStyle(grid, "::after");
    return {
      left: Number.parseFloat(style.left),
      top: Number.parseFloat(style.top),
      width: Number.parseFloat(style.width),
      height: Number.parseFloat(style.height)
    };
  });
  const metrics = await liaPage.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    return {
      ...gridMetrics(),
      icon: Number.parseFloat(root.getPropertyValue("--icon")),
      paddingTop: Number.parseFloat(root.getPropertyValue("--tile-padding-top"))
    };
  });
  const stride = metrics.cell + metrics.gap;
  for (const [x, y] of [[3, 2], [5, 4]]) {
    const point = await pointFor(liaPage, x, y);
    await liaPage.evaluate(({ point }) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.setData("text/uri-list", "https://geometry.example/");
      for (const type of ["dragenter", "dragover"]) grid.dispatchEvent(new DragEvent(type, { dataTransfer, clientX: point.x, clientY: point.y, bubbles: true, cancelable: true }));
    }, { point });
    await expect(liaPage.locator("#grid")).toHaveClass(/has-drop-target/);
    expect(await readPreview()).toEqual({
      left: x * stride + (metrics.cell - metrics.icon) / 2,
      top: y * stride + metrics.paddingTop,
      width: metrics.icon,
      height: metrics.icon
    });
  }
});

test("the preview marks outside targets invalid and clears when the drag leaves", async ({ liaPage }) => {
  const point = await pointFor(liaPage, -1, 0);
  await liaPage.evaluate(({ point }) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData("text/uri-list", "https://outside.example/");
    grid.dispatchEvent(new DragEvent("dragenter", { dataTransfer, clientX: point.x, clientY: point.y, bubbles: true }));
    grid.dispatchEvent(new DragEvent("dragover", { dataTransfer, clientX: point.x, clientY: point.y, bubbles: true, cancelable: true }));
  }, { point });
  await expect(liaPage.locator("#gridPreview")).toHaveClass(/is-visible/);
  await expect(liaPage.locator("#gridPreview")).toHaveClass(/is-invalid/);
  await liaPage.evaluate(() => document.dispatchEvent(new DragEvent("dragleave", { clientX: -1, clientY: 100, bubbles: true, relatedTarget: null })));
  await expect(liaPage.locator("#grid")).not.toHaveClass(/is-drop-previewing/);
  await expect(liaPage.locator("#gridPreview")).not.toHaveClass(/is-visible/);
  await expect(liaPage.locator(".tile")).toHaveCount(0);
});

test("occupied and widget cells reject link drops and text fields keep native drops", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    await persistWidgetLayout({ searchWidget: { enabled: true, x: 0, y: 0 }, notesWidget: { enabled: true, x: 0, y: 3 } });
    const position = findOpenPosition();
    window.linkDropOccupiedCell = position;
    const tiles = [{ id: "occupied", title: "Occupied", url: "https://occupied.example/", image: "", ...position }];
    const next = sanitizeProfileRecord({ ...state.activeProfile, tiles }, state.activeProfileId);
    await saveTiles(next.tiles);
    renderTiles(); renderSearchWidget(); renderNotesWidget();
  });
  const occupied = await liaPage.evaluate(() => window.linkDropOccupiedCell);
  for (const [x, y] of [[occupied.x, occupied.y], [0, 0], [0, 3]]) {
    await dispatchDrop(liaPage, { "text/plain": "https://new.example/" }, await pointFor(liaPage, x, y));
  }
  await dispatchDrop(liaPage, { "text/plain": "https://input.example/" }, await pointFor(liaPage), "#searchInput");
  await dispatchDrop(liaPage, { "text/plain": "notes text" }, await pointFor(liaPage), "#notesInput");
  await expect(liaPage.locator(".tile")).toHaveCount(1);
});

test("text dragged from a settings field keeps its flyout open and adds nothing", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.locator("#settingsMenu")).toBeVisible();
  const point = await pointFor(liaPage);
  await liaPage.evaluate(({ point }) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData("text/plain", "https://dragged-from-field.example/");
    bgUrlInput.dispatchEvent(new DragEvent("dragstart", { dataTransfer, bubbles: true, cancelable: true }));
    for (const type of ["dragenter", "dragover", "drop"]) {
      grid.dispatchEvent(new DragEvent(type, { dataTransfer, clientX: point.x, clientY: point.y, bubbles: true, cancelable: true }));
    }
    bgUrlInput.dispatchEvent(new DragEvent("dragend", { dataTransfer, bubbles: true }));
  }, { point });
  await expect(liaPage.locator("#settingsMenu")).toBeVisible();
  await expect(liaPage.locator("#grid")).not.toHaveClass(/is-drop-previewing/);
  await expect(liaPage.locator(".tile")).toHaveCount(0);

  // Once that drag ends, a link dragged in from elsewhere behaves as before.
  await dispatchDrop(liaPage, { "text/uri-list": "https://after-field-drag.example/" }, point);
  await expect(liaPage.locator("#settingsMenu")).toBeHidden();
  await expect(liaPage.locator(".tile")).toHaveCount(1);
});

test("a failed profile write does not add the dropped shortcut", async ({ liaPage }) => {
  const point = await pointFor(liaPage);
  await liaPage.evaluate(() => { window.originalSaveProfileRecord = saveProfileRecord; saveProfileRecord = async () => { throw namedError("StorageError", "Synthetic storage failure"); }; });
  await dispatchDrop(liaPage, { "text/plain": "https://failure.example/" }, point);
  await expect(liaPage.locator(".tile")).toHaveCount(0);
  await expect(liaPage.locator("#grid")).not.toHaveClass(/is-drop-previewing/);
});

test("Chromium supplies URI and anchor data for a native link drag", async ({ liaPage }) => {
  await liaPage.evaluate(() => {
    const link = document.createElement("a");
    link.id = "nativeDragSource";
    link.href = "https://native-drag.example/path";
    link.textContent = "Native drag title";
    Object.assign(link.style, { position: "fixed", left: "12px", top: "12px", zIndex: "99999", background: "white" });
    document.body.append(link);
    document.addEventListener("dragstart", event => {
      window.nativeDragData = {
        types: Array.from(event.dataTransfer.types),
        uri: event.dataTransfer.getData("text/uri-list"),
        html: event.dataTransfer.getData("text/html")
      };
    }, { once: true });
  });
  const source = await liaPage.locator("#nativeDragSource").boundingBox();
  const point = await pointFor(liaPage);
  await liaPage.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await liaPage.mouse.down();
  await liaPage.mouse.move(source.x + source.width / 2 + 12, source.y + source.height / 2 + 2, { steps: 2 });
  await liaPage.mouse.move(point.x, point.y, { steps: 12 });
  await liaPage.mouse.up();
  await expect(liaPage.locator(".tile")).toHaveCount(1);
  const observed = await liaPage.evaluate(() => window.nativeDragData);
  expect(observed.types).toContain("text/uri-list");
  expect(observed.uri).toContain("https://native-drag.example/path");
  expect(observed.html).toContain("Native drag title");
});

test("moving between elements keeps the preview, and native text fields clear it", async ({ liaPage }) => {
  const point = await pointFor(liaPage);
  await liaPage.evaluate(({ point }) => {
    window.linkDropTransfer = new DataTransfer();
    linkDropTransfer.setData("text/uri-list", "https://steady.example/");
    grid.dispatchEvent(new DragEvent("dragover", { dataTransfer: linkDropTransfer, clientX: point.x, clientY: point.y, bubbles: true, cancelable: true }));
    // Crossing into a child element reports that element, not null.
    document.body.dispatchEvent(new DragEvent("dragleave", { dataTransfer: linkDropTransfer, relatedTarget: grid, bubbles: true }));
  }, { point });
  await expect(liaPage.locator("#grid")).toHaveClass(/is-drop-previewing/);
  await expect(liaPage.locator("#grid")).toHaveClass(/has-drop-target/);

  const dragOverSearch = await liaPage.evaluate(() => {
    const input = document.querySelector("#searchInput");
    const box = input.getBoundingClientRect();
    const event = new DragEvent("dragover", { dataTransfer: linkDropTransfer, clientX: box.left + 4, clientY: box.top + 4, bubbles: true, cancelable: true });
    input.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(dragOverSearch).toBe(false);
  await expect(liaPage.locator("#grid")).not.toHaveClass(/is-drop-previewing/);
});

test("a dragged bare word is not treated as a link", async ({ liaPage }) => {
  await dispatchDrop(liaPage, { "text/plain": "hello" }, await pointFor(liaPage));
  await expect(liaPage.locator(".tile")).toHaveCount(0);
  await expect(liaPage.locator("#grid")).not.toHaveClass(/is-drop-previewing/);
});

test("a dropped link takes the page title, like adding with +", async ({ liaPage }) => {
  await liaPage.route("https://titled.example/**", (route) => route.fulfill({
    status: 200,
    contentType: "text/html; charset=utf-8",
    body: "<!doctype html><html><head><title>Titled Example Home</title></head><body></body></html>"
  }));
  await dispatchDrop(liaPage, { "text/uri-list": "https://titled.example/" }, await pointFor(liaPage));
  const title = liaPage.locator(".tile-title");
  await expect(title).toHaveText("Titled Example Home");
  await liaPage.reload();
  await expect(title).toHaveText("Titled Example Home");
});

test("renaming a dropped shortcut before its page title arrives keeps the rename", async ({ liaPage }) => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await liaPage.route("https://slow.example/**", async (route) => {
    await gate;
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<html><head><title>Slow Page Title</title></head></html>"
    });
  });
  await dispatchDrop(liaPage, { "text/uri-list": "https://slow.example/" }, await pointFor(liaPage));
  await expect(liaPage.locator(".tile-title")).toHaveText("slow.example");
  await liaPage.evaluate(async () => {
    const [tile] = state.tiles;
    await saveTiles([{ ...tile, title: "My name" }]);
    renderTiles();
  });
  release();
  await liaPage.waitForTimeout(500);
  await expect(liaPage.locator(".tile-title")).toHaveText("My name");
  expect(await liaPage.evaluate(() => state.tiles[0].title)).toBe("My name");
});

test("with Online features off a dropped link keeps its provisional title and fetches nothing", async ({ liaPage }) => {
  let requested = false;
  await liaPage.route("https://offline.example/**", (route) => {
    requested = true;
    return route.fulfill({ status: 200, contentType: "text/html", body: "<title>Should not load</title>" });
  });
  await liaPage.evaluate(async () => {
    await chrome.storage.local.set({ "liaConnectedFeaturesConsent:v1": "declined" });
  });
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await dispatchDrop(liaPage, { "text/uri-list": "https://offline.example/" }, await pointFor(liaPage));
  await expect(liaPage.locator(".tile-title")).toHaveText("offline.example");
  await liaPage.waitForTimeout(300);
  expect(requested).toBe(false);
});

test("turning Online features off aborts an in-flight dropped link title lookup", async ({ liaPage }) => {
  let requestStarted;
  const started = new Promise((resolve) => { requestStarted = resolve; });
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await liaPage.route("https://abort-title.example/**", async (route) => {
    requestStarted();
    await gate;
    await route.fulfill({
      status: 200, contentType: "text/html", body: "<title>Too late</title>"
    }).catch(() => {});
  });
  const warnings = [];
  liaPage.on("console", (message) => {
    if (["warning", "error"].includes(message.type())) warnings.push(message.text());
  });
  await dispatchDrop(liaPage, { "text/uri-list": "https://abort-title.example/" }, await pointFor(liaPage));
  await expect(liaPage.locator(".tile-title")).toHaveText("abort-title.example");
  await started;
  expect(await liaPage.evaluate(() => {
    const [controller] = state.shortcutTitleControllers;
    window.droppedTitleSignal = controller.signal;
    return { tracked: state.shortcutTitleControllers.size, aborted: controller.signal.aborted };
  })).toEqual({ tracked: 1, aborted: false });

  // The Settings switch calls this with the declined choice. The poll window
  // is shorter than the lookup's own timeout, so only the abort can satisfy it.
  await liaPage.evaluate(() => setConnectedFeaturesConsent(CONNECTED_FEATURES_DECLINED));
  await expect.poll(() => liaPage.evaluate(() => ({
    aborted: window.droppedTitleSignal.aborted,
    tracked: state.shortcutTitleControllers.size
  })), { timeout: 1500 }).toEqual({ aborted: true, tracked: 0 });
  release();
  await liaPage.waitForTimeout(300);
  await expect(liaPage.locator(".tile-title")).toHaveText("abort-title.example");
  expect(warnings.filter((text) => /title lookup/i.test(text))).toEqual([]);
});
