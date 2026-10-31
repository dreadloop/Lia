const { test, expect } = require("./fixtures.cjs");

const DERIVATIVE_POLL_OPTIONS = { timeout: 15_000 };

async function openBackgroundSettings(page) {
  const viewport = page.viewportSize() || { width: 1280, height: 720 };
  const position = await page.locator("#controlBar").getAttribute("data-position") || "right";
  const points = {
    top: [Math.round(viewport.width / 2), 1],
    right: [viewport.width - 1, Math.round(viewport.height / 2)],
    bottom: [Math.round(viewport.width / 2), viewport.height - 1],
    left: [1, Math.round(viewport.height / 2)]
  };
  await page.mouse.move(...points[position]);
  await page.locator("#settingsButton").click();
}

async function syntheticBackgroundBytes(page, contentType) {
  const bytes = await page.evaluate(async (type) => {
    const canvas = document.createElement("canvas");
    canvas.width = 2560;
    canvas.height = 1440;
    const context = canvas.getContext("2d");
    // The left side stays transparent for formats that support alpha.
    context.fillStyle = "#2457a2";
    context.fillRect(1280, 0, 1280, 1440);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, type, 0.95));
    if (!blob || blob.type !== type) throw new Error(`Browser did not encode ${type}`);
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  }, contentType);
  return Buffer.from(bytes);
}

async function uploadSyntheticBackground(page, contentType) {
  const buffer = await syntheticBackgroundBytes(page, contentType);
  await openBackgroundSettings(page);
  await page.locator("#bgTypeSelect").selectOption("upload");
  await expect.poll(() => page.evaluate(() => state.activeProfile.settings.bgType)).toBe("upload");
  // setInputFiles dispatches the production change listener, including its
  // failure cleanup, instead of committing synthetic settings directly.
  await page.locator("#bgUploadInput").setInputFiles({
    name: `synthetic-background.${contentType.split("/")[1]}`,
    mimeType: contentType,
    buffer
  });
  await expect.poll(() => page.evaluate(() => isProfileAssetRef(state.activeProfile.settings.bgVal)),
    DERIVATIVE_POLL_OPTIONS).toBe(true);
  await page.locator("#settingsButton").click();
  return page.evaluate(async () => ({
    identity: backgroundSourceIdentity("upload", state.settings.bgVal),
    assetRef: state.settings.bgVal,
    sourceData: await storageGet(profileAssetStorageKey(profileAssetId(state.settings.bgVal)))
  }));
}

async function seedLegacyDerivative(page, source) {
  await expect.poll(() => page.evaluate(() => state.backgroundDerivativeTask === null),
    DERIVATIVE_POLL_OPTIONS).toBe(true);
  return page.evaluate(async ({ identity, assetRef, url }) => {
    const blob = assetRef
      ? await readProfileAssetBlob(assetRef)
      : await (await (await getBackgroundResponseCache()).match(backgroundCacheKey(url))).blob();
    const decoded = await decodeBackgroundBlob(blob);
    try {
      const oldEntry = state.backgroundDerivatives[identity];
      const created = await createBackgroundDerivative(decoded.image, identity,
        currentBackgroundDerivativeRequirement(), {
          sourceContentType: "image/png", replaceEntry: oldEntry
        });
      if (!created) throw new Error("Could not seed legacy WebP derivative");
      // Existing installations have no provenance field on these cache entries.
      delete created.entry.sourceContentType;
      clearTimeout(state.backgroundDerivativeSaveTimer);
      await storageSet(BACKGROUND_DERIVATIVE_CACHE_KEY, state.backgroundDerivatives);
      return { cacheKey: created.entry.cacheKey, contentType: created.entry.contentType };
    } finally { URL.revokeObjectURL(decoded.objectUrl); }
  }, source);
}

