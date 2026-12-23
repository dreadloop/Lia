const { test, expect } = require("./fixtures.cjs");
const { revealControls, readActiveProfile, syntheticPngUpload, problems, STORAGE_PROBLEM } = require("./page-helpers.cjs");

// Glass paints its tint as the top background layer, over the grain tile.
function glassTint(rgba) {
  const color = rgba.replace(/[().]/g, "\\$&");
  return new RegExp(`^linear-gradient\\(${color}, ${color}\\), url\\("data:image/png;base64,`);
}

// Theme, glass, label colors, backgrounds, icon size, and grid dimensions.
// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

test("light mode renders the low-glare canvas and slate surfaces", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "light" });
  // The body carries the Default gradient's base for the effective theme.

  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(230, 232, 237)");
  await expect(liaPage.locator("#settingsButton")).toHaveCSS(
    "background-color",
    "rgb(250, 251, 252)"
  );
  await expect(liaPage.locator(".tile-title").first()).toHaveCSS("color", "rgb(37, 43, 52)");
  await expect(liaPage.locator("#controlBar")).toHaveCSS(
    "background-color",
    "rgb(238, 241, 244)"
  );
});

test("dark mode renders distinct neutral charcoal canvas and elevated glass", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "dark" });

  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(20, 24, 32)");
  await expect(liaPage.locator("#settingsButton")).toHaveCSS(
    "background-color",
    "rgb(44, 44, 44)"
  );
  await expect(liaPage.locator("#controlBar")).toHaveCSS(
    "background-color",
    "rgb(32, 32, 32)"
  );
  await expect(liaPage.locator(".search-widget-form")).toHaveCSS(
    "background-color",
    "rgb(32, 32, 32)"
  );

  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.locator("#settingsMenu")).toHaveCSS(
    "background-color",
    "rgb(32, 32, 32)"
  );
});

test("label colors resolve against backgrounds and retain a custom profile color", async ({
  liaPage
}) => {
  const tileTitle = liaPage.locator(".tile-title").first();
  await liaPage.locator("#settingsButton").click();

  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await liaPage.locator("#bgColorInput").fill("#101010");
  await expect.poll(() => tileTitle.evaluate((element) => getComputedStyle(element).color))
    .toBe("rgb(242, 242, 242)");

  await liaPage.locator("#labelColorModeSelect").selectOption("custom");
  await expect(liaPage.locator("#labelCustomColorOptions")).toBeVisible();
  await expect(liaPage.locator("#labelCustomColorInput")).toHaveValue("#f2f2f2");
  await expect(tileTitle).toHaveCSS("color", "rgb(242, 242, 242)");
  await liaPage.locator("#labelCustomColorInput").fill("#336699");
  await expect.poll(() => tileTitle.evaluate((element) => getComputedStyle(element).color))
    .toBe("rgb(51, 102, 153)");
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings).toMatchObject({
    labelColorMode: "custom",
    labelCustomColor: "#336699",
    labelCustomColorSet: true
  });

  await liaPage.locator("#labelColorModeSelect").selectOption("white");
  await expect(liaPage.locator("#labelCustomColorOptions")).toBeHidden();
  await liaPage.locator("#labelColorModeSelect").selectOption("custom");
  await expect(liaPage.locator("#labelCustomColorInput")).toHaveValue("#336699");

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(tileTitle).toHaveCSS("color", "rgb(51, 102, 153)");
  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.locator("#labelColorModeSelect")).toHaveValue("custom");
  await expect(liaPage.locator("#labelCustomColorInput")).toHaveValue("#336699");
});

async function expectColorInputToggles(input) {
  const pickerOpen = () => input.evaluate((element) => element.matches(":open"));
  await input.click();
  await expect.poll(pickerOpen).toBe(true);
  await input.click();
  await expect.poll(pickerOpen).toBe(false);
  // Closing the picker keeps the input in place and focused.
  await expect(input).toBeFocused();
  await input.click();
  await expect.poll(pickerOpen).toBe(true);
  await input.click();
  await expect.poll(pickerOpen).toBe(false);
}

