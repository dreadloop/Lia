const { test, expect } = require("./fixtures.cjs");
const { readActiveProfile } = require("./page-helpers.cjs");

// Open in the selection bar opens every selected shortcut in a background
// tab, in reading order, right after Lia's tab.
const PRIMARY = process.platform === "darwin" ? "Meta" : "Control";

// Lays out monogram shortcuts named by ID at [column, row] offsets from the
// row below Search.
async function seedGrid(page, layout) {
  await page.evaluate(async (layout) => {
    const search = defaultSearchPosition(state.settings);
    await saveTiles(layout.map(([id, dx, dy]) => ({
      id, title: id, url: `https://${id}.example/`, iconMode: "monogram",
      x: search.x + dx, y: search.y + 1 + dy
    })));
    renderTiles();
  }, layout);
}

// `count` shortcuts filling rows of five (Search's width) below Search, IDs
// s0, s1, ...
function rowsOf(count) {
  return Array.from({ length: count }, (_, index) => [`s${index}`, index % 5, Math.floor(index / 5)]);
}

async function chordClick(page, ...ids) {
  await page.keyboard.down(PRIMARY);
  await page.keyboard.down("Alt");
  for (const id of ids) {
    const box = await page.locator(`.tile[data-id="${id}"]`).boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
  await page.keyboard.up("Alt");
  await page.keyboard.up(PRIMARY);
}

async function selectIds(page, ids) {
  await page.evaluate((ids) => setSelection(ids), ids);
  await expect(page.locator("#selectionBar")).toBeVisible();
}

// Every tab in Lia's window, in tab-strip order. Lia reads as "lia" and the
// tabs listed in `earlier` (IDs open before the action) as "earlier"; the
// rest give their address and whether Lia's tab opened them.
async function windowTabs(page, earlier = []) {
  return page.evaluate(async (earlier) => {
    const lia = await chrome.tabs.getCurrent();
    const tabs = await chrome.tabs.query({ windowId: lia.windowId });
    return tabs.map((tab) => {
      if (tab.id === lia.id) return { url: "lia", active: tab.active };
      if (earlier.includes(tab.id)) return { url: "earlier", active: tab.active };
      return { url: tab.pendingUrl || tab.url, active: tab.active, opener: tab.openerTabId === lia.id };
    });
  }, earlier);
}

async function tabIds(page) {
  return page.evaluate(async () => (await chrome.tabs.query({})).map((tab) => tab.id));
}

async function viewSnapshot(page) {
  return {
    profile: await readActiveProfile(page),
    selected: await page.evaluate(() => selectedTileIds().sort()),
    scroll: await page.evaluate(() => [boardWrap.scrollLeft, boardWrap.scrollTop]),
    url: page.url()
  };
}

const openButton = (page) => page.locator("#selectionBar").getByRole("button", { name: "Open", exact: true });
const confirmDialog = (page) => page.getByRole("dialog", { name: /^Open \d+ shortcuts in / });

test("Open opens the selection in reading order right after Lia, in the background, and keeps the selection", async ({ liaPage, context }) => {
  await seedGrid(liaPage, [["alpha", 2, 1], ["beta", 0, 0], ["gamma", 1, 2], ["delta", 3, 0], ["other", 1, 0]]);
  // A tab after Lia shows that the new tabs go next to Lia, not at the end.
  const later = await context.newPage();
  await later.goto("about:blank");
  await liaPage.bringToFront();
  await chordClick(liaPage, "alpha", "beta", "gamma", "delta");
  await expect(liaPage.locator("#selectionCount")).toHaveText("4 selected");
  await expect(liaPage.locator("#selectionBar button:visible")).toHaveText(["Open", "Delete"]);
  const before = await viewSnapshot(liaPage);
  const earlier = await tabIds(liaPage);

  await openButton(liaPage).click();

  await expect.poll(() => windowTabs(liaPage, earlier)).toEqual([
    { url: "lia", active: true },
    { url: "https://beta.example/", active: false, opener: true },
    { url: "https://delta.example/", active: false, opener: true },
    { url: "https://alpha.example/", active: false, opener: true },
    { url: "https://gamma.example/", active: false, opener: true },
    { url: "earlier", active: false }
  ]);
  await expect(liaPage.locator("#selectionStatus")).toHaveText("Opened 4 shortcuts.");
  await expect(liaPage.locator("#profileCopyNotification")).toBeHidden();
  await expect(openButton(liaPage)).toBeFocused();
  expect(await viewSnapshot(liaPage)).toEqual(before);
});

test("Open works for a single shortcut, from the keyboard, without profiles", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
  expect(await liaPage.evaluate(() => state.profilesEnabled)).toBe(false);
  await chordClick(liaPage, "beta");
  await expect(liaPage.locator("#selectionCount")).toHaveText("1 selected");
  await expect(liaPage.locator("#selectionBar button:visible")).toHaveText(["Open", "Delete"]);

  // Tab moves between Open and its neighbor like the bar's other buttons.
  await liaPage.locator("#deleteSelectionButton").focus();
  await liaPage.keyboard.press("Shift+Tab");
  await expect(openButton(liaPage)).toBeFocused();
  await liaPage.keyboard.press("Tab");
  await expect(liaPage.locator("#deleteSelectionButton")).toBeFocused();
  await liaPage.keyboard.press("Shift+Tab");
  await liaPage.keyboard.press("Enter");

  await expect.poll(async () => (await windowTabs(liaPage)).map(({ url }) => url))
    .toEqual(["lia", "https://beta.example/"]);
  await expect(liaPage.locator("#selectionStatus")).toHaveText("Opened 1 shortcut.");
  await expect(openButton(liaPage)).toBeFocused();
  expect(await liaPage.evaluate(() => selectedTileIds())).toEqual(["beta"]);
});

