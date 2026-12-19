const { test, expect } = require("./fixtures.cjs");

async function setPlatform(page, platform) {
  await page.evaluate((platform) => {
    Object.defineProperty(navigator, "userAgentData", {
      configurable: true, value: { platform }
    });
  }, platform);
}

for (const [platform, modifier] of [["macOS", "Meta"], ["Windows", "Control"], ["Linux", "Control"]]) {
  for (const mode of ["search", "chat"]) {
    test(`${platform} modified Enter opens one background ${mode} tab and retains the draft`, async ({ liaPage, context }) => {
      await setPlatform(liaPage, platform);
      // Tab creation can navigate before Playwright attaches routing to the new
      // page. Reserved example hosts keep that first request away from providers.
      await liaPage.locator("#searchConfigButton").click();
      await liaPage.locator("#searchEngineSelect").selectOption("custom");
      await liaPage.locator("#customSearchUrl").fill("https://search.example/?q=%s");
      await liaPage.locator("#customSearchName").fill("Example Search");
      await liaPage.locator("#chatbotSelect").selectOption("custom");
      await liaPage.locator("#customChatbotUrl").fill("https://assistant.example/?q=%s");
      await liaPage.locator("#customChatbotName").fill("Example Assistant");
      await liaPage.locator("#saveSearchConfigButton").click();
      if (mode === "chat") await liaPage.locator("#chatModeButton").click();
      const input = liaPage.locator("#searchInput");
      await expect(input).toHaveAttribute("aria-label", mode === "chat" ? "Chat with Example Assistant" : "Search with Example Search");
      const liaUrl = liaPage.url();
      const count = context.pages().length;
      await input.fill("Disposable & reusable draft");
      await Promise.all([
        context.waitForEvent("page"), input.press(`${modifier}+Enter`)
      ]);
      const host = mode === "chat" ? "assistant.example" : "search.example";
      const destination = `https://${host}/?q=Disposable%20%26%20reusable%20draft`;
      expect(context.pages()).toHaveLength(count + 1);
      expect(liaPage.url()).toBe(liaUrl);
      await expect(input).toHaveValue("Disposable & reusable draft");
      await expect(input).toBeFocused();
      expect(await liaPage.evaluate(async () => {
        const self = await chrome.tabs.getCurrent();
        const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
        return self.id === active.id;
      })).toBe(true);
      await expect.poll(() => liaPage.evaluate(async (url) => {
        const tabs = await chrome.tabs.query({ currentWindow: true });
        return tabs.find((tab) => (tab.url || tab.pendingUrl) === url)?.active;
      }, destination)).toBe(false);
    });
  }
}

test("modified composition and repeated Enter are cancelled while plain Enter stays native", async ({ liaPage, context }) => {
  await setPlatform(liaPage, "macOS");
  const input = liaPage.locator("#searchInput");
  await input.fill("Keep this draft");
  const count = context.pages().length;
  const url = liaPage.url();
  const cancelled = await input.evaluate((element) => {
    return [true, false].flatMap((metaKey) => [
      { isComposing: true }, { keyCode: 229 }, { repeat: true }
    ].map((flags) => !element.dispatchEvent(new KeyboardEvent("keydown", {
      key: "Enter", metaKey, bubbles: true, cancelable: true, ...flags
    }))));
  });
  expect(cancelled).toEqual([true, true, true, false, false, false]);
  expect(context.pages()).toHaveLength(count);
  expect(liaPage.url()).toBe(url);
  await expect(input).toHaveValue("Keep this draft");
});

test("failed background-tab creation retains Lia and provides recovery", async ({ liaPage, context }) => {
  await setPlatform(liaPage, "macOS");
  await liaPage.evaluate(() => {
    chrome.tabs.create = async () => { throw new Error("Disposable failure"); };
  });
  const input = liaPage.locator("#searchInput");
  const count = context.pages().length;
  const url = liaPage.url();
  await input.fill("Keep this draft");
  const dialogMessage = liaPage.waitForEvent("dialog").then(async (dialog) => {
    const message = dialog.message();
    await dialog.dismiss();
    return message;
  });
  const [message] = await Promise.all([dialogMessage, input.press("Meta+Enter")]);
  expect(message).toBe("Lia could not open a new tab. Try again or press Enter to open here.");
  expect(context.pages()).toHaveLength(count);
  expect(liaPage.url()).toBe(url);
  await expect(input).toHaveValue("Keep this draft");
});