test("pressing an open Settings or Notes color picker again dismisses it", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await expectColorInputToggles(liaPage.locator("#bgColorInput"));
  await liaPage.locator("#labelColorModeSelect").selectOption("custom");
  await expectColorInputToggles(liaPage.locator("#labelCustomColorInput"));
  await liaPage.keyboard.press("Escape");

  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator(".settings-row").filter({ hasText: "Notes" }).locator("label.switch").click();
  await liaPage.keyboard.press("Escape");
  await liaPage.locator("#notesConfigButton").click();
  await liaPage.locator("#notesConfigDialog").getByRole("radio", { name: "Custom", exact: true }).check();
  await expectColorInputToggles(liaPage.locator("#notesCustomColorInput"));
});

test("appearance settings persist across reloads", async ({ liaPage }) => {
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Show labels" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#showLabelsToggle")).not.toBeChecked();
  await expect(liaPage.locator("body")).toHaveClass(/hide-labels/);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#showLabelsToggle")).not.toBeChecked();
  await expect(liaPage.locator("body")).toHaveClass(/hide-labels/);
});

test("a legacy solid background remains the retained color after switching away and reloading", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    const activeKey = "liaActiveProfileId:v1";
    const activeId = (await chrome.storage.local.get(activeKey))[activeKey];
    const recordKey = `liaProfile:v2:${activeId}`;
    const profile = (await chrome.storage.local.get(recordKey))[recordKey];
    const settings = { ...profile.settings, bgType: "solid", bgVal: "#123456" };
    delete settings.lastSolidColor;
    const legacyProfile = { ...profile, settings };
    await chrome.storage.local.set({
      [recordKey]: legacyProfile,
      "liaHotProfileRecord:v1": legacyProfile
    });
  });
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.locator("#bgColorInput")).toHaveValue("#123456");
  await liaPage.locator("#bgTypeSelect").selectOption("default");

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await expect(liaPage.locator("#bgColorInput")).toHaveValue("#123456");
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(18, 52, 86)");
});

test("large backgrounds gain and reuse display-sized derivatives across viewport growth", async ({ liaPage }) => {
  const pngBase64 = await liaPage.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2400;
    canvas.height = 1350;
    const context = canvas.getContext("2d");
    const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, "#17324d");
    gradient.addColorStop(0.5, "#769bb8");
    gradient.addColorStop(1, "#d7b47a");
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png").split(",", 2)[1];
  });
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("image");
  await liaPage.locator("#bgUploadInput").setInputFiles({
    name: "large-background.png",
    mimeType: "image/png",
    buffer: Buffer.from(pngBase64, "base64")
  });

  const derivativeKey = "liaBackgroundDerivativeMetadata:v1";
  await expect.poll(() => liaPage.evaluate(async (key) => {
    const stored = await chrome.storage.local.get(key);
    return Object.values(stored[key] || {})[0] || null;
  }, derivativeKey)).not.toBeNull();
  const initialDerivative = await liaPage.evaluate(async (key) => {
    const stored = await chrome.storage.local.get(key);
    return Object.values(stored[key] || {})[0];
  }, derivativeKey);
  expect(initialDerivative.width).toBeLessThan(2400);
  expect(initialDerivative.height).toBeLessThan(1350);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect.poll(() => liaPage.evaluate(() => state.displayedBackgroundDerivative))
    .toMatchObject({ width: initialDerivative.width, height: initialDerivative.height });

  await liaPage.setViewportSize({ width: 1600, height: 1000 });
  await expect.poll(() => liaPage.evaluate(async ({ key, oldWidth, oldHeight }) => {
    const stored = await chrome.storage.local.get(key);
    const entry = Object.values(stored[key] || {})[0];
    return entry && (entry.width > oldWidth || entry.height > oldHeight) ? entry : null;
  }, {
    key: derivativeKey,
    oldWidth: initialDerivative.width,
    oldHeight: initialDerivative.height
  })).not.toBeNull();
  const upgradedDerivative = await liaPage.evaluate(async (key) => {
    const stored = await chrome.storage.local.get(key);
    return Object.values(stored[key] || {})[0];
  }, derivativeKey);
  await expect.poll(() => liaPage.evaluate(() => state.displayedBackgroundDerivative))
    .toMatchObject({
      width: upgradedDerivative.width,
      height: upgradedDerivative.height
    });
});

