const { test, expect } = require("./fixtures.cjs");

const HOST = "https://cookie-check.example";
const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);

async function revealControls(page) {
  const controlBar = page.locator("#controlBar");
  if (!await controlBar.evaluate((bar) => bar.classList.contains("is-auto-hiding"))) {
    await expect(controlBar).toBeVisible();
    return;
  }
  const viewport = page.viewportSize() || { width: 1280, height: 720 };
  await page.mouse.move(viewport.width - 1, Math.round(viewport.height / 2));
  await expect(controlBar).toHaveClass(/is-revealed/);
}

async function syntheticJpeg(page) {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 2560;
    canvas.height = 1440;
    const context = canvas.getContext("2d");
    context.fillStyle = "#2457a2";
    context.fillRect(0, 0, 2560, 1440);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  return Buffer.from(bytes);
}

test("remote icon, background, and title requests carry no cookies", async ({ liaPage, context }) => {
  // A SameSite=None cookie is the kind Chromium attaches to cross-site
  // requests by default, so it would be sent unless the fetch omits credentials.
  await context.addCookies([{
    name: "session", value: "synthetic-session", url: `${HOST}/`, secure: true, sameSite: "None"
  }]);
  const background = await syntheticJpeg(liaPage);
  const seen = {};
  await context.route(`${HOST}/**`, async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    seen[pathname] = (await request.allHeaders()).cookie ?? null;
    if (pathname === "/icon.png") {
      return route.fulfill({ status: 200, contentType: "image/png", body: PNG_1PX });
    }
    if (pathname === "/background.jpg") {
      return route.fulfill({ status: 200, contentType: "image/jpeg", body: background });
    }
    return route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><title>Cookie check page</title>"
    });
  });

  // Title autofill and the icon fetch both run from the shortcut editor.
  await revealControls(liaPage);
  await liaPage.locator("#addTileButton").click();
  await liaPage.locator("#urlPromptInput").fill(`${HOST}/page`);
  await liaPage.getByRole("button", { name: /Next/ }).click();
  await expect(liaPage.locator("#tileDialog")).toHaveAttribute("open", "");
  await expect(liaPage.locator("#tileTitle")).toHaveValue("Cookie check page");
  await liaPage.getByRole("radio", { name: "Image", exact: true }).check({ force: true });
  await liaPage.locator("#tileImage").fill(`${HOST}/icon.png`);
  await expect.poll(() => liaPage.locator("#dialogIconPreview")
    .evaluate((element) => element.style.backgroundImage)).toContain("blob:");
  await liaPage.locator("#tileDialog").getByRole("button", { name: "Cancel" }).click();

  await liaPage.mouse.move(0, 0);
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#bgTypeSelect").selectOption("image");
  await liaPage.locator("#bgUrlInput").fill(`${HOST}/background.jpg`);
  await liaPage.locator("#bgUrlInput").blur();
  await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.bgVal))
    .toBe(`${HOST}/background.jpg`);

  expect(Object.keys(seen).sort()).toEqual(["/background.jpg", "/icon.png", "/page"]);
  expect(seen).toEqual({ "/page": null, "/icon.png": null, "/background.jpg": null });
});
