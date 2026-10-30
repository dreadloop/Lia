const { test, expect } = require("./fixtures.cjs");

const profileLabel = (page) => page.locator("#profilesButton").getAttribute("aria-label");

// Leaves "Default" visible and active with a second profile, "Profile 2", stored.
async function setUpTwoProfiles(page) {
  await page.evaluate(async () => {
    await storageSet(PROFILES_ENABLED_KEY, true);
    state.profilesEnabled = true;
    updateProfilesVisibility();
  });
  await page.locator("#profilesButton").click();
  await page.locator("#addProfileButton").click();
  await expect(page.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
  await page.locator("#profilesButton").click();
  await page.locator(".profile-row .profile-row-name").first().click();
  await expect(page.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Default");
  return page.evaluate(() => ({
    defaultId: state.profiles[0].id,
    otherId: state.profiles[1].id
  }));
}

const storedSelection = (page) => page.evaluate(async () => {
  const stored = await chrome.storage.local.get([ACTIVE_PROFILE_KEY, HOT_PROFILE_RECORD_KEY]);
  return { active: stored[ACTIVE_PROFILE_KEY], hot: stored[HOT_PROFILE_RECORD_KEY]?.id };
});

const switchSettled = (page) => page.evaluate(async () => {
  await activeProfileSaveOperation;
  return pendingProfileSwitches.size === 0;
});

// Holds the next call of a page global until the returned gate opens.
function installHold(page, name) {
  return page.evaluate((target) => {
    const original = globalThis[target];
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    globalThis.__holdEntered = false;
    globalThis.__holdRelease = release;
    globalThis[target] = async (...args) => {
      globalThis[target] = original;
      globalThis.__holdEntered = true;
      await gate;
      return original(...args);
    };
  }, name);
}

const holdEntered = (page) => expect.poll(() => page.evaluate(() => globalThis.__holdEntered)).toBe(true);
const releaseHold = (page) => page.evaluate(() => globalThis.__holdRelease());

test("re-selecting the visible profile cancels a switch still preloading", async ({ liaPage }) => {
  const { defaultId, otherId } = await setUpTwoProfiles(liaPage);
  await installHold(liaPage, "preloadActiveIcons");

  await liaPage.locator("#profilesButton").click();
  await liaPage.locator(".profile-row .profile-row-name").nth(1).click();
  await holdEntered(liaPage);
  await liaPage.locator(".profile-row .profile-row-name").first().click();
  await releaseHold(liaPage);

  await expect.poll(() => switchSettled(liaPage)).toBe(true);
  expect(await profileLabel(liaPage)).toBe("Profiles: Default");
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(defaultId);
  expect(await storedSelection(liaPage)).toEqual({ active: defaultId, hot: defaultId });
  expect(await liaPage.evaluate(() => state.profiles.map((profile) => profile.id)))
    .toEqual([defaultId, otherId]);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Default");
});

test("re-selecting the visible profile after a switch wrote its selection restores the stored selection", async ({ liaPage }) => {
  const { defaultId, otherId } = await setUpTwoProfiles(liaPage);
  await installHold(liaPage, "commitProfileView");

  await liaPage.locator("#profilesButton").click();
  await liaPage.locator(".profile-row .profile-row-name").nth(1).click();
  await holdEntered(liaPage);
  // The switch has persisted the destination but has not rendered it.
  expect(await storedSelection(liaPage)).toEqual({ active: otherId, hot: otherId });
  expect(await profileLabel(liaPage)).toBe("Profiles: Default");

  await liaPage.keyboard.press("Alt+Digit1");
  await releaseHold(liaPage);

  await expect.poll(() => switchSettled(liaPage)).toBe(true);
  await expect.poll(() => storedSelection(liaPage)).toEqual({ active: defaultId, hot: defaultId });
  expect(await profileLabel(liaPage)).toBe("Profiles: Default");
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(defaultId);

  // The restore used the in-memory index baseline, so another save is accepted.
  await liaPage.evaluate(() => saveTiles(state.tiles));
  expect(await storedSelection(liaPage)).toEqual({ active: defaultId, hot: defaultId });

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Default");
});

test("re-selecting the visible profile with no pending switch writes nothing", async ({ liaPage }) => {
  const { defaultId } = await setUpTwoProfiles(liaPage);
  await liaPage.evaluate(async () => {
    globalThis.__storageWrites = 0;
    const original = storageSetItems;
    storageSetItems = (...args) => {
      const profileKeys = Object.keys(args[0]).filter((key) => key === ACTIVE_PROFILE_KEY
        || key === PROFILES_INDEX_KEY || key === HOT_PROFILE_RECORD_KEY
        || key.startsWith(PROFILE_RECORD_KEY_PREFIX));
      globalThis.__storageWrites += profileKeys.length;
      return original(...args);
    };
    globalThis.__requestIdBefore = profileSwitchRequestId;
  });

  await liaPage.locator("#profilesButton").click();
  await liaPage.locator(".profile-row .profile-row-name").first().click();
  await liaPage.keyboard.press("Alt+Digit1");

  await expect.poll(() => switchSettled(liaPage)).toBe(true);
  expect(await liaPage.evaluate(() => ({
    writes: globalThis.__storageWrites,
    requestIdChanged: profileSwitchRequestId !== globalThis.__requestIdBefore
  }))).toEqual({ writes: 0, requestIdChanged: false });
  expect(await profileLabel(liaPage)).toBe("Profiles: Default");
  expect((await storedSelection(liaPage)).active).toBe(defaultId);
});