test("the background image lives on a dedicated fixed layer below the texture overlay", async ({ liaPage }) => {
  const layer = await liaPage.evaluate(() => {
    const element = document.querySelector("#backgroundImageLayer");
    if (!element) return null;
    const style = getComputedStyle(element);
    const bodyStyle = getComputedStyle(document.body);
    return {
      present: true,
      position: style.position,
      inset: [style.top, style.right, style.bottom, style.left],
      zIndex: style.zIndex,
      pointerEvents: style.pointerEvents,
      bodyBackgroundImage: bodyStyle.backgroundImage
    };
  });
  expect(layer).toEqual({
    present: true,
    position: "fixed",
    inset: ["0px", "0px", "0px", "0px"],
    zIndex: "-2",
    pointerEvents: "none",
    bodyBackgroundImage: "none"
  });
});

test("icon sizing stays live while centered-grid position easing is suppressed", async ({ liaPage }) => {
  const resizeState = await liaPage.evaluate(async () => {
    const slider = document.querySelector("#iconSizeSlider");
    const grid = document.querySelector("#grid");
    const tile = document.querySelector(".tile");
    const icon = document.querySelector(".icon-art");
    slider.value = "100";
    slider.dispatchEvent(new Event("input", { bubbles: true }));

    const immediate = {
      resizing: grid.classList.contains("is-repositioning"),
      tileTransitionProperties: getComputedStyle(tile).transitionProperty,
      iconWidth: getComputedStyle(icon).width
    };
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const afterFirstFrame = grid.classList.contains("is-repositioning");
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const afterSecondFrame = grid.classList.contains("is-repositioning");
    return { immediate, afterFirstFrame, afterSecondFrame };
  });

  expect(resizeState.immediate).toEqual({
    resizing: true,
    tileTransitionProperties: "box-shadow, opacity",
    iconWidth: "100px"
  });
  expect(resizeState.afterFirstFrame).toBe(true);
  expect(resizeState.afterSecondFrame).toBe(false);
});

test("the largest shortcut labels show their full height", async ({ liaPage }) => {
  await liaPage.evaluate(() => {
    state.settings.labelSize = 20;
    applySettings();
  });
  const title = liaPage.locator(".tile-title").first();
  await expect(title).toHaveCSS("font-size", "20px");
  // 20px text at a 1.2 line height; a shorter box cuts off letters like g.
  expect(await title.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(24);
});

test("grid dimensions preview the resized board in place and commit on release", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  const grid = liaPage.locator("#grid");
  const searchWidget = liaPage.locator("#searchWidget");
  const columnsInput = liaPage.locator("#columnsInput");
  const gridBefore = await grid.boundingBox();

  await columnsInput.evaluate((slider) => {
    slider.value = "5";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });

  const gridPreview = liaPage.locator("#gridPreview");
  await expect(gridPreview).toHaveClass(/is-visible/);
  await expect(gridPreview).toHaveClass(/is-sizing/);
  await expect(gridPreview).not.toHaveClass(/is-invalid/);
  await expect(liaPage.locator("#gridDimensionStatus"))
    .toHaveText("Releasing will move 3 shortcuts and Search.");
  // The live grid keeps its size while Search previews at its cell in the
  // re-centered 5-column board.
  expect(await grid.boundingBox()).toEqual(gridBefore);
  const searchPreview = await liaPage.evaluate(() => {
    const { candidate } = state.gridDimensionPreview;
    const { cell, gap } = gridMetrics();
    const currentWidth = state.settings.columns * cell + (state.settings.columns - 1) * gap;
    const candidateWidth = 5 * cell + 4 * gap;
    return `${(currentWidth - candidateWidth) / 2 + candidate.searchWidget.x * (cell + gap)}px`;
  });
  await expect(searchWidget).toHaveCSS("--search-x", searchPreview);
  const frame = liaPage.locator("#gridPreviewSlots");
  await expect.poll(() => frame.evaluate((element) => getComputedStyle(element).opacity)).toBe("1");
  expect(await frame.evaluate((element) => (
    Number.parseFloat(getComputedStyle(element).width)
      < grid.getBoundingClientRect().width
  ))).toBe(true);
  // The preview spans the candidate 5-column grid, centered on the live grid.
  // It eases to its size, so wait for it to settle.
  await liaPage.waitForTimeout(250);
  const dimensionPreview = await frame.evaluate((element) => {
    const { cell, gap } = gridMetrics();
    const style = getComputedStyle(element);
    const candidateWidth = 5 * cell + 4 * gap;
    const currentWidth = state.settings.columns * cell + (state.settings.columns - 1) * gap;
    const currentHeight = state.settings.rows * cell + (state.settings.rows - 1) * gap;
    return {
      actual: {
        left: Number.parseFloat(style.left),
        width: Number.parseFloat(style.width),
        height: Number.parseFloat(style.height),
        top: Number.parseFloat(style.top)
      },
      expected: {
        left: (currentWidth - candidateWidth) / 2 - gap / 2,
        width: candidateWidth + gap,
        height: currentHeight + gap,
        top: -gap / 2
      }
    };
  });
  expect(dimensionPreview.actual).toEqual(dimensionPreview.expected);

  await columnsInput.evaluate((slider) => {
    slider.dispatchEvent(new Event("change", { bubbles: true }));
  });

  await expect(gridPreview).not.toHaveClass(/is-visible/);
  await expect(liaPage.locator("#gridDimensionStatus")).toBeHidden();
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings.columns).toBe(5);
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget.x).toBe(0);
  expect((await grid.boundingBox()).width).toBeLessThan(gridBefore.width);
});

