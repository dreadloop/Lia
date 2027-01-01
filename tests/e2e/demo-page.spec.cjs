const { expect, test } = require("./demo-fixtures.cjs");
const { MOD, center, drag, lia, openTask, readState, tile } = require("./demo-helpers.cjs");

const position = (page, id) => readState(page, (tileId) => {
  const { x, y } = state.tiles.find((candidate) => candidate.id === tileId);
  return [x, y];
}, id);

test("Lia loads the sample setup as stored, without repairing it", async ({ demo, outside }) => {
  const profiles = await readState(demo, () => state.profiles.map(({ name }) => name));
  expect(profiles).toEqual(["Home", "Evening", "Work", "Focus"]);
  for (const number of [2, 3, 4, 1]) {
    await demo.keyboard.press(`Alt+Digit${number}`);
    await expect.poll(() => readState(demo, () => state.profiles.findIndex(({ id }) => id === state.activeProfileId) + 1)).toBe(number);
    expect(await readState(demo, () => {
      const summary = state.profiles.find(({ id }) => id === state.activeProfileId);
      return summary.metadataBytes === profileSummaryFromRecord(state.activeProfile).metadataBytes;
    })).toBe(true);
  }
  await expect(lia(demo).locator("#noticeDialog")).toBeHidden();
  expect(outside).toEqual([]);
});

test("changes survive a reload, and Reset removes them", async ({ demo }) => {
  await drag(demo, await center(tile(demo, "Maps")), await center(tile(demo, "Rides")));
  await expect.poll(() => position(demo, "home-maps")).toEqual([8, 2]);
  await demo.reload();
  await expect(demo.locator("#demoWindow")).toHaveClass(/is-ready/);
  expect(await position(demo, "home-maps")).toEqual([8, 2]);
  await demo.locator("#openReset").click();
  await demo.locator("#resetSample").click();
  await expect(demo.locator("#resetDialog")).toBeHidden();
  await expect(demo.locator("#demoWindow")).toHaveClass(/is-ready/);
  expect(await position(demo, "home-maps")).toEqual([4, 1]);
});

test("Start empty shows the first-time setup and marks its task", async ({ demo }) => {
  await openTask(demo, "first-run");
  await demo.locator("#resetEmpty").click();
  await expect(lia(demo).locator("#onboardingTitle")).toBeVisible();
  await expect(demo.locator('#tryDialog [data-task="first-run"]')).toHaveClass(/is-done/);
});

test("another open demo tab sees changes and resets", async ({ demo, context, demoUrl }) => {
  const other = await context.newPage();
  await other.goto(demoUrl);
  await expect(other.locator("#demoWindow")).toHaveClass(/is-ready/);
  await drag(demo, await center(tile(demo, "Maps")), await center(tile(demo, "Rides")));
  await expect.poll(() => position(other, "home-maps")).toEqual([8, 2]);
  await demo.locator("#openReset").click();
  await demo.locator("#resetSample").click();
  await expect.poll(() => position(other, "home-maps").catch(() => null)).toEqual([4, 1]);
});

test("a reset in one tab ends the tour and clears the tab strip in another", async ({ demo, context, demoUrl }) => {
  const other = await context.newPage();
  await other.goto(demoUrl);
  await expect(other.locator("#demoWindow")).toHaveClass(/is-ready/);
  await other.locator("[data-start-tour]").click();
  await expect(other.locator("#coach")).toBeVisible();
  await other.evaluate(() => window.LiaDemoShell.openTab("https://example.com/", 1));
  await demo.locator("#openReset").click();
  await demo.locator("#resetEmpty").click();
  await expect(lia(other).locator("#onboardingDialog")).toBeVisible();
  await expect(other.locator("#coach")).toBeHidden();
  await expect(other.locator(".tab-open")).toHaveCount(0);
});

