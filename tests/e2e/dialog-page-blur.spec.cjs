const { test, expect } = require("./fixtures.cjs");

// A backdrop blur smooths away the dither in a gradient background, so over a
// gradient the page's content blurs instead and the backdrop only dims.
const BLUR = "blur(5px)";

const PARTS = [
  "#controlBar", "#searchWidget", "#notesWidget", "#shortcutList", "#emptyProfileHint",
  "#settingsMenu", "#profilesMenu", "#widgetsMenu", "#searchProviderMenu",
  "#selectionBar", "#shortcutUndoNotification", "#profileCopyNotification"
];

function layers(page, dialogId) {
  return page.evaluate(([id, parts]) => {
    const style = (target, pseudo) => getComputedStyle(document.querySelector(target), pseudo);
    return {
      backdrop: style(`#${id}`, "::backdrop").backdropFilter,
      dim: style(`#${id}`, "::backdrop").backgroundColor,
      pattern: style("body", "::before").filter,
      parts: Object.fromEntries(parts.map((part) => [part, style(part).filter]))
    };
  }, [dialogId, PARTS]);
}

const allParts = (filter) => Object.fromEntries(PARTS.map((part) => [part, filter]));

async function enableNotes(page) {
  await page.locator("#widgetsButton").click();
  await page.locator(".settings-row").filter({ hasText: "Notes" }).locator("label.switch").click();
  await expect(page.locator("#notesWidget")).toBeVisible();
  await page.keyboard.press("Escape");
}

test("over a gradient, every dialog dims the background and blurs only the page's content", async ({ liaPage }) => {
  await expect(liaPage.locator("body")).toHaveClass(/bg-gradient/);
  const ids = await liaPage.evaluate(() => [...document.querySelectorAll("dialog")].map((dialog) => dialog.id));
  expect(ids.length).toBeGreaterThan(5);
  for (const id of ids.filter((id) => id !== "notesConfigDialog")) {
    await liaPage.evaluate((dialogId) => showModalDialog(document.getElementById(dialogId)), id);
    expect(await layers(liaPage, id), id).toEqual({
      backdrop: "none", dim: expect.stringMatching(/^rgba\(.*0\.\d+\)$/), pattern: BLUR, parts: allParts(BLUR)
    });
    await liaPage.evaluate((dialogId) => document.getElementById(dialogId).close(), id);
  }
  expect((await layers(liaPage, "tileDialog")).parts).toEqual(allParts("none"));
});

test("over a gradient, Notes settings blurs everything but the note", async ({ liaPage }) => {
  await enableNotes(liaPage);
  await liaPage.locator("#notesConfigButton").click();
  await expect(liaPage.locator("#notesConfigDialog")).toBeVisible();
  const open = await layers(liaPage, "notesConfigDialog");
  expect(open.parts).toEqual({ ...allParts(BLUR), "#notesWidget": "none" });
  expect(open.pattern).toBe(BLUR);
  expect(await liaPage.evaluate(() =>
    getComputedStyle(document.querySelector(".page-shell"), "::after").backdropFilter)).toBe("none");
});

test.describe("with shortcuts", () => {
  test.use({ seedShortcuts: true });

  for (const width of [1200, 700]) {
    test(`a dialog moves nothing on the page at ${width}px wide`, async ({ liaPage }) => {
      await enableNotes(liaPage);
      await liaPage.setViewportSize({ width, height: 800 });
      const rects = () => liaPage.evaluate(() =>
        [...document.querySelectorAll("#controlBar, #searchWidget, #notesWidget, .tile")].map((part) => {
          const { x, y, width, height } = part.getBoundingClientRect();
          return [part.id || part.className, x, y, width, height];
        }));
      let closed;
      await expect.poll(async () => {
        const last = closed;
        closed = await rects();
        return JSON.stringify(last) === JSON.stringify(closed);
      }).toBe(true);
      expect(closed.length).toBeGreaterThan(3);
      for (const id of ["keyboardHelpDialog", "notesConfigDialog"]) {
        await liaPage.evaluate((dialogId) => showModalDialog(document.getElementById(dialogId)), id);
        expect(await rects(), id).toEqual(closed);
        await liaPage.evaluate((dialogId) => document.getElementById(dialogId).close(), id);
      }
    });
  }

  test("a sliding shortcut still passes over Search behind Notes settings", async ({ liaPage }) => {
    await enableNotes(liaPage);
    await liaPage.locator("#notesConfigButton").click();
    // The open dialog makes the page inert, which hides it from hit tests.
    const onTop = await liaPage.evaluate(() => {
      const list = getComputedStyle(document.querySelector("#shortcutList"));
      const search = getComputedStyle(document.querySelector("#searchWidget"));
      return Number(list.zIndex) > Number(search.zIndex);
    });
    expect(onTop).toBe(true);
  });
});

test("a second dialog blurs the first one through its backdrop", async ({ liaPage }) => {
  await liaPage.evaluate(() => {
    showModalDialog(searchConfigDialog);
    showModalDialog(connectedFeaturesDialog);
  });
  const both = await layers(liaPage, "connectedFeaturesDialog");
  expect(both.backdrop).toBe(BLUR);
  expect(both.parts).toEqual(allParts("none"));
  await liaPage.evaluate(() => connectedFeaturesDialog.close());
  expect((await layers(liaPage, "searchConfigDialog")).backdrop).toBe("none");
});

test("solid backgrounds keep the backdrop blur", async ({ liaPage }) => {
  await liaPage.evaluate(() => document.body.classList.remove("bg-gradient"));
  await liaPage.evaluate(() => showModalDialog(keyboardHelpDialog));
  const open = await layers(liaPage, "keyboardHelpDialog");
  expect(open.backdrop).toBe(BLUR);
  expect(open.parts).toEqual(allParts("none"));
  expect(open.pattern).toBe("none");
});

test("a background pattern stays itself behind the shortcut editor instead of dimming the page again", async ({ liaPage }) => {
  await liaPage.evaluate(() => document.body.classList.add("bg-texture-grid"));
  const pattern = () => liaPage.evaluate(() => {
    const { backgroundColor, backgroundImage, zIndex, backdropFilter } = getComputedStyle(document.body, "::before");
    return { backgroundColor, backgroundImage, zIndex, backdropFilter };
  });
  const closed = await pattern();
  await liaPage.evaluate(() => openEditor());
  await expect(liaPage.locator("#tileDialog")).toBeVisible();
  await expect(liaPage.locator("body")).toHaveClass(/modal-open/);
  expect(await pattern()).toEqual(closed);
  expect(closed.backgroundColor).toBe("rgba(0, 0, 0, 0)");
});
