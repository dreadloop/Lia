const { test, expect } = require("./fixtures.cjs");

async function openProfilesMenuWith(page, profileCount) {
  await page.evaluate(async () => {
    await storageSet(PROFILES_ENABLED_KEY, true);
    state.profilesEnabled = true;
    updateProfilesVisibility();
  });
  // Adding a profile switches to it, and the switch closes the menu.
  for (let count = 1; count < profileCount; count += 1) {
    await page.locator("#profilesButton").click();
    await page.locator("#addProfileButton").click();
    await expect.poll(() => page.evaluate(() => state.profiles.length)).toBe(count + 1);
    await expect(page.locator("#profilesMenu")).toBeHidden();
  }
  await page.locator("#profilesButton").click();
  await expect(page.locator("#profilesMenu")).toBeVisible();
  await expect(page.locator(".profile-row")).toHaveCount(profileCount);
}

const rowNames = (page) => page.locator(".profile-row .profile-row-name").allTextContents();
const storedProfileOrder = (page) => page.evaluate(async () => {
  const values = await chrome.storage.local.get(PROFILES_INDEX_KEY);
  return values[PROFILES_INDEX_KEY].map((summary) => summary.id);
});
const renderedProfileOrder = (page) => page.locator(".profile-row")
  .evaluateAll((rows) => rows.map((row) => row.dataset.profileId));

async function startRename(page, rowIndex) {
  const row = page.locator(".profile-row").nth(rowIndex);
  await row.locator('[data-profile-action="rename"]').click();
  const input = row.locator(".profile-rename-input");
  await expect(input).toBeFocused();
  return { row, input };
}

test("Escape cancels a profile rename, keeps the menu open, and returns focus to the row", async ({ liaPage }) => {
  await openProfilesMenuWith(liaPage, 2);
  const namesBefore = await rowNames(liaPage);
  const { row, input } = await startRename(liaPage, 1);
  await input.fill("Discarded name");
  await liaPage.keyboard.press("Escape");

  await expect(liaPage.locator("#profilesMenu")).toBeVisible();
  await expect(liaPage.locator(".profile-rename-input")).toHaveCount(0);
  expect(await rowNames(liaPage)).toEqual(namesBefore);
  await expect(liaPage.locator(".profile-row").nth(1).locator('[data-profile-action="rename"]')).toBeFocused();

  // With no rename in progress, Escape closes the menu as before.
  await liaPage.keyboard.press("Escape");
  await expect(liaPage.locator("#profilesMenu")).toBeHidden();
});

test("a composing Enter does not save a profile rename, and a real Enter does", async ({ liaPage }) => {
  await openProfilesMenuWith(liaPage, 2);
  const { input } = await startRename(liaPage, 1);
  await input.fill("Composed name");

  await input.evaluate((element) => {
    element.dispatchEvent(new KeyboardEvent("keydown", {
      key: "Enter", isComposing: true, keyCode: 229, bubbles: true, cancelable: true
    }));
  });
  await expect(input).toBeVisible();
  await expect(input).toHaveValue("Composed name");
  expect(await rowNames(liaPage)).not.toContain("Composed name");

  await liaPage.keyboard.press("Enter");
  await expect(liaPage.locator(".profile-rename-input")).toHaveCount(0);
  await expect(liaPage.locator(".profile-row").nth(1).locator(".profile-row-name")).toHaveText("Composed name");
  await expect(liaPage.locator("#profilesMenu")).toBeVisible();
  await expect(liaPage.locator(".profile-row").nth(1).locator('[data-profile-action="rename"]')).toBeFocused();
  const storedNames = await liaPage.evaluate(async () => {
    const values = await chrome.storage.local.get(PROFILES_INDEX_KEY);
    return values[PROFILES_INDEX_KEY].map((summary) => summary.name);
  });
  expect(storedNames[1]).toBe("Composed name");
});

