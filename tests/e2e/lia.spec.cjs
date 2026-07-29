const { test, expect } = require("./fixtures.cjs");

async function revealControls(page) {
  const viewport = page.viewportSize() || { width: 1280, height: 720 };
  await page.mouse.move(viewport.width - 1, Math.round(viewport.height / 2));
  await expect(page.locator("#controlBar")).toHaveClass(/is-revealed/);
}

async function addShortcut(page, url, title) {
  await revealControls(page);
  await page.locator("#addTileButton").click();
  await page.locator("#urlPromptInput").fill(url);
  await page.getByRole("button", { name: /Next/ }).click();
  await expect(page.locator("#tileDialog")).toHaveAttribute("open", "");
  await page.locator("#tileTitle").fill(title);
  await page.locator("#saveTileButton").click();
  await expect(page.locator("#tileDialog")).not.toHaveAttribute("open", "");
}

async function readActiveProfile(page) {
  return page.evaluate(async () => {
    const active = await chrome.storage.local.get("liaActiveProfileId:v1");
    const profileId = active["liaActiveProfileId:v1"];
    const recordKey = `liaProfile:v2:${profileId}`;
    const record = await chrome.storage.local.get(recordKey);
    return record[recordKey];
  });
}

test("a fresh install renders the complete default profile", async ({ liaPage }) => {
  await expect(liaPage.locator(".tile")).toHaveCount(2);
  await expect(liaPage.locator(".tile-title")).toHaveText(["Chromium", "MDN"]);
  await expect(liaPage.locator("#searchWidget")).toBeVisible();
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Search with DuckDuckGo"
  );
  await expect(liaPage.locator("#showSearchWidgetToggle")).toBeChecked();
  await expect(liaPage.locator("#profilesContainer")).toBeHidden();
  await expect(liaPage.locator("#autoHideControlBarToggle")).not.toBeChecked();
  await expect(liaPage.locator("#controlBar")).not.toHaveClass(/is-auto-hiding/);
});

test("search settings survive removal and restoration", async ({ liaPage }) => {
  await liaPage.locator("#searchConfigButton").click();
  await expect(liaPage.locator("#searchConfigDialog")).toHaveAttribute("open", "");
  await liaPage.locator("#searchEngineSelect").selectOption("brave");
  await liaPage.locator("#searchOpenBehaviorSelect").selectOption("new");
  await liaPage.locator("#saveSearchConfigButton").click();
  await expect(liaPage.locator("#searchConfigDialog")).not.toHaveAttribute("open", "");
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Search with Brave Search"
  );

  await liaPage.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Show search bar" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#searchWidget")).toBeHidden();

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#searchWidget")).toBeHidden();
  await expect(liaPage.locator("#showSearchWidgetToggle")).not.toBeChecked();

  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Show search bar" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#searchWidget")).toBeVisible();
  await expect(liaPage.locator("#searchInput")).toHaveAttribute(
    "placeholder",
    "Search with Brave Search"
  );

  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#searchConfigButton").click();
  await expect(liaPage.locator("#searchEngineSelect")).toHaveValue("brave");
  await expect(liaPage.locator("#searchOpenBehaviorSelect")).toHaveValue("new");
});

test("moving search relocates covered shortcuts into its previous cells", async ({ liaPage }) => {
  await addShortcut(liaPage, "one.test", "One");
  await addShortcut(liaPage, "two.test", "Two");
  await addShortcut(liaPage, "three.test", "Three");

  const searchBox = await liaPage.locator("#searchWidget").boundingBox();
  const configBox = await liaPage.locator("#searchConfigButton").boundingBox();
  const firstTileBox = await liaPage.locator(".tile").first().boundingBox();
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
  expect(positions).toEqual(["3:2", "4:2", "5:2", "6:2", "7:2"]);
});

