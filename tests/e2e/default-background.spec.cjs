const { test, expect } = require("./fixtures.cjs");

// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

async function artwork(page) {
  return page.locator("#backgroundImageLayer").evaluate(element => ({
    base: getComputedStyle(element).backgroundColor,
    clouds: getComputedStyle(element, "::before").backgroundImage,
    content: getComputedStyle(element, "::before").content
  }));
}

async function chooseTheme(page, theme) {
  await page.locator(`.theme-options label:has(input[value="${theme}"])`).click();
  await expect.poll(() => page.evaluate(() => state.activeProfile.settings.theme)).toBe(theme);
}

test("default artwork follows Auto and explicit themes with contrasting labels", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "light" });
  const light = await artwork(liaPage);
  expect(light.base).toBe("rgb(230, 232, 237)");
  expect(light.clouds.match(/radial-gradient/g)).toHaveLength(4);
  await expect(liaPage.locator(".tile-title").first()).toHaveCSS("color", "rgb(37, 43, 52)");

  await liaPage.emulateMedia({ colorScheme: "dark" });
  const dark = await artwork(liaPage);
  expect(dark.base).toBe("rgb(20, 24, 32)");
  expect(dark.clouds).not.toBe(light.clouds);
  await expect(liaPage.locator(".tile-title").first()).toHaveCSS("color", "rgb(242, 242, 242)");

  await liaPage.locator("#settingsButton").click();
  await chooseTheme(liaPage, "light");
  expect(await artwork(liaPage)).toEqual(light);
  await chooseTheme(liaPage, "dark");
  await liaPage.emulateMedia({ colorScheme: "light" });
  expect(await artwork(liaPage)).toEqual(dark);
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  expect(await artwork(liaPage)).toEqual(dark);
});

test("default artwork clears for solid and uploaded backgrounds and retains pattern overlays", async ({ liaPage }) => {
  const original = await artwork(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await liaPage.locator("#bgTextureSelect").selectOption("grid");
  await liaPage.locator("#bgTypeSelect").selectOption("default");
  await expect(liaPage.locator("#bgTextureSelect")).toHaveValue("none");
  await liaPage.locator("#bgTextureSelect").selectOption("dots");
  await expect(liaPage.locator("body")).toHaveClass(/bg-texture-dots/);
  expect(await artwork(liaPage)).toEqual(original);
  expect(await liaPage.locator("body").evaluate(element => getComputedStyle(element, "::before").zIndex)).toBe("-1");

  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await liaPage.locator("#bgColorInput").fill("#123456");
  await expect(liaPage.locator("body")).not.toHaveClass(/bg-gradient/);
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(18, 52, 86)");
  expect((await artwork(liaPage)).content).toBe("none");
  expect((await artwork(liaPage)).base).toBe("rgba(0, 0, 0, 0)");

  await liaPage.locator("#bgTypeSelect").selectOption("image");
  await liaPage.locator("#bgUploadInput").setInputFiles({
    name: "synthetic.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64")
  });
  await expect.poll(() => liaPage.locator("#backgroundImageLayer").evaluate(element => element.style.backgroundImage)).toContain("blob:");
  expect((await artwork(liaPage)).content).toBe("none");
  await expect(liaPage.locator("body")).not.toHaveClass(/bg-texture-dots/);

  await liaPage.locator("#bgTypeSelect").selectOption("default");
  await expect(liaPage.locator("body")).toHaveClass(/bg-gradient/);
  await expect(liaPage.locator("body")).toHaveClass(/bg-texture-dots/);
  expect(await artwork(liaPage)).toEqual(original);
  await expect(liaPage.locator("#backgroundImageLayer")).toHaveCSS("background-image", "none");
});

test("gradient artwork joins the first complete grid render after the startup canvas", async ({ liaPage }) => {
  await liaPage.addInitScript(() => {
    globalThis.backgroundStartupObservations = [];
    new MutationObserver(() => {
      const body = document.body;
      const controls = document.querySelector("#controlBar");
      if (!body || !controls) return;
      const ready = body.classList.contains("bg-gradient");
      if (backgroundStartupObservations.some(entry => entry.ready === ready)) return;
      backgroundStartupObservations.push({
        ready,
        tiles: document.querySelectorAll(".tile").length,
        content: getComputedStyle(document.querySelector("#backgroundImageLayer"), "::before").content
      });
    }).observe(document, { childList: true, attributes: true, subtree: true });
  });
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  expect(await liaPage.evaluate(() => backgroundStartupObservations)).toEqual([
    { ready: false, tiles: 0, content: "none" },
    { ready: true, tiles: 5, content: '""' }
  ]);
});

