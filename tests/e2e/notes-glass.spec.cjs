const { test, expect } = require("./fixtures.cjs");

async function enableNotes(page) {
  await page.locator("#widgetsButton").click();
  await page.locator(".settings-row").filter({ hasText: "Notes" }).locator("label.switch").click();
  await expect(page.locator("#notesWidget")).toBeVisible();
}

async function selectBackground(page, name) {
  await page.locator("#notesConfigButton").click();
  await page.locator("#notesConfigDialog").getByRole("radio", { name, exact: true }).check();
}

async function selectStyle(page, name) {
  await page.locator("#settingsButton").click();
  await page.getByRole("radio", { name, exact: true }).check();
  await expect.poll(() => page.evaluate(() => state.activeProfile.settings.glassMode)).toBe(name.toLowerCase());
  await page.keyboard.press("Escape");
}

test("Notes Auto follows Style and theme while Custom stays solid and retains its color", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "light" });
  await enableNotes(liaPage);
  const widget = liaPage.locator("#notesWidget");
  await expect(widget).toHaveCSS("background-color", "rgb(242, 228, 184)");
  await liaPage.locator("#notesInput").fill("A note to keep\nSecond line");
  await selectBackground(liaPage, "Custom");
  await liaPage.locator("#notesCustomColorInput").fill("#204060");
  await liaPage.locator("#saveNotesConfigButton").click();
  await selectStyle(liaPage, "Glass");
  await expect(widget).toHaveCSS("background-color", "rgb(32, 64, 96)");
  await expect(widget).toHaveCSS("backdrop-filter", "none");
  await liaPage.emulateMedia({ colorScheme: "dark" });
  await expect(widget).toHaveCSS("background-color", "rgb(32, 64, 96)");
  await selectBackground(liaPage, "Auto");
  await expect(liaPage.locator("#notesConfigDialog").getByRole("radio")).toHaveCount(2);
  await expect(liaPage.locator("#notesCustomColorField")).toBeHidden();
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(widget).toHaveCSS("background-color", "rgba(31, 36, 45, 0.62)");
  await expect(widget).toHaveCSS("backdrop-filter", "blur(28px)");
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(widget).toHaveAttribute("data-background", "glass");
  await expect(liaPage.locator("#notesInput")).toHaveValue("A note to keep\nSecond line");
  await liaPage.emulateMedia({ colorScheme: "light" });
  await expect(widget).toHaveCSS("background-color", "rgba(233, 237, 241, 0.62)");
  await selectStyle(liaPage, "Opaque");
  await expect(widget).toHaveCSS("background-color", "rgb(242, 228, 184)");
  await expect(widget).toHaveCSS("backdrop-filter", "none");
  await liaPage.emulateMedia({ colorScheme: "dark" });
  await expect(widget).toHaveCSS("background-color", "rgba(31, 36, 45, 0.94)");
  await selectBackground(liaPage, "Custom");
  await expect(liaPage.locator("#notesCustomColorInput")).toHaveValue("#204060");
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(widget).toHaveCSS("background-color", "rgb(32, 64, 96)");
  await expect(liaPage.locator("#notesInput")).toHaveValue("A note to keep\nSecond line");
});

