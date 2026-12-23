const { test, expect } = require("./fixtures.cjs");

const captionOf = (page, id) => page.locator(`label:has(#${id}) > span:first-child, label[for="${id}"]`).first();
const isOpen = (select) => select.evaluate((element) => element.matches(":open"));

test("widget settings captions do not focus fields or open menus and pickers", async ({ liaPage }) => {
  await liaPage.locator("#searchConfigButton").click({ force: true });
  const engine = liaPage.locator("#searchEngineSelect");
  for (const id of ["searchEngineSelect", "chatbotSelect"]) {
    const select = liaPage.locator(`#${id}`);
    await captionOf(liaPage, id).click();
    expect(await isOpen(select)).toBe(false);
    await expect(select).not.toBeFocused();
  }

  await engine.click();
  await expect.poll(() => isOpen(engine)).toBe(true);
  await engine.locator('option[value="custom"]').click();
  await expect(engine).toHaveValue("custom");

  const url = liaPage.getByRole("textbox", { name: "Search URL", exact: true });
  await captionOf(liaPage, "customSearchUrl").click();
  await expect(url).not.toBeFocused();
  await url.click();
  await expect(url).toBeFocused();
});

test("shortcut editor captions do not focus fields, and choices keep clickable labels", async ({ liaPage }) => {
  await liaPage.evaluate(() => openEditor());
  const dialog = liaPage.locator("#tileDialog");
  await expect(dialog).toBeVisible();

  await dialog.locator("label:has(#sourceMonogram)").click();
  await expect(liaPage.locator("#sourceMonogram")).toBeChecked();
  for (const id of ["tileTitle", "tileUrl", "monogramTextInput"]) {
    await captionOf(liaPage, id).click();
    await expect(liaPage.locator(`#${id}`)).not.toBeFocused();
  }
  await dialog.locator("#monogramField label.switch").click();
  await expect(liaPage.locator("#monogramFillToggle")).not.toBeChecked();
});
