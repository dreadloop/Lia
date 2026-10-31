const { test, expect } = require("./fixtures.cjs");

// Chromium keeps at most 16 live WebGL contexts per renderer process and drops
// the oldest for the 17th page. These tests open pages until that happens.
const MAX_EXTRA_PAGES = 24;

const gradientState = (page) => page.evaluate(() => ({
  canvasShown: backgroundImageLayer.classList.contains("has-gradient-canvas"),
  contextLost: gradientRenderer ? gradientRenderer.isContextLost() : null,
  isOriginalCanvas: gradientCanvas.dataset.original === "true",
  canvasWidth: gradientCanvas.width
}));

// Headless Chromium reports every page as visible, so neither a new page nor
// bringToFront() ever fires visibilitychange. These helpers shadow
// document.visibilityState on the document and dispatch the event, which is
// exactly what recoverGradientCanvas reads.
const setVisibility = (page, visibility) => page.evaluate((value) => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });
  document.dispatchEvent(new Event("visibilitychange"));
}, visibility);

test("a gradient whose WebGL context was dropped comes back when the tab becomes visible", async ({ liaPage, context, extensionId }) => {
  test.setTimeout(120_000);
  const initial = await gradientState(liaPage);
  expect(initial.canvasShown).toBe(true);
  await liaPage.evaluate(() => { gradientCanvas.dataset.original = "true"; });

  const extraPages = [];
  try {
    for (let index = 0; index < MAX_EXTRA_PAGES; index += 1) {
      if ((await gradientState(liaPage)).contextLost) break;
      const page = await context.newPage();
      extraPages.push(page);
      await page.goto(`chrome-extension://${extensionId}/newtab.html`);
      await page.locator("#controlBar:not(.is-loading)").waitFor();
    }
    expect(extraPages.length, "the first page loses its context only after the 16-context limit").toBeGreaterThanOrEqual(16);
    await expect.poll(() => gradientState(liaPage)).toMatchObject({ contextLost: true, canvasShown: false });

    // bringToFront() does not change visibility in headless Chromium.
    await liaPage.bringToFront();
    await liaPage.waitForTimeout(300);
    expect(await gradientState(liaPage)).toMatchObject({ contextLost: true, canvasShown: false });

    // Becoming hidden, or staying hidden, never recovers.
    await setVisibility(liaPage, "hidden");
    await liaPage.waitForTimeout(300);
    expect(await gradientState(liaPage)).toMatchObject({ contextLost: true, canvasShown: false, isOriginalCanvas: true });

    // From here on the layer must never show a canvas without a live context.
    await liaPage.evaluate(() => {
      window.blankSamples = [];
      const sample = (source) => {
        const gl = gradientCanvas.getContext("webgl");
        if (backgroundImageLayer.classList.contains("has-gradient-canvas") && (!gl || gl.isContextLost())) {
          window.blankSamples.push(source);
        }
      };
      new MutationObserver(() => sample("mutation")).observe(backgroundImageLayer, {
        attributes: true, attributeFilter: ["class"], childList: true
      });
      const frame = () => { sample("frame"); requestAnimationFrame(frame); };
      frame();
    });
    await setVisibility(liaPage, "visible");

    await expect.poll(() => gradientState(liaPage)).toMatchObject({
      contextLost: false, canvasShown: true, isOriginalCanvas: false
    });
    expect((await gradientState(liaPage)).canvasWidth).toBeGreaterThan(0);
    await liaPage.waitForTimeout(500);
    expect(await liaPage.evaluate(() => window.blankSamples)).toEqual([]);
    expect(await gradientState(liaPage)).toMatchObject({ contextLost: false, canvasShown: true });
  } finally {
    await Promise.all(extraPages.map((page) => page.close()));
  }
});

test("a visible tab with a live context keeps its canvas, and a non-gradient background is left alone", async ({ liaPage }) => {
  await liaPage.evaluate(() => { gradientCanvas.dataset.original = "true"; });
  await setVisibility(liaPage, "visible");
  await liaPage.waitForTimeout(200);
  expect(await gradientState(liaPage)).toMatchObject({ contextLost: false, canvasShown: true, isOriginalCanvas: true });

  await liaPage.evaluate(() => {
    state.settings = { ...state.settings, bgType: "solid", bgVal: "#223344" };
    renderBackground();
  });
  expect((await gradientState(liaPage)).canvasShown).toBe(false);
  await setVisibility(liaPage, "visible");
  expect(await gradientState(liaPage)).toMatchObject({ canvasShown: false, isOriginalCanvas: true });
});
