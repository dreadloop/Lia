const { test, expect } = require("./fixtures.cjs");

const lines = ["Line one of the note", "Line two of the note", "Line three of the note",
  "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const text = lines.join("\n");
const endOfLine = (index) => lines.slice(0, index + 1).join("\n").length;

async function openNotes(page) {
  await page.locator("#widgetsButton").click();
  await page.locator(".settings-row").filter({ hasText: "Notes" }).locator("label.switch").click();
  await page.keyboard.press("Escape");
  await page.locator("#notesInput").fill(text);
  return page.locator("#notesInput").boundingBox();
}

const selection = (page) => page.locator("#notesInput")
  .evaluate((input) => [input.selectionStart, input.selectionEnd]);

test("a Notes drag selection follows the pointer outside the widget", async ({ liaPage }) => {
  const box = await openNotes(liaPage);
  const lineHeight = 14 * 1.55;
  const lineY = (index) => box.y + 22 + lineHeight * (index + 0.5);

  await liaPage.mouse.move(box.x + 30, lineY(0));
  await liaPage.mouse.down();
  await liaPage.mouse.move(box.x + 120, lineY(0), { steps: 4 });
  // Past the right edge, beside the third line, over the grid.
  await liaPage.mouse.move(box.x + box.width + 120, lineY(2), { steps: 8 });
  const [start, besideThirdLine] = await selection(liaPage);
  expect(start).toBeGreaterThan(0);
  expect(besideThirdLine).toBe(endOfLine(2));

  // Above and left of the widget, the selection runs back to the start
  // instead of collapsing or jumping elsewhere.
  await liaPage.mouse.move(box.x - 40, box.y - 60, { steps: 8 });
  expect(await selection(liaPage)).toEqual([0, start]);
  await liaPage.mouse.up();
  expect(await selection(liaPage)).toEqual([0, start]);
  await expect(liaPage.locator("#notesInput")).toBeFocused();
});

test("a Notes click still places the caret where it lands", async ({ liaPage }) => {
  const box = await openNotes(liaPage);
  await liaPage.mouse.click(box.x + box.width - 60, box.y + 22 + 14 * 1.55 * 1.5);
  const [start, end] = await selection(liaPage);
  expect(start).toBe(end);
  expect(start).toBeGreaterThan(endOfLine(0));
  expect(start).toBeLessThanOrEqual(endOfLine(1));
});