for (const sourceType of ["image/jpeg", "image/png", "image/webp"]) {
  test(`${sourceType} upload creates a source-appropriate derivative and survives reload`, async ({ liaPage }) => {
    const source = await uploadSyntheticBackground(liaPage, sourceType);
    const expectedType = sourceType === "image/jpeg" ? "image/jpeg" : "image/webp";
    await expect.poll(() => liaPage.evaluate((identity) => state.backgroundDerivatives[identity]?.contentType, source.identity), DERIVATIVE_POLL_OPTIONS)
      .toBe(expectedType);
    await expect.poll(() => liaPage.evaluate(async (identity) => {
      const saved = await storageGet(BACKGROUND_DERIVATIVE_CACHE_KEY);
      return saved?.[identity]?.contentType;
    }, source.identity), DERIVATIVE_POLL_OPTIONS).toBe(expectedType);

    await liaPage.reload();
    await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
    const result = await liaPage.evaluate(async ({ identity, assetRef }) => {
      const entry = state.backgroundDerivatives[identity];
      const cache = await getBackgroundResponseCache();
      const blob = await (await cache.match(entry.cacheKey)).blob();
      const decoded = await decodeBackgroundBlob(blob);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = decoded.image.naturalWidth;
        canvas.height = decoded.image.naturalHeight;
        const context = canvas.getContext("2d");
        context.drawImage(decoded.image, 0, 0);
        return {
          contentType: blob.type,
          displayedIdentity: state.displayedBackgroundDerivative?.sourceIdentity,
          alpha: context.getImageData(10, 10, 1, 1).data[3],
          sourceData: await storageGet(profileAssetStorageKey(profileAssetId(assetRef))),
          profileAsset: state.activeProfile.settings.bgVal
        };
      } finally {
        URL.revokeObjectURL(decoded.objectUrl);
      }
    }, source);
    expect(result.contentType).toBe(expectedType);
    expect(result.displayedIdentity).toBe(source.identity);
    expect(result.profileAsset).toBe(source.assetRef);
    expect(result.sourceData).toBe(source.sourceData);
    expect(result.alpha).toBe(sourceType === "image/jpeg" ? 255 : 0);
  });
}

test("a noisy large JPEG derivative adapts to the byte budget without changing its durable original", async ({ liaPage }) => {
  test.setTimeout(60_000);
  const original = await liaPage.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 7680;
    canvas.height = 4320;
    const context = canvas.getContext("2d");
    const pixels = context.createImageData(canvas.width, canvas.height);
    let random = 0x4c494131;
    for (let index = 0; index < pixels.data.length; index += 4) {
      random ^= random << 13;
      random ^= random >>> 17;
      random ^= random << 5;
      pixels.data[index] = random & 255;
      pixels.data[index + 1] = (random >>> 8) & 255;
      pixels.data[index + 2] = (random >>> 16) & 255;
      pixels.data[index + 3] = 255;
    }
    context.putImageData(pixels, 0, 0);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.25));
    if (!blob || blob.type !== "image/jpeg" || blob.size > MAX_BACKGROUND_UPLOAD_BYTES) {
      throw new Error("The noisy JPEG fixture must fit the original upload byte limit");
    }
    const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    globalThis.syntheticBudgetUpload = new File([blob], "noisy-budget.jpg", { type: blob.type });
    canvas.width = canvas.height = 0;
    return {
      byteSize: blob.size,
      digest: Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("")
    };
  });
  await openBackgroundSettings(liaPage);
  await liaPage.locator("#bgTypeSelect").selectOption("upload");
  await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.bgType)).toBe("upload");
  // Keep the multi-megabyte fixture inside the disposable page. Dispatch the
  // real file-input listener, just as setInputFiles does for the smaller cases.
  await liaPage.locator("#bgUploadInput").evaluate(input => {
    const transfer = new DataTransfer();
    transfer.items.add(globalThis.syntheticBudgetUpload);
    input.files = transfer.files;
    delete globalThis.syntheticBudgetUpload;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect.poll(() => liaPage.evaluate(() => isProfileAssetRef(state.activeProfile.settings.bgVal)),
    DERIVATIVE_POLL_OPTIONS).toBe(true);
  await liaPage.locator("#settingsButton").click();
  await expect.poll(() => liaPage.evaluate(() => state.backgroundDerivativeTask === null),
    DERIVATIVE_POLL_OPTIONS).toBe(true);

  const result = await liaPage.evaluate(async () => {
    const assetRef = state.settings.bgVal;
    const identity = backgroundSourceIdentity("upload", assetRef);
    const original = await readProfileAssetBlob(assetRef);
    await validateStoredBackgroundBlob(original);
    const decoded = await decodeBackgroundBlob(original);
    const originalEncode = canvasToBlob;
    const attempts = [];
    // The writable declaration intercepts each real Chromium encode. The
    // first over-budget result is observed inside the production retry loop.
    canvasToBlob = async (...args) => {
      const blob = await originalEncode(...args);
      attempts.push({ quality: args[2], byteSize: blob.size, contentType: blob.type });
      return blob;
    };
    try {
      const created = await createBackgroundDerivative(decoded.image, identity,
        { width: 6144, height: 3456 }, {
          sourceContentType: original.type,
          replaceEntry: state.backgroundDerivatives[identity]
        });
      if (!created) throw new Error("The large JPEG derivative did not fit after bounded retries");
      const cache = await getBackgroundResponseCache();
      const cached = await (await cache.match(created.entry.cacheKey)).blob();
      const durable = await readProfileAssetBlob(assetRef);
      const digest = await crypto.subtle.digest("SHA-256", await durable.arrayBuffer());
      return {
        attempts,
        byteLimit: MAX_REMOTE_BACKGROUND_BYTES,
        originalByteSize: durable.size,
        originalDigest: Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join(""),
        committedAssetUnchanged: state.activeProfile.settings.bgVal === assetRef,
        contentType: cached.type,
        byteSize: cached.size,
        metadataByteSize: created.entry.byteSize,
        width: created.entry.width,
        height: created.entry.height
      };
    } finally {
      canvasToBlob = originalEncode;
      URL.revokeObjectURL(decoded.objectUrl);
    }
  });
  expect(result.attempts[0].quality).toBe(0.97);
  expect(result.attempts[0].byteSize).toBeGreaterThan(result.byteLimit);
  expect(result.attempts.length).toBeGreaterThan(1);
  expect(result.attempts.length).toBeLessThanOrEqual(4);
  expect(result.attempts.at(-1).quality).toBeLessThan(0.97);
  expect(result.byteSize).toBeLessThanOrEqual(result.byteLimit);
  expect(result.metadataByteSize).toBe(result.byteSize);
  expect(result.contentType).toBe("image/jpeg");
  expect(result.width).toBe(6144);
  expect(result.height).toBe(3456);
  expect(result.originalByteSize).toBe(original.byteSize);
  expect(result.originalDigest).toBe(original.digest);
  expect(result.committedAssetUnchanged).toBe(true);
});

