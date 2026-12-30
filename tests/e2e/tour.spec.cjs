const { test, expect } = require("./fixtures.cjs");
const { problems } = require("./page-helpers.cjs");

test.use({ seedShortcuts: false });

const text = (page) => page.locator("#tourText");
const next = (page) => page.locator("#tourNextButton");
const bar = (page) => page.locator("#tourBar");

async function readyStep(context, extensionId, { search = true, notes = false } = {}) {
  const page = context.pages()[0] || await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/newtab.html`);
  await page.locator("#controlBar:not(.is-loading)").waitFor();
  await page.locator("#startOnboardingButton").click();
  if (!search) await page.locator("#onboardingSearchToggle").evaluate((toggle) => toggle.click());
  if (notes) await page.locator("#onboardingNotesToggle").evaluate((toggle) => toggle.click());
  await page.locator("#onboardingSetupStep").getByRole("button", { name: "Continue" }).click();
  await page.locator("#localOnboardingButton").click();
  await expect(page.locator("#onboardingReadyStep")).toBeVisible();
  return page;
}

async function startTour(context, extensionId, options) {
  const page = await readyStep(context, extensionId, options);
  await page.getByRole("button", { name: "Take the tour" }).click();
  await expect(bar(page)).toBeVisible();
  return page;
}

async function add(page, sites, count) {
  await page.locator("#tourAddInput").fill(sites);
  await page.keyboard.press("Enter");
  await expect(page.locator(".tile")).toHaveCount(count);
}

const cells = (page) => page.evaluate(() => state.tiles.map(({ url, x, y }) => [new URL(url).hostname, x, y]));

async function center(locator) {
  const box = await locator.boundingBox();
  return [box.x + box.width / 2, box.y + box.height / 2];
}

async function drag(page, from, to) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  await page.mouse.move(...to, { steps: 4 });
  await page.mouse.up();
}

const icon = (page, index) => page.locator(".tile .icon-art").nth(index);

test("each step finishes when its action is done, and everything is kept", async ({ context, extensionId }) => {
  const page = await startTour(context, extensionId);
  await expect(page.locator("#onboardingDialog")).toBeHidden();
  await expect(page.locator("#tourAddInput")).toBeFocused();
  await expect(page.locator("#emptyProfileHint")).toBeHidden();
  await expect(page.locator("#tourCount")).toHaveText("1 of 5");
  await add(page, "one.test", 1);
  await expect(page.locator("#tourAddInput")).toBeFocused();
  await expect(page.locator("#tourAddInput")).toHaveValue("");
  await expect(next(page)).toHaveText("Next");
  await expect(next(page)).not.toHaveClass(/primary/);
  await add(page, "two.test three.test", 3);
  await expect(next(page)).toHaveClass(/primary/);
  // The row under Search, from its left edge.
  const search = await page.evaluate(() => state.searchWidget);
  expect(await cells(page)).toEqual(["one.test", "two.test", "three.test"]
    .map((host, index) => [host, search.x + index, search.y + 1]));
  await next(page).click();

  await expect(text(page)).toHaveText("Drag one shortcut onto another to swap them.");
  await expect(page.locator(".tile.is-tour-target")).toHaveCount(2);
  await drag(page, await center(icon(page, 0)), await center(icon(page, 1)));
  await expect(bar(page)).toHaveClass(/is-step-done/);
  await expect(page.locator("#tourCount")).toHaveText("3 of 5");

  const first = await center(icon(page, 0));
  const last = await center(icon(page, 2));
  const mod = await page.evaluate(() => (platformKind(currentPlatform()) === "mac" ? "Meta" : "Control"));
  await page.keyboard.down(mod);
  await page.keyboard.down("Alt");
  await drag(page, [first[0] - 45, first[1] - 40], [last[0] + 40, last[1] + 45]);
  await page.keyboard.up("Alt");
  await page.keyboard.up(mod);
  await expect(text(page)).toHaveText("Drag any selected shortcut to move them together.");
  // The selection bar stacks above the tour.
  const selection = await page.locator("#selectionBar").boundingBox();
  expect(selection.y + selection.height).toBeLessThan((await bar(page).boundingBox()).y);
  const step = await page.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  await drag(page, first, [first[0], first[1] + step]);

  await expect(text(page)).toHaveText("Drag an edge of Search to resize it.");
  await expect(page.locator("#selectionBar")).toBeHidden();
  const form = await page.locator("#searchForm").boundingBox();
  const edge = [form.x + form.width - 2, form.y + form.height / 2];
  await drag(page, edge, [edge[0] + step, edge[1]]);

  await expect(text(page)).toHaveText("Open Settings to choose a background.");
  await expect(page.locator("#settingsButton")).toHaveClass(/is-tour-target/);
  await page.locator("#settingsButton").click();
  await expect(text(page)).toHaveText("Choose a background under Colors.");
  const menu = await page.locator("#settingsMenu").boundingBox();
  expect(menu.y + menu.height).toBeLessThan((await bar(page).boundingBox()).y);
  await page.locator('#bgGradientSwatches input[name="bgGradient"]').nth(3).evaluate((input) => input.click());
  await expect(next(page)).toHaveText("Next");
  await next(page).click();
  await expect(page.locator("#settingsMenu")).toBeHidden();
  await expect(text(page)).toContainText("Add page to Lia");
  await next(page).click();
  await expect(bar(page)).toBeHidden();
  await expect(page.locator(".is-tour-target")).toHaveCount(0);

  const kept = await page.evaluate(() => [state.tiles, state.searchWidget.width, state.settings.bgVal]);
  expect(kept[1]).toBe(6);
  await page.reload();
  await page.locator("#controlBar:not(.is-loading)").waitFor();
  expect(await page.evaluate(() => [state.tiles, state.searchWidget.width, state.settings.bgVal])).toEqual(kept);
  await expect(bar(page)).toBeHidden();
  await expect(page.locator("#onboardingDialog")).toBeHidden();
});

test("Start using Lia skips the tour, and skipping every step changes nothing", async ({ context, extensionId }) => {
  let page = await readyStep(context, extensionId);
  await page.locator("#finishOnboardingButton").click();
  await expect(bar(page)).toBeHidden();
  await expect(page.locator("#emptyProfileHint")).toBeVisible();

  await page.evaluate(() => startTour());
  const before = await page.evaluate(() => JSON.stringify(state.activeProfile));
  await expect(next(page)).toHaveText("Skip step");
  for (const expected of ["2 of 3", "3 of 3"]) {
    await next(page).click();
    await expect(page.locator("#tourCount")).toHaveText(expected);
  }
  await next(page).click();
  await next(page).click();
  await expect(bar(page)).toBeHidden();
  await expect(page.locator("#emptyProfileHint")).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(state.activeProfile))).toBe(before);
});

test("the Help sheet starts the tour again after setup", async ({ context, extensionId }) => {
  const page = await readyStep(context, extensionId);
  const restart = page.locator("#restartTourButton");
  const sheet = page.locator("#keyboardHelpDialog");
  // Setup shows its own button.
  await page.getByText("More hidden actions").click();
  await page.locator("#onboardingAllShortcutsButton").click();
  await expect(sheet).toBeVisible();
  await expect(restart).toBeHidden();
  await page.keyboard.press("Escape");
  await page.locator("#finishOnboardingButton").click();

  await page.keyboard.press("?");
  await restart.click();
  await expect(sheet).toBeHidden();
  await expect(page.locator("#tourCount")).toHaveText("1 of 5");
  await expect(page.locator("#tourAddInput")).toBeFocused();
  await add(page, "one.test two.test three.test", 3);
  // A tour under way isn't offered again.
  await page.locator("#tourNextButton").focus();
  await page.keyboard.press("?");
  await expect(sheet).toBeVisible();
  await expect(restart).toBeHidden();
  await page.keyboard.press("Escape");
  await page.locator("#tourEndButton").click();

  // With shortcuts on the page it starts at the swap. A keyboard start from
  // Settings leaves focus in the bar, not back on the Settings button.
  await page.locator("#settingsButton").focus();
  await page.keyboard.press("Enter");
  await page.locator("#keyboardHelpButton").focus();
  await page.keyboard.press("Enter");
  await restart.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#tourCount")).toHaveText("1 of 4");
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect(next(page)).toBeFocused();
  await expect(page.locator(".tile")).toHaveCount(3);
});

test("End tour closes it at any step and keyboard focus stays on the page", async ({ context, extensionId }) => {
  const page = await startTour(context, extensionId);
  await add(page, "one.test two.test", 2);
  await page.locator("#tourEndButton").focus();
  await page.keyboard.press("Enter");
  await expect(bar(page)).toBeHidden();
  await expect(page.locator(".tile-link").first()).toBeFocused();
  await expect(page.locator(".tile")).toHaveCount(2);
});

test("addresses that can't be added stay in the field with the reason", async ({ context, extensionId }) => {
  const page = await startTour(context, extensionId);
  const input = page.locator("#tourAddInput");
  const error = page.locator("#tourAddInputError");
  await input.fill("youtube");
  await page.locator("#tourAddButton").click();
  await expect(error).toHaveText("Enter the full address, such as youtube.com.");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator(".tile")).toHaveCount(0);

  await add(page, "one.test chrome://settings", 1);
  await expect(input).toHaveValue("chrome://settings");
  await expect(error).toHaveText("Shortcuts can only open http:// and https:// links.");
  await input.fill("https://one.test/");
  await expect(error).toHaveText("");
  await page.keyboard.press("Enter");
  await expect(error).toHaveText("one.test is already on this page.");

  // Next adds a finished address first and stays while one has a problem.
  await next(page).click();
  await expect(page.locator("#tourCount")).toHaveText("1 of 5");
  await input.fill("two.test");
  await next(page).click();
  await expect(page.locator(".tile")).toHaveCount(2);
  await expect(page.locator("#tourCount")).toHaveText("2 of 5");
});

test("pasted lines become separate addresses", async ({ context, extensionId }) => {
  const page = await startTour(context, extensionId);
  await page.locator("#tourAddInput").evaluate((input) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "one.test\r\ntwo.test\n");
    input.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  });
  await expect(page.locator("#tourAddInput")).toHaveValue("one.test two.test");
  await page.keyboard.press("Enter");
  await expect(page.locator(".tile")).toHaveCount(2);
});

test("a failed save adds nothing and keeps the address", async ({ context, extensionId }) => {
  const page = await startTour(context, extensionId);
  await page.evaluate(() => {
    globalThis.originalSave = saveProfileRecord;
    saveProfileRecord = async () => { throw namedError("StorageError", "Synthetic failure"); };
  });
  await page.locator("#tourAddInput").fill("one.test");
  await page.keyboard.press("Enter");
  await expect(problems(page)).toHaveCount(1);
  await expect(page.locator("#tourAddInput")).toHaveValue("one.test");
  await expect(page.locator(".tile")).toHaveCount(0);
  await expect(next(page)).toHaveText("Skip step");
  await page.evaluate(() => { saveProfileRecord = originalSave; });
  await page.locator("#tourAddInput").press("Enter");
  await expect(page.locator(".tile")).toHaveCount(1);
});

test("moving to an empty cell or losing the selection doesn't finish a step", async ({ context, extensionId }) => {
  const page = await startTour(context, extensionId);
  await add(page, "one.test two.test", 2);
  await next(page).click();
  const step = await page.evaluate(() => gridMetrics().cell + gridMetrics().gap);
  const first = await center(icon(page, 0));
  await drag(page, first, [first[0], first[1] + step]);
  await expect.poll(async () => (await cells(page))[0][2]).toBe((await cells(page))[1][2] + 1);
  await expect(bar(page)).not.toHaveClass(/is-step-done/);
  await next(page).click();
  await page.evaluate(() => setSelection(state.tiles.map(({ id }) => id)));
  await expect(text(page)).toHaveText("Drag any selected shortcut to move them together.");
  await page.keyboard.press("Escape");
  await expect(text(page)).toContainText("drag across several shortcuts");
  await expect(bar(page)).toBeVisible();
});

test("a step that stops applying is passed over", async ({ context, extensionId }) => {
  const page = await startTour(context, extensionId, { search: false, notes: true });
  await add(page, "one.test two.test", 2);
  await next(page).click();
  await page.locator(".tile").first().hover();
  await page.locator(".tile-edit").first().click();
  await page.locator("#deleteTileButton").click();
  await expect(text(page)).toHaveText("Drag an edge of Notes to resize it.");
  await expect(page.locator("#notesWidget")).toHaveClass(/is-tour-target/);
});

test("an auto-hidden control bar shows while the tour points at Settings", async ({ context, extensionId }) => {
  const page = await startTour(context, extensionId);
  await page.locator("#autoHideControlBarToggle").evaluate((toggle) => toggle.click());
  await expect(page.locator("#controlBar")).toHaveClass(/is-auto-hiding/);
  await next(page).click();
  await next(page).click();
  await expect(text(page)).toHaveText("Open Settings to choose a background.");
  await page.mouse.move(200, 200);
  await expect(page.locator("#controlBar")).toHaveClass(/is-revealed/);
  await page.locator("#tourEndButton").click();
  await expect(page.locator("#controlBar")).not.toHaveClass(/is-revealed/);
});

test("a press just after a step finishes doesn't skip the next step", async ({ context, extensionId }) => {
  const page = await startTour(context, extensionId);
  await add(page, "one.test, two.test", 2);
  await next(page).click();
  await drag(page, await center(icon(page, 0)), await center(icon(page, 1)));
  await page.evaluate(() => new Promise((resolve) => {
    new MutationObserver((_, observer) => {
      if (tour.step !== "group") return;
      observer.disconnect();
      tourNextButton.click();
      resolve();
    }).observe(tourBar, { attributes: true, subtree: true, childList: true });
  }));
  await expect(page.locator("#tourCount")).toHaveText("3 of 5");
  await page.waitForTimeout(550);
  await next(page).click();
  await expect(page.locator("#tourCount")).toHaveText("4 of 5");
});

test("losing the shortcuts while one is selected counts the next step once", async ({ context, extensionId }) => {
  const page = await startTour(context, extensionId);
  await add(page, "one.test two.test", 2);
  await next(page).click();
  await next(page).click();
  await page.evaluate(async () => {
    setSelection([state.tiles[0].id]);
    await saveTiles(state.tiles.slice(0, 1));
    renderTiles();
  });
  await expect(page.locator("#tourCount")).toHaveText("4 of 5");
});

test("a target below the window scrolls into view clear of the bar", async ({ context, extensionId }) => {
  const page = await startTour(context, extensionId);
  await page.setViewportSize({ width: 1280, height: 620 });
  await page.evaluate(async () => {
    await persistWidgetLayout({ columns: 11, rows: 12, searchWidget: { y: 11 } });
    updateGridLayout();
    renderTiles();
    renderSearchWidget();
    // Scrolling measures where Search is now, so it must not still be sliding.
    await Promise.all(searchWidgetElement.getAnimations().map((animation) => animation.finished));
  });
  await next(page).click();
  await expect(text(page)).toHaveText("Drag an edge of Search to resize it.");
  await expect.poll(async () => {
    const search = await page.locator("#searchForm").boundingBox();
    return search.y > 0 && search.y + search.height < (await bar(page).boundingBox()).y;
  }).toBe(true);
});

test("each background type gets its own instruction, and an empty image isn't a choice", async ({ context, extensionId }) => {
  const page = await startTour(context, extensionId);
  await next(page).click();
  await next(page).click();
  await page.locator("#settingsButton").click();
  await page.locator("#bgTypeSelect").evaluate((select) => {
    select.value = "image";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(text(page)).toHaveText("Add a background image.");
  await expect(page.locator("#bgImageField")).toHaveClass(/is-tour-target/);
  await expect(next(page)).toHaveText("Skip step");
  await page.locator("#bgTypeSelect").evaluate((select) => {
    select.value = "solid";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(text(page)).toHaveText("Choose a Color.");
  await expect(next(page)).toHaveText("Next");
});

test("adding a site leaves focus alone once the user has moved on", async ({ context, extensionId }) => {
  const page = await startTour(context, extensionId);
  await page.evaluate(() => {
    const save = saveProfileRecord;
    saveProfileRecord = async (...args) => {
      await new Promise((resolve) => { globalThis.releaseSave = resolve; });
      return save(...args);
    };
  });
  await page.locator("#tourAddInput").fill("one.test");
  await page.keyboard.press("Enter");
  await page.locator("#searchInput").click();
  await page.waitForFunction(() => globalThis.releaseSave);
  await page.evaluate(() => releaseSave());
  await expect(page.locator(".tile")).toHaveCount(1);
  await expect(page.locator("#searchInput")).toBeFocused();
});