test("Start empty shows the welcome in a tab that finds the new profile first", async ({ demo }) => {
  await demo.locator("#liaFrame").evaluate(async (frame) => {
    const { chrome, LiaDemoStorage } = frame.contentWindow;
    const key = "liaProfilesIndex:v3";
    const stored = await chrome.storage.local.get(key);
    await LiaDemoStorage.reset({ empty: true });
    // Another tab has already saved a profile index when this one loads.
    await new Promise((resolve, reject) => {
      const opening = indexedDB.open("lia-demo", 1);
      opening.onerror = reject;
      opening.onsuccess = () => {
        const transaction = opening.result.transaction("items", "readwrite");
        transaction.objectStore("items").put(JSON.stringify(stored[key]), key);
        transaction.oncomplete = () => { opening.result.close(); resolve(); };
      };
    });
  });
  await demo.reload();
  await expect(lia(demo).locator("#onboardingDialog")).toBeVisible();
});

test("a task whose links are already on the page offers the sample back", async ({ demo }) => {
  await openTask(demo, "paste");
  await demo.locator("#coachAction").click();
  await expect(demo.locator("#coachText")).toContainText("Links copied");
  await demo.keyboard.press(`${MOD}+KeyV`);
  await expect(demo.locator('#tryDialog [data-task="paste"]')).toHaveClass(/is-done/);
  await openTask(demo, "paste");
  await expect(demo.locator("#resetTitle")).toHaveText("Restore the sample setup?");
  await demo.locator("#resetSample").click();
  await expect(demo.locator("#coachTitle")).toHaveText("Paste links");
});

test("switching profiles is not mistaken for copying to one", async ({ demo }) => {
  await openTask(demo, "copy-to");
  await expect(demo.locator("#coachStep")).toHaveText("Try it");
  await demo.keyboard.press("Alt+Digit2");
  await expect(lia(demo).locator('.tile[data-id="evening-music"]')).toBeVisible();
  await demo.waitForTimeout(500);
  await expect(demo.locator("#coachStep")).toHaveText("Try it");
});

test("a chatbot opens beside the demo in browsers without the Navigation API", async ({ context, demoUrl }) => {
  await context.addInitScript(() => Object.defineProperty(window, "navigation", { value: undefined }));
  await context.route((url) => /^https?:$/.test(url.protocol) && !url.href.startsWith(demoUrl), (route) => route.fulfill({ body: "Outside" }));
  const page = await context.newPage();
  await page.goto(demoUrl);
  await expect(page.locator("#demoWindow")).toHaveClass(/is-ready/);
  await lia(page).locator("#chatModeButton").click();
  await lia(page).locator("#searchInput").fill("owls");
  const [chat] = await Promise.all([context.waitForEvent("page"), lia(page).locator("#searchInput").press("Enter")]);
  expect(chat.url()).toContain("owls");
  await expect(lia(page).locator("#searchInput")).toHaveValue("owls");
});

test("the demo works, and can start empty, when the browser blocks storage", async ({ context, demoUrl }) => {
  await context.addInitScript(() => {
    for (const name of ["indexedDB", "localStorage", "sessionStorage"]) {
      Object.defineProperty(window, name, { get() { throw new DOMException("Blocked", "SecurityError"); } });
    }
  });
  const page = await context.newPage();
  await page.goto(demoUrl);
  await expect(page.locator("#windowNote")).toContainText("blocks storage");
  await expect(tile(page, "Maps")).toBeVisible();
  // Another message replaces it only for a while.
  await page.clock.install();
  await page.evaluate(() => window.LiaDemoShell.note("search"));
  await expect(page.locator("#windowNote")).toContainText("DuckDuckGo");
  await page.clock.runFor(7000);
  await expect(page.locator("#windowNote")).toContainText("blocks storage");
  await page.locator("#openReset").click();
  await page.locator("#resetEmpty").click();
  await expect(lia(page).locator("#onboardingDialog")).toBeVisible();
});

