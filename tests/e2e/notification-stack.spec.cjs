const { test, expect } = require("./fixtures.cjs");

// Notifications stack in the order they appeared: the newest sits at the
// bottom, where every new result appears, and older ones move up.
test.use({ seedShortcuts: true });

const GAP = 10;

// Measures after the enter animation and any slide have finished.
async function box(page, id) {
  const locator = page.locator(`#${id}`);
  await locator.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
  return locator.boundingBox();
}

async function deleteFirstShortcut(page) {
  await page.evaluate(() => openEditor(state.tiles[0]));
  await page.locator("#deleteTileButton").click();
  await expect(page.locator("#shortcutUndoNotification")).toBeVisible();
}

test("a newer notification appears at the bottom and older ones move up", async ({ liaPage }) => {
  await deleteFirstShortcut(liaPage);
  const undoAlone = await box(liaPage, "shortcutUndoNotification");

  await liaPage.evaluate(() => showProfileCopyNotification("Copied 1 shortcut to Work."));
  const copy = liaPage.locator("#profileCopyNotification");
  await expect(copy).toBeVisible();
  // The newest takes the bottom place; Undo sits above it and stays usable.
  await expect.poll(async () => (await box(liaPage, "profileCopyNotification")).y
    + (await box(liaPage, "profileCopyNotification")).height).toBeCloseTo(undoAlone.y + undoAlone.height, 0);
  await expect.poll(async () => {
    const undo = await box(liaPage, "shortcutUndoNotification");
    const copied = await box(liaPage, "profileCopyNotification");
    return Math.round(copied.y - (undo.y + undo.height));
  }).toBe(GAP);
  await expect(liaPage.locator("#shortcutUndoButton")).toBeVisible();

  // Closing the newer one lets Undo return to the bottom.
  await liaPage.locator("#profileCopyDismissButton").click();
  await expect(copy).toBeHidden();
  await expect.poll(async () => (await box(liaPage, "shortcutUndoNotification")).y).toBeCloseTo(undoAlone.y, 0);

  // Undo still works after moving.
  const count = await liaPage.locator(".tile").count();
  await liaPage.locator("#shortcutUndoButton").click();
  await expect(liaPage.locator(".tile")).toHaveCount(count + 1);
});

test("an Undo that arrives after a copy notification stacks below it instead of replacing it", async ({ liaPage }) => {
  await liaPage.evaluate(() => showProfileCopyNotification("Copied 1 shortcut to Work."));
  const copyAlone = await box(liaPage, "profileCopyNotification");
  await deleteFirstShortcut(liaPage);

  await expect(liaPage.locator("#profileCopyNotification")).toBeVisible();
  await expect.poll(async () => {
    const undo = await box(liaPage, "shortcutUndoNotification");
    return Math.round(undo.y + undo.height - (copyAlone.y + copyAlone.height));
  }).toBe(0);
  await expect.poll(async () => {
    const undo = await box(liaPage, "shortcutUndoNotification");
    const copied = await box(liaPage, "profileCopyNotification");
    return Math.round(undo.y - (copied.y + copied.height));
  }).toBe(GAP);
});
