const { test, expect } = require("./fixtures.cjs");
const { revealControls } = require("./page-helpers.cjs");

// Unnamed profiles, which show their place in the list, and numbered copies.
test.use({ seedShortcuts: true });

const waitForLia = (page) => page.locator("#controlBar:not(.is-loading)").waitFor();

async function openLia(context, extensionId) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/newtab.html`);
  await waitForLia(page);
  return page;
}

async function openProfiles(page) {
  await page.evaluate(() => {
    state.profilesEnabled = true;
    updateProfilesVisibility();
  });
  await revealControls(page);
  if (await page.locator("#profilesMenu").isHidden()) await page.locator("#profilesButton").click();
}

const addProfiles = (page, count) => page.evaluate(async (total) => {
  await storageSet(PROFILES_ENABLED_KEY, true);
  for (let index = 0; index < total; index += 1) await handleAddProfile();
}, count);

const shownNames = (page) => page.locator("#profilesList .profile-row-name").allTextContents();

// Each stored profile's marker, in the record and in the index.
const storedMarkers = (page) => page.evaluate(async () => {
  const index = await storageGet(PROFILES_INDEX_KEY);
  const records = await storageGetItems(index.map((entry) => profileRecordKey(entry.id)));
  return index.map((entry) => {
    const record = records[profileRecordKey(entry.id)];
    if (record.unnamed !== entry.unnamed || !record.name.trim() || !entry.name.trim()) return "mismatch";
    return entry.unnamed === true;
  });
});

test("unnamed profiles follow their place through adding, deleting, reordering, and a reload", async ({ liaPage }) => {
  await addProfiles(liaPage, 3);
  await openProfiles(liaPage);
  expect(await shownNames(liaPage)).toEqual(["Default", "Profile 2", "Profile 3", "Profile 4"]);
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 4");

  await liaPage.getByRole("button", { name: "Delete Profile 2", exact: true }).click();
  await expect(liaPage.locator("#profileDeleteName")).toHaveText("Profile 2");
  await liaPage.locator("#confirmProfileDeleteButton").click();
  await expect(liaPage.locator("#profileDeleteDialog")).toBeHidden();
  await openProfiles(liaPage);
  expect(await shownNames(liaPage)).toEqual(["Default", "Profile 2", "Profile 3"]);
  // The open profile moved up a place, so its settings heading follows.
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 3");
  await expect(liaPage.locator("#profileSettingsName")).toHaveText("Profile 3");

  await liaPage.evaluate(() => reorderProfiles(state.activeProfileId, state.profiles[0].id));
  expect(await shownNames(liaPage)).toEqual(["Profile 1", "Default", "Profile 3"]);
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 1");

  await liaPage.evaluate(() => handleAddProfile());
  await liaPage.reload();
  await waitForLia(liaPage);
  await openProfiles(liaPage);
  expect(await shownNames(liaPage)).toEqual(["Profile 1", "Default", "Profile 3", "Profile 4"]);
  expect(await storedMarkers(liaPage)).toEqual([true, false, true, true]);
});

test("a name is permanent once saved, and an empty one keeps the profile unnamed", async ({ liaPage }) => {
  await addProfiles(liaPage, 2);
  await openProfiles(liaPage);
  const input = liaPage.locator(".profile-rename-input");
  const rename = (name) => liaPage.getByRole("button", { name: `Rename ${name}`, exact: true }).click();

  await rename("Profile 3");
  await expect(input).toHaveValue("");
  await expect(input).toHaveAttribute("placeholder", "Profile 3");
  await input.press("Enter");
  await expect(input).toHaveCount(0);
  expect(await storedMarkers(liaPage)).toEqual([false, true, true]);

  // The same text as the placeholder still counts as a chosen name.
  await rename("Profile 3");
  await input.fill("Profile 3");
  await input.press("Enter");
  await expect(input).toHaveCount(0);
  expect(await storedMarkers(liaPage)).toEqual([false, true, false]);

  await rename("Profile 3");
  await expect(input).toHaveValue("Profile 3");
  await input.fill("Profile 7");
  await input.press("Enter");
  await expect(input).toHaveCount(0);
  await liaPage.evaluate(() => handleDeleteProfile(state.profiles[1].id));
  await liaPage.reload();
  await waitForLia(liaPage);
  await openProfiles(liaPage);
  expect(await shownNames(liaPage)).toEqual(["Default", "Profile 7"]);
});

test("naming the open profile in one tab does not block a save in another", async ({ context, extensionId, liaPage }) => {
  await addProfiles(liaPage, 1);
  const otherTab = await openLia(context, extensionId);
  const messages = [];
  otherTab.on("dialog", (dialog) => { messages.push(dialog.message()); void dialog.accept(); });
  expect(await otherTab.evaluate(() => state.activeProfile.unnamed)).toBe(true);

  await liaPage.evaluate(() => renameProfile(state.activeProfileId, "Profile 2"));
  await expect.poll(() => otherTab.evaluate(() => state.activeProfile.unnamed)).toBeUndefined();
  await otherTab.evaluate(async () => {
    state.settings.iconSize = 80;
    await saveSettings();
  });
  expect(messages).toEqual([]);
  expect(await storedMarkers(liaPage)).toEqual([false, false]);
});

test("unnamed profiles survive a configuration export and import, and a single profile's", async ({ liaPage }) => {
  await addProfiles(liaPage, 2);
  const result = await liaPage.evaluate(async () => {
    const files = [];
    const messages = [];
    const original = { downloadExport, alert: globalThis.alert, confirm: globalThis.confirm };
    downloadExport = (payload, filename) => files.push({ payload: JSON.parse(JSON.stringify(payload)), filename });
    globalThis.alert = (message) => messages.push(message);
    globalThis.confirm = () => true;
    const importFile = async (kind, payload) => {
      importKind = kind;
      await handleImportFile(new File([JSON.stringify(payload)], "synthetic.json", { type: "application/json" }));
    };
    const shown = () => state.profiles.map((profile) => profileDisplayName(profile));
    try {
      // The stored name was "Profile 3"; the shown one is now "Profile 2".
      await handleDeleteProfile(state.profiles[1].id);
      await exportConfig();
      await exportProfile();
      const [config, single] = files;
      await importFile("config", config.payload);
      const afterConfig = shown();
      await importFile("profile", single.payload);
      const older = structuredClone(config.payload);
      for (const profile of older.profiles) delete profile.unnamed;
      const afterProfile = shown();
      const markers = state.profiles.map((profile) => profile.unnamed === true);
      await importFile("config", older);
      return {
        names: config.payload.profiles.map(({ name, unnamed }) => [name, unnamed]),
        filename: single.filename, afterConfig, afterProfile, markers, messages,
        olderMarkers: state.profiles.map((profile) => profile.unnamed === true)
      };
    } finally {
      downloadExport = original.downloadExport;
      globalThis.alert = original.alert;
      globalThis.confirm = original.confirm;
    }
  });
  expect(result).toEqual({
    names: [["Default", undefined], ["Profile 2", true]],
    filename: "Profile-2-lia-profile.json",
    afterConfig: ["Default", "Profile 2"],
    afterProfile: ["Default", "Profile 2", "Profile 3"],
    markers: [false, true, true],
    messages: ["Configuration imported.", 'Profile "Profile 3" imported.', "Configuration imported."],
    olderMarkers: [false, false]
  });
});

test("profile copies are numbered and take a real name from an unnamed profile", async ({ liaPage }) => {
  await addProfiles(liaPage, 1);
  await liaPage.evaluate(async () => {
    await handleDuplicateProfile(state.profiles[1].id);
    await handleDuplicateProfile(state.activeProfileId);
    await handleDuplicateProfile(state.profiles[1].id);
  });
  await openProfiles(liaPage);
  expect(await shownNames(liaPage)).toEqual(["Default", "Profile 2", "Profile 2 copy 3", "Profile 2 copy", "Profile 2 copy 2"]);
  expect(await storedMarkers(liaPage)).toEqual([false, true, false, false, false]);
});

test("Copy to names an unnamed profile by its place, in the menu and the result", async ({ liaPage }) => {
  await addProfiles(liaPage, 2);
  await liaPage.evaluate(async () => {
    await handleDeleteProfile(state.profiles[1].id);
    await switchProfile(state.profiles[0].id);
    state.profilesEnabled = true;
    updateProfilesVisibility();
    openEditor(state.tiles[0]);
  });
  await liaPage.locator("#copyTileButton").click();
  await expect(liaPage.locator("#copyToMenu .copy-to-option")).toHaveText(["Profile 2"]);
  await liaPage.locator("#copyToMenu .copy-to-option").click();
  await expect(liaPage.locator("#profileCopyMessage")).toContainText("Profile 2");
});

test("an open delete dialog and Copy to menu keep naming the right profile when another tab changes the list", async ({
  context, extensionId, liaPage
}) => {
  await addProfiles(liaPage, 3);
  const ids = await liaPage.evaluate(async () => {
    await switchProfile(state.profiles[0].id);
    return state.profiles.map((profile) => profile.id);
  });
  const otherTab = await openLia(context, extensionId);

  await otherTab.evaluate((id) => openProfileDeleteDialog(id), ids[2]);
  await expect(otherTab.locator("#profileDeleteName")).toHaveText("Profile 3");
  await liaPage.evaluate((id) => handleDeleteProfile(id), ids[1]);
  await expect(otherTab.locator("#profileDeleteName")).toHaveText("Profile 2");
  await otherTab.locator("[data-close-profile-delete]").click();

  await otherTab.evaluate(() => openEditor(state.tiles[0]));
  await otherTab.locator("#copyTileButton").click();
  const option = (id) => otherTab.locator(`#copyToMenu .copy-to-option[data-profile-id="${id}"]`);
  await expect(option(ids[2])).toHaveText("Profile 2");
  await liaPage.evaluate(([dragged, target]) => reorderProfiles(dragged, target), [ids[2], ids[3]]);
  await expect(option(ids[2])).toHaveText("Profile 3");
  await expect(option(ids[3])).toHaveText("Profile 2");
  await option(ids[2]).click();
  await expect(otherTab.locator("#profileCopyMessage")).toContainText("Profile 3");
});

test("shortcut copies are numbered against the open profile", async ({ liaPage }) => {
  const titles = await liaPage.evaluate(async () => {
    const duplicate = async (title) => {
      openEditor(state.tiles.find((tile) => tile.title === title));
      await handleDuplicate();
    };
    const [original] = state.tiles;
    await duplicate(original.title);
    await duplicate(original.title);
    await duplicate(`${original.title} copy`);
    return { original: original.title, copies: state.tiles.slice(-3).map((tile) => tile.title) };
  });
  expect(titles.copies).toEqual([1, 2, 3].map((number) => `${titles.original} copy${number === 1 ? "" : ` ${number}`}`));
});
