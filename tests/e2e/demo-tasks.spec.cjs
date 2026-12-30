const path = require("node:path");
const { expect, test } = require("./demo-fixtures.cjs");
const { MOD, center, drag, lia, readState, selectBox, tile } = require("./demo-helpers.cjs");

const PICTURE = path.resolve(__dirname, "../../icon128.png");

async function openEditor(page, title = "Maps") {
  await tile(page, title).hover();
  await lia(page).getByRole("button", { name: `Shortcut details for ${title}`, exact: true }).click();
  await expect(lia(page).locator("#tileDialog")).toBeVisible();
}

const saveEditor = (page) => lia(page).locator("#saveTileButton").click();
const openSettings = (page) => lia(page).locator("#settingsButton").click();
const slide = (page, id, key, presses = 1) => lia(page).locator(id).focus().then(async () => {
  for (let i = 0; i < presses; i += 1) await page.keyboard.press(key);
});

async function chooseOption(page, selector, name) {
  await lia(page).locator(selector).selectOption({ label: name });
}

// Starting a task scrolls the page to the demo.
async function settled(page) {
  let last = -1;
  await expect.poll(async () => {
    const { y } = await page.locator("#windowBody").boundingBox();
    const still = y === last;
    last = y;
    return still;
  }, { intervals: [100] }).toBe(true);
}

