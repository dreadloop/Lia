// Plays the web demo's tour the way a visitor does: with the mouse and the
// keyboard, inside the frame Lia runs in.

const { expect } = require("@playwright/test");

const lia = (page) => page.frameLocator("#liaFrame");
const appFrame = (page) => page.frame({ url: /\/lia\.html$/ });
const readState = (page, read, argument) => appFrame(page).evaluate(read, argument);
const isMac = process.platform === "darwin";
const MOD = isMac ? "Meta" : "Control";

async function center(locator) {
  const box = await locator.boundingBox();
  return [box.x + box.width / 2, box.y + box.height / 2];
}

async function drag(page, from, to, { steps = 24 } = {}) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps });
  await page.waitForTimeout(250);
  await page.mouse.up();
}

const tile = (page, title) => lia(page).locator(".tile", { has: page.locator(`.tile-title:text-is("${title}")`) }).locator(".icon-art");

async function selectBox(page, from, to) {
  const first = await tile(page, from).boundingBox();
  const last = await tile(page, to).boundingBox();
  await page.keyboard.down(MOD);
  await page.keyboard.down("Alt");
  await drag(page, [first.x - 12, first.y - 8], [last.x + last.width + 8, last.y + last.height + 8]);
  await page.keyboard.up("Alt");
  await page.keyboard.up(MOD);
}

// Things to try is a dialog. Closing it puts the visitor on the task.
async function openTask(page, id) {
  await page.locator("#openTryList").click();
  await page.locator(`#tryDialog [data-task="${id}"]`).click();
}

// The bottom row is empty in the sample, except where the tour moved a group.
async function dropLink(page) {
  const [x, y] = await center(page.locator("#coachLink"));
  const [toX, toY] = await center(tile(page, "Try"));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 20, y - 20, { steps: 4 });
  await page.mouse.move(toX, toY + 106, { steps: 12 });
  await page.mouse.up();
}

// One entry per tour step, in order.
const TOUR_STEPS = [
  {
    title: "Switch profiles",
    async play(page) {
      await page.keyboard.press("Alt+Digit2");
      await expect(page.locator("#coachText")).toContainText("go back to Home");
      await page.waitForTimeout(400);
      await page.keyboard.press("Alt+Digit1");
    }
  },
  {
    title: "Swap two shortcuts",
    async play(page) {
      await drag(page, await center(tile(page, "Maps")), await center(tile(page, "Music")));
    }
  },
  {
    title: "Resize Notes",
    async play(page) {
      const box = await lia(page).locator("#notesWidget").boundingBox();
      await drag(page, [box.x + box.width - 1, box.y + box.height / 2], [box.x + box.width + 106, box.y + box.height / 2]);
      await expect(page.locator("#coachText")).toContainText("undo the resize");
      await page.waitForTimeout(500);
      await page.keyboard.press(`${MOD}+KeyZ`);
    }
  },
  {
    title: "Move several shortcuts",
    async play(page) {
      await selectBox(page, "Install", "Source");
      await expect(page.locator("#coachText")).toContainText("drag any selected shortcut");
      const [x, y] = await center(tile(page, "Privacy"));
      await drag(page, [x, y], [x, y + 106]);
    }
  },
  {
    title: "Drag in a link",
    async play(page) {
      await dropLink(page);
      await expect(tile(page, "Library")).toBeVisible();
    }
  },
  {
    title: "Change the look",
    async play(page) {
      await lia(page).locator("#settingsButton").click();
      await expect(page.locator("#coachText")).toContainText("Change the theme");
      await lia(page).locator('#settingsMenu input[name="theme"][value="dark"] + span').click();
      await expect(page.locator("#coachStep")).toHaveText("Done");
      await page.waitForTimeout(400);
      await page.locator("#coachNext").click();
    }
  },
  {
    title: "Search the web or a chatbot",
    async play(page) {
      await page.keyboard.press("/");
      await page.keyboard.type("how do owls fly", { delay: 40 });
      await expect(page.locator("#coachText")).toContainText("ask a chatbot");
      await lia(page).locator("#chatModeButton").click();
    }
  }
];

async function playTour(page, { from = 0, onStep = async () => {} } = {}) {
  for (const step of TOUR_STEPS.slice(from)) {
    await expect(page.locator("#coachTitle")).toHaveText(step.title);
    await onStep(step.title, "before");
    await step.play(page);
    await onStep(step.title, "after");
  }
  await expect(page.locator("#coachTitle")).toHaveText("Tour complete");
}

module.exports = { MOD, TOUR_STEPS, appFrame, center, drag, dropLink, lia, openTask, playTour, readState, selectBox, tile };
