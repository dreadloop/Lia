const { test, expect } = require("./fixtures.cjs");
const { addShortcut, readActiveProfile } = require("./page-helpers.cjs");

// The search widget: providers, custom templates, settings, and moving it.
// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

test("search submission replaces the Lia tab without opening another tab", async ({
  liaPage
}) => {
  await liaPage.locator("#searchConfigButton").click();
  await liaPage.locator("#searchEngineSelect").selectOption("duckduckgo");
  await liaPage.locator("#saveSearchConfigButton").click();
  await expect(liaPage.locator("#searchConfigDialog")).toBeHidden();
  await liaPage.route("https://duckduckgo.com/**", (route) => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><title>Search destination</title>"
  }));
  const pagesBeforeSubmission = liaPage.context().pages().length;

  await liaPage.locator("#searchInput").fill("Lia current tab");
  await Promise.all([
    liaPage.waitForURL("https://duckduckgo.com/?q=Lia%20current%20tab"),
    liaPage.locator("#searchInput").press("Enter")
  ]);

  expect(liaPage.context().pages()).toHaveLength(pagesBeforeSubmission);
  await expect(liaPage).toHaveTitle("Search destination");
});

test("search and chat settings survive removal and restoration", async ({ liaPage }) => {
  await liaPage.locator("#searchConfigButton").click();
  await expect(liaPage.locator("#searchConfigDialog")).toHaveAttribute("open", "");
  await liaPage.locator("#searchEngineSelect").selectOption("brave");
  await liaPage.locator("#chatbotSelect").selectOption("claude");
  await expect(liaPage.locator("#searchOpenCurrent")).toHaveCount(0);
  await expect(liaPage.locator("#searchOpenNew")).toHaveCount(0);
  await liaPage.locator("#saveSearchConfigButton").click();
  await expect(liaPage.locator("#searchConfigDialog")).not.toHaveAttribute("open", "");
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Search with Brave Search"
  );

  await liaPage.locator("#searchInput").fill("Keep this draft");
  await liaPage.locator("#chatModeButton").click();
  await expect(liaPage.locator("#searchInput")).toBeFocused();
  await liaPage.keyboard.type(" while switching");
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Chat with Claude"
  );
  await expect(liaPage.locator("#searchInput")).toHaveValue("Keep this draft while switching");
  await expect(liaPage.locator("#searchModeButton")).toHaveAttribute("aria-pressed", "false");
  await expect(liaPage.locator("#chatModeButton")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget).toMatchObject({
    mode: "chat",
    engine: "brave",
    chatbot: "claude"
  });

  await liaPage.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ has: liaPage.locator("#showSearchWidgetLabel") })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#searchWidget")).toBeHidden();

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#searchWidget")).toBeHidden();
  await expect(liaPage.locator("#showSearchWidgetToggle")).not.toBeChecked();

  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ has: liaPage.locator("#showSearchWidgetLabel") })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#searchWidget")).toBeVisible();
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Chat with Claude"
  );

  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator("#searchConfigButton").click();
  await expect(liaPage.locator("#searchEngineSelect")).toHaveValue("brave");
  await expect(liaPage.locator("#chatbotSelect")).toHaveValue("claude");
});

