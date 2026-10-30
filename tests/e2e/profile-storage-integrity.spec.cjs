const { test, expect } = require("./fixtures.cjs");

const INDEX_KEY = "liaProfilesIndex:v3";
const HOT_KEY = "liaHotProfileRecord:v1";
const recordKey = (id) => `liaProfile:v2:${id}`;

async function openLia(context, extensionId) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/newtab.html`);
  await page.locator("#controlBar:not(.is-loading)").waitFor();
  return page;
}

// Leaves the first profile visible and stored active, with a second profile stored.
async function addSecondProfile(page) {
  return page.evaluate(async () => {
    const first = state.activeProfileId;
    await handleAddProfile();
    const second = state.activeProfileId;
    await switchProfile(first);
    return { first, second };
  });
}

const storedNames = (page, id) => page.evaluate(async ({ id: profileId, indexKey, hotKey }) => {
  const key = `liaProfile:v2:${profileId}`;
  const stored = await chrome.storage.local.get([indexKey, hotKey, key]);
  return {
    index: stored[indexKey].find((summary) => summary.id === profileId)?.name,
    record: stored[key]?.name,
    hot: stored[hotKey]?.id === profileId ? stored[hotKey].name : null
  };
}, { id, indexKey: INDEX_KEY, hotKey: HOT_KEY });

test("renaming the stored-active profile from a lagging tab survives a fresh load", async ({
  context, extensionId, liaPage
}) => {
  const { first, second } = await addSecondProfile(liaPage);
  const otherTab = await openLia(context, extensionId);
  // Tab 1 keeps showing the first profile, as when a slow preload or a failed
  // Notes draft defers its refresh.
  await liaPage.evaluate(() => { globalThis.synchronizeExternalStorageChanges = async () => false; });
  await otherTab.evaluate((id) => switchProfile(id), second);
  await expect.poll(() => otherTab.evaluate(() => state.activeProfileId)).toBe(second);
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(first);

  await liaPage.evaluate((id) => renameProfile(id, "Renamed"), second);

  const freshTab = await openLia(context, extensionId);
  expect(await freshTab.evaluate(() => state.activeProfile.name)).toBe("Renamed");
  expect(await storedNames(freshTab, second)).toEqual({ index: "Renamed", record: "Renamed", hot: "Renamed" });
});

test("startup ignores a stale hot mirror instead of rewriting the index from it", async ({
  context, extensionId, liaPage
}) => {
  const { second } = await addSecondProfile(liaPage);
  await liaPage.evaluate(async (id) => {
    await switchProfile(id);
    await renameProfile(id, "Renamed");
  }, second);
  await liaPage.evaluate(async ({ hotKey }) => {
    const stored = await chrome.storage.local.get(hotKey);
    await chrome.storage.local.set({ [hotKey]: { ...stored[hotKey], name: "Profile 2" } });
  }, { hotKey: HOT_KEY });

  const freshTab = await openLia(context, extensionId);
  expect(await freshTab.evaluate(() => state.activeProfile.name)).toBe("Renamed");
  expect(await storedNames(freshTab, second)).toEqual({ index: "Renamed", record: "Renamed", hot: "Renamed" });
});

test("an unreadable inactive profile is reported by export and switching, not dropped silently", async ({
  liaPage
}) => {
  const { first, second } = await addSecondProfile(liaPage);
  await liaPage.evaluate((id) => chrome.storage.local.set({ [`liaProfile:v2:${id}`]: "damaged" }), second);
  const dialogs = [];
  liaPage.on("dialog", async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.accept();
  });

  await liaPage.locator("#controlBar").hover();
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#importExportButton").click();
  const downloadPromise = liaPage.waitForEvent("download");
  await liaPage.locator("#exportConfigButton").click();
  const exported = JSON.parse(require("node:fs").readFileSync(await (await downloadPromise).path(), "utf8"));
  await expect.poll(() => dialogs).toEqual(["1 profile could not be read and is not in this backup."]);
  expect(exported.profiles.map((profile) => profile.id)).toEqual([first]);

  dialogs.length = 0;
  await liaPage.evaluate((id) => switchProfile(id), second);
  expect(dialogs).toEqual(["Lia could not open this profile. Its saved data may be damaged."]);
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(first);
  expect(await liaPage.evaluate(async () => (await chrome.storage.local.get("liaActiveProfileId:v1"))["liaActiveProfileId:v1"])).toBe(first);
});