test("the upload change listener clears a rejected file and preserves the previous durable background", async ({ liaPage }) => {
  const source = await uploadSyntheticBackground(liaPage, "image/png");
  await openBackgroundSettings(liaPage);
  const dialogPromise = liaPage.waitForEvent("dialog");
  const uploadPromise = liaPage.locator("#bgUploadInput").setInputFiles({
    name: "unsupported.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>')
  });
  const dialog = await dialogPromise;
  expect(dialog.message()).toBe("Use a static PNG, JPEG, or WebP background no larger than 10 MB.");
  await dialog.dismiss();
  await uploadPromise;
  await expect(liaPage.locator("#bgUploadInput")).toHaveValue("");
  expect(await liaPage.evaluate(async ({ assetRef }) => ({
    liveAsset: state.settings.bgVal,
    committedAsset: state.activeProfile.settings.bgVal,
    sourceData: await storageGet(profileAssetStorageKey(profileAssetId(assetRef)))
  }), source)).toEqual({
    liveAsset: source.assetRef,
    committedAsset: source.assetRef,
    sourceData: source.sourceData
  });
});

test("a cached remote JPEG learns legacy provenance without changing the current paint or original bytes", async ({ liaPage, context }) => {
  const url = "https://background-fixture.invalid/synthetic.jpg";
  const buffer = await syntheticBackgroundBytes(liaPage, "image/jpeg");
  let requests = 0;
  // The only remote URL in this case is fulfilled from a synthetic local
  // buffer. The fixture aborts every other HTTP(S) request.
  await context.route(url, route => {
    requests++;
    return route.fulfill({
      contentType: "image/jpeg",
      headers: { "access-control-allow-origin": "*" },
      body: buffer
    });
  });
  await openBackgroundSettings(liaPage);
  await liaPage.locator("#bgTypeSelect").selectOption("url");
  await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.bgType)).toBe("url");
  await liaPage.locator("#bgUrlInput").fill(url);
  await liaPage.locator("#bgUrlInput").blur();
  await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.bgVal)).toBe(url);
  await liaPage.locator("#settingsButton").click();
  const source = await liaPage.evaluate(url => ({
    identity: backgroundSourceIdentity("url", url), url
  }), url);
  await expect.poll(() => liaPage.evaluate(identity => state.backgroundDerivatives[identity]?.contentType,
    source.identity), DERIVATIVE_POLL_OPTIONS).toBe("image/jpeg");
  await expect.poll(() => liaPage.evaluate(async url =>
    (await storageGet(BACKGROUND_CACHE_KEY))?.[backgroundCacheKey(url)]?.contentType,
  url), DERIVATIVE_POLL_OPTIONS).toBe("image/jpeg");
  const legacy = await seedLegacyDerivative(liaPage, source);
  expect(legacy.contentType).toBe("image/webp");

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect.poll(() => liaPage.evaluate(identity => state.backgroundDerivatives[identity]?.sourceContentType,
    source.identity), DERIVATIVE_POLL_OPTIONS).toBe("image/jpeg");
  await expect.poll(() => liaPage.evaluate(async identity =>
    (await storageGet(BACKGROUND_DERIVATIVE_CACHE_KEY))?.[identity]?.contentType,
  source.identity), DERIVATIVE_POLL_OPTIONS).toBe("image/jpeg");
  const upgraded = await liaPage.evaluate(async ({ identity, url, oldKey }) => {
    const cache = await getBackgroundResponseCache();
    const original = await (await cache.match(backgroundCacheKey(url))).blob();
    const visible = await (await fetch(state.backgroundObjectUrl)).blob();
    return {
      derivativeType: state.backgroundDerivatives[identity]?.contentType,
      sourceType: original.type,
      sourceData: await blobToDataUrl(original),
      visibleType: visible.type,
      displayedIdentity: state.displayedBackgroundDerivative?.sourceIdentity,
      oldPresent: Boolean(await cache.match(oldKey)),
      committedUrl: state.activeProfile.settings.bgVal
    };
  }, { ...source, oldKey: legacy.cacheKey });
  expect(upgraded).toEqual({
    derivativeType: "image/jpeg",
    sourceType: "image/jpeg",
    sourceData: `data:image/jpeg;base64,${buffer.toString("base64")}`,
    visibleType: "image/webp",
    displayedIdentity: source.identity,
    oldPresent: false,
    committedUrl: url
  });

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  expect(await liaPage.evaluate(async () =>
    (await (await fetch(state.backgroundObjectUrl)).blob()).type)).toBe("image/jpeg");
  expect(requests).toBe(1);
});