test("Open asks first above 10 shortcuts, and Cancel opens nothing", async ({ liaPage }) => {
  await seedGrid(liaPage, rowsOf(11));
  await selectIds(liaPage, rowsOf(11).map(([id]) => id));

  await openButton(liaPage).focus();
  await liaPage.keyboard.press("Enter");
  await expect(confirmDialog(liaPage)).toBeVisible();
  await expect(confirmDialog(liaPage).getByRole("heading")).toHaveText("Open 11 shortcuts in new tabs?");
  await confirmDialog(liaPage).getByRole("button", { name: "Cancel" }).click();
  await expect(confirmDialog(liaPage)).toBeHidden();
  await expect(openButton(liaPage)).toBeFocused();
  // The dialog returns focus before its close event ends the first Open, and
  // Open ignores a second press until then.
  await expect.poll(() => liaPage.evaluate(() => state.selectionOpening)).toBe(false);

  // Escape cancels too, and leaves the selection alone.
  await liaPage.keyboard.press("Enter");
  await expect(confirmDialog(liaPage)).toBeVisible();
  await liaPage.keyboard.press("Escape");
  await expect(confirmDialog(liaPage)).toBeHidden();
  await expect(openButton(liaPage)).toBeFocused();
  expect(await liaPage.evaluate(() => state.selection.size)).toBe(11);
  expect(await windowTabs(liaPage)).toHaveLength(1);
  await expect.poll(() => liaPage.evaluate(() => state.selectionOpening)).toBe(false);

  await liaPage.keyboard.press("Enter");
  await confirmDialog(liaPage).getByRole("button", { name: "Open", exact: true }).click();
  await expect.poll(async () => (await windowTabs(liaPage)).map(({ url }) => url))
    .toEqual(["lia", ...rowsOf(11).map(([id]) => `https://${id}.example/`)]);
  await expect(liaPage.locator("#selectionStatus")).toHaveText("Opened 11 shortcuts.");
  await expect(openButton(liaPage)).toBeFocused();
});

test("Open does not ask for exactly 10 shortcuts", async ({ liaPage }) => {
  await seedGrid(liaPage, rowsOf(10));
  await selectIds(liaPage, rowsOf(10).map(([id]) => id));
  await openButton(liaPage).click();
  await expect.poll(async () => (await windowTabs(liaPage)).length).toBe(11);
  await expect(liaPage.locator("#openSelectionDialog")).not.toHaveAttribute("open", "");
  await expect(liaPage.locator("#selectionStatus")).toHaveText("Opened 10 shortcuts.");
});

test("Open stops at the first tab that fails and reports how many opened", async ({ liaPage }) => {
  await seedGrid(liaPage, rowsOf(5));
  await selectIds(liaPage, rowsOf(5).map(([id]) => id));
  await liaPage.evaluate(() => {
    const create = chrome.tabs.create.bind(chrome.tabs);
    let calls = 0;
    window.tabCreateCalls = () => calls;
    chrome.tabs.create = (options) => {
      calls += 1;
      return calls === 4 ? Promise.reject(new Error("Tab limit")) : create(options);
    };
  });

  await openButton(liaPage).click();

  await expect(liaPage.locator("#profileCopyMessage"))
    .toHaveText("Opened 3 of 5 shortcuts. Lia could not open the rest.");
  await expect(liaPage.locator("#profileCopyNotification")).toBeVisible();
  // No retry, and nothing after the failure.
  expect(await liaPage.evaluate(() => window.tabCreateCalls())).toBe(4);
  // A tab whose load the test aborted reports no address until its error page
  // commits, so wait for the addresses as the tests above do.
  await expect.poll(async () => (await windowTabs(liaPage)).map(({ url }) => url))
    .toEqual(["lia", "https://s0.example/", "https://s1.example/", "https://s2.example/"]);
  await expect(openButton(liaPage)).toBeFocused();
  expect(await liaPage.evaluate(() => state.selection.size)).toBe(5);
});