test("switching profiles keeps the source background until the destination gradient commits", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await liaPage.locator("#bgColorInput").fill("#123456");
  await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.bgVal)).toBe("#123456");
  const ids = await liaPage.evaluate(async () => {
    const source = state.activeProfileId;
    await handleAddProfile();
    await setTheme("dark");
    const destination = state.activeProfileId;
    await switchProfile(source);
    const originalPreload = preloadActiveIcons;
    const gate = new Promise(resolve => { globalThis.releaseBackgroundPreload = resolve; });
    preloadActiveIcons = async (...args) => {
      globalThis.backgroundPreloadStarted = true;
      await gate;
      return originalPreload(...args);
    };
    globalThis.backgroundSwitch = switchProfile(destination).finally(() => {
      preloadActiveIcons = originalPreload;
    });
    return { source, destination };
  });
  await liaPage.waitForFunction(() => globalThis.backgroundPreloadStarted);
  await expect(liaPage.locator("body")).not.toHaveClass(/bg-gradient/);
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(18, 52, 86)");
  expect((await artwork(liaPage)).content).toBe("none");
  await liaPage.evaluate(async () => { releaseBackgroundPreload(); await backgroundSwitch; });
  await expect(liaPage.locator("body")).toHaveClass(/bg-gradient/);
  expect((await artwork(liaPage)).base).toBe("rgb(20, 24, 32)");
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(ids.destination);
  await liaPage.evaluate(id => switchProfile(id), ids.source);
  await expect(liaPage.locator("body")).not.toHaveClass(/bg-gradient/);
  await expect(liaPage.locator("body")).toHaveCSS("background-color", "rgb(18, 52, 86)");
});

test("Gradient and Solid color retain their own patterns across reload and save failure", async ({ liaPage }) => {
  const pattern = liaPage.getByRole("combobox", { name: "Pattern", exact: true });
  const type = liaPage.locator("#bgTypeSelect");
  await liaPage.locator("#settingsButton").click();
  await expect(pattern).toBeVisible();
  await expect(pattern.locator("option")).toHaveText([
    "None", "Grid", "Dots", "Horizontal stripes", "Vertical stripes",
    "Diagonal stripes", "Diamonds", "Triangles", "Rings", "Starfield"
  ]);
  await expect(liaPage.locator("#bgColorInput")).toBeHidden();
  await pattern.selectOption("dots");
  await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.defaultBgTexture)).toBe("dots");
  await type.selectOption("solid");
  await expect(pattern).toHaveValue("none");
  await expect(liaPage.locator("#bgColorInput")).toBeVisible();
  await pattern.selectOption("grid");
  await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.bgTexture)).toBe("grid");
  await type.selectOption("default");
  await expect(pattern).toHaveValue("dots");
  await expect(liaPage.locator("body")).toHaveClass(/bg-texture-dots/);
  await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.bgType)).toBe("default");
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await liaPage.locator("#settingsButton").click();
  await expect(pattern).toHaveValue("dots");
  for (const parent of ["default", "solid"]) {
    await type.selectOption(parent);
    const expected = parent === "default" ? "dots" : "grid";
    await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.bgType)).toBe(parent);
    await liaPage.evaluate(() => {
      globalThis.originalPatternSave = saveProfileRecord;
      storageErrorReported = false;
      saveProfileRecord = async () => { throw namedError("StorageError", "Synthetic pattern save failure"); };
    });
    liaPage.once("dialog", dialog => dialog.accept());
    await pattern.selectOption("hstripes");
    await expect(pattern).toHaveValue(expected);
    await expect(liaPage.locator("body")).toHaveClass(new RegExp(`bg-texture-${expected}`));
    expect(await liaPage.evaluate(() => ({
      defaultPattern: state.activeProfile.settings.defaultBgTexture,
      solidPattern: state.activeProfile.settings.bgTexture
    }))).toEqual({ defaultPattern: "dots", solidPattern: "grid" });
    await liaPage.evaluate(() => { saveProfileRecord = originalPatternSave; });
  }
  await type.selectOption("image");
  await expect(pattern).toBeHidden();
});

test("each pattern paints alone and switching patterns removes the previous one", async ({ liaPage }) => {
  const pattern = liaPage.locator("#bgTextureSelect");
  const body = liaPage.locator("body");
  await liaPage.locator("#settingsButton").click();
  const values = await pattern.locator("option").evaluateAll(options => options.map(option => option.value));
  for (const value of values.filter(value => value !== "none")) {
    await pattern.selectOption(value);
    expect(await body.evaluate(element => [...element.classList].filter(name => name.startsWith("bg-texture-"))))
      .toEqual([`bg-texture-${value}`]);
    // The overlay fades in, so wait for it to finish.
    await expect.poll(() => body.evaluate(element => getComputedStyle(element, "::before").opacity)).toBe("1");
    const overlay = await body.evaluate(element => {
      const style = getComputedStyle(element, "::before");
      return { image: style.backgroundImage, mask: style.webkitMaskImage };
    });
    expect(overlay.image !== "none" || overlay.mask !== "none").toBe(true);
  }
  await pattern.selectOption("none");
  expect(await body.evaluate(element => [...element.classList].some(name => name.startsWith("bg-texture-")))).toBe(false);
  await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.defaultBgTexture)).toBe("none");
});