test("a failed legacy WebP replacement keeps the displayed cache and durable JPEG, then retries", async ({ liaPage }) => {
  const source = await uploadSyntheticBackground(liaPage, "image/jpeg");
  await expect.poll(() => liaPage.evaluate((identity) => state.backgroundDerivatives[identity]?.contentType, source.identity), DERIVATIVE_POLL_OPTIONS)
    .toBe("image/jpeg");
  const legacy = await seedLegacyDerivative(liaPage, source);
  expect(legacy.contentType).toBe("image/webp");
  await liaPage.addInitScript(() => {
    const originalPut = Cache.prototype.put;
    globalThis.derivativePutFailures = 0;
    Cache.prototype.put = async function (key, response) {
      if (String(key).startsWith("https://lia-background-derivatives.invalid/")
          && response.headers.get("content-type") === "image/jpeg"
          && !globalThis.derivativePutFailures) {
        globalThis.derivativePutFailures++;
        throw new Error("Injected derivative-cache failure");
      }
      return originalPut.call(this, key, response);
    };
  });
  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect.poll(() => liaPage.evaluate(() => globalThis.derivativePutFailures),
    DERIVATIVE_POLL_OPTIONS).toBe(1);
  const failure = await liaPage.evaluate(async ({ identity, assetRef, cacheKey }) => ({
    cachedKey: state.backgroundDerivatives[identity]?.cacheKey,
    oldPresent: Boolean(await (await getBackgroundResponseCache()).match(cacheKey)),
    sourceData: await storageGet(profileAssetStorageKey(profileAssetId(assetRef))),
    displayed: state.displayedBackgroundDerivative?.sourceIdentity
  }), { ...source, ...legacy });
  expect(failure.cachedKey).toBe(legacy.cacheKey);
  expect(failure.oldPresent).toBe(true);
  expect(failure.sourceData).toBe(source.sourceData);
  expect(failure.displayed).toBe(source.identity);
  await liaPage.evaluate(() => upgradeActiveBackgroundDerivative());
  await expect.poll(() => liaPage.evaluate((identity) => state.backgroundDerivatives[identity]?.contentType, source.identity), DERIVATIVE_POLL_OPTIONS)
    .toBe("image/jpeg");
  expect(await liaPage.evaluate(async (cacheKey) => Boolean(await (await getBackgroundResponseCache()).match(cacheKey)), legacy.cacheKey))
    .toBe(false);
  expect(await liaPage.evaluate(async (assetRef) => storageGet(profileAssetStorageKey(profileAssetId(assetRef))), source.assetRef))
    .toBe(source.sourceData);
});

