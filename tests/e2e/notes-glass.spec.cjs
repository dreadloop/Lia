const { test, expect } = require("./fixtures.cjs");

// Glass paints its tint as the top background layer, over the grain tile.
function glassTint(rgba) {
  const color = rgba.replace(/[().]/g, "\\$&");
  return new RegExp(`^linear-gradient\\(${color}, ${color}\\), url\\("data:image/png;base64,`);
}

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
  await expect(widget).toHaveCSS("background-color", "rgb(238, 241, 244)");
  await liaPage.locator("#notesInput").fill("A note to keep\nSecond line");
  await selectBackground(liaPage, "Custom");
  await liaPage.locator("#notesCustomColorInput").fill("#204060");
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesConfigDialog")).toBeHidden();
  await selectStyle(liaPage, "Glass");
  await expect(widget).toHaveCSS("background-color", "rgb(32, 64, 96)");
  await expect(widget).toHaveCSS("backdrop-filter", "none");
  await liaPage.emulateMedia({ colorScheme: "dark" });
  await expect(widget).toHaveCSS("background-color", "rgb(32, 64, 96)");
  await selectBackground(liaPage, "Auto");
  await expect(liaPage.locator("#notesConfigDialog").getByRole("group", { name: "Background" }).getByRole("radio")).toHaveCount(3);
  await expect(liaPage.locator("#notesCustomColorField")).toBeHidden();
  await liaPage.locator("#saveNotesConfigButton").click();
  // The dialog previews colors before the write finishes; it closes on commit.
  await expect(liaPage.locator("#notesConfigDialog")).toBeHidden();
  await expect(widget).toHaveCSS("background-image", glassTint("rgba(28, 28, 28, 0.8)"));
  await expect(widget).toHaveCSS("backdrop-filter", "blur(40px) saturate(1.5)");
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(widget).toHaveAttribute("data-background", "glass");
  await expect(liaPage.locator("#notesInput")).toHaveValue("A note to keep\nSecond line");
  await liaPage.emulateMedia({ colorScheme: "light" });
  await expect(widget).toHaveCSS("background-image", glassTint("rgba(233, 237, 241, 0.8)"));
  await selectStyle(liaPage, "Opaque");
  await expect(widget).toHaveCSS("background-color", "rgb(238, 241, 244)");
  await expect(widget).toHaveCSS("backdrop-filter", "none");
  await liaPage.emulateMedia({ colorScheme: "dark" });
  await expect(widget).toHaveCSS("background-color", "rgb(32, 32, 32)");
  await expect(widget).toHaveCSS("backdrop-filter", "none");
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
  await expect(dialog.getByRole("radio", { name: "Yellow", exact: true })).toBeChecked();
  await expect(liaPage.locator("#notesWidget")).toHaveAttribute("data-background", "yellow");
  await expect(liaPage.locator("#notesCustomColorField")).toBeHidden();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(liaPage.locator("#notesWidget")).toHaveAttribute("data-background", "opaque");
  await expect(liaPage.locator("#notesConfigButton")).toBeFocused();
  await liaPage.locator("#notesConfigButton").click();
  await expect(dialog.getByRole("radio", { name: "Auto", exact: true })).toBeChecked();
});