test("the submit button appears with a draft and follows the active mode", async ({ liaPage }) => {
  const input = liaPage.locator("#searchInput");
  const submit = liaPage.locator("#searchSubmitButton");
  await expect(submit).toBeHidden();
  await input.fill("Disposable draft");
  await expect(submit).toBeVisible();
  await expect(submit).toHaveAccessibleName("Search with your browser's search engine");
  await liaPage.locator("#chatModeButton").click();
  await expect(submit).toHaveAccessibleName("Chat with ChatGPT");
  await expect(input).toHaveValue("Disposable draft");
  await input.fill("");
  await expect(submit).toBeHidden();
});

async function declineOnlineFeatures(page) {
  await page.evaluate(() => chrome.storage.local.set({
    "liaConnectedFeaturesConsent:v1": "declined"
  }));
  await page.reload();
  await page.locator("#controlBar:not(.is-loading)").waitFor();
}

// The browser's own engine reads the query from its usual parameter. In these
// disposable profiles that engine is Chromium's default.
function browserSearchText(url) {
  return new URL(url).searchParams.get("q");
}

test("a plain submit-button click opens the destination in the current tab", async ({ liaPage, context }) => {
  await liaPage.locator("#searchConfigButton").click();
  await liaPage.locator("#searchEngineSelect").selectOption("duckduckgo");
  await liaPage.locator("#saveSearchConfigButton").click();
  await expect(liaPage.locator("#searchConfigDialog")).toBeHidden();
  const count = context.pages().length;
  await liaPage.locator("#searchInput").fill("Disposable draft");
  const [request] = await Promise.all([
    liaPage.waitForRequest((request) => request.isNavigationRequest()),
    liaPage.locator("#searchSubmitButton").click()
  ]);
  expect(request.url()).toBe("https://duckduckgo.com/?q=Disposable%20draft");
  expect(request.frame()).toBe(liaPage.mainFrame());
  expect(context.pages()).toHaveLength(count);
});

test("Browser default searches in the current tab with online features off", async ({ liaPage, context }) => {
  await declineOnlineFeatures(liaPage);
  const count = context.pages().length;
  const input = liaPage.locator("#searchInput");
  await expect(input).toHaveAttribute("placeholder", "Search the web");
  await input.fill("Disposable & local draft");
  const [request] = await Promise.all([
    liaPage.waitForRequest((request) => request.isNavigationRequest()),
    input.press("Enter")
  ]);
  expect(browserSearchText(request.url())).toBe("Disposable & local draft");
  expect(request.frame()).toBe(liaPage.mainFrame());
  expect(context.pages()).toHaveLength(count);
});

test("Browser default opens a background search tab with online features off", async ({ liaPage, context }) => {
  await setPlatform(liaPage, "macOS");
  await declineOnlineFeatures(liaPage);
  await setPlatform(liaPage, "macOS");
  const input = liaPage.locator("#searchInput");
  const liaUrl = liaPage.url();
  const count = context.pages().length;
  await input.fill("Disposable background draft");
  await Promise.all([context.waitForEvent("page"), input.press("Meta+Enter")]);
  expect(context.pages()).toHaveLength(count + 1);
  expect(liaPage.url()).toBe(liaUrl);
  await expect(input).toHaveValue("Disposable background draft");
  await expect(liaPage.locator("#connectedFeaturesDialog")).toBeHidden();
  await expect.poll(() => liaPage.evaluate(async () => {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    return tabs.map((tab) => ({ active: tab.active, url: tab.pendingUrl || tab.url }))
      .filter((tab) => /[?&]q=/.test(tab.url));
  }).then((tabs) => tabs.map((tab) => ({
    active: tab.active, text: browserSearchText(tab.url)
  })))).toEqual([{ active: false, text: "Disposable background draft" }]);
  expect(await liaPage.evaluate(async () => {
    const self = await chrome.tabs.getCurrent();
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    return self.id === active.id;
  })).toBe(true);
});

