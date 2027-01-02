const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { appSource, loadFunctions } = require("./app-source-helper.cjs");
const { truncateCodePoints } = require("../title-policy.js");

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function createHarness(write, overrides = {}) {
  const notesWidget = {
    enabled: true,
    text: "committed",
    colorMode: "default",
    customColor: "#f2e4b8",
    x: 0,
    y: 2,
    width: 3,
    height: 3
  };
  const state = {
    activeProfileId: "profile-1",
    activeProfile: { id: "profile-1", notesWidget },
    notesWidget,
    settings: { glassMode: "opaque" },
    notesDraft: "draft",
    notesDraftRevision: 1,
    notesSaveTimer: 0,
    notesSaving: false,
    notesSaveOperation: null,
    notesSaveFailed: false,
    ...overrides.state
  };
  const scheduled = [];
  const context = loadFunctions(["flushNotesDraft", "saveNotesDraftWithRetry"], {
    state,
    MAX_NOTES_TEXT_LENGTH: 10_000,
    truncateCodePoints,
    renderNotesSaveStatus: () => {},
    clearTimeout: () => {},
    setTimeout: (callback, delay) => {
      scheduled.push({ callback, delay });
      return scheduled.length;
    },
    enqueueActiveProfileSave: (operation) => operation(),
    sanitizeNotesWidget: (widget) => ({ ...widget }),
    gridBounds: () => ({ columns: 12, rows: 6 }),
    assertActiveProfileWithinStorageLimit: () => {},
    saveProfileRecord: write,
    reportStorageChangeError: () => {},
    ...overrides.context
  });
  return { context, scheduled, state };
}

test("Notes flush finishes without writing when the queued draft returns to committed text", async () => {
  const gate = deferred();
  let queueCalls = 0;
  let writes = 0;
  const { context, state } = createHarness(async () => { writes++; }, {
    context: {
      enqueueActiveProfileSave: async operation => {
        assert.equal(++queueCalls, 1, "a no-op must not requeue indefinitely");
        await gate.promise;
        return operation();
      }
    }
  });
  const save = context.policy.flushNotesDraft();
  assert.equal(state.notesSaving, true);
  state.notesDraft = state.notesWidget.text;
  state.notesDraftRevision++;
  gate.resolve();

  assert.equal(await save, true);
  assert.equal(queueCalls, 1);
  assert.equal(writes, 0);
  assert.equal(state.notesSaving, false);
  assert.equal(state.notesSaveOperation, null);
  assert.equal(state.notesSaveFailed, false);
});

test("Notes text remains draft-only until profile storage succeeds", async () => {
  const pending = deferred();
  const { context, state } = createHarness(() => pending.promise);

  const save = context.policy.flushNotesDraft();
  await Promise.resolve();
  assert.equal(state.notesWidget.text, "committed");
  assert.equal(state.activeProfile.notesWidget.text, "committed");
  assert.equal(state.notesSaving, true);

  pending.resolve();
  assert.equal(await save, true);
  assert.equal(state.notesWidget.text, "draft");
  assert.equal(state.activeProfile.notesWidget.text, "draft");
  assert.equal(state.notesSaving, false);
});

test("a failed Notes save retains the visible draft and committed profile state", async () => {
  const failure = new Error("storage unavailable");
  const { context, state } = createHarness(async () => { throw failure; });

  await assert.rejects(context.policy.flushNotesDraft(), failure);
  assert.equal(state.notesDraft, "draft");
  assert.equal(state.notesWidget.text, "committed");
  assert.equal(state.activeProfile.notesWidget.text, "committed");
  assert.equal(state.notesSaving, false);
});

test("new typing during a Notes save is persisted before a waiting flush resolves", async () => {
  const first = deferred();
  const writes = [];
  const { context, scheduled, state } = createHarness((profile) => {
    writes.push(profile.notesWidget.text);
    return writes.length === 1 ? first.promise : Promise.resolve();
  });

  const save = context.policy.flushNotesDraft();
  await Promise.resolve();
  state.notesDraft = "newer draft";
  state.notesDraftRevision = 2;
  first.resolve();
  assert.equal(await save, true);
  assert.equal(scheduled.length, 0);
  assert.deepEqual(writes, ["draft", "newer draft"]);
  assert.equal(state.notesWidget.text, "newer draft");
});

test("a late Notes save cannot commit into another active profile", async () => {
  const pending = deferred();
  const { context, state } = createHarness(() => pending.promise);

  const save = context.policy.flushNotesDraft();
  await Promise.resolve();
  state.activeProfileId = "profile-2";
  state.activeProfile = { id: "profile-2", notesWidget: { ...state.notesWidget, text: "other" } };
  pending.resolve();

  assert.equal(await save, false);
  assert.equal(state.activeProfile.notesWidget.text, "other");
  assert.equal(state.notesWidget.text, "committed");
});