test("Notes background keyboard selection cancels without changing Auto", async ({ liaPage }) => {
  await enableNotes(liaPage);
  await liaPage.locator("#notesConfigButton").click();
  const dialog = liaPage.locator("#notesConfigDialog");
  await dialog.getByRole("radio", { name: "Auto", exact: true }).focus();
  await liaPage.keyboard.press("ArrowRight");
  await expect(dialog.getByRole("radio", { name: "Custom", exact: true })).toBeChecked();
  await expect(liaPage.locator("#notesCustomColorField")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(liaPage.locator("#notesWidget")).toHaveAttribute("data-background", "default");
  await expect(liaPage.locator("#notesConfigButton")).toBeFocused();
  await liaPage.locator("#notesConfigButton").click();
  await expect(dialog.getByRole("radio", { name: "Auto", exact: true })).toBeChecked();
});

test("a failed Notes Auto save preserves Custom and an unsaved draft", async ({ liaPage }) => {
  await enableNotes(liaPage);
  await selectBackground(liaPage, "Custom");
  await liaPage.locator("#notesCustomColorInput").fill("#204060");
  await liaPage.locator("#saveNotesConfigButton").click();
  await selectStyle(liaPage, "Glass");
  const result = await liaPage.evaluate(async () => {
    state.notesDraft = "An unsaved draft";
    state.notesDraftRevision++;
    notesInput.value = state.notesDraft;
    openNotesConfigDialog();
    notesColorModeInputs.find(input => input.value === "default").checked = true;
    const original = saveProfileRecord;
    saveProfileRecord = async () => { throw new Error("Injected save failure"); };
    let failed = false;
    try { await handleNotesConfigSave({ preventDefault() {} }); }
    catch { failed = true; }
    finally { saveProfileRecord = original; }
    const stored = await storageGet(profileRecordKey(state.activeProfileId));
    return { failed, stored: stored.notesWidget.colorMode, committed: state.activeProfile.notesWidget.colorMode,
      live: state.notesWidget.colorMode, draft: notesInput.value, visible: notesWidgetElement.dataset.background };
  });
  expect(result).toEqual({ failed: true, stored: "custom", committed: "custom", live: "custom",
    draft: "An unsaved draft", visible: "custom" });
  await liaPage.locator("#notesConfigDialog").getByRole("radio", { name: "Auto", exact: true }).check();
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesWidget")).toHaveAttribute("data-background", "glass");
  await expect(liaPage.locator("#notesInput")).toHaveValue("An unsaved draft");
});

test("Notes Auto matches Search glass in both themes and follows Opaque style", async ({ liaPage }) => {
  await enableNotes(liaPage);
  for (const colorScheme of ["light", "dark"]) {
    await liaPage.emulateMedia({ colorScheme });
    await selectStyle(liaPage, "Glass");
    await liaPage.locator("#notesConfigButton").blur();
    const matches = await liaPage.evaluate(() => {
      const notes = getComputedStyle(notesWidgetElement);
      const search = getComputedStyle(document.querySelector(".search-widget-form"));
      const properties = ["backgroundColor", "color", "borderColor", "boxShadow", "backdropFilter"];
      return {
        surfaces: properties.map(property => ({ property, notes: notes[property], search: search[property] })),
        notesPlaceholder: getComputedStyle(notesInput, "::placeholder").color,
        searchPlaceholder: getComputedStyle(document.querySelector(".search-widget-input"), "::placeholder").color
      };
    });
    for (const { property, notes, search } of matches.surfaces) expect(notes, property).toBe(search);
    expect(matches.notesPlaceholder).toBe(matches.searchPlaceholder);
    await selectStyle(liaPage, "Opaque");
    await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color",
      colorScheme === "dark" ? "rgba(31, 36, 45, 0.94)" : "rgb(242, 228, 184)");
  }
});

test("a failed Style save restores Notes Auto without replacing its draft", async ({ liaPage }) => {
  await enableNotes(liaPage);
  const result = await liaPage.evaluate(async () => {
    state.notesDraft = "Keep this unsaved draft";
    state.notesDraftRevision++;
    notesInput.value = state.notesDraft;
    const original = saveProfileRecord;
    saveProfileRecord = async () => { throw new Error("Injected Style save failure"); };
    state.settings.glassMode = "glass";
    applyGlassMode();
    const preview = notesWidgetElement.dataset.background;
    let failed = false;
    try { await saveSettings(); } catch { failed = true; } finally { saveProfileRecord = original; }
    return { failed, preview, restored: notesWidgetElement.dataset.background,
      style: state.settings.glassMode, committed: state.activeProfile.settings.glassMode, draft: notesInput.value };
  });
  expect(result).toEqual({ failed: true, preview: "glass", restored: "default", style: "opaque",
    committed: "opaque", draft: "Keep this unsaved draft" });
});

