const { test, expect } = require("./fixtures.cjs");
const { readActiveProfile } = require("./page-helpers.cjs");

// The Notes widget: autosave, failed-save recovery, and retries.
// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

test("Notes enables from Widgets, autosaves locally, and retains reversible colors", async ({ liaPage }) => {
  await liaPage.emulateMedia({ colorScheme: "light" });
  await liaPage.locator("#widgetsButton").click();
  await expect(liaPage.getByRole("heading", { name: "Widgets" })).toBeVisible();
  await liaPage.locator(".settings-row").filter({ hasText: "Notes" }).locator("label.switch").click();
  await expect(liaPage.locator("#notesWidget")).toBeVisible();
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(238, 241, 244)");

  await liaPage.locator("#notesInput").fill("First line\nSecond line");
  await expect.poll(async () => (await readActiveProfile(liaPage)).notesWidget.text).toBe("First line\nSecond line");
  await liaPage.keyboard.press("/");
  await expect(liaPage.locator("#notesInput")).toHaveValue("First line\nSecond line/");

  await liaPage.locator("#notesConfigButton").click();
  await expect(liaPage.locator("#notesCustomColorField")).toBeHidden();
  await liaPage.getByRole("radio", { name: "Custom", exact: true }).check();
  await expect(liaPage.locator("#notesCustomColorField")).toBeVisible();
  await liaPage.locator("#notesCustomColorInput").evaluate((input) => {
    input.value = "#204060";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(32, 64, 96)");
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("color", "rgb(242, 242, 242)");

  await liaPage.reload();
  await liaPage.locator("#controlBar:not(.is-loading)").waitFor();
  await expect(liaPage.locator("#notesInput")).toHaveValue("First line\nSecond line/");
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(32, 64, 96)");

  await liaPage.locator("#notesConfigButton").click();
  await liaPage.getByRole("radio", { name: "Auto", exact: true }).check();
  await expect(liaPage.locator("#notesCustomColorField")).toBeHidden();
  await liaPage.locator("#saveNotesConfigButton").click();
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(238, 241, 244)");
  await expect.poll(async () => (await readActiveProfile(liaPage)).notesWidget).toMatchObject({
    colorMode: "default",
    customColor: "#204060"
  });
  await liaPage.emulateMedia({ colorScheme: "dark" });
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(32, 32, 32)");
  await liaPage.emulateMedia({ colorScheme: "light" });
  await expect(liaPage.locator("#notesWidget")).toHaveCSS("background-color", "rgb(238, 241, 244)");
});

test("a failed Notes flush cannot misroute an add for a newly created external profile", async ({ liaPage }) => {
  const alerts = [];
  liaPage.on("dialog", async (dialog) => {
    alerts.push(dialog.message());
    await dialog.accept();
  });
  const originalId = await liaPage.evaluate(async () => {
    const originalId = state.activeProfileId;
    const destination = {
      ...structuredClone(state.activeProfile),
      id: "e2e-external-profile",
      name: "External profile",
      tiles: []
    };
    state.notesDraft = "Unsaved synthetic note";
    notesInput.value = state.notesDraft;
    flushNotesDraft = async () => { throw namedError("StorageError", "Synthetic Notes failure"); };
    await chrome.storage.local.set({
      [profileRecordKey(destination.id)]: destination,
      [PROFILES_INDEX_KEY]: [...state.profiles, profileSummaryFromRecord(destination)],
      [ACTIVE_PROFILE_KEY]: destination.id,
      [PENDING_ADD_REQUESTS_KEY]: [{
        id: "e2e-external-add", profileId: destination.id,
        title: "External queued page", url: "https://external-queue.test/"
      }]
    });
    return originalId;
  });
  await expect.poll(() => liaPage.evaluate(async () => (
    await chrome.storage.local.get("liaPendingAddRequests:v1")
  )["liaPendingAddRequests:v1"])).toEqual([]);
  const result = await liaPage.evaluate(async (originalId) => {
    const stored = await chrome.storage.local.get([
      profileRecordKey(originalId), profileRecordKey("e2e-external-profile"),
      PROFILES_INDEX_KEY, ACTIVE_PROFILE_KEY, HOT_PROFILE_RECORD_KEY
    ]);
    return {
      visibleId: state.activeProfileId, draft: state.notesDraft,
      originalHasAdd: stored[profileRecordKey(originalId)].tiles.some(tile => tile.pendingAddRequestId === "e2e-external-add"),
      destinationTiles: stored[profileRecordKey("e2e-external-profile")].tiles,
      indexIds: stored[PROFILES_INDEX_KEY].map(profile => profile.id),
      activeId: stored[ACTIVE_PROFILE_KEY], hotId: stored[HOT_PROFILE_RECORD_KEY].id
    };
  }, originalId);
  expect(result.visibleId).toBe(originalId);
  expect(result.draft).toBe("Unsaved synthetic note");
  expect(result.originalHasAdd).toBe(false);
  expect(result.destinationTiles).toHaveLength(1);
  expect(result.destinationTiles[0].pendingAddRequestId).toBe("e2e-external-add");
  expect(result.indexIds).toEqual([originalId, "e2e-external-profile"]);
  expect(result.activeId).toBe("e2e-external-profile");
  expect(result.hotId).toBe(result.activeId);
  expect(alerts).toHaveLength(1);
});

test("Notes retains a failed draft through theme and resize, and Retry persists it", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    showNotesWidgetToggle.checked = true;
    await handleNotesVisibilityChange();
    globalThis.originalNotesSave = saveProfileRecord;
    saveProfileRecord = async () => { throw new Error('injected Notes failure'); };
  });
  await liaPage.locator('#notesInput').fill('Keep this draft');
  await liaPage.evaluate(async () => {
    await flushNotesDraft().catch(() => {});
    settingsButton.focus();
    applyTheme();
    handleResize();
  });
  await expect(liaPage.locator('#notesInput')).toHaveValue('Keep this draft');
  await expect(liaPage.locator('#notesSaveStatus')).toBeVisible();
  expect((await readActiveProfile(liaPage)).notesWidget.text).toBe('');
  await liaPage.evaluate(() => { saveProfileRecord = originalNotesSave; });
  await liaPage.getByRole('button', { name: 'Retry saving Notes' }).click();
  await expect(liaPage.locator('#notesSaveStatus')).toBeHidden();
  await liaPage.reload();
  await expect(liaPage.locator('#notesInput')).toHaveValue('Keep this draft');
});