test("active mode icons open a persistent, keyboard-accessible provider switcher", async ({
  liaPage
}) => {
  const providerMenu = liaPage.locator("#searchProviderMenu");
  const searchButton = liaPage.locator("#searchModeButton");
  const chatButton = liaPage.locator("#chatModeButton");

  await liaPage.locator("#searchInput").fill("Keep this draft");
  await searchButton.click();
  await expect(providerMenu).toBeVisible();
  await expect(searchButton).toHaveAttribute("aria-expanded", "true");
  await expect(providerMenu.getByRole("menuitemradio")).toHaveCount(8);
  await expect(providerMenu.getByRole("menuitemradio", { name: "Browser default" }))
    .toHaveAttribute("aria-checked", "true");

  await searchButton.click();
  await expect(providerMenu).toBeHidden();
  await expect(liaPage.locator("#searchInput")).toBeFocused();
  await searchButton.click();
  await expect(providerMenu).toBeVisible();

  await providerMenu.getByRole("menuitemradio", { name: "Brave Search" }).click();
  await expect(providerMenu).toBeHidden();
  await expect(liaPage.locator("#searchInput")).toBeFocused();
  await expect(liaPage.locator("#searchInput")).toHaveValue("Keep this draft");
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Search with Brave Search"
  );
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget.engine)
    .toBe("brave");

  await chatButton.click();
  await expect(providerMenu).toBeHidden();
  await expect(liaPage.locator("#searchInput")).toHaveValue("Keep this draft");
  await chatButton.click();
  await expect(providerMenu).toBeVisible();
  await expect(providerMenu.getByRole("menuitemradio")).toHaveCount(4);
  await expect(providerMenu.getByRole("menuitemradio", { name: "ChatGPT" })).toBeFocused();
  await liaPage.keyboard.press("ArrowDown");
  await expect(providerMenu.getByRole("menuitemradio", { name: "Claude" })).toBeFocused();
  await liaPage.keyboard.press("Escape");
  await expect(providerMenu).toBeHidden();
  await expect(chatButton).toBeFocused();

  await chatButton.click();
  await providerMenu.getByRole("menuitemradio", { name: "Perplexity" }).click();
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget).toMatchObject({
    mode: "chat",
    engine: "brave",
    chatbot: "perplexity"
  });

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Chat with Perplexity"
  );
});

test("panning keeps the quick-provider menu attached to its trigger", async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    const input = settingsElement("columnsInput");
    input.value = "25";
    await updateGridDimension("columns", input);
    boardWrap.scrollLeft = 0;
    openSearchProviderMenu("search");
    const before = parseFloat(searchProviderMenu.style.left);
    boardWrap.scrollLeft = 100;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { moved: parseFloat(searchProviderMenu.style.left) !== before,
      open: !searchProviderMenu.hidden, scroll: boardWrap.scrollLeft };
  });
  expect(result.scroll).toBeGreaterThan(0);
  expect(result.open).toBe(true);
  expect(result.moved).toBe(true);
});

test("search and chat provider menus open at the same place under the mode switch", async ({ liaPage }) => {
  const menu = liaPage.locator("#searchProviderMenu");
  const menuLeft = () => menu.evaluate((element) => parseFloat(element.style.left));
  const switchLeft = await liaPage.locator(".search-widget-mode-switch")
    .evaluate((element) => element.getBoundingClientRect().left);

  await liaPage.locator("#searchModeButton").click();
  await expect(menu).toBeVisible();
  const searchLeft = await menuLeft();
  await liaPage.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  await liaPage.locator("#chatModeButton").click();
  await expect(liaPage.locator("#chatModeButton")).toHaveAttribute("aria-pressed", "true");
  await liaPage.locator("#chatModeButton").click();
  await expect(menu).toBeVisible();
  const chatLeft = await menuLeft();

  expect(searchLeft).toBeCloseTo(switchLeft, 1);
  expect(chatLeft).toBeCloseTo(searchLeft, 1);
});

test("the provider menu keeps a gap from the bar, below it and above it", async ({ liaPage }) => {
  const gaps = () => liaPage.evaluate(() => {
    const bar = searchForm.getBoundingClientRect();
    const menu = searchProviderMenu.getBoundingClientRect();
    return { below: menu.top - bar.bottom, above: bar.top - menu.bottom };
  });
  await liaPage.locator("#searchModeButton").click();
  await expect(liaPage.locator("#searchProviderMenu")).toBeVisible();
  expect((await gaps()).below).toBeGreaterThan(3);
  await liaPage.keyboard.press("Escape");

  await liaPage.evaluate(async () => {
    await persistWidgetLayout({ searchWidget: { ...state.searchWidget, y: gridBounds().rows - 1 } });
    renderSearchWidget();
    renderTiles();
    // The menu is placed where the bar is when it opens. is-sliding is added a
    // frame after the slide begins, so wait for the slide itself.
    await Promise.all(searchWidgetElement.getAnimations().map((slide) => slide.finished));
  });
  await liaPage.locator("#searchModeButton").click();
  await expect(liaPage.locator("#searchProviderMenu")).toBeVisible();
  expect((await gaps()).above).toBeGreaterThan(3);
});