test("Notes appearance previews without saving and dismissal restores the saved background", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "light" });
  await enableNotes(liaPage);
  await liaPage.locator("#notesInput").fill("Keep this note");
  const widget = liaPage.locator("#notesWidget");
  const dialog = liaPage.locator("#notesConfigDialog");
  await selectBackground(liaPage, "Custom");
  await liaPage.locator("#notesCustomColorInput").fill("#204060");
  await expect(widget).toHaveCSS("background-color", "rgb(32, 64, 96)");
  await expect(widget).toHaveCSS("color", "rgb(242, 242, 242)");
  const committed = await liaPage.evaluate(async () => ({
    live: state.notesWidget.colorMode,
    committed: state.activeProfile.notesWidget.colorMode,
    stored: (await storageGet(profileRecordKey(state.activeProfileId))).notesWidget.colorMode
  }));
  expect(committed).toEqual({ live: "default", committed: "default", stored: "default" });
  await dialog.getByRole("radio", { name: "Yellow", exact: true }).check();
  await expect(widget).toHaveAttribute("data-background", "yellow");
  await dialog.getByRole("radio", { name: "Custom", exact: true }).check();
  await expect(widget).toHaveCSS("background-color", "rgb(32, 64, 96)");
  await liaPage.keyboard.press("Escape");
  await expect(widget).toHaveAttribute("data-background", "opaque");
  await expect(liaPage.locator("#notesInput")).toHaveValue("Keep this note");

  await selectBackground(liaPage, "Custom");
  await liaPage.locator("#notesCustomColorInput").fill("#204060");
  await liaPage.locator("#saveNotesConfigButton").click();
  await selectBackground(liaPage, "Auto");
  await expect(widget).toHaveAttribute("data-background", "opaque");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(widget).toHaveCSS("background-color", "rgb(32, 64, 96)");
  await liaPage.reload();
  await expect(widget).toHaveCSS("background-color", "rgb(32, 64, 96)");
  await expect(liaPage.locator("#notesInput")).toHaveValue("Keep this note");
});

for (const [name, mode] of [["Auto", "default"], ["Yellow", "yellow"]]) {
  test(`a failed Notes ${name} save preserves Custom and an unsaved draft`, async ({ liaPage }) => {
    await enableNotes(liaPage);
    await selectBackground(liaPage, "Custom");
    await liaPage.locator("#notesCustomColorInput").fill("#204060");
    await liaPage.locator("#saveNotesConfigButton").click();
    // The dialog returns focus to Notes as it closes, which would close a
    // settings flyout opened before then.
    await expect(liaPage.locator("#notesConfigDialog")).toBeHidden();
    await selectStyle(liaPage, "Glass");
    const result = await liaPage.evaluate(async (mode) => {
      state.notesDraft = "An unsaved draft";
      state.notesDraftRevision++;
      notesInput.value = state.notesDraft;
      openNotesConfigDialog();
      notesColorModeInputs.find(input => input.value === mode).checked = true;
      const original = saveProfileRecord;
      saveProfileRecord = async () => { throw new Error("Injected save failure"); };
      let failed = false;
      try { await handleNotesConfigSave({ preventDefault() {} }); }
      catch { failed = true; }
      finally { saveProfileRecord = original; }
      const stored = await storageGet(profileRecordKey(state.activeProfileId));
      return { failed, stored: stored.notesWidget.colorMode, committed: state.activeProfile.notesWidget.colorMode,
        live: state.notesWidget.colorMode, draft: notesInput.value, visible: notesWidgetElement.dataset.background };
    }, mode);
    expect(result).toEqual({ failed: true, stored: "custom", committed: "custom", live: "custom",
      draft: "An unsaved draft", visible: "custom" });
    await liaPage.locator("#notesConfigDialog").getByRole("radio", { name, exact: true }).check();
    await liaPage.locator("#saveNotesConfigButton").click();
    await expect(liaPage.locator("#notesWidget")).toHaveAttribute("data-background", mode === "default" ? "glass" : "yellow");
    await expect(liaPage.locator("#notesInput")).toHaveValue("An unsaved draft");
  });

}