test("shortcut changes persist across reloads", async ({ liaPage }) => {
  await addShortcut(liaPage, "example.test", "Testing example");
  await expect(liaPage.locator(".tile")).toHaveCount(3);
  await expect(liaPage.getByText("Testing example", { exact: true })).toBeVisible();

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator(".tile")).toHaveCount(3);

  const tile = liaPage.locator(".tile").filter({ hasText: "Testing example" });
  await tile.locator(".tile-edit").click();
  await liaPage.locator("#tileTitle").fill("Renamed example");
  await liaPage.locator("#saveTileButton").click();
  await expect(liaPage.getByText("Renamed example", { exact: true })).toBeVisible();

  await liaPage.locator(".tile").filter({ hasText: "Renamed example" }).locator(".tile-edit").click();
  await liaPage.locator("#deleteTileButton").click();
  await expect(liaPage.locator(".tile")).toHaveCount(2);
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeVisible();
  await expect(liaPage.locator("#shortcutUndoMessage")).toHaveText("Deleted “Renamed example”");
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden({ timeout: 7_000 });

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator(".tile")).toHaveCount(2);
});

test("a deleted shortcut can be undone and remains restored after reload", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").filter({ hasText: "MDN" });
  await tile.locator(".tile-edit").click();
  await liaPage.locator("#deleteTileButton").click();
  await expect(liaPage.locator(".tile")).toHaveCount(1);

  await liaPage.locator("#shortcutUndoButton").click();
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
  await expect(liaPage.locator(".tile")).toHaveCount(2);
  await expect(liaPage.getByText("MDN", { exact: true })).toBeVisible();

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator(".tile")).toHaveCount(2);
  await expect(liaPage.getByText("MDN", { exact: true })).toBeVisible();
});

test("a deletion notification can be dismissed with an exit animation", async ({ liaPage }) => {
  const tile = liaPage.locator(".tile").filter({ hasText: "MDN" });
  await tile.locator(".tile-edit").click();
  await liaPage.locator("#deleteTileButton").click();
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeVisible();

  await liaPage.locator("#shortcutUndoDismissButton").click();
  await expect(liaPage.locator("#shortcutUndoNotification")).toHaveClass(/is-leaving/);
  await expect(liaPage.locator("#shortcutUndoNotification")).toBeHidden();
  await expect(liaPage.locator(".tile")).toHaveCount(1);
});

test("appearance settings persist across reloads", async ({ liaPage }) => {
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Show labels" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#showLabelsToggle")).not.toBeChecked();
  await expect(liaPage.locator("body")).toHaveClass(/hide-labels/);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#showLabelsToggle")).not.toBeChecked();
  await expect(liaPage.locator("body")).toHaveClass(/hide-labels/);
});

test("control bar auto-hide can be enabled, disabled, and persists", async ({ liaPage }) => {
  const controlBar = liaPage.locator("#controlBar");

  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Auto-hide control bar" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#autoHideControlBarToggle")).toBeChecked();
  await expect(controlBar).toHaveClass(/is-auto-hiding/);

  await liaPage.locator("#settingsButton").click();
  await liaPage.mouse.move(0, 0);
  await expect(controlBar).not.toHaveClass(/is-revealed/);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#autoHideControlBarToggle")).toBeChecked();
  await expect(controlBar).toHaveClass(/is-auto-hiding/);
  await expect(controlBar).not.toHaveClass(/is-revealed/);

  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Auto-hide control bar" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#autoHideControlBarToggle")).not.toBeChecked();
  await expect(controlBar).not.toHaveClass(/is-auto-hiding/);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#autoHideControlBarToggle")).not.toBeChecked();
  await expect(controlBar).not.toHaveClass(/is-auto-hiding/);
});

