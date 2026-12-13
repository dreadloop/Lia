const { test, expect } = require("./fixtures.cjs");
const { openShortcutEditor, readActiveProfile } = require("./page-helpers.cjs");

// Every URL Lia stores or checks shares one limit, MAX_URL_LENGTH (8,192
// characters): a URL of exactly that length is kept and one character more
// is not.
const LIMIT = 8192;
const urlOfLength = (length, base = "https://example.com/") => `${base}${"a".repeat(length - base.length)}`;

test.use({ seedShortcuts: true });

test("every URL field accepts the URL limit, and bulk add a line of it per cell", async ({ liaPage }) => {
  const lengths = await liaPage.evaluate(() => Object.fromEntries(
    ["bgUrlInput", "urlPromptInput", "tileUrl", "tileImage", "customSearchUrl", "customChatbotUrl", "bulkUrlsInput"]
      .map((id) => [id, document.getElementById(id).maxLength])
  ));
  expect(lengths).toEqual({
    bgUrlInput: LIMIT,
    urlPromptInput: LIMIT,
    tileUrl: LIMIT,
    tileImage: LIMIT,
    customSearchUrl: LIMIT,
    customChatbotUrl: LIMIT,
    bulkUrlsInput: 625 * (LIMIT + 1)
  });
});

// shortcut-url-canonical.spec.cjs covers a canonical URL over the limit.
test("the editor adds a shortcut URL up to the limit", async ({ liaPage }) => {
  const longest = urlOfLength(LIMIT);
  await openShortcutEditor(liaPage, "https://example.test/");
  await liaPage.locator("#tileUrl").fill(longest);
  await liaPage.locator("#saveTileButton").click();
  await expect(liaPage.locator("#tileDialog")).not.toHaveAttribute("open", "");
  expect((await readActiveProfile(liaPage)).tiles.some((tile) => tile.url === longest)).toBe(true);
});

test("the editor keeps an icon URL up to the limit and rejects a longer one", async ({ liaPage }) => {
  const alerts = [];
  liaPage.on("dialog", async (dialog) => { alerts.push(dialog.message()); await dialog.accept(); });
  const longest = urlOfLength(LIMIT, "https://icons.example/");
  await openShortcutEditor(liaPage, "https://icon-limit.example/");
  await liaPage.locator("#sourceImage").check();
  await liaPage.locator("#tileImage").fill(longest);
  await liaPage.locator("#saveTileButton").click();
  await expect(liaPage.locator("#tileDialog")).not.toHaveAttribute("open", "");
  const saved = (await readActiveProfile(liaPage)).tiles.find((tile) => tile.url === "https://icon-limit.example/");
  expect(saved.image === longest).toBe(true);

  await openShortcutEditor(liaPage, "https://icon-limit-2.example/");
  await liaPage.locator("#sourceImage").check();
  // The field stops typing at the limit, so lift that to reach the check.
  await liaPage.locator("#tileImage").evaluate((input, max) => { input.maxLength = max; }, LIMIT * 2);
  await liaPage.locator("#tileImage").fill(`${longest}a`);
  await liaPage.locator("#saveTileButton").click();
  await expect.poll(() => alerts.length).toBe(1);
  expect(alerts[0]).toBe("Enter an HTTP(S) icon URL no longer than 8,192 characters.");
});

test("a context-menu add up to the limit is added and a longer one is not", async ({ liaPage }) => {
  const longest = urlOfLength(LIMIT);
  await liaPage.evaluate(async ({ longest, overlong }) => {
    const profileId = state.activeProfileId;
    await chrome.storage.local.set({
      "liaPendingAddRequests:v1": [
        { id: "longest", title: "Longest", url: longest, profileId },
        { id: "overlong", title: "Overlong", url: overlong, profileId }
      ]
    });
  }, { longest, overlong: `${longest}a` });
  await expect(liaPage.getByText("Longest", { exact: true })).toBeVisible();
  const tiles = (await readActiveProfile(liaPage)).tiles;
  expect(tiles.some((tile) => tile.url === longest)).toBe(true);
  expect(tiles.some((tile) => tile.title === "Overlong")).toBe(false);
});

test("an import keeps URLs up to the limit and refuses or drops longer ones", async ({ liaPage }) => {
  const result = await liaPage.evaluate(({ LIMIT }) => {
    const urlOfLength = (length, base) => `${base}${"a".repeat(length - base.length)}`;
    const baseline = () => {
      const profile = structuredClone(state.activeProfile);
      profile.searchWidget.enabled = false;
      profile.notesWidget.enabled = false;
      return { format: EXPORT_FORMAT, version: EXPORT_VERSION, type: "config", assets: [],
        activeProfileId: profile.id, profiles: [profile] };
    };
    const fields = {
      url: [(p, v) => { p.profiles[0].tiles[0].url = v; }, (p) => p.profiles[0].tiles[0].url, "https://example.com/"],
      image: [(p, v) => { Object.assign(p.profiles[0].tiles[0], { image: v, iconMode: "image" }); },
        (p) => p.profiles[0].tiles[0].image, "https://icons.example/"],
      lastImageUrl: [(p, v) => { p.profiles[0].tiles[0].lastImageUrl = v; },
        (p) => p.profiles[0].tiles[0].lastImageUrl, "https://icons.example/"],
      background: [(p, v) => { Object.assign(p.profiles[0].settings, { bgType: "url", bgVal: v }); },
        (p) => p.profiles[0].settings.bgVal, "https://images.example/"],
      customSearch: [(p, v) => { Object.assign(p.profiles[0].searchWidget, { engine: "custom", customSearchName: "Search", customSearchUrl: v }); },
        (p) => p.profiles[0].searchWidget.customSearchUrl, "https://search.example/?q=%s&x="]
    };
    return Object.fromEntries(Object.entries(fields).map(([name, [set, get, base]]) => {
      const kept = (length) => {
        const value = urlOfLength(length, base);
        const payload = baseline();
        set(payload, value);
        try { return get(validateConfigExport(payload)) === value; } catch { return false; }
      };
      return [name, [kept(LIMIT), kept(LIMIT + 1)]];
    }));
  }, { LIMIT });
  expect(result).toEqual({
    url: [true, false],
    image: [true, false],
    lastImageUrl: [true, false],
    background: [true, false],
    customSearch: [true, false]
  });
});