// Every window other than Lia's, with its tabs' addresses in order.
async function otherWindows(page) {
  return page.evaluate(async () => {
    const lia = await chrome.tabs.getCurrent();
    const windows = await chrome.windows.getAll({ populate: true });
    return windows
      .filter((window) => window.id !== lia.windowId)
      .map((window) => window.tabs.map((tab) => tab.pendingUrl || tab.url));
  });
}

test("Shift-clicking Open opens the selection in reading order in one new window", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 2, 1], ["beta", 0, 0], ["gamma", 1, 2], ["other", 1, 0]]);
  await chordClick(liaPage, "alpha", "beta", "gamma");
  const before = await viewSnapshot(liaPage);

  await openButton(liaPage).click({ modifiers: ["Shift"] });

  await expect.poll(() => otherWindows(liaPage)).toEqual([
    ["https://beta.example/", "https://alpha.example/", "https://gamma.example/"]
  ]);
  // Lia's window gains no tabs.
  expect(await windowTabs(liaPage)).toEqual([{ url: "lia", active: true }]);
  await expect(liaPage.locator("#selectionStatus")).toHaveText("Opened 3 shortcuts in a new window.");
  await expect(openButton(liaPage)).toBeFocused();
  expect(await viewSnapshot(liaPage)).toEqual(before);
});

test("Shift+Enter on Open uses a new window, and its confirmation says so", async ({ liaPage }) => {
  await seedGrid(liaPage, rowsOf(11));
  await selectIds(liaPage, rowsOf(11).map(([id]) => id));
  await openButton(liaPage).focus();
  await liaPage.keyboard.press("Shift+Enter");
  await expect(confirmDialog(liaPage).getByRole("heading")).toHaveText("Open 11 shortcuts in a new window?");
  // A plain click on the dialog's Open keeps the window choice.
  await confirmDialog(liaPage).getByRole("button", { name: "Open", exact: true }).click();
  await expect.poll(() => otherWindows(liaPage)).toEqual([rowsOf(11).map(([id]) => `https://${id}.example/`)]);
  expect(await windowTabs(liaPage)).toHaveLength(1);
  await expect(openButton(liaPage)).toBeFocused();
});

test("a new window that fails to open opens nothing and says so", async ({ liaPage }) => {
  await seedGrid(liaPage, rowsOf(3));
  await selectIds(liaPage, rowsOf(3).map(([id]) => id));
  await liaPage.evaluate(() => {
    chrome.windows.create = () => Promise.reject(new Error("No window"));
    chrome.tabs.create = () => Promise.reject(new Error("Tabs must not be used"));
  });
  await openButton(liaPage).click({ modifiers: ["Shift"] });
  await expect(liaPage.locator("#profileCopyMessage")).toHaveText("Lia could not open your shortcuts.");
  expect(await otherWindows(liaPage)).toEqual([]);
  expect(await liaPage.evaluate(() => state.selection.size)).toBe(3);
});

// Which glyph Open shows: "tabs" (up-right arrow) or "window" (arrow leaving
// a box).
async function openGlyph(page) {
  return openButton(page).evaluate((button) => {
    const mask = getComputedStyle(button, "::after").maskImage || getComputedStyle(button, "::after").webkitMaskImage;
    if (mask.includes("M20 13")) return "window";
    return mask.includes("M7 17") ? "tabs" : mask;
  });
}

test("holding Shift over or on Open swaps its glyph to a new window without changing its size", async ({ liaPage }) => {
  await seedGrid(liaPage, [["alpha", 0, 0], ["beta", 1, 0]]);
  await chordClick(liaPage, "alpha", "beta");
  const width = async () => (await openButton(liaPage).boundingBox()).width;
  const before = await width();

  // Shift away from Open changes nothing visible.
  await liaPage.keyboard.down("Shift");
  expect(await openGlyph(liaPage)).toBe("tabs");
  await openButton(liaPage).hover();
  await expect.poll(() => openGlyph(liaPage)).toBe("window");
  expect(await width()).toBe(before);
  await liaPage.keyboard.up("Shift");
  await expect.poll(() => openGlyph(liaPage)).toBe("tabs");

  // Keyboard focus shows it too, and losing the window clears it.
  await liaPage.mouse.move(5, 5);
  await liaPage.locator("#deleteSelectionButton").focus();
  await liaPage.keyboard.press("Shift+Tab");
  await expect(openButton(liaPage)).toBeFocused();
  await liaPage.keyboard.down("Shift");
  await expect.poll(() => openGlyph(liaPage)).toBe("window");
  await liaPage.evaluate(() => dispatchEvent(new Event("blur")));
  await expect.poll(() => openGlyph(liaPage)).toBe("tabs");
  await liaPage.keyboard.up("Shift");
  await expect(openButton(liaPage)).toHaveAccessibleName("Open");
});