test("Notes Auto matches Search glass in both themes and follows Opaque style", async ({ liaPage }) => {
  await enableNotes(liaPage);
  for (const colorScheme of ["light", "dark"]) {
    await liaPage.emulateMedia({ colorScheme });
    await selectStyle(liaPage, "Glass");
    await liaPage.locator("#notesConfigButton").blur();
    const matches = await liaPage.evaluate(() => {
      const notes = getComputedStyle(notesWidgetElement);
      const search = getComputedStyle(document.querySelector(".search-widget-form"));
      const control = getComputedStyle(document.querySelector("#controlBar"));
      const properties = ["backgroundColor", "color", "borderColor", "boxShadow", "backdropFilter"];
      return {
        surfaces: properties.map(property => ({ property, notes: notes[property], search: search[property], control: control[property] })),
        notesPlaceholder: getComputedStyle(notesInput, "::placeholder").color,
        searchPlaceholder: getComputedStyle(document.querySelector(".search-widget-input"), "::placeholder").color
      };
    });
    for (const { property, notes, search, control } of matches.surfaces) {
      expect(notes, property).toBe(search);
      expect(control, property).toBe(search);
    }
    await expect(liaPage.locator("#notesWidget")).toHaveCSS("backdrop-filter", "blur(40px) saturate(1.5)");
    const shadow = matches.surfaces.find(({ property }) => property === "boxShadow").notes;
    expect(shadow).toContain("12px 28px -18px");
    await liaPage.locator(".search-widget-input").focus();
    await expect(liaPage.locator(".search-widget-form")).toHaveCSS("box-shadow", shadow);
    await liaPage.locator("#notesInput").focus();
    await expect(liaPage.locator("#notesWidget")).toHaveCSS("box-shadow", shadow);
    expect(matches.notesPlaceholder).toBe(matches.searchPlaceholder);
    await selectStyle(liaPage, "Opaque");
    await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color",
      colorScheme === "dark" ? "rgb(32, 32, 32)" : "rgb(238, 241, 244)");
    await expect(liaPage.locator("#controlBar")).toHaveCSS("backdrop-filter", "none");
    await expect(liaPage.locator("#controlBar")).toHaveCSS("border-color",
      colorScheme === "dark" ? "rgba(255, 255, 255, 0.07)" : "rgba(39, 48, 61, 0.11)");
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
  expect(result).toEqual({ failed: true, preview: "glass", restored: "opaque", style: "opaque",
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
      const preview = { mode: notesWidgetElement.dataset.background, background: getComputedStyle(notesWidgetElement).backgroundImage.split(", url(")[0] };
      restoreCommittedOnboardingPresentation();
      return { preview, restored: notesWidgetElement.dataset.background, style: document.documentElement.dataset.glass, draft: notesInput.value };
    } finally { onboardingDraft = null; }
  });
  expect(result).toEqual({ preview: { mode: "glass", background: "linear-gradient(rgba(28, 28, 28, 0.8), rgba(28, 28, 28, 0.8))" },
    restored: "opaque", style: "opaque", draft: "Keep this preview draft" });
});

