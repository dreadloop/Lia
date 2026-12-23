const { test, expect } = require("./fixtures.cjs");

const isOpen = (select) => select.evaluate((element) => element.matches(":open"));

async function expectAligned(select) {
  const edges = await select.evaluate((element) => {
    const field = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const option = element.options[0];
    const row = option.getBoundingClientRect();
    return {
      fieldText: field.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft),
      rowText: row.left + parseFloat(getComputedStyle(option).paddingLeft),
      // The menu adds a 1px border and 5px padding around its rows.
      left: row.left - 6 - field.left,
      right: row.right + 6 - field.right
    };
  });
  expect(edges.left).toBeCloseTo(0, 0);
  expect(edges.right).toBeCloseTo(0, 0);
  expect(edges.rowText).toBeCloseTo(edges.fieldText, 0);
}

test("a Settings menu lines up with its field and closes without closing Settings", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  const settings = liaPage.locator("#settingsMenu");
  const select = liaPage.locator("#labelColorModeSelect");

  await select.click();
  await expectAligned(select);
  await liaPage.keyboard.press("Escape");
  await expect.poll(() => isOpen(select)).toBe(false);
  await expect(settings).toBeVisible();

  await select.click();
  await liaPage.mouse.click(5, 5);
  await expect.poll(() => isOpen(select)).toBe(false);
  await expect(settings).toBeVisible();

  await liaPage.mouse.click(5, 5);
  await expect(settings).toBeHidden();
});

test("a Search settings menu closes without discarding the dialog's draft", async ({ liaPage }) => {
  await liaPage.locator("#searchConfigButton").click({ force: true });
  const dialog = liaPage.locator("#searchConfigDialog");
  const engine = liaPage.locator("#searchEngineSelect");
  const chatbot = liaPage.locator("#chatbotSelect");

  await engine.click();
  await expectAligned(engine);
  await engine.locator('option[value="google"]').click();
  await expect(engine).toHaveValue("google");
  await expect.poll(() => isOpen(engine)).toBe(false);

  await chatbot.click();
  await expectAligned(chatbot);
  await liaPage.keyboard.press("Escape");
  await expect.poll(() => isOpen(chatbot)).toBe(false);
  await expect(dialog).toBeVisible();

  await chatbot.click();
  await liaPage.mouse.click(5, 5);
  await expect.poll(() => isOpen(chatbot)).toBe(false);
  await expect(dialog).toBeVisible();
  await expect(engine).toHaveValue("google");

  await liaPage.mouse.click(5, 5);
  await expect(dialog).toBeHidden();
});

// Presses the strip of the menu beside its rows, which must keep row focus.
async function pressMenuPadding(page, select) {
  const row = await select.locator("option").first().boundingBox();
  await page.mouse.click(row.x + row.width + 2.5, row.y + row.height / 2);
  expect(await isOpen(select)).toBe(true);
}

test("the press that closes a menu does not use the control under it", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  const settings = liaPage.locator("#settingsMenu");
  const select = liaPage.locator("#labelColorModeSelect");
  const dark = liaPage.locator('input[name="theme"][value="dark"]');
  const columns = liaPage.locator("#columnsInput");
  const columnsBefore = await columns.inputValue();
  const pressOver = async (target, position) => {
    await select.click();
    await expect.poll(() => isOpen(select)).toBe(true);
    await target.click({ force: true, position });
    await expect.poll(() => isOpen(select)).toBe(false);
    await expect(settings).toBeVisible();
  };

  await pressOver(liaPage.locator("#settingsButton"));
  await pressOver(dark.locator("xpath=.."));
  await expect(dark).not.toBeChecked();
  // The menu can cover the slider's middle, so open the one above it.
  await liaPage.locator("#bgTypeSelect").click();
  await columns.click({ force: true, position: { x: 3, y: 5 } });
  await expect.poll(() => isOpen(liaPage.locator("#bgTypeSelect"))).toBe(false);
  await expect(columns).toHaveValue(columnsBefore);

  // The next press works as usual.
  await dark.locator("xpath=..").click();
  await expect(dark).toBeChecked();
});

