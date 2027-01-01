const { expect, test } = require("./demo-fixtures.cjs");
const { TOUR_STEPS, lia, openTask, playTour, readState } = require("./demo-helpers.cjs");

const startTour = (page) => page.locator("[data-start-tour]").click();
const title = (page) => page.locator("#coachTitle");

test("a visitor can finish the tour by doing each step", async ({ demo, outside }) => {
  test.slow();
  await startTour(demo);
  await playTour(demo);
  await expect(demo.locator("#openTryList")).toBeVisible();
  await demo.locator("#coachNext").click();
  await expect(demo.locator("#tryProgress")).toHaveText(/^7 of \d+ tried$/);
  expect(outside).toEqual([]);
});

test("every step can be skipped, and Back returns to the one before", async ({ demo }) => {
  await startTour(demo);
  for (const step of TOUR_STEPS) {
    await expect(title(demo)).toHaveText(step.title);
    await demo.locator("#coachNext").click();
  }
  await expect(title(demo)).toHaveText("Tour complete");
  await demo.locator("[data-start-tour]").click();
  await demo.locator("#coachNext").click();
  await expect(title(demo)).toHaveText(TOUR_STEPS[1].title);
  await demo.locator("#coachBack").click();
  await expect(title(demo)).toHaveText(TOUR_STEPS[0].title);
});

test("ending the tour partway leaves Lia usable and the tour restartable", async ({ demo }) => {
  await startTour(demo);
  await demo.locator("#coachNext").click();
  await demo.locator("#coachEnd").click();
  await expect(demo.locator("#coach")).toBeHidden();
  await demo.keyboard.press("Alt+Digit3");
  await expect(lia(demo).locator('.tile[data-id="work-mdn"]')).toBeVisible();
  await demo.reload();
  await expect(demo.locator("#coach")).toBeHidden();
  await demo.locator("[data-start-tour]").click();
  await expect(title(demo)).toHaveText(TOUR_STEPS[0].title);
  await expect(lia(demo).locator('.tile[data-id="home-maps"]')).toBeVisible();
});

test("a reload in the middle continues at the same step", async ({ demo }) => {
  await startTour(demo);
  for (let i = 0; i < 4; i += 1) {
    await expect(title(demo)).toHaveText(TOUR_STEPS[i].title);
    await demo.locator("#coachNext").click();
  }
  await expect(title(demo)).toHaveText(TOUR_STEPS[4].title);
  await demo.reload();
  await expect(title(demo)).toHaveText(TOUR_STEPS[4].title);
  await playTour(demo, { from: 4 });
});

test("the tour works again after it has been finished once", async ({ demo }) => {
  test.slow();
  await startTour(demo);
  await playTour(demo, { from: 0 });
  await demo.locator("[data-start-tour]").click();
  // Its link is already on the page, so that step is passed over.
  for (const step of TOUR_STEPS.filter((candidate) => candidate.title !== "Drag in a link")) {
    await expect(title(demo)).toHaveText(step.title);
    await demo.locator("#coachNext").click();
  }
  await expect(title(demo)).toHaveText("Tour complete");
});

test("the tour offers the sample setup back when it is gone", async ({ demo }) => {
  await demo.locator("#openReset").click();
  await demo.locator("#resetEmpty").click();
  await expect(lia(demo).locator("#onboardingDialog")).toBeVisible();
  await startTour(demo);
  await expect(demo.locator("#resetTitle")).toHaveText("Restore the sample setup?");
  await demo.locator("#resetSample").click();
  await expect(title(demo)).toHaveText(TOUR_STEPS[0].title);
  expect(await readState(demo, () => state.tiles.length)).toBe(14);
});

test("the keyboard alone can start, follow, and leave the tour", async ({ demo }) => {
  await demo.locator("[data-start-tour]").focus();
  await demo.keyboard.press("Enter");
  await expect(title(demo)).toHaveText(TOUR_STEPS[0].title);
  await expect(demo.locator("#coach")).toBeFocused();
  // Lia's keys work while the guide has focus.
  await demo.keyboard.press("Alt+Digit2");
  await expect(demo.locator("#coachText")).toContainText("go back to Home");
  await demo.keyboard.press("Alt+Digit1");
  await expect(title(demo)).toHaveText(TOUR_STEPS[1].title);
  await expect(demo.locator("#coach")).toBeFocused();
  await demo.keyboard.press("Tab");
  await demo.keyboard.press("Tab");
  await expect(demo.locator("#coachNext")).toBeFocused();
  await demo.keyboard.press("Enter");
  await expect(title(demo)).toHaveText(TOUR_STEPS[2].title);
  for (let i = 0; i < 3; i += 1) await demo.keyboard.press("Tab");
  await expect(demo.locator("#coachEnd")).toBeFocused();
  await demo.keyboard.press("Enter");
  await expect(demo.locator("#coach")).toBeHidden();
});