test("a shortcut and a search open beside the demo, not inside it", async ({ demo, context, outside }) => {
  const [shortcut] = await Promise.all([context.waitForEvent("page"), tile(demo, "Books").click()]);
  expect(shortcut.url()).toBe("https://www.gutenberg.org/");
  await shortcut.close();
  await lia(demo).locator("#searchInput").fill("owls & mice");
  const [search] = await Promise.all([context.waitForEvent("page"), demo.keyboard.press("Enter")]);
  expect(search.url()).toBe("https://duckduckgo.com/?q=owls%20%26%20mice");
  await search.close();
  await expect(demo.locator("#windowNote")).toContainText("your browser's search engine");
  // A chosen chatbot replaces Lia's page in the extension.
  await lia(demo).locator("#chatModeButton").click();
  await lia(demo).locator("#searchInput").focus();
  const [chat] = await Promise.all([context.waitForEvent("page"), demo.keyboard.press("Enter")]);
  expect(new URL(chat.url()).protocol).toBe("https:");
  await expect(lia(demo).locator("#searchWidget")).toBeVisible();
  expect(outside).toHaveLength(3);
});

test("an unknown site gets a letter and its address, with no request", async ({ demo, outside }) => {
  await lia(demo).locator("#addTileButton").click();
  await demo.keyboard.type("example.com");
  await demo.keyboard.press("Enter");
  await lia(demo).locator("#saveTileButton").click();
  await expect(lia(demo).locator(".tile", { hasText: "example.com" }).locator(".icon-art")).toHaveAttribute("data-fallback-letter", "E");
  expect(outside).toEqual([]);
});

for (const [shortcut, heading] of [["Install", "Install Lia"], ["Privacy", "Privacy"], ["Try", "Things to try"]]) {
  test(`the ${shortcut} shortcut opens its dialog with the mouse and the keyboard`, async ({ demo, context, outside }) => {
    const dialog = demo.getByRole("dialog", { name: heading, exact: true });
    await tile(demo, shortcut).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
    const link = lia(demo).locator(".tile a", { hasText: shortcut });
    await link.focus();
    await demo.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await demo.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(link).toBeFocused();
    expect(await demo.evaluate(() => document.activeElement.id)).toBe("liaFrame");
    expect(context.pages()).toHaveLength(1);
    expect(outside).toEqual([]);
  });
}

test("dragging the Install shortcut moves it and opens nothing", async ({ demo }) => {
  const [x, y] = await center(tile(demo, "Install"));
  await drag(demo, [x, y], [x, y + 106]);
  await expect.poll(() => position(demo, "home-install")).toEqual([4, 4]);
  await expect(demo.locator("dialog[open]")).toHaveCount(0);
});

test("the Install shortcut opens the public page in a new tab when asked to", async ({ demo, context }) => {
  const [opened] = await Promise.all([context.waitForEvent("page"), tile(demo, "Install").click({ modifiers: [MOD] })]);
  expect(opened.url()).toBe("https://dreadloop.github.io/Lia/#install");
  await expect(demo.locator("dialog[open]")).toHaveCount(0);
});

test("a background tab for Privacy opens its dialog", async ({ demo, context }) => {
  await demo.evaluate(() => window.LiaDemoShell.openTab("https://dreadloop.github.io/Lia/#privacy", 1));
  await demo.locator(".tab-open", { hasText: "Privacy" }).click();
  await expect(demo.locator("#privacyDialog")).toBeVisible();
  await expect(demo.locator(".tab-open")).toHaveCount(0);
  expect(context.pages()).toHaveLength(1);
});

test("a link to the page can open a dialog, and a reload does not reopen it", async ({ demo, demoUrl }) => {
  await demo.goto(`${demoUrl}#install`);
  await expect(demo.locator("#installDialog")).toBeVisible();
  await demo.locator("#installDialog").getByRole("button", { name: "Privacy" }).click();
  await expect(demo.locator("#privacyDialog")).toBeVisible();
  await expect(demo.locator("#installDialog")).toBeHidden();
  await demo.reload();
  await expect(demo.locator("#demoWindow")).toHaveClass(/is-ready/);
  await expect(demo.locator("dialog[open]")).toHaveCount(0);
});