test("a failed Notes appearance save restores the committed dialog controls", async () => {
  const failure = new Error("storage unavailable");
  const notesColorModeInputs = [
    { value: "default", checked: false },
    { value: "custom", checked: true }
  ];
  const notesTextSizeInputs = [
    { value: "default", checked: false },
    { value: "extra-large", checked: true }
  ];
  const notesCustomColorInput = { value: "#204060" };
  const notesCustomColorField = { hidden: false };
  const notesConfigForm = { dataset: {} };
  const saveNotesConfigButton = { disabled: false };
  const resetNotesConfigButton = { disabled: false };
  let appearance;
  const state = {
    notesWidget: {
      enabled: true,
      text: "",
      colorMode: "default",
      customColor: "#f2e4b8",
      textSize: "default",
      x: 0,
      y: 2
    }
  };
  const { policy } = loadFunctions([
    "updateNotesConfigFields",
    "syncNotesConfigForm",
    "checkedNotesTextSize",
    "notesAppearance",
    "notesConfigFormAppearance",
    "handleNotesConfigSave"
  ], {    focusKeeper: () => () => {},

    state,
    notesColorModeInputs,
    notesTextSizeInputs,
    notesCustomColorInput,
    notesCustomColorField,
    notesConfigForm,
    saveNotesConfigButton,
    resetNotesConfigButton,
    sanitizeNotesWidget: (widget) => ({ ...widget }),
    gridBounds: () => ({ columns: 12, rows: 6 }),
    clearDialogError() {},
    persistWidgetLayout: async () => { throw failure; },
    persistUndoableWidgetLayout: (kind, persist, prepare) => persist(prepare),
    renderNotesWidget: () => { throw new Error("must not render an uncommitted color"); },
    applyNotesAppearance: (widget) => { appearance = widget; },
    notesConfigDialog: { open: true, close: () => { throw new Error("must remain open after failure"); } }
  });

  await assert.rejects(
    policy.handleNotesConfigSave({ preventDefault() {} }),
    failure
  );
  assert.equal(notesColorModeInputs[0].checked, true);
  assert.equal(notesColorModeInputs[1].checked, false);
  assert.equal(notesCustomColorInput.value, "#f2e4b8");
  assert.equal(notesCustomColorField.hidden, true);
  assert.equal(notesConfigForm.dataset.saving, "false");
  assert.equal(saveNotesConfigButton.disabled, false);
  assert.equal(resetNotesConfigButton.disabled, false);
  assert.equal(appearance.colorMode, "default");
  assert.equal(appearance.customColor, "#f2e4b8");
  assert.deepEqual(notesTextSizeInputs.map((input) => input.checked), [true, false]);
  assert.equal(appearance.textSize, "default");
});

test("profile replacement paths flush Notes and external sync preserves a local draft", () => {
  assert.match(appSource, /async function switchProfile[\s\S]*!await flushNotesDraft\(\)/);
  assert.match(appSource, /async function applyImportedConfig[\s\S]*!await flushNotesDraft\(\)/);
  assert.match(appSource, /const localNotesDraft = state\.notesDraft !== state\.notesWidget\.text/);
  assert.match(appSource, /preserveNotesDraft: localNotesDraft !== null/);
  assert.match(appSource, /if \(committed && localNotesDraft !== null\) await flushNotesDraft\(\);/);
});

for (const failure of [false, true]) {
  test(`Notes repaint preserves draft during a ${failure ? 'failed' : 'delayed'} save`, async () => {
    const gate = deferred();
    const h = createHarness(() => gate.promise);
    const notesInput = { value: h.state.notesDraft };
    const status = {};
    const retry = {};
    const { policy } = loadFunctions(['renderNotesWidget', 'applyNotesAppearance', 'renderNotesSaveStatus', 'applyNotesWidgetSize'], {
      renderEmptyProfileHint() {}, syncTour() {}, reapplyWidgetPreviews() {},
      state: h.state, notesInput, notesSaveStatus: status, notesRetryButton: retry,
      notesWidgetElement: { dataset: {}, style: { setProperty() {} }, classList: { toggle() {} } },
      showNotesWidgetToggle: {}, effectiveThemeIsDark: () => false, document: { activeElement: null },
      notesConfigDialog: { open: false },
      higherContrastLabelColor: () => '#000000', gridMetrics: () => ({ cell: 100, gap: 8 })
    });
    const saving = h.context.policy.flushNotesDraft();
    policy.renderNotesWidget();
    assert.equal(notesInput.value, 'draft');
    assert.equal(h.state.notesDraft, 'draft');
    if (failure) {
      gate.reject(new Error('save failed'));
      await assert.rejects(saving, /save failed/);
    } else {
      gate.resolve();
      await saving;
    }
    policy.renderNotesWidget();
    assert.equal(notesInput.value, 'draft');
    assert.equal(h.state.notesDraft, 'draft');
    assert.equal(status.hidden, !failure);
    assert.equal(retry.disabled, false);
    if (failure) {
      h.context.saveProfileRecord = async () => {};
      await h.context.policy.flushNotesDraft();
      policy.renderNotesWidget();
      assert.equal(status.hidden, true);
      assert.equal(h.state.notesWidget.text, 'draft');
    }
    h.state.notesWidget = { ...h.state.notesWidget, text: 'destination' };
    policy.renderNotesWidget({ syncDraft: true });
    assert.equal(notesInput.value, 'destination');
  });
}