test("the tour waits while the visitor is adding something of their own", async ({ demo }) => {
  await startTour(demo);
  await demo.locator("#coachNext").click();
  await TOUR_STEPS[1].play(demo);
  await lia(demo).locator("#addTileButton").click();
  await demo.keyboard.type("example.com");
  await demo.waitForTimeout(2500);
  await expect(lia(demo).locator("#urlPromptInput")).toHaveValue("example.com");
  await expect(title(demo)).toHaveText(TOUR_STEPS[1].title);
  await demo.keyboard.press("Escape");
  await expect(title(demo)).toHaveText(TOUR_STEPS[2].title);
});

test("the tour works after Home moves down the profile list", async ({ demo }) => {
  await readState(demo, () => reorderProfiles("demo-evening", "demo-home"));
  await startTour(demo);
  await expect(demo.locator("#coachText")).toContainText("choose Evening");
  await demo.keyboard.press("Alt+Digit1");
  await expect(demo.locator("#coachText")).toContainText("go back to Home");
  await demo.keyboard.press("Alt+Digit2");
  await expect(title(demo)).toHaveText(TOUR_STEPS[1].title);
  await expect(demo.locator("#resetDialog")).toBeHidden();
});

test("the last step works when Search was turned off", async ({ demo }) => {
  await lia(demo).locator("#widgetsButton").click();
  await lia(demo).locator("#showSearchWidgetToggle + .slider").click();
  await expect(lia(demo).locator("#searchWidget")).toBeHidden();
  await startTour(demo);
  for (let i = 0; i < 6; i += 1) {
    await expect(title(demo)).toHaveText(TOUR_STEPS[i].title);
    await demo.locator("#coachNext").click();
  }
  await expect(lia(demo).locator("#searchWidget")).toBeVisible();
  await playTour(demo, { from: 6 });
  // Moving on early must not open Things to try over the end card.
  await demo.waitForTimeout(2000);
  await expect(demo.locator("#tryDialog")).toBeHidden();
});

test("the link in the guide can be added without dragging", async ({ demo }) => {
  await openTask(demo, "drop");
  await demo.locator("#coachLink").focus();
  await demo.keyboard.press("Enter");
  await expect(lia(demo).locator(".tile", { hasText: "Library" })).toBeVisible();
  await expect(demo.locator("#coachStep")).toHaveText("Done");
});

test("the guide's link is added in browsers that ignore clipboard data on a created paste", async ({ demo }) => {
  await demo.locator("#liaFrame").evaluate((frame) => {
    const { ClipboardEvent } = frame.contentWindow;
    frame.contentWindow.ClipboardEvent = class extends ClipboardEvent {
      constructor(type, { clipboardData, ...options }) { super(type, options); }
    };
  });
  await openTask(demo, "drop");
  await demo.locator("#coachLink").click();
  await expect(lia(demo).locator(".tile", { hasText: "Library" })).toHaveCount(1);
});

test("Escape closes Things to try after it opens from the guide", async ({ demo }) => {
  await openTask(demo, "swap");
  await demo.locator("#coachNext").click();
  await expect(demo.locator("#tryDialog")).toBeVisible();
  await demo.keyboard.press("Alt+Digit2");
  await demo.keyboard.press("Escape");
  await expect(demo.locator("#tryDialog")).toBeHidden();
  expect(await readState(demo, () => state.activeProfileId)).toBe("demo-home");
});

test("a tour that resumes behind a linked dialog leaves the keyboard to the dialog", async ({ demo, context, demoUrl }) => {
  await startTour(demo);
  await expect(title(demo)).toHaveText(TOUR_STEPS[0].title);
  const other = await context.newPage();
  await other.goto(`${demoUrl}#install`);
  await expect(title(other)).toHaveText(TOUR_STEPS[0].title);
  await other.keyboard.press("Escape");
  await expect(other.locator("#installDialog")).toBeHidden();
});