test("a profile switch during JPEG replacement discards the pending derivative without changing either profile", async ({ liaPage }) => {
  const source = await uploadSyntheticBackground(liaPage, "image/jpeg");
  await expect.poll(() => liaPage.evaluate((identity) => state.backgroundDerivatives[identity]?.contentType, source.identity), DERIVATIVE_POLL_OPTIONS)
    .toBe("image/jpeg");
  const legacy = await seedLegacyDerivative(liaPage, source);
  const result = await liaPage.evaluate(async ({ identity, assetRef, cacheKey }) => {
    const sourceId = state.activeProfileId;
    await handleAddProfile();
    const destinationId = state.activeProfileId;
    const originalEncode = canvasToBlob;
    const originalCreate = createBackgroundDerivative;
    let release, entered, completed;
    const gate = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    const finished = new Promise(resolve => { completed = resolve; });
    // These production functions are writable script-level declarations.
    // Interception gates the real encoder so the switch race is deterministic.
    canvasToBlob = async (...args) => {
      if (args[1] === "image/jpeg") { entered(); await gate; }
      return originalEncode(...args);
    };
    createBackgroundDerivative = async (...args) => {
      try { return await originalCreate(...args); } finally { completed(); }
    };
    try {
      await switchProfile(sourceId);
      await started;
      await switchProfile(destinationId);
      release();
      await finished;
      return {
        active: state.activeProfileId === destinationId,
        destinationType: state.activeProfile.settings.bgType,
        derivativeKey: state.backgroundDerivatives[identity]?.cacheKey,
        oldPresent: Boolean(await (await getBackgroundResponseCache()).match(cacheKey)),
        sourceAsset: (await storageGet(profileRecordKey(sourceId))).settings.bgVal,
        sourceData: await storageGet(profileAssetStorageKey(profileAssetId(assetRef)))
      };
    } finally {
      release();
      canvasToBlob = originalEncode;
      createBackgroundDerivative = originalCreate;
    }
  }, { ...source, ...legacy });
  expect(result.active).toBe(true);
  expect(result.destinationType).toBe("default");
  expect(result.derivativeKey).toBe(legacy.cacheKey);
  expect(result.oldPresent).toBe(true);
  expect(result.sourceAsset).toBe(source.assetRef);
  expect(result.sourceData).toBe(source.sourceData);
});

test("a blocked remote background tells the user to upload it instead of retrying", async ({ liaPage, context }) => {
  const url = "https://background-fixture.invalid/challenged.jpg";
  // Mirrors a bot-protection challenge: an HTML 403 page instead of the image.
  await context.route(url, route => route.fulfill({
    status: 403,
    contentType: "text/html",
    headers: { "access-control-allow-origin": "*" },
    body: "<!doctype html><title>Just a moment...</title>"
  }));
  await openBackgroundSettings(liaPage);
  await liaPage.locator("#bgTypeSelect").selectOption("url");
  await expect.poll(() => liaPage.evaluate(() => state.activeProfile.settings.bgType)).toBe("url");
  await liaPage.locator("#bgUrlInput").fill(url);
  await liaPage.locator("#bgUrlInput").blur();
  await expect(liaPage.locator("#bgStatus")).toHaveText(
    "The site blocked Lia from downloading this image (HTTP 403). Save the image, then set Background type to Upload image."
  );
  await expect(liaPage.locator("#bgStatus")).toBeVisible();
});