test("chat provider changes only after the settings are confirmed", async ({
  liaPage
}) => {
  await liaPage.locator("#searchConfigButton").click();
  await liaPage.locator("#chatbotSelect").selectOption("grok");
  await expect(liaPage.locator("#chatbotSelect")).toHaveValue("grok");
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget.chatbot).toBe(
    "chatgpt"
  );
  await liaPage.locator("#saveSearchConfigButton").click();
  await liaPage.locator("#chatModeButton").click();
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Chat with Grok"
  );
});

test("custom search and chatbot URLs are validated, named, and retained", async ({
  liaPage
}) => {
  await liaPage.locator("#searchConfigButton").click();
  await liaPage.locator("#searchEngineSelect").selectOption("custom");
  await expect(liaPage.locator("#customSearchFields")).toBeVisible();
  await expect(liaPage.locator("#customChatbotFields")).toBeHidden();

  await liaPage.locator("#customSearchUrl").fill("http://search.private-finder.com/?q=%s");
  await liaPage.locator("#saveSearchConfigButton").click();
  await expect(liaPage.locator("#searchConfigDialog")).toHaveAttribute("open", "");
  await expect(liaPage.locator("#customSearchUrlError")).toHaveText("Enter a valid HTTPS URL.");
  await expect(liaPage.locator("#customSearchUrl")).toBeFocused();

  await liaPage.locator("#customSearchUrl").fill("https://search.private-finder.com/?q=%s");
  await expect(liaPage.locator("#customSearchName")).toHaveValue("Private Finder");
  await liaPage.locator("#chatbotSelect").selectOption("custom");
  await expect(liaPage.locator("#customChatbotFields")).toBeVisible();
  await liaPage.locator("#customChatbotUrl").fill("https://assistant.example/chat?q=%s");
  await expect(liaPage.locator("#customChatbotName")).toHaveValue("Assistant");
  await liaPage.locator("#customChatbotName").fill("My Assistant");
  await liaPage.locator("#saveSearchConfigButton").click();

  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Search with Private Finder"
  );
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget).toMatchObject({
    engine: "custom",
    chatbot: "custom",
    customSearchName: "Private Finder",
    customSearchUrl: "https://search.private-finder.com/?q=%s",
    customChatbotName: "My Assistant",
    customChatbotUrl: "https://assistant.example/chat?q=%s"
  });

  await liaPage.locator("#searchModeButton").click();
  await expect(liaPage.getByRole("menuitemradio", { name: "Private Finder" }))
    .toHaveAttribute("aria-checked", "true");
  await liaPage.keyboard.press("Escape");

  await liaPage.locator("#chatModeButton").click();
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Chat with My Assistant"
  );
  await liaPage.locator("#chatModeButton").click();
  await expect(liaPage.getByRole("menuitemradio", { name: "My Assistant" }))
    .toHaveAttribute("aria-checked", "true");
  await liaPage.keyboard.press("Escape");

  await liaPage.locator("#searchConfigButton").click();
  await liaPage.locator("#searchEngineSelect").selectOption("duckduckgo");
  await liaPage.locator("#chatbotSelect").selectOption("chatgpt");
  await liaPage.locator("#saveSearchConfigButton").click();
  await liaPage.locator("#searchConfigButton").click();
  await liaPage.locator("#searchEngineSelect").selectOption("custom");
  await expect(liaPage.locator("#customSearchUrl")).toHaveValue(
    "https://search.private-finder.com/?q=%s"
  );
  await liaPage.locator("#chatbotSelect").selectOption("custom");
  await expect(liaPage.locator("#customChatbotName")).toHaveValue("My Assistant");
});

