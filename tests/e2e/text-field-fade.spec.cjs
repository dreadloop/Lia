const { test, expect } = require("./fixtures.cjs");

const LONG_URL = `https://example.com/wallpapers/${"a".repeat(120)}.jpg`;

async function fadeWidths(input) {
  return input.evaluate(async (element) => {
    // Scroll timelines update on the next frames, not synchronously.
    for (let frame = 0; frame < 3; frame += 1) await new Promise(requestAnimationFrame);
    const style = getComputedStyle(element);
    return [style.getPropertyValue("--scroll-fade-start"), style.getPropertyValue("--scroll-fade-end")];
  });
}

test("a text field drops its edge fade once its text fits again", async ({ liaPage }) => {
  await liaPage.locator("#settingsButton").click({ force: true });
  await liaPage.locator("#bgTypeSelect").selectOption("image");
  const input = liaPage.locator("#bgUrlInput");

  await input.fill(LONG_URL);
  await input.evaluate((element) => { element.scrollLeft = element.scrollWidth; });
  await expect.poll(async () => (await fadeWidths(input))[0]).toBe("24px");

  await input.fill("https://e.com/a.jpg");
  await expect.poll(() => fadeWidths(input)).toEqual(["0px", "0px"]);

  await input.fill(LONG_URL);
  await input.evaluate((element) => { element.scrollLeft = element.scrollWidth; });
  await expect.poll(async () => (await fadeWidths(input))[0]).toBe("24px");

  // Code that clears the field, such as the Image field's Clear button.
  await input.evaluate((element) => { element.value = ""; });
  await expect.poll(() => fadeWidths(input)).toEqual(["0px", "0px"]);
});