// Presses a row's handle and returns its center, leaving the button down.
async function grabRow(page, rowIndex) {
  const box = await page.locator(".profile-row").nth(rowIndex).locator(".profile-drag-handle").boundingBox();
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  return point;
}
const rowStep = (page) => page.locator(".profile-row")
  .evaluateAll((rows) => rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top);
// Row IDs from top to bottom as they look right now, not as the DOM orders them.
const visibleProfileOrder = (page) => page.locator(".profile-row").evaluateAll((rows) => rows
  .map((row) => ({ id: row.dataset.profileId, top: row.getBoundingClientRect().top }))
  .sort((one, other) => one.top - other.top)
  .map(({ id }) => id));
async function expectNoProfileDrag(page) {
  await expect.poll(() => page.evaluate(() => state.profileDragging)).toBeNull();
  await expect(page.locator(".profiles-list:is(.is-reordering, .is-settling), .profile-row:is(.is-lifted, .is-settling)")).toHaveCount(0);
  expect(await page.locator(".profile-row").evaluateAll((rows) => rows.map((row) => row.style.translate)))
    .toEqual(await page.locator(".profile-row").evaluateAll((rows) => rows.map(() => "")));
}

test("a held profile row previews the order that its release saves", async ({ liaPage }) => {
  await openProfilesMenuWith(liaPage, 3);
  const [first, second, third] = await storedProfileOrder(liaPage);
  const step = await rowStep(liaPage);

  const point = await grabRow(liaPage, 0);
  await liaPage.mouse.move(point.x, point.y + step, { steps: 5 });
  await expect(liaPage.locator(".profile-row.is-lifted")).toHaveAttribute("data-profile-id", first);
  await expect.poll(() => visibleProfileOrder(liaPage)).toEqual([second, first, third]);
  // Past the last row, the held row stops at the end of the list.
  await liaPage.mouse.move(point.x, point.y + step * 2 + 30, { steps: 5 });
  await expect.poll(() => visibleProfileOrder(liaPage)).toEqual([second, third, first]);
  expect(await storedProfileOrder(liaPage)).toEqual([first, second, third]);

  await liaPage.mouse.up();
  await expect.poll(() => storedProfileOrder(liaPage)).toEqual([second, third, first]);
  await expectNoProfileDrag(liaPage);
  expect(await renderedProfileOrder(liaPage)).toEqual([second, third, first]);
  await expect(liaPage.locator("#profilesMenu")).toBeVisible();
  await expect(liaPage.locator(".profile-row").nth(2).locator(".profile-drag-handle")).toBeFocused();

  // Upward, from the new order.
  const last = await grabRow(liaPage, 2);
  await liaPage.mouse.move(last.x, last.y - step * 2, { steps: 5 });
  await liaPage.mouse.up();
  await expect.poll(() => storedProfileOrder(liaPage)).toEqual([first, second, third]);
  await expectNoProfileDrag(liaPage);
});

