const { test, expect } = require("./fixtures.cjs");

test("shortcut details paints an atlas-backed preview without a fallback frame", async ({ liaPage }, testInfo) => {
  const result = await liaPage.evaluate(async () => {
    const image = "https://icons.example/preview.png";
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 32;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "red";
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = "blue";
    ctx.fillRect(32, 0, 32, 32);
    const blob = await new Promise(resolve => canvas.toBlob(resolve));
    const objectUrl = URL.createObjectURL(blob);
    await warmIconDecode(objectUrl);
    state.iconCache[image] = { cachedAt: Date.now() };
    replaceActiveIconAtlas({
      objectUrl, fingerprint: "preview-fixture",
      plan: { columns: 2, rows: 1, iconSize: 32 },
      cellByUrl: new Map([[image, { column: 1, row: 0 }]])
    });
    const fallbackLetters = [];
    const observer = new MutationObserver(records => {
      fallbackLetters.push(...records.filter(record => record.attributeName === "data-fallback-letter" && record.oldValue !== null));
    });
    observer.observe(dialogIconPreview, { attributes: true, attributeFilter: ["data-fallback-letter"], attributeOldValue: true });
    openEditor({ ...state.tiles[0], image });
    const immediate = {
      image: dialogIconPreview.style.backgroundImage,
      size: dialogIconPreview.style.backgroundSize,
      position: dialogIconPreview.style.backgroundPosition,
      source: dialogIconPreview.dataset.remoteIconUrl,
      timer: editorIconPreviewDebounceTimer,
      individualDecoded: Boolean(state.iconCache[image].objectUrl),
      letter: dialogIconPreview.dataset.fallbackLetter
    };
    await new Promise(resolve => requestAnimationFrame(resolve));
    observer.disconnect();
    return { ...immediate, objectUrl, flashedFallback: fallbackLetters.length > 0 };
  });
  expect(result.image).toContain(result.objectUrl);
  expect(result.size).toBe("168px 84px");
  expect(result.position).toBe("-84px 0px");
  expect(result.source).toBe("https://icons.example/preview.png");
  expect(result.timer).toBe(0);
  expect(result.individualDecoded).toBe(false);
  expect(result.flashedFallback).toBe(false);
  expect(result.letter).toBeUndefined();
  await expect(liaPage.locator("#dialogIconActionButton")).toHaveAttribute("aria-label", "Refresh icon");
  await expect(liaPage.locator("#dialogIconPreview")).toHaveAttribute("data-refresh-state", "idle");
  await expect(liaPage.locator("#tileTitle")).toBeFocused();
  await liaPage.screenshot({ path: testInfo.outputPath("atlas-preview.png") });

  const replacement = await liaPage.evaluate(async () => {
    const previous = state.activeIconAtlas;
    const objectUrl = previous.objectUrl;
    // A distinct validated atlas object URL can replace the active derivative.
    const nextUrl = URL.createObjectURL(await (await fetch(objectUrl)).blob());
    await warmIconDecode(nextUrl);
    replaceActiveIconAtlas({ ...previous, objectUrl: nextUrl, fingerprint: "replacement-fixture" });
    return { image: dialogIconPreview.style.backgroundImage,
      fingerprint: dialogIconPreview.dataset.iconAtlasFingerprint, nextUrl, objectUrl };
  });
  expect(replacement.image).toContain(replacement.nextUrl);
  expect(replacement.fingerprint).toBe("replacement-fixture");

  // Changing the source must clear the atlas crop and retain the normal debounce.
  await liaPage.locator("#tileImage").fill("https://icons.example/other.png");
  const changed = await liaPage.locator("#dialogIconPreview").evaluate(el => ({
    image: el.style.backgroundImage, size: el.style.backgroundSize,
    position: el.style.backgroundPosition, atlas: el.dataset.iconAtlasFingerprint,
    letter: el.dataset.fallbackLetter
  }));
  expect(changed.image).toBe("none");
  expect(changed.letter).toBe("G");
  expect(changed.size).toBe("");
  expect(changed.position).toBe("");
  expect(changed.atlas).toBeUndefined();
});