test("a click in a dialog's padding keeps it open, and one outside closes it", async ({ demo }) => {
  await demo.locator(".tool-install").click();
  const box = await demo.locator("#installDialog").boundingBox();
  await demo.mouse.click(box.x + 6, box.y + box.height / 2);
  await expect(demo.locator("#installDialog")).toBeVisible();
  await demo.mouse.click(box.x - 20, box.y + box.height / 2);
  await expect(demo.locator("#installDialog")).toBeHidden();
});

test("Install stays reachable when the sample is gone", async ({ demo }) => {
  await demo.locator("#openReset").click();
  await demo.locator("#resetEmpty").click();
  await expect(lia(demo).locator("#onboardingDialog")).toBeVisible();
  await demo.getByRole("button", { name: "Install Lia" }).click();
  await expect(demo.locator("#installDialog")).toBeVisible();
});

for (const [name, viewport] of [["narrow", { width: 560, height: 700 }], ["short", { width: 1280, height: 560 }], ["large", { width: 2560, height: 1300 }]]) {
  test(`the page, tour, and tasks fit a ${name} window`, async ({ demo }) => {
    const controls = ["#coachNext", "#coachEnd", "#coachText"];
    await demo.setViewportSize(viewport);
    expect(await demo.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await openTask(demo, "swap");
    for (const id of controls) await expect(demo.locator(id)).toBeInViewport({ ratio: 1 });
    await demo.locator("#coachEnd").click();
    await demo.locator("[data-start-tour]").click();
    for (const id of [...controls, "#openTryList", ".tool-install"]) await expect(demo.locator(id)).toBeInViewport({ ratio: 1 });
    expect((await demo.locator("#windowBody").boundingBox()).height).toBeGreaterThan(viewport.height * 0.6);
  });
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("Lia shows small and live, with profiles to tap and no controls that need a mouse", async ({ demo }) => {
    await expect(demo.locator(".intro")).toBeVisible();
    await expect(demo.locator("[data-start-tour]")).toBeHidden();
    await demo.getByRole("button", { name: "Install Lia" }).tap();
    await expect(demo.locator("#installDialog")).toBeVisible();
    expect(await demo.locator("#installDialog").evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await demo.locator("#installDialog [data-close]").tap();
    await expect(demo.locator("#coach")).toBeHidden();
    expect(await demo.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await demo.getByRole("button", { name: "Evening" }).tap();
    await expect(demo.getByRole("button", { name: "Evening" })).toHaveAttribute("aria-pressed", "true");
    expect(await readState(demo, () => state.activeProfileId)).toBe("demo-evening");
  });

  test("Install and Privacy open from the preview and fit a small phone", async ({ demo }) => {
    await demo.setViewportSize({ width: 320, height: 568 });
    for (const [shortcut, dialog] of [["Install", "#installDialog"], ["Privacy", "#privacyDialog"]]) {
      await demo.locator("#windowBody").scrollIntoViewIfNeeded();
      const point = await demo.locator("#liaFrame").evaluate((frame, title) => {
        const outer = frame.getBoundingClientRect();
        const inner = [...frame.contentDocument.querySelectorAll(".tile-link")].find((link) => link.title === title).getBoundingClientRect();
        const scale = outer.width / 1120;
        return [outer.left + (inner.left + inner.width / 2) * scale, outer.top + (inner.top + inner.height / 2) * scale];
      }, shortcut);
      await demo.touchscreen.tap(...point);
      await expect(demo.locator(dialog)).toBeVisible();
      expect(await demo.locator(dialog).evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      await demo.locator(`${dialog} [data-close]`).tap();
    }
  });

  test("a link to Things to try does not start tasks that need a mouse", async ({ demo, demoUrl }) => {
    await demo.goto(`${demoUrl}#try`);
    await expect.poll(() => demo.evaluate(() => location.hash)).toBe("");
    await expect(demo.locator("#tryDialog")).toBeHidden();
  });
});