test("a dropped profile row goes straight to its hover color and cursor, or to none once the pointer leaves", async ({ liaPage }) => {
  await openProfilesMenuWith(liaPage, 3);
  const step = await rowStep(liaPage);
  // Records the moved row's fill, and the cursor under the pointer, on every
  // frame across the menu's re-render.
  const recordFrames = (x, y) => liaPage.evaluate(({ id, x, y }) => {
    window.fillAlphas = [];
    window.settledCursors = new Set();
    const sample = () => {
      const row = profilesList.querySelector(`[data-profile-id="${id}"]`);
      const parts = getComputedStyle(row).backgroundColor.match(/[\d.]+(?:e-?\d+)?/g).map(Number);
      window.fillAlphas.push(parts.length === 4 ? parts[3] : 1);
      if (!profileRowHeld()) {
        window.settledCursors.add(getComputedStyle(document.elementFromPoint(x, y)).cursor);
      }
      if (window.fillAlphas.length < 45) requestAnimationFrame(sample);
    };
    sample();
  }, { id: movedId, x, y });
  const recorded = async () => {
    await expect.poll(() => liaPage.evaluate(() => window.fillAlphas.length)).toBe(45);
    return liaPage.evaluate(() => window.fillAlphas);
  };
  const [movedId] = await storedProfileOrder(liaPage);

  let point = await grabRow(liaPage, 0);
  await liaPage.mouse.move(point.x, point.y + step, { steps: 5 });
  await recordFrames(point.x, point.y + step);
  await liaPage.mouse.up();
  const kept = await recorded();
  await expectNoProfileDrag(liaPage);
  expect(await liaPage.evaluate(() => [...window.settledCursors])).toEqual(["grab"]);
  expect(kept.at(-1)).toBeGreaterThan(0.05);
  expect(Math.min(...kept)).toBeGreaterThan(kept.at(-1) - 0.01);
  await liaPage.mouse.move(5, 5);
  await expect.poll(() => liaPage.locator(".profile-row").nth(1)
    .evaluate((row) => getComputedStyle(row).backgroundColor)).toMatch(/, 0\)$|\/ 0\)$/);

  point = await grabRow(liaPage, 1);
  await liaPage.mouse.move(point.x, point.y - step, { steps: 5 });
  await recordFrames(5, 5);
  await liaPage.mouse.up();
  await liaPage.mouse.move(5, 5);
  expect((await recorded()).at(-1)).toBe(0);
  await expectNoProfileDrag(liaPage);
  await expect(liaPage.locator(".profile-row.is-hovered, .is-over-handle")).toHaveCount(0);
});

test("Escape and a release far from the menu each leave the profile order alone", async ({ liaPage }) => {
  await openProfilesMenuWith(liaPage, 3);
  const before = await storedProfileOrder(liaPage);
  const step = await rowStep(liaPage);

  let point = await grabRow(liaPage, 0);
  await liaPage.mouse.move(point.x, point.y + step * 2, { steps: 5 });
  await liaPage.keyboard.press("Escape");
  await expectNoProfileDrag(liaPage);
  // The release over another row neither switches profile nor closes the menu.
  const activeBefore = await liaPage.evaluate(() => state.activeProfileId);
  await liaPage.mouse.move(point.x - 120, point.y + step, { steps: 2 });
  await liaPage.mouse.up();
  await expect(liaPage.locator("#profilesMenu")).toBeVisible();

  point = await grabRow(liaPage, 0);
  await liaPage.mouse.move(point.x, point.y + step * 2, { steps: 5 });
  const menu = await liaPage.locator("#profilesMenu").boundingBox();
  await liaPage.mouse.move(menu.x - 100, point.y + step * 2, { steps: 5 });
  await expect.poll(() => visibleProfileOrder(liaPage)).toEqual(before);
  await liaPage.mouse.up();
  await expectNoProfileDrag(liaPage);
  await expect(liaPage.locator("#profilesMenu")).toBeVisible();
  expect(await storedProfileOrder(liaPage)).toEqual(before);
  expect(await renderedProfileOrder(liaPage)).toEqual(before);
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(activeBefore);

  await liaPage.keyboard.press("Escape");
  await expect(liaPage.locator("#profilesMenu")).toBeHidden();
});

test("a key press on another control, or a lost window, only ends a held profile drag", async ({ liaPage }) => {
  await openProfilesMenuWith(liaPage, 3);
  const before = await storedProfileOrder(liaPage);
  const step = await rowStep(liaPage);
  // The last profile added is the open one, so Enter on another name would switch.
  const activeBefore = await liaPage.evaluate(() => state.activeProfileId);
  const endings = [
    async () => {
      await liaPage.locator(".profile-row-name").nth(1).focus();
      await liaPage.keyboard.press("Enter");
    },
    () => liaPage.evaluate(() => { window.dispatchEvent(new Event("blur")); })
  ];
  for (const endDrag of endings) {
    const point = await grabRow(liaPage, 0);
    await liaPage.mouse.move(point.x, point.y + step, { steps: 5 });
    await expect(liaPage.locator(".profile-row.is-lifted")).toHaveCount(1);
    await endDrag();
    await expectNoProfileDrag(liaPage);
    await liaPage.mouse.up();
    await expect(liaPage.locator("#profilesMenu")).toBeVisible();
    expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(activeBefore);
    expect(await storedProfileOrder(liaPage)).toEqual(before);
  }
});