test("chat and other engines still ask for online features when they are off", async ({ liaPage, context }) => {
  await declineOnlineFeatures(liaPage);
  await expect(liaPage.locator("#connectedFeaturesDialog")).toBeHidden();
  const input = liaPage.locator("#searchInput");
  const count = context.pages().length;
  const url = liaPage.url();
  await liaPage.locator("#chatModeButton").click();
  await input.fill("Keep this prompt");
  await input.press("Enter");
  await expect(liaPage.locator("#connectedFeaturesDialog")).toBeVisible();
  expect(liaPage.url()).toBe(url);
  expect(context.pages()).toHaveLength(count);
  await expect(input).toHaveValue("Keep this prompt");
});

for (const [name, click] of [
  ["Cmd-click", (button) => button.click({ modifiers: ["Meta"] })],
  ["middle-click", (button) => button.click({ button: "middle" })]
]) {
  test(`${name} on the submit button opens one background tab and retains Lia`, async ({ liaPage, context }) => {
    await setPlatform(liaPage, "macOS");
    await liaPage.locator("#searchConfigButton").click();
    await liaPage.locator("#searchEngineSelect").selectOption("custom");
    await liaPage.locator("#customSearchUrl").fill("https://search.example/?q=%s");
    await liaPage.locator("#customSearchName").fill("Example Search");
    await liaPage.locator("#saveSearchConfigButton").click();
    // The modal dialog makes the search field inert until the save commits.
    await expect(liaPage.locator("#searchConfigDialog")).toBeHidden();
    const input = liaPage.locator("#searchInput");
    await input.fill("Disposable draft");
    const liaUrl = liaPage.url();
    const count = context.pages().length;
    await Promise.all([
      context.waitForEvent("page"), click(liaPage.locator("#searchSubmitButton"))
    ]);
    expect(context.pages()).toHaveLength(count + 1);
    expect(liaPage.url()).toBe(liaUrl);
    await expect(input).toHaveValue("Disposable draft");
    await expect.poll(() => liaPage.evaluate(async (url) => {
      const tabs = await chrome.tabs.query({ currentWindow: true });
      return tabs.find((tab) => (tab.url || tab.pendingUrl) === url)?.active;
    }, "https://search.example/?q=Disposable%20draft")).toBe(false);
  });
}

test("Browser default background searches open right after Lia and run with other tabs open", async ({ liaPage, context }) => {
  await setPlatform(liaPage, "macOS");
  // A tab before Lia and one after it, as in an ordinary window.
  const before = await context.newPage();
  const after = await context.newPage();
  await liaPage.bringToFront();
  await liaPage.evaluate(async () => {
    const self = await chrome.tabs.getCurrent();
    await chrome.tabs.move(self.id, { index: 1 });
  });
  const input = liaPage.locator("#searchInput");
  for (const text of ["first background query", "second background query", "third background query"]) {
    await input.fill(text);
    await Promise.all([context.waitForEvent("page"), input.press("Meta+Enter")]);
  }
  await expect.poll(() => liaPage.evaluate(async () => {
    const self = await chrome.tabs.getCurrent();
    const tabs = await chrome.tabs.query({ windowId: self.windowId });
    return tabs.sort((a, b) => a.index - b.index).map((tab) => {
      if (tab.id === self.id) return "Lia";
      const url = tab.pendingUrl || tab.url || "";
      return /^https?:/.test(url) ? new URL(url).searchParams.get("q") : "other";
    });
  })).toEqual([
    "other", "Lia", "first background query", "second background query",
    "third background query", "other"
  ]);
  expect(await liaPage.evaluate(async () => {
    const self = await chrome.tabs.getCurrent();
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    return self.id === active.id;
  })).toBe(true);
  await before.close();
  await after.close();
});