test("Opaque Notes matches Search in both themes while Custom remains solid", async ({ liaPage }) => {
  await enableNotes(liaPage);
  await liaPage.emulateMedia({ colorScheme: "dark" });
  await expect(liaPage.locator("#notesWidget")).toHaveAttribute("data-background", "opaque");
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(32, 32, 32)");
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
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(238, 241, 244)");
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("backdrop-filter", "none");
  await liaPage.getByRole("radio", { name: "Dark", exact: true }).check();
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(32, 32, 32)");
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

test("Glass and Opaque share outlines and elevation across shared surfaces", async ({ liaPage }) => {
  await enableNotes(liaPage);
  const readSurfaces = () => liaPage.evaluate(() => [
    "#controlBar", ".search-widget-form", "#notesWidget", "#settingsMenu",
    ".search-provider-menu", "#notesConfigDialog", "#tileDialog"
  ].map(selector => {
    const style = getComputedStyle(document.querySelector(selector));
    return { selector, border: style.borderColor, shadow: style.boxShadow };
  }));
  for (const colorScheme of ["light", "dark"]) {
    await liaPage.emulateMedia({ colorScheme });
    await selectStyle(liaPage, "Glass");
    const glass = await readSurfaces();
    await selectStyle(liaPage, "Opaque");
    expect(await readSurfaces()).toEqual(glass);
  }
});

test("raised controls sit above their track in every theme and style", async ({ liaPage }) => {
  const expected = {
    light: { Glass: "rgba(255, 255, 255, 0.6)", Opaque: "rgb(250, 251, 252)" },
    dark: { Glass: "rgba(255, 255, 255, 0.06)", Opaque: "rgb(44, 44, 44)" }
  };
  // A selected segment lifts further than a button, most of all in dark.
  const selectedFill = {
    light: { Glass: "rgba(255, 255, 255, 0.75)", Opaque: "rgb(250, 251, 252)" },
    dark: { Glass: "rgba(255, 255, 255, 0.12)", Opaque: "rgb(53, 53, 53)" }
  };
  for (const colorScheme of ["light", "dark"]) {
    await liaPage.emulateMedia({ colorScheme });
    for (const style of ["Glass", "Opaque"]) {
      await selectStyle(liaPage, style);
      await expect(liaPage.locator("#settingsButton")).toHaveCSS("background-color", expected[colorScheme][style]);
      const selected = liaPage.locator(".search-widget-mode[aria-pressed=\"true\"]");
      await expect(selected).toHaveCSS("background-color", selectedFill[colorScheme][style]);
      await expect(liaPage.locator('#settingsMenu input[name="glassMode"]:checked + span'))
        .toHaveCSS("background-color", selectedFill[colorScheme][style]);
      expect(await selected.evaluate(node => getComputedStyle(node).boxShadow)).not.toContain("inset");
      // The editor's icon buttons sit over artwork, so they stay solid in Glass too.
      await expect(liaPage.locator("#dialogIconActionButton")).toHaveCSS("background-color",
        expected[colorScheme].Opaque);
    }
  }
});

test("Yellow is pale in light, a richer sticky-note yellow in dark, and survives reload and v2 transfer", async ({ liaPage }) => {
  await enableNotes(liaPage);
  await liaPage.locator("#notesInput").fill("Keep this yellow note");
  await selectBackground(liaPage, "Custom");
  await liaPage.locator("#notesCustomColorInput").fill("#204060");
  await liaPage.locator("#saveNotesConfigButton").click();
  await selectBackground(liaPage, "Yellow");
  await expect(liaPage.locator("#notesCustomColorField")).toBeHidden();
  await liaPage.locator("#saveNotesConfigButton").click();
  const yellows = { light: "rgb(240, 219, 158)", dark: "rgb(236, 207, 112)" };
  for (const colorScheme of ["light", "dark"]) {
    await liaPage.emulateMedia({ colorScheme });
    for (const style of ["Glass", "Opaque"]) {
      await selectStyle(liaPage, style);
      await expect(liaPage.locator("#notesWidget")).toHaveAttribute("data-background", "yellow");
      await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", yellows[colorScheme]);
      await expect(liaPage.locator("#notesWidget")).toHaveCSS("backdrop-filter", "none");
      await expect(liaPage.locator("#notesWidget")).toHaveCSS("color", "rgb(59, 46, 24)");
      await expect(liaPage.locator("#notesInput")).toHaveValue("Keep this yellow note");
    }
  }
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", yellows.dark);
  const transferred = await liaPage.evaluate(async () => {
    await flushNotesDraft();
    const profiles = structuredClone(await loadAllProfileRecords());
    const validated = validateConfigExport({ format: EXPORT_FORMAT, version: EXPORT_VERSION, type: "config",
      assets: [], profiles, activeProfileId: state.activeProfileId });
    await applyImportedConfig(validated);
    return { mode: state.notesWidget.colorMode, custom: state.notesWidget.customColor, text: state.notesWidget.text };
  });
  expect(transferred).toEqual({ mode: "yellow", custom: "#204060", text: "Keep this yellow note" });
  await selectBackground(liaPage, "Custom");
  await expect(liaPage.locator("#notesCustomColorInput")).toHaveValue("#204060");
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(32, 64, 96)");
});

test("Yellow follows theme changes and onboarding previews without replacing drafts", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "light" });
  await enableNotes(liaPage);
  await selectBackground(liaPage, "Yellow");
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesConfigDialog")).toBeHidden();
  const preview = await liaPage.evaluate(() => {
    state.notesDraft = "Keep this unsaved yellow draft";
    state.notesDraftRevision++;
    notesInput.value = state.notesDraft;
    onboardingDraft = { settings: { ...state.settings, theme: "dark", glassMode: "glass" },
      notesWidget: { ...state.notesWidget }, searchWidget: { ...state.searchWidget }, profilesEnabled: state.profilesEnabled };
    try {
      applyOnboardingPreviewPresentation();
      const dark = getComputedStyle(notesWidgetElement).backgroundColor;
      restoreCommittedOnboardingPresentation();
      return { dark, restored: getComputedStyle(notesWidgetElement).backgroundColor, draft: notesInput.value };
    } finally { onboardingDraft = null; }
  });
  expect(preview).toEqual({ dark: "rgb(236, 207, 112)", restored: "rgb(240, 219, 158)",
    draft: "Keep this unsaved yellow draft" });
  await liaPage.evaluate(() => setTheme("dark"));
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(236, 207, 112)");
  await liaPage.emulateMedia({ colorScheme: "dark" });
  await liaPage.evaluate(() => setTheme("light"));
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(240, 219, 158)");
  await liaPage.evaluate(() => setTheme("auto"));
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(236, 207, 112)");
  await expect(liaPage.locator("#notesInput")).toHaveValue("Keep this unsaved yellow draft");
});