test("grid dimension preview clears when the slider returns to its starting value", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  const grid = liaPage.locator("#grid");
  const columnsInput = liaPage.locator("#columnsInput");
  const committedColumns = await columnsInput.inputValue();

  await columnsInput.evaluate((slider) => {
    slider.value = String(Number(slider.value) - 1);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const gridPreview = liaPage.locator("#gridPreview");
  await expect(gridPreview).toHaveClass(/is-visible/);

  await columnsInput.evaluate((slider, value) => {
    slider.value = value;
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  }, committedColumns);

  await expect(gridPreview).toHaveClass(/is-visible/);
  await columnsInput.dispatchEvent("pointerup");

  await expect(gridPreview).not.toHaveClass(/is-visible/);
  await expect(gridPreview).not.toHaveClass(/is-invalid/);
  await expect(liaPage.locator("#gridDimensionStatus")).toBeHidden();
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings.columns)
    .toBe(Number(committedColumns));
});

test("the theme override forces a palette that survives reload and returns to Auto", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "light" });
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(230, 232, 237)");

  await liaPage.locator("#settingsButton").click();
  await liaPage.getByRole("radio", { name: "Dark", exact: true }).check();
  await expect(liaPage.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(20, 24, 32)");

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(20, 24, 32)");

  await liaPage.locator("#settingsButton").click();
  await liaPage.getByRole("radio", { name: "Auto", exact: true }).check();
  await expect(liaPage.locator("html")).toHaveAttribute("data-theme", "auto");
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(230, 232, 237)");

  await liaPage.emulateMedia({ colorScheme: "dark" });
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(20, 24, 32)");
  await liaPage.getByRole("radio", { name: "Dark", exact: true }).check();
  await liaPage.getByRole("radio", { name: "Light", exact: true }).check();
  await expect(liaPage.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(230, 232, 237)");
});

test('resize followed by a failed theme save preserves committed settings', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    await setTheme('light');
    const input = settingsElement('columnsInput');
    input.value = '13';
    await updateGridDimension('columns', input);
    const separate = state.settings !== state.activeProfile.settings;
    const original = saveProfileRecord;
    saveProfileRecord = async () => { throw new Error('Injected save failure'); };
    try { await setTheme('dark'); } catch {} finally { saveProfileRecord = original; }
    const stored = await storageGet(profileRecordKey(state.activeProfileId));
    return { separate, live: state.settings.theme, committed: state.activeProfile.settings.theme, stored: stored.settings.theme };
  });
  expect(result).toEqual({ separate: true, live: 'light', committed: 'light', stored: 'light' });
});

