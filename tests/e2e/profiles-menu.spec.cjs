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

test("dragging a profile row's handle reorders profiles and keeps the menu open", async ({ liaPage }) => {
  await openProfilesMenuWith(liaPage, 3);
  const storedBefore = await storedProfileOrder(liaPage);
  const renderedBefore = await renderedProfileOrder(liaPage);
  expect(renderedBefore).toEqual(storedBefore);

  await liaPage.locator(".profile-row").nth(0).locator(".profile-drag-handle")
    .dragTo(liaPage.locator(".profile-row").nth(2));

  await expect(liaPage.locator("#profilesMenu")).toBeVisible();
  const expected = [storedBefore[1], storedBefore[2], storedBefore[0]];
  await expect.poll(() => storedProfileOrder(liaPage)).toEqual(expected);
  await expect.poll(() => renderedProfileOrder(liaPage)).toEqual(expected);
  await expect(liaPage.locator("#profilesMenu")).toBeVisible();
  expect(await liaPage.evaluate(() => draggedProfileId)).toBeNull();
});

test("a profile drag dropped outside the rows clears its drag state and changes nothing", async ({ liaPage }) => {
  await openProfilesMenuWith(liaPage, 3);
  const storedBefore = await storedProfileOrder(liaPage);

  await liaPage.locator(".profile-row").nth(0).locator(".profile-drag-handle")
    .dragTo(liaPage.locator("#addProfileButton"));

  await expect(liaPage.locator("#profilesMenu")).toBeVisible();
  await expect(liaPage.locator(".profile-row.dragging, .profile-row.drag-over")).toHaveCount(0);
  expect(await liaPage.evaluate(() => draggedProfileId)).toBeNull();
  expect(await storedProfileOrder(liaPage)).toEqual(storedBefore);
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