test("a failed profile reorder slides back and reports the error", async ({ liaPage }) => {
  await openProfilesMenuWith(liaPage, 3);
  const before = await storedProfileOrder(liaPage);
  const step = await rowStep(liaPage);
  await liaPage.evaluate(() => {
    window.reportedErrors = [];
    reportStorageChangeError = (error) => window.reportedErrors.push(error.message);
    persistProfileStorage = async () => { throw new Error("reorder failed"); };
  });
  const point = await grabRow(liaPage, 0);
  await liaPage.mouse.move(point.x, point.y + step * 2, { steps: 5 });
  await liaPage.mouse.up();
  await expect.poll(() => liaPage.evaluate(() => window.reportedErrors)).toEqual(["reorder failed"]);
  await expectNoProfileDrag(liaPage);
  expect(await visibleProfileOrder(liaPage)).toEqual(before);
  expect(await storedProfileOrder(liaPage)).toEqual(before);
});

test("a list change from another tab ends a held profile drag", async ({ context, liaPage }) => {
  await openProfilesMenuWith(liaPage, 3);
  const before = await storedProfileOrder(liaPage);
  const step = await rowStep(liaPage);
  const other = await context.newPage();
  await other.goto(liaPage.url());
  await other.waitForFunction(() => state.profiles.length === 3);
  await liaPage.bringToFront();

  const point = await grabRow(liaPage, 0);
  await liaPage.mouse.move(point.x, point.y + step * 2, { steps: 5 });
  await other.evaluate((id) => renameProfile(id, "Renamed elsewhere"), before[1]);
  await expect.poll(() => rowNames(liaPage)).toContain("Renamed elsewhere");
  await expectNoProfileDrag(liaPage);
  await liaPage.mouse.up();
  await expect(liaPage.locator("#profilesMenu")).toBeVisible();
  expect(await storedProfileOrder(liaPage)).toEqual(before);
});