test('a layout save reads the text committed by an earlier queued autosave', async () => {
  const h = createHarness(async () => {});
  let queued;
  const writes = [];
  const { policy } = loadFunctions(['persistWidgetLayout'], {
    prepareWidgetLayoutRecord: (profile, candidate) => ({ ...profile, ...candidate, notesWidget: { ...candidate.notesWidget, text: profile.notesWidget.text } }),
    state: h.state, enqueueActiveProfileSave: (operation) => { queued = operation; },
    assertActiveProfileWithinStorageLimit() {}, saveProfileRecord: async profile => writes.push(profile)
  });
  policy.persistWidgetLayout({ notesWidget: { ...h.state.notesWidget, x: 2 } });
  h.state.activeProfile = { ...h.state.activeProfile, notesWidget: { ...h.state.notesWidget, text: 'newly saved' } };
  await queued();
  assert.equal(writes[0].notesWidget.text, 'newly saved');
  assert.equal(h.state.notesWidget.x, 2);
});

test('a rejected Notes drop restores presentation and retains its draft', async () => {
  const notes = require('../widget-layout-policy.js');
  const state = {
    tiles: [], searchWidget: { enabled: false }, notesDraft: 'unsaved',
    notesWidget: { enabled: true, text: 'saved', x: 0, y: 0 },
    notesDragging: { pointerX: 0, pointerY: 0, scrollLeft: 0, scrollTop: 0, pixelX: 0, pixelY: 0, moved: true }
  };
  let painted;
  const { policy } = loadFunctions(['handleNotesPointerUp', 'finishNotesDrag', 'dropNotesAt', 'boardDragOffset'], {
    state, boardWrap: { scrollLeft: 0, scrollTop: 0 }, holdShortcutMovePreview: (operation) => operation(), setTimeout() {}, stopNotesDrag() {}, gridMetrics: () => ({ cell: 100, gap: 8 }),
    gridBounds: () => ({ columns: 11, rows: 7 }), searchCellKeys: () => new Set(),
    prepareNotesDrop: notes.prepareNotesDrop,
    persistWidgetLayout: async () => { throw new Error('save failed'); },
    persistUndoableWidgetLayout: (kind, persist, prepare) => persist(prepare),
    renderNotesWidget: () => { painted = state.notesWidget.x; }, renderTiles() {}
  });
  await assert.rejects(policy.handleNotesPointerUp({ clientX: 108, clientY: 0, preventDefault() {} }), /save failed/);
  assert.equal(painted, 0);
  assert.equal(state.notesDraft, 'unsaved');
});