test("former Glass records and v2 imports adopt Auto without losing their custom color", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    const profile = structuredClone(state.activeProfile);
    profile.notesWidget.colorMode = "glass";
    profile.notesWidget.customColor = "#204060";
    await storageSetItems({ [profileRecordKey(profile.id)]: profile, [HOT_PROFILE_RECORD_KEY]: profile });
  });
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await liaPage.evaluate(() => openNotesConfigDialog());
  await expect(liaPage.locator("#notesConfigDialog").getByRole("radio", { name: "Auto", exact: true })).toBeChecked();
  await expect(liaPage.locator("#notesCustomColorInput")).toHaveValue("#204060");
  const imported = await liaPage.evaluate(async () => {
    const profiles = structuredClone(await loadAllProfileRecords());
    profiles[0].notesWidget.colorMode = "glass";
    const validated = validateConfigExport({ format: EXPORT_FORMAT, version: EXPORT_VERSION, type: "config",
      assets: [], profiles, activeProfileId: state.activeProfileId });
    await applyImportedConfig(validated);
    return { mode: state.notesWidget.colorMode, color: state.notesWidget.customColor };
  });
  expect(imported).toEqual({ mode: "default", color: "#204060" });
});

test("onboarding Style preview updates Notes Auto and restores its unsaved draft", async ({ liaPage }) => {
  await enableNotes(liaPage);
  const result = await liaPage.evaluate(() => {
    state.notesDraft = "Keep this preview draft";
    state.notesDraftRevision++;
    notesInput.value = state.notesDraft;
    onboardingDraft = { settings: { ...state.settings, theme: "dark", glassMode: "glass" },
      notesWidget: { ...state.notesWidget }, searchWidget: { ...state.searchWidget }, profilesEnabled: state.profilesEnabled };
    try {
      applyOnboardingPreviewPresentation();
      const preview = { mode: notesWidgetElement.dataset.background, background: getComputedStyle(notesWidgetElement).backgroundColor };
      restoreCommittedOnboardingPresentation();
      return { preview, restored: notesWidgetElement.dataset.background, draft: notesInput.value };
    } finally { onboardingDraft = null; }
  });
  expect(result).toEqual({ preview: { mode: "glass", background: "rgba(31, 36, 45, 0.62)" },
    restored: "default", draft: "Keep this preview draft" });
});

test("dark Opaque Notes matches Search while light paper and Custom remain distinct", async ({ liaPage }) => {
  await enableNotes(liaPage);
  await liaPage.emulateMedia({ colorScheme: "dark" });
  await expect(liaPage.locator("#notesWidget")).toHaveAttribute("data-background", "opaque");
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgba(31, 36, 45, 0.94)");
  await liaPage.locator("#notesConfigButton").blur();
  const matches = await liaPage.evaluate(() => {
    const notes = getComputedStyle(notesWidgetElement);
    const search = getComputedStyle(document.querySelector(".search-widget-form"));
    const properties = ["backgroundColor", "color", "borderColor", "boxShadow", "backdropFilter"];
    return properties.map(property => ({ property, notes: notes[property], search: search[property] }));
  });
  for (const { property, notes, search } of matches) expect(notes, property).toBe(search);
  await liaPage.locator("#settingsButton").click();
  await liaPage.getByRole("radio", { name: "Light", exact: true }).check();
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(242, 228, 184)");
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("backdrop-filter", "none");
  await liaPage.getByRole("radio", { name: "Dark", exact: true }).check();
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgba(31, 36, 45, 0.94)");
  await liaPage.keyboard.press("Escape");
  await selectBackground(liaPage, "Custom");
  await liaPage.locator("#notesCustomColorInput").fill("#204060");
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(32, 64, 96)");
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("backdrop-filter", "none");
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(32, 64, 96)");
});