test("every Notes background shares one outline in both themes", async ({ liaPage }) => {
  await enableNotes(liaPage);
  await selectStyle(liaPage, "Glass");
  const readRim = () => liaPage.locator("#notesWidget").evaluate(node => {
    const style = getComputedStyle(node);
    return { border: style.borderColor, shadow: style.boxShadow };
  });
  const backgrounds = [["Auto"], ["Yellow"], ["Custom", "#204060"], ["Custom", "#b9cbb0"]];
  for (const colorScheme of ["light", "dark"]) {
    await liaPage.emulateMedia({ colorScheme });
    const resting = [];
    const focused = [];
    for (const [name, color] of backgrounds) {
      await selectBackground(liaPage, name);
      if (color) await liaPage.locator("#notesCustomColorInput").fill(color);
      await liaPage.locator("#saveNotesConfigButton").click();
      await expect(liaPage.locator("#notesConfigDialog")).toBeHidden();
      // Closing the dialog returns focus to the three-dot button inside the note.
      focused.push(await readRim());
      await liaPage.locator("#notesConfigButton").blur();
      resting.push(await readRim());
    }
    // Light and dark text on the note no longer pick a light or dark outline.
    for (const rim of resting.slice(1)) expect(rim).toEqual(resting[0]);
    for (const rim of focused.slice(1)) expect(rim).toEqual(focused[0]);
    expect(focused[0].border).not.toEqual(resting[0].border);
  }
});

test("clicking into Notes or Search shows a soft focus line in both themes", async ({ liaPage }) => {
  await enableNotes(liaPage);
  await selectStyle(liaPage, "Glass");
  const readFocusLine = selector => liaPage.evaluate(target => {
    const probe = document.createElement("div");
    probe.style.borderColor = "color-mix(in srgb, var(--ink) 12%, var(--glass-border))";
    document.body.append(probe);
    const expected = getComputedStyle(probe).borderColor;
    probe.remove();
    return { line: getComputedStyle(document.querySelector(target)).borderColor, expected };
  }, selector);
  for (const colorScheme of ["light", "dark"]) {
    await liaPage.emulateMedia({ colorScheme });
    await liaPage.locator("#notesInput").click();
    const notes = await readFocusLine("#notesWidget");
    expect(notes.line).toBe(notes.expected);
    await liaPage.locator("#searchInput").click();
    const search = await readFocusLine(".search-widget-form");
    expect(search.line).toBe(search.expected);
    expect(search.line).toBe(notes.line);
  }
});

test("Notes and Search settings keep plain accessible names behind the two-tone title", async ({ liaPage }) => {
  await enableNotes(liaPage);
  await liaPage.locator("#notesConfigButton").click();
  await expect(liaPage.getByRole("dialog", { name: "Notes settings", exact: true })).toBeVisible();
  await liaPage.keyboard.press("Escape");
  await liaPage.locator("#searchConfigButton").click();
  await expect(liaPage.getByRole("dialog", { name: "Search settings", exact: true })).toBeVisible();
});