test("reset restores both provider defaults and keeps chat mode", async ({ liaPage }) => {
  await liaPage.locator("#chatModeButton").click();
  await liaPage.locator("#searchConfigButton").click();
  await liaPage.locator("#searchEngineSelect").selectOption("brave");
  await liaPage.locator("#chatbotSelect").selectOption("claude");
  await liaPage.locator("#resetSearchConfigButton").click();
  await expect(liaPage.locator("#searchEngineSelect")).toHaveValue("browser");
  await expect(liaPage.locator("#chatbotSelect")).toHaveValue("chatgpt");
  await liaPage.locator("#saveSearchConfigButton").click();

  // The mode belongs to the switch on the widget, which the dialog doesn't show.
  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget).toMatchObject({
    mode: "chat",
    engine: "browser",
    chatbot: "chatgpt"
  });
});

for (const widget of ["Search", "Notes"]) {
  test(`Escape cannot dismiss ${widget} settings while they save`, async ({ liaPage }) => {
    const lower = widget.toLowerCase();
    await liaPage.evaluate(widget => {
      const pause = original => async (...args) => {
        await new Promise(resolve => { globalThis.releaseConfigSave = resolve; });
        return original(...args);
      };
      // Both dialogs save through the layout writer, since a resize can
      // also slide the other widget.
      persistWidgetLayout = pause(persistWidgetLayout);
      if (widget === "Search") {
        openSearchConfigDialog();
        searchConfigForm.requestSubmit();
      } else {
        openNotesConfigDialog();
        notesConfigForm.requestSubmit();
      }
    }, widget);
    await liaPage.waitForFunction(() => typeof globalThis.releaseConfigSave === "function");
    const modal = liaPage.locator(`#${lower}ConfigDialog`);
    await liaPage.keyboard.press("Escape");
    await expect(modal).toBeVisible();
    // Restore defaults can't change the choices being saved.
    await expect(liaPage.locator(`#reset${widget}ConfigButton`)).toBeDisabled();
    await liaPage.evaluate(() => releaseConfigSave());
    await expect(modal).toBeHidden();
    await expect(liaPage.locator(`#reset${widget}ConfigButton`)).toBeEnabled();
  });
}

test("moving search relocates covered shortcuts into its previous cells", async ({ liaPage }) => {
  await addShortcut(liaPage, "one.test", "One");
  await addShortcut(liaPage, "two.test", "Two");
  await addShortcut(liaPage, "three.test", "Three");

  const searchBox = await liaPage.locator("#searchWidget").boundingBox();
  const configBox = await liaPage.locator("#searchConfigButton").boundingBox();
  const firstTileBox = await liaPage.locator(".tile").filter({ hasText: "One" }).boundingBox();
  if (!searchBox || !configBox || !firstTileBox) throw new Error("Expected visible grid items");
  const deltaX = firstTileBox.x - searchBox.x;
  const deltaY = firstTileBox.y - searchBox.y;
  const startX = configBox.x + configBox.width / 2;
  const startY = configBox.y + configBox.height / 2;

  await liaPage.mouse.move(startX, startY);
  await liaPage.mouse.down();
  await liaPage.mouse.move(startX + deltaX, startY + deltaY, { steps: 8 });
  await liaPage.mouse.up();

  await expect.poll(async () => (await readActiveProfile(liaPage)).searchWidget).toMatchObject({
    enabled: true,
    x: 0,
    y: 0
  });
  const profile = await readActiveProfile(liaPage);
  const positions = profile.tiles.map(({ x, y }) => `${x}:${y}`).sort();
  expect(positions).toEqual([
    "3:2", "3:3", "4:2", "4:3", "5:2", "5:3", "6:3", "7:3"
  ]);
});