// How a visitor does each task in the "Things to try" list, in the interface.
const PLAYS = {
  async "move-widget"(page) {
    const [x, y] = await center(lia(page).locator("#notesConfigButton"));
    await drag(page, [x, y], [x, y + 106]);
  },
  async grid(page) {
    await openSettings(page);
    await slide(page, "#rowsInput", "ArrowRight");
  },
  async pan(page) {
    await openSettings(page);
    await slide(page, "#iconSizeSlider", "End");
    await lia(page).locator("#settingsButton").click();
    await expect(lia(page).locator("#settingsMenu")).toBeHidden();
    const board = await page.locator("#windowBody").boundingBox();
    await drag(page, [board.x + 300, board.y + 50], [board.x + 100, board.y + 50]);
  },
  async add(page) {
    await lia(page).locator("#addTileButton").click();
    await page.keyboard.type("openlibrary.org");
    await page.keyboard.press("Enter");
    await expect(lia(page).locator("#tileTitle")).toHaveValue("Library");
    await saveEditor(page);
  },
  async bulk(page) {
    await page.locator("#coachAction").click();
    await lia(page).locator("#addTileButton").click();
    await lia(page).locator("#bulkAddButton").click();
    await lia(page).locator("#bulkUrlsInput").focus();
    await page.keyboard.press(`${MOD}+KeyV`);
    await lia(page).locator("#bulkAddSubmitButton").click();
  },
  async paste(page) {
    await page.locator("#coachAction").click();
    await expect(page.locator("#coachText")).toContainText("Links copied");
    await page.keyboard.press(`${MOD}+KeyV`);
  },
  async edit(page) {
    await openEditor(page);
    await lia(page).locator("#tileTitle").fill("Atlas");
    await saveEditor(page);
  },
  async monogram(page) {
    await openEditor(page);
    await lia(page).locator("#sourceMonogram + span").click();
    await lia(page).locator("#monogramTextInput").fill("🧭");
    await saveEditor(page);
  },
  async image(page) {
    await openEditor(page);
    await lia(page).locator("#sourceImage + span").click();
    await lia(page).locator("#tileFile").setInputFiles(PICTURE);
    await expect(lia(page).locator("#tileImageName")).toContainText("128");
    await saveEditor(page);
  },
  async duplicate(page) {
    await openEditor(page);
    await lia(page).locator("#duplicateTileButton").click();
  },
  async delete(page) {
    await openEditor(page);
    await lia(page).locator("#deleteTileButton").click();
    await expect(page.locator("#coachText")).toContainText("restore it");
    await page.keyboard.press(`${MOD}+KeyZ`);
  },
  async "open-several"(page) {
    await selectBox(page);
    await lia(page).locator("#openSelectionButton").click();
    await expect(page.locator(".tab-open")).toHaveText(["allaboutbirds.org", "archive.org", "seat61.com"]);
  },
  async engine(page) {
    await lia(page).locator("#searchModeButton").click();
    await lia(page).getByRole("menuitemradio", { name: "Startpage" }).click();
  },
  async "custom-engine"(page) {
    await page.locator("#coachAction").click();
    await lia(page).locator("#searchConfigButton").click();
    await chooseOption(page, "#searchEngineSelect", "Custom search engine…");
    await lia(page).locator("#customSearchUrl").focus();
    await page.keyboard.press(`${MOD}+KeyV`);
    await page.keyboard.press("Tab");
    await lia(page).locator("#saveSearchConfigButton").click();
  },
  async "background-search"(page) {
    await page.keyboard.press("/");
    await page.keyboard.type("owls");
    await page.keyboard.press(`${MOD}+Enter`);
    await expect(page.locator(".tab-open")).toHaveText("duckduckgo.com");
    await expect(lia(page).locator("#searchInput")).toHaveValue("owls");
  },
  async write(page) {
    await lia(page).locator("#notesInput").click();
    await page.keyboard.type("Hello");
  },
  async "note-look"(page) {
    await lia(page).locator("#notesConfigButton").click();
    await lia(page).locator('input[name="notesColorMode"][value="yellow"] + span').click();
    await lia(page).locator("#saveNotesConfigButton").click();
  },
  async widgets(page) {
    await lia(page).locator("#widgetsButton").click();
    await lia(page).locator("#showNotesWidgetToggle + .slider").click();
  },
  async pattern(page) {
    await openSettings(page);
    await chooseOption(page, "#bgTextureSelect", "Rings");
  },
  async wallpaper(page) {
    await openSettings(page);
    await chooseOption(page, "#bgTypeSelect", "Image");
    await lia(page).locator("#bgUploadInput").setInputFiles(PICTURE);
  },
  async labels(page) {
    await openSettings(page);
    await lia(page).locator("#showLabelsToggle + .slider").click();
  },
  async "control-bar"(page) {
    await openSettings(page);
    await lia(page).locator('input[name="controlBarPosition"][value="left"] + span').click();
  },
  async profiles(page) {
    await lia(page).locator("#profilesButton").click();
    await lia(page).locator("#addProfileButton").click();
  },
  async "copy-to"(page) {
    await openEditor(page);
    await lia(page).locator("#copyTileButton").click();
    await lia(page).locator("#copyToMenu").getByText("Work").click();
  },
  async "copy-paste"(page) {
    await selectBox(page);
    await page.keyboard.press(`${MOD}+KeyC`);
    await page.keyboard.press("Alt+Digit2");
    await expect(page.locator("#coachText")).toContainText("Names and icons");
    await page.keyboard.press(`${MOD}+KeyV`);
    await expect(tile(page, "Trains")).toHaveCount(1);
  },
  async export(page) {
    await openSettings(page);
    await lia(page).locator("#importExportButton").click();
    const [download] = await Promise.all([page.waitForEvent("download"), lia(page).locator("#exportConfigButton").click()]);
    expect(download.suggestedFilename()).toMatch(/\.json$/);
  },
  async import(page) {
    await openSettings(page);
    await lia(page).locator("#importExportButton").click();
    const [download] = await Promise.all([page.waitForEvent("download"), lia(page).locator("#exportProfileButton").click()]);
    await openSettings(page);
    await lia(page).locator("#importExportButton").click();
    await lia(page).locator("#importProfileButton").click();
    await lia(page).locator("#importFileInput").setInputFiles(await download.path());
  },
  async offline(page) {
    await openSettings(page);
    await lia(page).locator("#connectedFeaturesToggle + .slider").click();
  },
  async keys(page) {
    await page.keyboard.press("?");
  }
};
// The tour's own steps are played in demo-tour.spec.cjs, and first-run setup in
// demo-page.spec.cjs.
const PLAYED_ELSEWHERE = ["switch", "swap", "stretch", "group", "drop", "look", "ask", "first-run"];

test("every task in the list is played by a test", async ({ demo }) => {
  const listed = await demo.locator("#try [data-task]").evaluateAll((buttons) => buttons.map((button) => button.dataset.task));
  expect(listed.sort()).toEqual([...Object.keys(PLAYS), ...PLAYED_ELSEWHERE].sort());
});

for (const [id, play] of Object.entries(PLAYS)) {
  test(`the ${id} task notices when it is done`, async ({ demo, outside }) => {
    const item = demo.locator(`#try [data-task="${id}"]`);
    await item.click();
    await expect(demo.locator("#coachStep")).toHaveText("Try it");
    await expect(demo.locator("#coach")).toBeInViewport();
    await settled(demo);
    await play(demo);
    await expect(demo.locator("#coachStep")).toHaveText("Done");
    await expect(item).toHaveClass(/is-done/);
    expect(await readState(demo, () => document.querySelectorAll(".problem-notification:not([hidden])").length)).toBe(0);
    expect(outside).toEqual([]);
  });
}