test("dragging shortcuts into edge cells uses the full visible drop area and persists", async ({ liaPage }) => {
  const chromiumTile = liaPage.locator(".tile").filter({ hasText: "Chromium" });
  const mdnTile = liaPage.locator(".tile").filter({ hasText: "MDN" });
  const chromiumStart = await chromiumTile.boundingBox();
  const mdnStart = await mdnTile.boundingBox();
  const gridBox = await liaPage.locator("#grid").boundingBox();
  expect(chromiumStart).not.toBeNull();
  expect(mdnStart).not.toBeNull();
  expect(gridBox).not.toBeNull();

  await liaPage.mouse.move(
    mdnStart.x + mdnStart.width / 2,
    mdnStart.y + mdnStart.height / 2
  );
  await liaPage.mouse.down();
  await liaPage.mouse.move(
    chromiumStart.x + chromiumStart.width / 4,
    chromiumStart.y + chromiumStart.height / 2,
    { steps: 8 }
  );
  await liaPage.mouse.up();

  await expect.poll(async () => (await mdnTile.boundingBox()).x)
    .toBeCloseTo(chromiumStart.x, 0);
  await expect.poll(async () => (await chromiumTile.boundingBox()).x)
    .toBeCloseTo(mdnStart.x, 0);

  const chromiumAfterSwap = await chromiumTile.boundingBox();
  expect(chromiumAfterSwap).not.toBeNull();
  await liaPage.mouse.move(
    chromiumAfterSwap.x + chromiumAfterSwap.width / 2,
    chromiumAfterSwap.y + chromiumAfterSwap.height / 2
  );
  await liaPage.mouse.down();
  await liaPage.mouse.move(
    gridBox.x + gridBox.width - chromiumAfterSwap.width / 4,
    chromiumAfterSwap.y + chromiumAfterSwap.height / 2,
    { steps: 8 }
  );
  await liaPage.mouse.up();

  await expect.poll(async () => (await chromiumTile.boundingBox()).x)
    .toBeCloseTo(gridBox.x + gridBox.width - chromiumAfterSwap.width, 0);
  await expect.poll(async () => {
    const profile = await readActiveProfile(liaPage);
    return profile.tiles
      .map(({ title, x, y }) => ({ title, x, y }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }).toEqual([
    { title: "Chromium", x: 11, y: 0 },
    { title: "MDN", x: 0, y: 0 }
  ]);

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  const chromiumReloaded = await liaPage.locator(".tile").filter({ hasText: "Chromium" }).boundingBox();
  const mdnReloaded = await liaPage.locator(".tile").filter({ hasText: "MDN" }).boundingBox();
  expect(chromiumReloaded.x).toBeCloseTo(gridBox.x + gridBox.width - chromiumAfterSwap.width, 0);
  expect(mdnReloaded.x).toBeCloseTo(chromiumStart.x, 0);
});

test("profiles preserve independent shortcut collections", async ({ liaPage }) => {
  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator(".settings-row")
    .filter({ hasText: "Enable profiles" })
    .locator("label.switch")
    .click();
  await expect(liaPage.locator("#enableProfilesToggle")).toBeChecked();
  await expect(liaPage.locator("#profilesContainer")).toBeVisible();

  await liaPage.locator("#profilesButton").click();
  await liaPage.locator("#addProfileButton").click();
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
  await expect(liaPage.locator(".tile")).toHaveCount(0);

  await addShortcut(liaPage, "profile-two.test", "Profile two shortcut");
  await revealControls(liaPage);
  await liaPage.locator("#profilesButton").click();
  await liaPage.getByRole("button", { name: "Default", exact: true }).click();
  await expect(liaPage.locator(".tile")).toHaveCount(2);

  await revealControls(liaPage);
  await liaPage.locator("#profilesButton").click();
  await liaPage.getByRole("button", { name: "Profile 2", exact: true }).click();
  await expect(liaPage.getByText("Profile two shortcut", { exact: true })).toBeVisible();

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#profilesButton")).toHaveAttribute("aria-label", "Profiles: Profile 2");
  await expect(liaPage.getByText("Profile two shortcut", { exact: true })).toBeVisible();
});

test("changes from one Lia tab synchronize into another", async ({ context, extensionId, liaPage }) => {
  const secondPage = await context.newPage();
  await secondPage.goto(`chrome-extension://${extensionId}/newtab.html`);
  await secondPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(secondPage.locator(".tile")).toHaveCount(2);

  await addShortcut(liaPage, "synchronized.test", "Synchronized shortcut");

  await expect(secondPage.locator(".tile")).toHaveCount(3);
  await expect(secondPage.getByText("Synchronized shortcut", { exact: true })).toBeVisible();
});

test("an invalid configuration import leaves the current profile untouched", async ({ liaPage }) => {
  let alertMessage = "";
  liaPage.once("dialog", async (dialog) => {
    alertMessage = dialog.message();
    await dialog.accept();
  });

  await revealControls(liaPage);
  await liaPage.locator("#settingsButton").click();
  await liaPage.locator("#importExportButton").click();
  await liaPage.locator("#importConfigButton").click();
  await liaPage.locator("#importFileInput").setInputFiles({
    name: "invalid-lia-config.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"format":"not-lia","version":2}')
  });

  await expect.poll(() => alertMessage).not.toBe("");
  await expect(liaPage.locator(".tile")).toHaveCount(2);
});