test("a menu whose padding was pressed still closes by itself", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  const settings = liaPage.locator("#settingsMenu");
  const select = liaPage.locator("#labelColorModeSelect");
  await select.click();
  await pressMenuPadding(liaPage, select);
  await liaPage.keyboard.press("ArrowDown");
  await expect(select.locator('option[value="white"]')).toBeFocused();
  await pressMenuPadding(liaPage, select);
  await liaPage.keyboard.press("Escape");
  await expect.poll(() => isOpen(select)).toBe(false);
  await expect(settings).toBeVisible();
  await liaPage.locator("#settingsButton").click();

  await liaPage.locator("#searchConfigButton").click({ force: true });
  const dialog = liaPage.locator("#searchConfigDialog");
  const engine = liaPage.locator("#searchEngineSelect");
  await engine.click();
  await pressMenuPadding(liaPage, engine);
  await liaPage.mouse.click(5, 5);
  await expect.poll(() => isOpen(engine)).toBe(false);
  await expect(dialog).toBeVisible();

  await engine.click();
  await dialog.locator("[data-close-search-config]").first().click({ force: true });
  await expect.poll(() => isOpen(engine)).toBe(false);
  await expect(dialog).toBeVisible();
});

test("a menu reopened by mouse shows no keyboard outline until a key is pressed", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  const select = liaPage.locator("#labelColorModeSelect");
  const outlinedRows = () => select.evaluate((element) => [...element.options]
    .filter((option) => getComputedStyle(option).outlineStyle !== "none")
    .map((option) => option.value));

  for (const close of [
    () => liaPage.mouse.click(5, 5),
    () => liaPage.keyboard.press("Escape")
  ]) {
    await select.click();
    expect(await outlinedRows()).toEqual([]);
    await liaPage.keyboard.press("ArrowDown");
    expect(await outlinedRows()).toEqual(["white"]);
    await close();
    await expect.poll(() => isOpen(select)).toBe(false);
  }
  await select.click();
  expect(await outlinedRows()).toEqual([]);
});

test("a field shows its ring while its menu is open and for the keyboard, not after a mouse press", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  const select = liaPage.locator("#labelColorModeSelect");

  await expect(select).toHaveCSS("box-shadow", "none");
  await select.click();
  await expect(select).not.toHaveCSS("box-shadow", "none");
  await liaPage.mouse.click(5, 5);
  await expect.poll(() => isOpen(select)).toBe(false);
  await expect(select).toHaveCSS("box-shadow", "none");

  await select.click();
  await select.locator('option[value="white"]').click();
  await expect(select).toHaveValue("white");
  await expect(select).toBeFocused();
  await expect(select).toHaveCSS("box-shadow", "none");

  await liaPage.keyboard.press("Shift+Tab");
  await liaPage.keyboard.press("Tab");
  await expect(select).toBeFocused();
  await expect(select).not.toHaveCSS("box-shadow", "none");

  // Choosing from the keyboard keeps the ring.
  await liaPage.keyboard.press("Space");
  await liaPage.keyboard.press("ArrowDown");
  await liaPage.keyboard.press("Enter");
  await expect(select).toHaveValue("black");
  await expect(select).not.toHaveCSS("box-shadow", "none");
});

test("a menu opens below its field, above when only that fits, and scrolls when neither does", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click();
  const select = liaPage.locator("#bgTextureSelect");
  const openedAt = async (height, fieldTop) => {
    await liaPage.setViewportSize({ width: 1280, height });
    // Pins the field so each case controls the room on both sides.
    await select.evaluate((element, top) => {
      element.style.translate = "";
      element.style.translate = `0 ${top - element.getBoundingClientRect().top}px`;
    }, fieldTop);
    await select.focus();
    await liaPage.keyboard.press("Space");
    await expect.poll(() => isOpen(select)).toBe(true);
    const result = await select.evaluate((element) => {
      const rows = [...element.options].map((option) => option.getBoundingClientRect());
      const field = element.getBoundingClientRect();
      return {
        below: rows[0].top >= field.bottom,
        above: rows.at(-1).bottom <= field.top,
        fits: rows[0].top >= 0 && rows.at(-1).bottom <= innerHeight
      };
    });
    // The last row must be reachable inside the window, scrolled or not.
    await liaPage.keyboard.press("End");
    await expect.poll(() => select.evaluate((element) => (
      [...element.options].at(-1).getBoundingClientRect().bottom <= innerHeight
    ))).toBe(true);
    await liaPage.keyboard.press("Escape");
    await expect.poll(() => isOpen(select)).toBe(false);
    return result;
  };

  // More room above, but enough below.
  expect(await openedAt(900, 480)).toEqual({ below: true, above: false, fits: true });
  expect(await openedAt(900, 700)).toEqual({ below: false, above: true, fits: true });
  expect(await openedAt(500, 200)).toEqual({ below: true, above: false, fits: false });
});