test("the glass effect toggle persists per profile and survives reload", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "light" });

  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.locator("html")).toHaveAttribute("data-glass", "opaque");
  await expect(liaPage.locator("#controlBar")).toHaveCSS(
    "background-color",
    "rgb(238, 241, 244)"
  );

  await liaPage.getByRole("radio", { name: "Glass", exact: true }).check();
  await expect(liaPage.locator("html")).toHaveAttribute("data-glass", "glass");
  await expect(liaPage.locator("#controlBar")).toHaveCSS("background-image", glassTint("rgba(233, 237, 241, 0.8)"));
  await expect(liaPage.locator("#settingsMenu")).toHaveCSS("background-image", glassTint("rgba(233, 237, 241, 0.8)"));

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("html")).toHaveAttribute("data-glass", "glass");
  await expect(liaPage.locator("#controlBar")).toHaveCSS("background-image", glassTint("rgba(233, 237, 241, 0.8)"));

  await liaPage.locator("#settingsButton").click();
  await liaPage.getByRole("radio", { name: "Opaque", exact: true }).check();
  await expect(liaPage.locator("html")).toHaveAttribute("data-glass", "opaque");
  await expect(liaPage.locator("#controlBar")).toHaveCSS(
    "background-color",
    "rgb(238, 241, 244)"
  );
  await expect(liaPage.locator("#settingsMenu")).toHaveCSS(
    "background-color",
    "rgb(238, 241, 244)"
  );
});

test("a typed background URL survives switching to another background type and back", async ({ liaPage }) => {
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("image");
  await liaPage.locator("#bgUrlInput").fill("https://example.com/wallpaper.jpg");
  await liaPage.locator("#bgUrlInput").blur();
  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await expect(liaPage.locator("#bgImageOptions")).toBeHidden();
  await liaPage.locator("#bgTypeSelect").selectOption("image");
  await expect(liaPage.locator("#bgImageOptions")).toBeVisible();
  await expect(liaPage.locator("#bgUrlInput")).toHaveValue("https://example.com/wallpaper.jpg");

  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await liaPage.locator("#bgTypeSelect").selectOption("default");
  await liaPage.locator("#bgTypeSelect").selectOption("image");
  await expect(liaPage.locator("#bgUrlInput")).toHaveValue("https://example.com/wallpaper.jpg");

  await liaPage.locator("#bgUrlInput").fill("");
  await liaPage.locator("#bgUrlInput").blur();
  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await liaPage.locator("#bgTypeSelect").selectOption("image");
  await expect(liaPage.locator("#bgUrlInput")).toHaveValue("");
});

test("the background image field is named for assistive tech and keeps its hint beside it", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("image");
  const input = liaPage.getByRole("textbox", { name: "Background image", exact: true });
  await expect(input).toBeVisible();
  await expect(input).toHaveAttribute("id", "bgUrlInput");
  await expect(liaPage.locator("#bgImageField .image-field-hint")).toHaveAttribute("id", "bgImageHint");
  await expect(liaPage.locator("#bgImageHint")).toBeVisible();
});

test("a malformed HTTP background prefix is rejected without breaking settings or reload", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("image");
  await liaPage.locator("#bgUrlInput").fill("http://");
  await liaPage.locator("#bgUrlInput").blur();
  await expect(liaPage.locator("#bgStatus")).toHaveText(
    "Enter a valid HTTP(S) background URL."
  );
  // The error takes the hint's place instead of adding a line under it.
  await expect(liaPage.locator("#bgImageHint")).toBeHidden();
  await expect.poll(async () => (await readActiveProfile(liaPage)).settings.bgVal).toBe("");

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator(".tile")).toHaveCount(5);
});