function storageFailure(message = 'temporarily unavailable') {
  return Object.assign(new Error(message), { name: 'StorageError' });
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test('a transient Notes failure retries once silently and shares the awaited result', async () => {
  const writes = [];
  const h = createHarness(async profile => {
    writes.push(profile.notesWidget.text);
    if (writes.length === 1) throw storageFailure();
  });
  let finished = false;
  const saving = h.context.policy.flushNotesDraft().then(value => { finished = true; return value; });
  await settle();
  assert.equal(h.state.notesSaveFailed, false);
  assert.equal(h.state.notesSaving, true);
  assert.equal(finished, false);
  assert.equal(h.scheduled.length, 1);
  assert.equal(h.scheduled[0].delay, 1000);
  const overlapping = h.context.policy.flushNotesDraft();
  await settle();
  assert.equal(writes.length, 1);
  h.state.notesDraft = 'latest typing';
  h.state.notesDraftRevision++;
  h.scheduled[0].callback();
  assert.equal(await saving, true);
  assert.equal(await overlapping, true);
  assert.deepEqual(writes, ['draft', 'latest typing']);
  assert.equal(h.state.notesWidget.text, 'latest typing');
  assert.equal(h.state.notesSaveFailed, false);
  assert.equal(h.state.notesSaving, false);
  assert.equal(h.state.notesSaveOperation, null);
});

test('a second transient failure surfaces the error and manual Retry starts a fresh save', async () => {
  let attempts = 0;
  const error = storageFailure();
  const h = createHarness(async () => { attempts++; throw error; });
  const saving = h.context.policy.flushNotesDraft();
  const rejected = assert.rejects(saving, error);
  await settle();
  assert.equal(h.state.notesSaveFailed, false);
  h.scheduled[0].callback();
  await rejected;
  assert.equal(attempts, 2);
  assert.equal(h.scheduled.length, 1);
  assert.equal(h.state.notesSaveFailed, true);
  assert.equal(h.state.notesDraft, 'draft');
  assert.equal(h.state.notesWidget.text, 'committed');
  h.context.saveProfileRecord = async () => { attempts++; };
  await h.context.policy.flushNotesDraft();
  assert.equal(attempts, 3);
  assert.equal(h.state.notesSaveFailed, false);
});

for (const error of [
  Object.assign(new Error('profile too large'), { name: 'DataLimitError' }),
  storageFailure('QUOTA_BYTES quota exceeded'),
  Object.assign(storageFailure(), { cause: new DOMException('Speicher voll', 'QuotaExceededError') }),
  Object.assign(storageFailure(), { cause: { name: 'Error', code: 22, message: 'Speicher voll' } }),
  new TypeError('unexpected application error')
]) {
  test(`Notes does not retry ${error.name}: ${error.message}`, async () => {
    const h = createHarness(async () => { throw error; });
    await assert.rejects(h.context.policy.flushNotesDraft(), error);
    assert.equal(h.scheduled.length, 0);
    assert.equal(h.state.notesSaveFailed, true);
    assert.equal(h.state.notesSaving, false);
  });
}

test('a delayed retry never writes into a replacement profile', async () => {
  let attempts = 0;
  const h = createHarness(async () => { attempts++; throw storageFailure(); });
  const saving = h.context.policy.flushNotesDraft();
  await settle();
  h.state.activeProfileId = 'replacement';
  h.state.activeProfile = { id: 'replacement', notesWidget: { text: 'other note' } };
  h.scheduled[0].callback();
  assert.equal(await saving, false);
  assert.equal(attempts, 1);
  assert.equal(h.state.activeProfile.notesWidget.text, 'other note');
  assert.equal(h.state.notesSaveFailed, false);
});

test('adopting clean committed text during retry avoids a redundant write', async () => {
  let attempts = 0;
  const h = createHarness(async () => { attempts++; throw storageFailure(); });
  const saving = h.context.policy.flushNotesDraft();
  await settle();
  h.state.notesDraft = h.state.notesWidget.text;
  h.scheduled[0].callback();
  assert.equal(await saving, true);
  assert.equal(attempts, 1);
  assert.equal(h.state.notesSaveFailed, false);
});

test('a bounded Notes write completes without repeatedly saving a truncated draft', async () => {
  let writes = 0;
  const h = createHarness(async () => { if (++writes > 1) throw new Error('redundant write'); },
    { state: { notesDraft: 'x'.repeat(10001) } });
  assert.equal(await h.context.policy.flushNotesDraft(), true);
  assert.equal(writes, 1);
  assert.equal(h.state.notesWidget.text.length, 10000);
  assert.equal(h.state.notesDraft.length, 10001);
});

test('a drag with no synthetic click does not swallow the next intentional Notes settings click', async () => {
  let reset, opened = 0;
  const state = { notesDragging: { moved: true, pixelX: 0, pixelY: 0, pointerX: 0, pointerY: 0, scrollLeft: 0, scrollTop: 0 },
    tiles: [], notesWidget: { x: 0, y: 0 }, searchWidget: {} };
  const { policy } = loadFunctions(['handleNotesPointerUp', 'finishNotesDrag', 'dropNotesAt', 'handleNotesConfigClick', 'boardDragOffset'], {
    state, boardWrap: { scrollLeft: 0, scrollTop: 0 }, holdShortcutMovePreview: (operation) => operation(), stopNotesDrag() {}, setTimeout: callback => { reset = callback; },
    gridMetrics: () => ({ cell: 10, gap: 0 }), gridBounds: () => ({}), searchCellKeys: () => new Set(),
    prepareNotesDrop: () => null, renderNotesWidget() {}, openNotesConfigDialog: () => opened++
  });
  await policy.handleNotesPointerUp({ clientX: 10, clientY: 0, preventDefault() {} });
  assert.equal(state.suppressNextNotesConfigClick, true);
  reset();
  policy.handleNotesConfigClick({ preventDefault() { throw new Error('intentional click swallowed'); } });
  assert.equal(opened, 1);
});

test('Notes input disables browser spellcheck so restored text loads without underlines', () => {
  const html = fs.readFileSync(path.join(__dirname, "../newtab.html"), "utf8");
  assert.match(html, /id="notesInput"[^>]*spellcheck="false"/);
});