test("Starfield draws its light layers in light themes and its dark layers in dark", async ({ liaPage }) => {
  const body = liaPage.locator("body");
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTextureSelect").selectOption("starfield");
  const paint = () => body.evaluate(element => {
    const style = getComputedStyle(element, "::before");
    return {
      image: style.backgroundImage,
      light: style.getPropertyValue("--starfield-light").trim(),
      dark: style.getPropertyValue("--starfield-dark").trim(),
      filter: style.filter
    };
  });
  const sameLayers = (image, layers) => image.replace(/\s+/g, "") === layers.replace(/\s+/g, "");
  for (const [scheme, theme, expected] of [
    ["light", "auto", "light"], ["dark", "auto", "dark"], ["dark", "light", "light"], ["light", "dark", "dark"]
  ]) {
    await liaPage.emulateMedia({ colorScheme: scheme });
    await liaPage.evaluate(value => { state.settings.theme = value; applySettings(); }, theme);
    const result = await paint();
    expect(result.light).not.toBe(result.dark);
    expect(sameLayers(result.image, result[expected]), `${theme} theme with a ${scheme} system`).toBe(true);
    expect(result.filter).toBe("none");
  }
});

function swatch(page, name) {
  return page.locator(`#bgGradientSwatches label[title="${name}"]`);
}

test("gradient presets preview in both themes, persist, and return after another type", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "light" });
  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.locator("#bgTypeSelect option:checked")).toHaveText("Gradient");
  const radios = liaPage.locator("#bgGradientSwatches").getByRole("radio");
  await expect(radios).toHaveCount(7);
  expect(await radios.evaluateAll(inputs => inputs.map(input => input.getAttribute("aria-label")))).toEqual([
    "Default", "Berry", "Ocean", "Ember", "Forest", "Sorbet", "Slate"
  ]);
  await expect(liaPage.getByRole("radio", { name: "Default" })).toBeChecked();

  await swatch(liaPage, "Ocean").click();
  await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.bgVal)).toBe("ocean");
  await expect(liaPage.getByRole("radio", { name: "Ocean" })).toBeChecked();
  expect((await artwork(liaPage)).base).toBe("rgb(226, 235, 240)");
  await expect(swatch(liaPage, "Ocean").locator(".gradient-swatch")).toHaveCSS("background-color", "rgb(226, 235, 240)");
  await expect(liaPage.locator(".tile-title").first()).toHaveCSS("color", "rgb(37, 43, 52)");

  await liaPage.emulateMedia({ colorScheme: "dark" });
  expect((await artwork(liaPage)).base).toBe("rgb(12, 21, 28)");
  await expect(swatch(liaPage, "Ocean").locator(".gradient-swatch")).toHaveCSS("background-color", "rgb(12, 21, 28)");
  await expect(liaPage.locator(".tile-title").first()).toHaveCSS("color", "rgb(242, 242, 242)");

  await liaPage.getByRole("combobox", { name: "Pattern", exact: true }).selectOption("grid");
  await expect(liaPage.locator("body")).toHaveClass(/bg-texture-grid/);
  expect((await artwork(liaPage)).base).toBe("rgb(12, 21, 28)");

  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await expect(liaPage.locator("#bgGradientOptions")).toBeHidden();
  await liaPage.locator("#bgTypeSelect").selectOption("default");
  await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.bgVal)).toBe("ocean");
  await expect(liaPage.getByRole("radio", { name: "Ocean" })).toBeChecked();

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  expect((await artwork(liaPage)).base).toBe("rgb(12, 21, 28)");
  await expect(liaPage.locator("body")).toHaveClass(/bg-texture-grid/);
  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.getByRole("radio", { name: "Ocean" })).toBeChecked();
});

