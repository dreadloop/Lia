// Page helpers shared by the browser tests split out of the former lia.spec.cjs.
const { expect } = require("./fixtures.cjs");

async function revealControls(page) {
  const controlBar = page.locator("#controlBar");
  // Closing a dialog clears is-revealed even when the bar stays visible.
  if (!await controlBar.evaluate((bar) => bar.classList.contains("is-auto-hiding"))) {
    await expect(controlBar).toBeVisible();
    return;
  }
  const viewport = page.viewportSize() || { width: 1280, height: 720 };
  const position = await page.locator("#controlBar").getAttribute("data-position") || "right";
  const points = {
    top: [Math.round(viewport.width / 2), 1],
    right: [viewport.width - 1, Math.round(viewport.height / 2)],
    bottom: [Math.round(viewport.width / 2), viewport.height - 1],
    left: [1, Math.round(viewport.height / 2)]
  };
  await page.mouse.move(...points[position]);
  await expect(controlBar).toHaveClass(/is-revealed/);
}

async function addShortcut(page, url, title) {
  await revealControls(page);
  await page.locator("#addTileButton").click();
  await page.locator("#urlPromptInput").fill(url);
  await page.getByRole("button", { name: /Next/ }).click();
  await expect(page.locator("#tileDialog")).toHaveAttribute("open", "");
  await expect(page.locator("#dialogTitle")).toHaveText("Add shortcut");
  await expect(page.locator("#saveTileButton")).toHaveText("Add");
  await page.locator("#tileTitle").fill(title);
  await page.locator("#saveTileButton").click();
  await expect(page.locator("#tileDialog")).not.toHaveAttribute("open", "");
}

async function openShortcutEditor(page, url) {
  await revealControls(page);
  await page.locator("#addTileButton").click();
  await page.locator("#urlPromptInput").fill(url);
  await page.getByRole("button", { name: /Next/ }).click();
  await expect(page.locator("#tileDialog")).toHaveAttribute("open", "");
}

async function readActiveProfile(page) {
  return page.evaluate(async () => {
    const active = await chrome.storage.local.get("liaActiveProfileId:v1");
    const profileId = active["liaActiveProfileId:v1"];
    const recordKey = `liaProfile:v2:${profileId}`;
    const record = await chrome.storage.local.get(recordKey);
    return record[recordKey];
  });
}

async function expectKeyboardLandmarksInOrder(page) {
  await expect.poll(() => page.locator("#grid").evaluate((grid) => {
    const children = [...grid.children];
    const searchIndex = children.indexOf(document.querySelector("#searchWidget"));
    const notesIndex = children.indexOf(document.querySelector("#notesWidget"));
    const controlIndex = children.indexOf(document.querySelector("#controlBar"));
    const shortcutIndex = children.indexOf(document.querySelector("#shortcutList"));
    return searchIndex >= 0
      && searchIndex < notesIndex
      && notesIndex < controlIndex
      && controlIndex < shortcutIndex;
  })).toBe(true);
}

function syntheticPngUpload(name = 'synthetic.png') {
  return { name, mimeType: 'image/png', buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'
  ) };
}

const STORAGE_PROBLEM = "Browser storage failed, so your last change may not be saved. Reload this tab, then try again.";
// Reloading would lose what was typed, so a dialog does not suggest it.
const DIALOG_STORAGE_PROBLEM = "Browser storage failed, so this may not be saved. Try again.";

// The failure notifications on the page, oldest first.
const problems = (page) => page.locator(".problem-notification .profile-copy-message");
const dialogError = (page) => page.locator("dialog[open] .dialog-error:not(:empty)");

module.exports = {
  STORAGE_PROBLEM,
  DIALOG_STORAGE_PROBLEM,
  dialogError,
  problems,
  revealControls,
  addShortcut,
  openShortcutEditor,
  readActiveProfile,
  expectKeyboardLandmarksInOrder,
  syntheticPngUpload
};