test("search dragging previews its full footprint and slides displaced shortcuts into place", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    await saveTiles(state.tiles.map((tile, index) => ({ ...tile, x: index, y: 0 })));
    renderTiles();
  });
  const grid = liaPage.locator("#grid");
  const searchWidget = liaPage.locator("#searchWidget");
  const searchHandle = liaPage.locator("#searchConfigButton");
  const widgetBox = await searchWidget.boundingBox();
  const handleBox = await searchHandle.boundingBox();
  const gridBox = await grid.boundingBox();
  const searchWidth = await searchWidget.evaluate((element) => element.offsetWidth);
  // The target is the bar itself, where it will land, not the whole cells.
  const bar = await liaPage.locator("#searchForm").evaluate((element) => ({ width: element.offsetWidth, height: element.offsetHeight }));
  expect(widgetBox).not.toBeNull();
  expect(handleBox).not.toBeNull();
  expect(gridBox).not.toBeNull();

  const handleCenter = {
    x: handleBox.x + handleBox.width / 2,
    y: handleBox.y + handleBox.height / 2
  };
  await liaPage.mouse.move(handleCenter.x, handleCenter.y);
  await liaPage.mouse.down();
  await liaPage.mouse.move(
    handleCenter.x + gridBox.x - widgetBox.x,
    handleCenter.y + gridBox.y - widgetBox.y,
    { steps: 8 }
  );

  await expect(grid).toHaveClass(/is-drop-previewing/);
  await expect(grid).toHaveClass(/has-drop-target/);
  await expect(grid).not.toHaveClass(/has-invalid-drop-target/);
  await expect(grid).toHaveCSS("--drop-preview-width", `${searchWidth}px`);
  await expect(grid).toHaveCSS("--drop-preview-x", "0px");
  await expect(grid).toHaveCSS("--drop-preview-y", "0px");
  expect(await grid.evaluate((element) => {
    const preview = getComputedStyle(element, "::after");
    return { width: preview.width, height: preview.height };
  })).toEqual({
    width: `${bar.width}px`,
    height: `${bar.height}px`
  });
  await expect(grid).toHaveClass(/has-search-target/);
  await expect(liaPage.locator(".tile.will-move")).toHaveCount(5);
  await liaPage.mouse.up();

  await expect(grid).not.toHaveClass(/is-drop-previewing/);
  await expect(liaPage.locator(".tile.will-move")).toHaveCount(0);
  await expect(searchWidget).toHaveCSS("--search-x", "0px");
  await expect(searchWidget).toHaveCSS("--search-y", "0px");
});

test("a narrow bar falls back to the provider name and fades one that still clips", async ({ liaPage }) => {
  const input = liaPage.locator("#searchInput");
  const placeholderState = () => input.evaluate((element) => ({
    placeholder: element.placeholder,
    clipped: element.hasAttribute("data-placeholder-clipped"),
    fadeEnd: getComputedStyle(element).getPropertyValue("--scroll-fade-end")
  }));
  const useProvider = (name) => liaPage.evaluate(async (name) => {
    await persistWidgetLayout({
      tiles: [],
      searchWidget: {
        ...state.searchWidget, mode: "search", x: 0, width: 4, engine: "custom",
        customSearchName: name, customSearchUrl: "https://search.example/?q=%s"
      }
    });
    renderSearchWidget();
  }, name);
  // The smallest icon size gives the narrowest 4-cell bar.
  await liaPage.locator("#iconSizeSlider").evaluate((slider) => {
    slider.value = slider.min;
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });

  await useProvider("Private Finder");
  await expect.poll(placeholderState).toEqual({ placeholder: "Private Finder", clipped: false, fadeEnd: "0px" });
  await expect(input).toHaveAttribute("aria-label", "Search with Private Finder");

  const longName = "Acme Internal Knowledge Base Hub"; // 32 characters, the limit
  await useProvider(longName);
  await expect.poll(placeholderState).toEqual({ placeholder: longName, clipped: true, fadeEnd: "24px" });

  // A wider bar refits the placeholder and drops the fade.
  await liaPage.evaluate(async () => {
    await persistWidgetLayout({ searchWidget: { ...state.searchWidget, x: 0, width: state.settings.columns } });
    renderSearchWidget();
  });
  await expect.poll(placeholderState).toEqual({ placeholder: `Search with ${longName}`, clipped: false, fadeEnd: "0px" });
});