test("arrow keys choose gradient presets and a failed save restores the committed one", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "dark" });
  await liaPage.locator("#settingsButton").click();
  await liaPage.getByRole("radio", { name: "Default" }).focus();
  await liaPage.keyboard.press("ArrowRight");
  await expect(liaPage.getByRole("radio", { name: "Berry" })).toBeFocused();
  await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.bgVal)).toBe("berry");
  expect((await artwork(liaPage)).base).toBe("rgb(22, 15, 28)");

  await liaPage.evaluate(() => {
    globalThis.originalGradientSave = saveProfileRecord;
    storageErrorReported = false;
    saveProfileRecord = async () => { throw namedError("StorageError", "Synthetic gradient save failure"); };
  });
  liaPage.once("dialog", dialog => dialog.accept());
  await swatch(liaPage, "Ember").click();
  await expect(liaPage.getByRole("radio", { name: "Berry" })).toBeChecked();
  await expect.poll(async () => (await artwork(liaPage)).base).toBe("rgb(22, 15, 28)");
  expect(await liaPage.evaluate(() => ({
    live: state.settings.bgVal,
    committed: state.activeProfile.settings.bgVal,
    last: state.activeProfile.settings.lastGradient
  }))).toEqual({ live: "berry", committed: "berry", last: "berry" });
  await liaPage.evaluate(() => { saveProfileRecord = originalGradientSave; });
});

test("a profile switch commits the destination's gradient preset with its grid", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "dark" });
  const ids = await liaPage.evaluate(async () => {
    const source = state.activeProfileId;
    await handleAddProfile();
    const destination = state.activeProfileId;
    state.settings.bgVal = "forest";
    state.settings.lastGradient = "forest";
    await saveSettings();
    await switchProfile(source);
    return { source, destination };
  });
  expect((await artwork(liaPage)).base).toBe("rgb(20, 24, 32)");
  await liaPage.evaluate(id => switchProfile(id), ids.destination);
  expect((await artwork(liaPage)).base).toBe("rgb(10, 23, 22)");
  await liaPage.locator("#settingsButton").click();
  await expect(liaPage.getByRole("radio", { name: "Forest" })).toBeChecked();
});

async function averageCornerColor(page) {
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 24, height: 24 } });
  return page.evaluate(async (base64) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
    context.drawImage(bitmap, 0, 0);
    const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const sum = [0, 0, 0];
    for (let index = 0; index < data.length; index += 4) {
      for (let channel = 0; channel < 3; channel += 1) sum[channel] += data[index + channel];
    }
    return sum.map((value) => Math.round(value / (data.length / 4)));
  }, png.toString("base64"));
}

test("WebGL paints the dithered gradient for the effective theme and releases it for other types", async ({ liaPage }) => {
  const layer = liaPage.locator("#backgroundImageLayer");
  const canvasSize = () => liaPage.evaluate(() => ({
    width: gradientCanvas.width,
    height: gradientCanvas.height,
    expected: [Math.round(innerWidth * devicePixelRatio), Math.round(innerHeight * devicePixelRatio)]
  }));
  const hideContent = await liaPage.addStyleTag({ content: ".page-shell, .control-bar { visibility: hidden !important; }" });

  await liaPage.emulateMedia({ colorScheme: "light" });
  await expect(layer).toHaveClass(/has-gradient-canvas/);
  await expect(liaPage.locator("#gradientCanvas")).toBeVisible();
  let size = await canvasSize();
  expect([size.width, size.height]).toEqual(size.expected);
  // The top-left corner sits inside the first cloud: lavender in light, violet in dark.
  const light = await averageCornerColor(liaPage);
  expect(Math.min(...light)).toBeGreaterThan(150);
  expect(light[2]).toBeGreaterThan(light[1]);

  await liaPage.emulateMedia({ colorScheme: "dark" });
  const dark = await averageCornerColor(liaPage);
  expect(Math.max(...dark)).toBeLessThan(100);
  expect(dark[2]).toBeGreaterThan(dark[1]);

  await liaPage.setViewportSize({ width: 900, height: 700 });
  await expect.poll(async () => {
    const resized = await canvasSize();
    return [resized.width, resized.height].join("x") === resized.expected.join("x");
  }).toBe(true);

  await hideContent.evaluate((element) => element.remove());
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("solid");
  await expect(layer).not.toHaveClass(/has-gradient-canvas/);
  await expect(liaPage.locator("#gradientCanvas")).toBeHidden();
  size = await canvasSize();
  expect([size.width, size.height]).toEqual([0, 0]);

  await liaPage.locator("#bgTypeSelect").selectOption("default");
  await expect(layer).toHaveClass(/has-gradient-canvas/);
  size = await canvasSize();
  expect([size.width, size.height]).toEqual(size.expected);
});

test("the CSS gradient remains when WebGL is unavailable", async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return type === "webgl" ? null : getContext.call(this, type, ...rest);
    };
  });
  await page.goto(`chrome-extension://${extensionId}/newtab.html`);
  await page.locator("#controlBar:not(.is-loading)").waitFor();
  const layer = page.locator("#backgroundImageLayer");
  await expect(page.locator("body")).toHaveClass(/bg-gradient/);
  await expect(layer).not.toHaveClass(/has-gradient-canvas/);
  await expect(page.locator("#gradientCanvas")).toBeHidden();
  expect(await layer.evaluate((element) => getComputedStyle(element, "::before").display)).toBe("block");
});