test("Notes presentation cannot restore old text while a successful save is pending", async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    showNotesWidgetToggle.checked = true;
    await handleNotesVisibilityChange();
    globalThis.originalNotesSave = saveProfileRecord;
    saveProfileRecord = async (...args) => {
      await new Promise(resolve => { globalThis.releaseNotesSave = resolve; });
      return originalNotesSave(...args);
    };
    notesInput.value = 'New text';
    handleNotesInput();
    globalThis.pendingNotesSave = flushNotesDraft();
  });
  await liaPage.waitForFunction(() => Boolean(globalThis.releaseNotesSave));
  await liaPage.evaluate(() => { settingsButton.focus(); applyTheme(); handleResize(); });
  await expect(liaPage.locator('#notesInput')).toHaveValue('New text');
  await liaPage.evaluate(async () => {
    saveProfileRecord = originalNotesSave;
    releaseNotesSave();
    await pendingNotesSave;
    await activeProfileSaveOperation;
  });
  await liaPage.reload();
  await expect(liaPage.locator('#notesInput')).toHaveValue('New text');
});

for (const failures of [1, 2]) {
  test(`Notes silently retries a transient save with ${failures} failed attempts`, async ({ liaPage }) => {
    await liaPage.evaluate(async failures => {
      showNotesWidgetToggle.checked = true;
      await handleNotesVisibilityChange();
      const original = saveProfileRecord;
      globalThis.notesAttempts = 0;
      globalThis.notesAlerts = [];
      globalThis.alert = message => notesAlerts.push(message);
      saveProfileRecord = async (...args) => {
        notesAttempts++;
        if (notesAttempts <= failures) throw Object.assign(new Error('temporary storage failure'), { name: 'StorageError' });
        return original(...args);
      };
      notesInput.value = 'Retry this note';
      handleNotesInput();
      globalThis.notesOutcome = flushNotesDraft().catch(reportStorageChangeError);
    }, failures);
    await liaPage.waitForFunction(() => notesAttempts === 1);
    await expect(liaPage.locator('#notesSaveStatus')).toBeHidden();
    expect(await liaPage.evaluate(() => notesAlerts)).toEqual([]);
    // Blur and another flush share the delayed attempt; typing updates its text.
    await liaPage.locator('#notesInput').fill('Latest retry text');
    await liaPage.evaluate(() => { void flushNotesDraft().catch(reportStorageChangeError); });
    await liaPage.evaluate(() => notesOutcome);
    expect(await liaPage.evaluate(() => notesAttempts)).toBe(2);
    if (failures === 1) {
      await expect(liaPage.locator('#notesSaveStatus')).toBeHidden();
      expect(await liaPage.evaluate(() => notesAlerts)).toEqual([]);
    } else {
      await expect(liaPage.locator('#notesSaveStatus')).toBeVisible();
      expect(await liaPage.evaluate(() => notesAlerts.length)).toBe(1);
      await expect(liaPage.locator('#notesInput')).toHaveValue('Latest retry text');
      await liaPage.getByRole('button', { name: 'Retry saving Notes' }).click();
      await expect(liaPage.locator('#notesSaveStatus')).toBeHidden();
    }
    await liaPage.reload();
    await expect(liaPage.locator('#notesInput')).toHaveValue('Latest retry text');
  });
}

