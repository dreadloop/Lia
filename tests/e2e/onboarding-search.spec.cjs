const { test, expect } = require("./fixtures.cjs");

async function openFreshPage(context, extensionId) {
  const page = context.pages()[0] || await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/newtab.html`);
  await page.locator("#controlBar:not(.is-loading)").waitFor();
  return page;
}

async function storedEngine(page) {
  return page.evaluate(async () => {
    const stored = await chrome.storage.local.get(`liaProfile:v2:${state.activeProfileId}`);
    return stored[`liaProfile:v2:${state.activeProfileId}`].searchWidget.engine;
  });
}

test("engine selection stays local and survives local-only onboarding with Search enabled", async ({ context, extensionId }) => {
  const requests = [];
  context.on("request", request => {
    if (/^https?:/.test(request.url())) requests.push(request.url());
  });
  const page = await openFreshPage(context, extensionId);
  await page.locator("#startOnboardingButton").click();
  await page.getByRole("combobox", { name: "Search engine", exact: true }).selectOption("brave");
  expect(await storedEngine(page)).toBe("duckduckgo");
  await page.locator("#onboardingSetupStep").getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#onboardingConnectedStep")).toBeVisible();
  expect(await storedEngine(page)).toBe("brave");
  expect(await page.evaluate(async () => (await chrome.storage.local.get("liaConnectedFeaturesConsent:v1"))["liaConnectedFeaturesConsent:v1"])).toBeUndefined();
  await page.locator("#localOnboardingButton").click();
  await page.locator("#finishOnboardingButton").click();
  await expect(page.locator("#onboardingDialog")).toBeHidden();
  await page.reload();
  await page.locator("#controlBar:not(.is-loading)").waitFor();
  expect(await storedEngine(page)).toBe("brave");
  await expect(page.locator("#searchWidget")).toBeVisible();
  const liaUrl = page.url();
  await page.locator("#searchInput").fill("synthetic onboarding query");
  await page.locator("#searchInput").press("Enter");
  await expect(page.locator("#connectedFeaturesDialog")).toBeVisible();
  expect(page.url()).toBe(liaUrl);
  await expect(page.locator("#searchInput")).toHaveValue("synthetic onboarding query");
  // Observe deferred work as well as the synchronous choice handlers.
  await page.waitForTimeout(500);
  expect(requests).toEqual([]);
});

test("a pending or failed setup write cannot commit the engine and keeps the choice for retry", async ({ context, extensionId }) => {
  const page = await openFreshPage(context, extensionId);
  await page.locator("#startOnboardingButton").click();
  const engine = page.getByRole("combobox", { name: "Search engine", exact: true });
  await engine.selectOption("kagi");
  await page.evaluate(() => {
    const originalWrite = storageSetItems;
    storageSetItems = async items => {
      if (items[profileRecordKey(state.activeProfileId)]) {
        await new Promise(resolve => { globalThis.releaseSetupWrite = resolve; });
        throw namedError("StorageError", "Synthetic setup failure");
      }
      return originalWrite(items);
    };
    globalThis.setupOutcome = applyOnboardingSetup().then(
      () => "saved", error => error.name
    ).finally(() => { storageSetItems = originalWrite; });
  });
  await page.waitForFunction(() => Boolean(globalThis.releaseSetupWrite));
  await expect(engine).toBeDisabled();
  expect(await storedEngine(page)).toBe("duckduckgo");
  expect(await page.evaluate(() => state.activeProfile.searchWidget.engine)).toBe("duckduckgo");
  expect(await page.evaluate(async () => {
    releaseSetupWrite();
    return setupOutcome;
  })).toBe("StorageError");
  await expect(page.locator("#onboardingSetupStep")).toBeVisible();
  await expect(page.locator("#onboardingSetupError")).toHaveText("Lia could not save these choices. Try again.");
  await expect(engine).toBeEnabled();
  await expect(engine).toHaveValue("kagi");
  expect(await storedEngine(page)).toBe("duckduckgo");
  expect(await page.evaluate(() => state.searchWidget.engine)).toBe("duckduckgo");
  await page.locator("#onboardingSetupStep").getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#onboardingConnectedStep")).toBeVisible();
  expect(await storedEngine(page)).toBe("kagi");
});

test("starting with defaults discards an uncommitted engine choice", async ({ context, extensionId }) => {
  const page = await openFreshPage(context, extensionId);
  await page.locator("#startOnboardingButton").click();
  await page.getByRole("combobox", { name: "Search engine", exact: true }).selectOption("bing");
  await page.locator("#backOnboardingButton").click();
  await page.locator("#useOnboardingDefaultsButton").click();
  await expect(page.locator("#onboardingConnectedStep")).toBeVisible();
  expect(await storedEngine(page)).toBe("duckduckgo");
  expect(await page.evaluate(() => state.searchWidget.engine)).toBe("duckduckgo");
});

test("onboarding imports keep custom search providers and separate connected-feature consent", async ({ context, extensionId }) => {
  const page = await openFreshPage(context, extensionId);
  const payload = await page.evaluate(() => ({
    format: "lia-export", version: 2, type: "config", assets: [],
    profiles: [{ ...structuredClone(state.activeProfile), searchWidget: {
      ...state.searchWidget, engine: "custom", customSearchName: "Example search",
      customSearchUrl: "https://search.example/?q=%s"
    } }],
    activeProfileId: state.activeProfileId, profilesEnabled: false
  }));
  page.on("dialog", dialog => dialog.accept());
  await page.locator("#importOnboardingButton").click();
  await page.locator("#importFileInput").setInputFiles({
    name: "synthetic-setup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(payload))
  });
  await expect(page.locator("#onboardingConnectedStep")).toBeVisible();
  expect(await storedEngine(page)).toBe("custom");
  expect(await page.evaluate(async () => (await chrome.storage.local.get("liaConnectedFeaturesConsent:v1"))["liaConnectedFeaturesConsent:v1"])).toBeUndefined();
  // Resuming quick setup must not silently replace a retained custom provider.
  await page.locator("#backConnectedOnboardingButton").click();
  await page.locator("#startOnboardingButton").click();
  const engine = page.getByRole("combobox", { name: "Search engine", exact: true });
  await expect(engine).toHaveValue("custom");
  await expect(engine.locator("option:checked")).toHaveText("Example search");
  await page.locator("#onboardingSetupStep").getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#onboardingConnectedStep")).toBeVisible();
  expect(await page.evaluate(async () => (await storageGet(profileRecordKey(state.activeProfileId))).searchWidget.customSearchUrl)).toBe("https://search.example/?q=%s");
});