for (const failureType of ["StorageError", "DataLimitError"]) {
  test(`a debounced icon-size ${failureType} restores the visible and stored setting`, async ({ liaPage }) => {
    const baseline = await liaPage.evaluate(() => ({
      iconSize: state.settings.iconSize,
      profileId: state.activeProfileId
    }));
    await revealControls(liaPage);
    await liaPage.locator("#settingsButton").click();
    await liaPage.evaluate((failureType) => {
      const fail = () => { throw namedError(failureType, "Synthetic settings failure"); };
      if (failureType === "StorageError") saveProfileRecord = async () => fail();
      else assertActiveProfileWithinStorageLimit = fail;
    }, failureType);
    await liaPage.locator("#iconSizeSlider").evaluate((slider, value) => {
      slider.value = String(value);
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    }, baseline.iconSize + 5);
    await expect(problems(liaPage)).toHaveText([
      failureType === "StorageError" ? STORAGE_PROBLEM : "Synthetic settings failure"
    ]);
    await expect(liaPage.locator("#iconSizeSlider")).toHaveValue(String(baseline.iconSize));
    await expect(liaPage.locator("#iconSizeValue")).toHaveText(String(baseline.iconSize));
    const savedSize = await liaPage.evaluate(async (profileId) => {
      const key = `liaProfile:v2:${profileId}`;
      return (await chrome.storage.local.get(key))[key].settings.iconSize;
    }, baseline.profileId);
    expect(savedSize).toBe(baseline.iconSize);
    await liaPage.reload();
    await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
    expect(await liaPage.evaluate(() => state.settings.iconSize)).toBe(baseline.iconSize);
  });
}

for (const change of ['profile', 'selection']) {
  test(`background uploads retain ownership across a newer ${change}`, async ({ liaPage }) => {
    await liaPage.evaluate(async () => {
      state.settings.bgType = 'upload';
      state.settings.bgVal = '';
      await saveSettings();
      globalThis.uploadSourceProfile = state.activeProfileId;
      const store = storeProfileAssetBlob;
      let count = 0;
      storeProfileAssetBlob = async blob => {
        const index = ++count;
        if (index === 1) await new Promise(resolve => { globalThis.releaseBackgroundUpload = resolve; });
        const ref = await store(blob);
        if (index === 1) globalThis.firstUploadedRef = ref;
        else globalThis.secondUploadedRef = ref;
        return ref;
      };
      const cleanup = scheduleProfileAssetCleanup;
      scheduleProfileAssetCleanup = ref => { globalThis.cleanedUpload = ref; cleanup(ref); };
    });
    await liaPage.locator('#bgUploadInput').setInputFiles(syntheticPngUpload('first.png'));
    await liaPage.waitForFunction(() => Boolean(globalThis.releaseBackgroundUpload));
    if (change === 'profile') await liaPage.evaluate(() => handleAddProfile());
    else {
      await liaPage.locator('#bgUploadInput').setInputFiles(syntheticPngUpload('second.png'));
      await liaPage.waitForFunction(() => globalThis.secondUploadedRef && state.settings.bgVal === secondUploadedRef);
    }
    await liaPage.evaluate(() => releaseBackgroundUpload());
    await liaPage.waitForFunction(() => globalThis.firstUploadedRef && globalThis.cleanedUpload === firstUploadedRef);
    const result = await liaPage.evaluate(async () => {
      await cleanupProfileAssets([firstUploadedRef]);
      const old = await storageGet(profileRecordKey(uploadSourceProfile));
      return {
        oldBackground: old.settings.bgVal, currentBackground: state.settings.bgVal,
        expected: globalThis.secondUploadedRef || '',
        abandonedAsset: await storageGet(profileAssetStorageKey(profileAssetId(firstUploadedRef)))
      };
    });
    expect(result.abandonedAsset).toBeNull();
    expect(result.currentBackground).toBe(result.expected);
    expect(result.oldBackground).toBe(change === 'profile' ? '' : result.expected);
    await liaPage.reload();
    await liaPage.locator('#controlBar:not(.is-loading)').waitFor();
    expect((await readActiveProfile(liaPage)).settings.bgVal).toBe(result.expected);
  });
}

test("a narrow window is filled edge to edge and keeps the shortcut editor inside it", async ({ liaPage }) => {
  await liaPage.setViewportSize({ width: 420, height: 720 });
  expect(await liaPage.locator(".page-shell").evaluate((shell) => shell.getBoundingClientRect().width)).toBe(420);
  await liaPage.evaluate(() => openEditor(state.tiles[0]));
  const dialog = liaPage.locator("#tileDialog");
  await expect(dialog).toBeVisible();
  await expect.poll(() => dialog.evaluate((element) => {
    const { left, right } = element.getBoundingClientRect();
    return left >= 14 && right <= innerWidth - 14;
  })).toBe(true);
});