test("holding a profile row at the edge of a short menu scrolls it", async ({ liaPage }) => {
  await openProfilesMenuWith(liaPage, 5);
  const before = await storedProfileOrder(liaPage);
  await liaPage.setViewportSize({ width: 900, height: 230 });
  await expect.poll(() => liaPage.locator("#profilesMenu")
    .evaluate((menu) => menu.scrollHeight - menu.clientHeight)).toBeGreaterThan(40);
  await liaPage.locator("#profilesMenu").evaluate((menu) => { menu.scrollTop = 0; });
  const point = await grabRow(liaPage, 0);
  const menu = await liaPage.locator("#profilesMenu").boundingBox();
  await liaPage.mouse.move(point.x, menu.y + menu.height, { steps: 5 });
  await expect.poll(() => visibleProfileOrder(liaPage)).toEqual([...before.slice(1), before[0]]);
  // The held row stops inside the menu's edge, with room for its shadow.
  await expect.poll(() => liaPage.evaluate(() => {
    const row = document.querySelector(".profile-row.is-lifted").getBoundingClientRect();
    return Math.round(profilesMenu.getBoundingClientRect().bottom - row.bottom);
  })).toBeGreaterThanOrEqual(10);
  expect(await liaPage.locator("#profilesMenu").evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  await liaPage.mouse.up();
  await expect.poll(() => storedProfileOrder(liaPage)).toEqual([...before.slice(1), before[0]]);
});

test("a profile row's duplicate and delete buttons each act once per click", async ({ liaPage }) => {
  await openProfilesMenuWith(liaPage, 2);
  await liaPage.locator(".profile-row").nth(0).locator('[data-profile-action="delete"]').click();
  await expect(liaPage.locator("#profileDeleteDialog")).toBeVisible();
  await liaPage.keyboard.press("Escape");
  await expect(liaPage.locator("#profileDeleteDialog")).toBeHidden();

  await liaPage.locator("#profilesButton").click();
  await liaPage.locator(".profile-row").nth(0).locator('[data-profile-action="duplicate"]').click();
  await expect.poll(() => liaPage.evaluate(() => state.profiles.length)).toBe(3);
  // A second registered click handler would add a second copy shortly after.
  await liaPage.waitForTimeout(500);
  expect(await liaPage.evaluate(() => state.profiles.length)).toBe(3);
  expect(await storedProfileOrder(liaPage)).toHaveLength(3);
});

test("the settings panel names the active profile and follows rename, switch, and profiles off", async ({ liaPage }) => {
  const heading = liaPage.locator("#profileSettingsTitle");
  const name = liaPage.locator("#profileSettingsName");
  const openSettings = async () => {
    if (await liaPage.locator("#settingsMenu").isHidden()) await liaPage.locator("#settingsButton").click();
    await expect(liaPage.locator("#settingsMenu")).toBeVisible();
  };
  await openSettings();
  await expect(liaPage.getByRole("heading", { name: "Profile settings", exact: true })).toBeVisible();
  await expect(liaPage.getByRole("heading", { name: "System settings", exact: true })).toBeVisible();
  await expect(name).toHaveText("Profile");
  // System is one part of the panel the Settings button opens, so its heading
  // must not reuse the button's icon.
  const icons = await liaPage.evaluate(() => [
    document.querySelector("#systemSettingsTitle svg").innerHTML,
    document.querySelector("#settingsButton svg").innerHTML
  ]);
  expect(icons[0]).not.toBe(icons[1]);

  await liaPage.locator("#enableProfilesToggle").locator("..").click();
  await expect.poll(() => liaPage.evaluate(() => state.profilesEnabled)).toBe(true);
  const firstName = await liaPage.evaluate(() => state.activeProfile.name);
  await expect(name).toHaveText(firstName);
  await expect(heading).toHaveAttribute("aria-label", `${firstName} settings`);

  await openProfilesMenuWith(liaPage, 2);
  await liaPage.keyboard.press("Escape");
  const longName = "W".repeat(32);
  await liaPage.evaluate((value) => renameProfile(state.activeProfileId, value), longName);
  await openSettings();
  await expect(name).toHaveText(longName);
  await expect(name).toHaveAttribute("title", longName);
  // The name shortens with an ellipsis; the heading stays on one line inside the panel.
  const fit = await heading.evaluate((node) => {
    const nameNode = node.querySelector("#profileSettingsName");
    const box = node.getBoundingClientRect();
    const panel = node.closest(".settings-scope").getBoundingClientRect();
    return { oneLine: box.height < parseFloat(getComputedStyle(node).fontSize) * 2,
      inside: box.right <= panel.right + 0.5, settingsVisible: node.lastElementChild.getBoundingClientRect().right <= panel.right + 0.5,
      truncated: nameNode.scrollWidth > nameNode.clientWidth };
  });
  expect(fit).toEqual({ oneLine: true, inside: true, settingsVisible: true, truncated: true });

  await liaPage.evaluate(() => switchProfile(state.profiles[0].id));
  await expect(name).toHaveText(firstName);

  await openSettings();
  await liaPage.locator("#enableProfilesToggle").locator("..").click();
  await expect(name).toHaveText("Profile");
  await expect(name).toHaveAttribute("title", "");
  await expect(heading).toHaveAttribute("aria-label", "Profile settings");
});