test('a profile switch waits for the silent Notes retry to persist its latest draft', async ({ liaPage }) => {
  const ids = await liaPage.evaluate(async () => {
    const first = state.activeProfileId;
    await handleAddProfile();
    const second = state.activeProfileId;
    await switchProfile(first);
    showNotesWidgetToggle.checked = true;
    await handleNotesVisibilityChange();
    const original = saveProfileRecord;
    globalThis.notesAttempts = 0;
    saveProfileRecord = async (...args) => {
      if (++notesAttempts === 1) throw Object.assign(new Error('temporary storage failure'), { name: 'StorageError' });
      return original(...args);
    };
    notesInput.value = 'Save before switching';
    handleNotesInput();
    globalThis.notesOutcome = flushNotesDraft();
    globalThis.notesSwitch = switchProfile(second);
    return { first, second };
  });
  await liaPage.waitForFunction(() => notesAttempts === 1);
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(ids.first);
  await expect(liaPage.locator('#notesSaveStatus')).toBeHidden();
  await liaPage.evaluate(() => notesSwitch);
  expect(await liaPage.evaluate(() => state.activeProfileId)).toBe(ids.second);
  await liaPage.evaluate(id => switchProfile(id), ids.first);
  await liaPage.reload();
  await expect(liaPage.locator('#notesInput')).toHaveValue('Save before switching');
});

test('Notes preserves imported code points and restores a failed hide toggle', async ({ liaPage }) => {
  const result = await liaPage.evaluate(async () => {
    await persistWidgetLayout(profile => ({ notesWidget: { ...profile.notesWidget, enabled: true, text: profile.notesWidget.text } }));
    state.notesDraft = '😀'.repeat(MAX_NOTES_TEXT_LENGTH);
    state.notesDraftRevision++;
    await flushNotesDraft();
    const length = [...state.notesWidget.text].length;
    state.notesDraft += 'x';
    state.notesDraft = 'new draft';
    state.notesDraftRevision++;
    const original = saveProfileRecord;
    saveProfileRecord = async () => { throw new Error('Injected save failure'); };
    showNotesWidgetToggle.checked = false;
    let failed = false;
    try { await handleNotesVisibilityChange(); } catch { failed = true; } finally { saveProfileRecord = original; }
    return { length, failed, checked: showNotesWidgetToggle.checked, enabled: state.notesWidget.enabled };
  });
  expect(result).toEqual({ length: 10000, failed: true, checked: true, enabled: true });
});

test("Notes settings button and its focus ring stay inside the card's rounded corner", async ({ liaPage }) => {
  await liaPage.locator("#widgetsButton").click();
  await liaPage.locator(".settings-row").filter({ hasText: "Notes" }).locator("label.switch").click();
  await liaPage.keyboard.press("Escape");
  await expect(liaPage.locator("#notesWidget")).toBeVisible();
  await liaPage.locator("#notesInput").focus();
  await liaPage.keyboard.press("Tab");
  await expect(liaPage.locator("#notesConfigButton")).toBeFocused();

  const geometry = await liaPage.locator("#notesConfigButton").evaluate((button) => {
    const widget = button.closest("#notesWidget");
    const card = widget.getBoundingClientRect();
    const cardStyle = getComputedStyle(widget);
    const border = parseFloat(cardStyle.borderTopWidth);
    const box = button.getBoundingClientRect();
    const style = getComputedStyle(button);
    const ring = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    // The card clips its children to its padding box: the inner edge, with the
    // corner radius reduced by the border.
    const top = card.top + border;
    const right = card.right - border;
    const radius = parseFloat(cardStyle.borderTopRightRadius) - border;
    const center = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    const outer = box.width / 2 + ring;
    const arc = { x: right - radius, y: top + radius };
    const inside = ({ x, y }) => y >= top - 0.01 && x <= right + 0.01
      && (x <= arc.x || y >= arc.y || Math.hypot(x - arc.x, y - arc.y) <= radius + 0.01);
    const ringPoints = Array.from({ length: 360 }, (_, degree) => ({
      x: center.x + outer * Math.cos(degree * Math.PI / 180),
      y: center.y + outer * Math.sin(degree * Math.PI / 180)
    }));
    return {
      size: [box.width, box.height],
      inset: [box.top - top, right - box.right],
      ringInsideCard: ringPoints.every(inside)
    };
  });
  expect(geometry.size).toEqual([32, 32]);
  expect(geometry.inset).toEqual([6, 6]);
  expect(geometry.ringInsideCard).toBe(true);
});
