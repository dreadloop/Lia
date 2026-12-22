const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { extractFunction, loadFunctions, appSource } = require("./app-source-helper.cjs");

test("profile copy toast uses 3000ms plain-message configuration", () => {
  assert.match(appSource, /const PROFILE_COPY_TIMEOUT_MS\s*=\s*3000;/);
  assert.match(appSource, /const PROFILE_COPY_EXIT_MS\s*=\s*SHORTCUT_UNDO_EXIT_MS;/);
  const showSrc = extractFunction("showProfileCopyNotification");
  // Profile duplication shows a plain literal, with no copy name. Copying
  // shortcuts to another profile passes its own message.
  assert.match(showSrc, /showProfileCopyNotification\(message\s*=\s*"Profile duplicated\."\)/);
  assert.match(showSrc, /profileCopyMessage\.textContent\s*=\s*message;/);
  assert.match(showSrc, /profileCopyStatus\.textContent\s*=\s*message;/);
  assert.match(showSrc, /showStackedNotification\(profileCopyNotification\)/);
  assert.match(showSrc, /startProfileCopyTimer\(\)/);
  // Must dismiss any existing copy toast immediately before showing
  assert.match(showSrc, /dismissProfileCopyNotification\(\{\s*immediate:\s*true\s*\}\)/);
});

test("showProfileCopyNotification does not interpolate profile name", () => {
  const src = extractFunction("showProfileCopyNotification");
  assert.doesNotMatch(src, /copy\.name/);
  assert.doesNotMatch(src, /\$\{/);
});

test("profile copy timers mirror undo timers with pause on hover/focus", () => {
  const startSrc = extractFunction("startProfileCopyTimer");
  assert.match(startSrc, /queueMicrotask/);
  assert.match(startSrc, /matches\(":hover"\)/);
  assert.match(startSrc, /contains\(document\.activeElement\)/);
  assert.match(startSrc, /pauseProfileCopyTimer\(\)/);
  const pauseSrc = extractFunction("pauseProfileCopyTimer");
  assert.match(pauseSrc, /clearTimeout\(profileCopyTimerId\)/);
  assert.match(pauseSrc, /performance\.now\(\)/);
  const resumeSrc = extractFunction("resumeProfileCopyTimer");
  assert.match(resumeSrc, /profileCopyNotification\.hidden/);
  assert.match(resumeSrc, /classList\.contains\("is-leaving"\)/);
  assert.match(resumeSrc, /dismissProfileCopyNotification/);
  const dismissSrc = extractFunction("dismissProfileCopyNotification");
  assert.match(dismissSrc, /clearTimeout\(profileCopyTimerId\)/);
  assert.match(dismissSrc, /profileCopyStatus\.textContent\s*=\s*""/);
  assert.match(dismissSrc, /finishProfileCopyDismissal/);
  const finishSrc = extractFunction("finishProfileCopyDismissal");
  assert.match(finishSrc, /profileCopyNotification\.hidden\s*=\s*true/);
  assert.match(finishSrc, /classList\.remove\("is-leaving"\)/);
  assert.match(finishSrc, /profileCopyMessage\.textContent\s*=\s*""/);
});

test("switchProfile dismisses both undo and copy toasts immediately", () => {
  const src = extractFunction("switchProfile");
  assert.match(src, /dismissShortcutUndoNotification\(\{\s*immediate:\s*true\s*\}\)/);
  assert.match(src, /dismissProfileCopyNotification\(\{\s*immediate:\s*true\s*\}\)/);
  // Dismiss must happen before requestId bump and storage
  const undoIdx = src.indexOf("dismissShortcutUndoNotification");
  const copyIdx = src.indexOf("dismissProfileCopyNotification");
  const idIdx = src.indexOf("profileSwitchRequestId");
  assert.ok(undoIdx < idIdx, "undo dismiss before requestId");
  assert.ok(copyIdx < idIdx, "copy dismiss before requestId");
  assert.ok(undoIdx < copyIdx, "undo dismiss before copy dismiss");
});

test("handleDuplicateProfile shows copy toast only when the profile switch succeeds", () => {
  const src = extractFunction("handleDuplicateProfile");
  assert.match(src, /const copied = await switchProfile\(copy\.id/);
  assert.match(src, /if \(copied\) showProfileCopyNotification\(\)/);
  const switchIdx = src.indexOf("const copied = await switchProfile");
  const toastIdx = src.indexOf("showProfileCopyNotification");
  assert.ok(switchIdx < toastIdx, "toast after switchProfile await");
  // No toast on early returns (limit, missing source, storage limit)
  // The toast is after the switch, so early returns naturally skip it.
  // Verify the function has early returns before the switch.
  assert.match(src, /if \(state\.profiles\.length >= MAX_PROFILES\) return;/);
  assert.match(src, /if \(!source\) return;/);
});

test("newtab.html contains profile copy notification elements with live region", () => {
  const html = fs.readFileSync(path.join(__dirname, "../newtab.html"), "utf8");
  assert.match(html, /id="profileCopyNotification"/);
  assert.match(html, /id="profileCopyMessage"/);
  assert.match(html, /id="profileCopyDismissButton"/);
  assert.match(html, /id="profileCopyStatus"/);
  assert.match(html, /id="profileCopyStatus"/);
  assert.match(html, /role="status"[^>]*aria-live="polite"/);
  assert.match(html, /aria-atomic="true"/);
  // Must be hidden initially
  assert.match(html, /<div class="profile-copy-notification" id="profileCopyNotification" hidden>/);
});

test("styles.css shares transient notification shell between undo and copy", () => {
  const css = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");
  assert.match(css, /\.shortcut-undo-notification,\s*\.profile-copy-notification\s*\{/);
  assert.match(css, /\.shortcut-undo-notification\.is-leaving,\s*\.profile-copy-notification\.is-leaving/);
  assert.match(css, /\.shortcut-undo-notification\[hidden\],\s*\.profile-copy-notification\[hidden\]/);
  assert.match(css, /\.shortcut-undo-message,\s*\.profile-copy-message/);
  // Both dismiss controls are the shared ghost icon button with no overrides.
  const html = fs.readFileSync(path.join(__dirname, "../newtab.html"), "utf8");
  assert.match(html, /class="icon-button ghost" id="shortcutUndoDismissButton"/);
  assert.match(html, /class="icon-button ghost" id="profileCopyDismissButton"/);
});

test("handleDuplicateProfile deep-copies tiles and toasts after switch (active profile path)", async () => {
  let switchId = null;
  let switchOpts = null;
  let toasted = false;
  let uid = 0;
  const sourceTiles = [{ id: "t1", title: "A", url: "https://a.test", image: "", x: 0, y: 0 }];
  const state = {
    activeProfileId: "p1",
    activeProfile: { id: "p1", name: "Work", tiles: sourceTiles, settings: { columns: 10 }, searchWidget: {}, notesWidget: {} },
    profiles: [{ id: "p1", name: "Work" }],
    tiles: [...sourceTiles],
    settings: { columns: 10 },
    searchWidget: {},
    notesWidget: {}
  };
  const context = {
    state,
    activeProfileSaveOperation: Promise.resolve(),
    profileSwitchStorageOperation: Promise.resolve(),
    flushNotesDraft: async () => true,
    MAX_PROFILES: 5,
    loadProfileRecord: async () => { throw new Error("should not load active"); },
    copyTitle: (n) => `${n} Copy`,
    profileSummaryFromRecord: (rec) => ({ id: rec.id, name: rec.name }),
    assertProfileSummariesWithinStorageLimit: () => {},
    sanitizeSearchWidget: (w) => w,
    sanitizeNotesWidget: (w) => w,
    switchProfile: async (id, opts) => { switchId = id; switchOpts = opts; return true; },
    showProfileCopyNotification: () => { toasted = true; },
    crypto: { randomUUID: () => `u${++uid}` }
  };
  vm.createContext(context);
  vm.runInContext(extractFunction("handleDuplicateProfile") + "\nthis.policy = { handleDuplicateProfile };", context);
  await context.policy.handleDuplicateProfile("p1");
  assert.equal(toasted, true);
  assert.equal(switchId.startsWith("u"), true);
  assert.equal(switchOpts.insertAfterProfileId, "p1");
  assert.equal(switchOpts.persistProfiles[0].name, "Work Copy");
  assert.equal(switchOpts.persistProfiles.length, 1);
});

test("a copy of a long name keeps its suffix within the name limit", () => {
  const { policy } = loadFunctions(["copyTitle", "truncateCodePoints"]);
  assert.equal(policy.copyTitle("Work"), "Work copy");
  assert.equal(policy.copyTitle(""), "Shortcut copy");
  assert.equal(policy.copyTitle("Research and reading list 2026", 32), "Research and reading list 2 copy");
  // A cut that lands after a space leaves one space, not two.
  assert.equal(policy.copyTitle("Research and reading lists 2026", 32), "Research and reading lists copy");
  for (const [maximum, args] of [[48, []], [32, [32]]]) {
    for (const name of ["x".repeat(maximum), "\u{1F600}".repeat(maximum)]) {
      const copy = policy.copyTitle(name, ...args);
      assert.equal([...copy].length, maximum);
      assert.ok(copy.endsWith(" copy"));
      assert.notEqual(copy, name);
    }
  }
});

test("handleDuplicateProfile does not claim success when its switch is superseded", async () => {
  let toasted = false;
  const context = {
    state: {
      activeProfileId: "p1",
      activeProfile: { id: "p1", name: "Work", tiles: [], settings: {}, searchWidget: {}, notesWidget: {} },
      profiles: [{ id: "p1", name: "Work" }],
      tiles: [],
      settings: {},
      searchWidget: {},
      notesWidget: {}
    },
    activeProfileSaveOperation: Promise.resolve(),
    profileSwitchStorageOperation: Promise.resolve(),
    flushNotesDraft: async () => true,
    MAX_PROFILES: 5,
    loadProfileRecord: async () => null,
    copyTitle: (n) => `${n} Copy`,
    profileSummaryFromRecord: (rec) => ({ id: rec.id, name: rec.name }),
    assertProfileSummariesWithinStorageLimit: () => {},
    sanitizeSearchWidget: (w) => w,
    sanitizeNotesWidget: (w) => w,
    switchProfile: async () => false,
    showProfileCopyNotification: () => { toasted = true; },
    crypto: { randomUUID: () => "u1" }
  };
  vm.createContext(context);
  vm.runInContext(extractFunction("handleDuplicateProfile") + "\nthis.policy = { handleDuplicateProfile };", context);
  await context.policy.handleDuplicateProfile("p1");
  assert.equal(toasted, false);
});

test("handleDuplicateProfile does not toast when at profile limit or source missing", async () => {
  for (const scenario of ["limit", "missing"]) {
    let toasted = false;
    let switched = false;
    const baseState = {
      activeProfileId: "p1",
      activeProfile: { id: "p1", name: "Work", tiles: [], settings: {}, searchWidget: {}, notesWidget: {} },
      profiles: scenario === "limit"
        ? [{ id: "p1" }, { id: "p2" }, { id: "p3" }, { id: "p4" }, { id: "p5" }]
        : [{ id: "p1" }],
      tiles: [],
      settings: {},
      searchWidget: {},
      notesWidget: {}
    };
    const context = {
      state: baseState,
      activeProfileSaveOperation: Promise.resolve(),
      profileSwitchStorageOperation: Promise.resolve(),
      flushNotesDraft: async () => true,
      MAX_PROFILES: 5,
      loadProfileRecord: async () => null,
      copyTitle: (n) => `${n} Copy`,
      profileSummaryFromRecord: (rec) => ({ id: rec.id, name: rec.name }),
      assertProfileSummariesWithinStorageLimit: () => {},
      sanitizeSearchWidget: (w) => w,
      sanitizeNotesWidget: (w) => w,
      switchProfile: async () => { switched = true; },
      showProfileCopyNotification: () => { toasted = true; },
      crypto: { randomUUID: () => "u1" }
    };
    vm.createContext(context);
    vm.runInContext(extractFunction("handleDuplicateProfile") + "\nthis.policy = { handleDuplicateProfile };", context);
    const target = scenario === "limit" ? "p1" : "p99";
    await context.policy.handleDuplicateProfile(target);
    assert.equal(toasted, false, `should not toast on ${scenario}`);
    assert.equal(switched, false, `should not switch on ${scenario}`);
  }
});

test("dismissProfileCopyNotification clears live region and supports animated exit", () => {
  const html = fs.readFileSync(path.join(__dirname, "../newtab.html"), "utf8");
  // Ensure dismiss button has correct aria-label (accessibility invariant)
  assert.match(html, /id="profileCopyDismissButton"[^>]*aria-label="Dismiss notification"/);
  const dismissSrc = extractFunction("dismissProfileCopyNotification");
  assert.match(dismissSrc, /profileCopyStatus\.textContent\s*=\s*""/);
  assert.match(dismissSrc, /classList\.add\("is-leaving"\)/);
  assert.match(dismissSrc, /setTimeout\(\s*finishProfileCopyDismissal,\s*PROFILE_COPY_EXIT_MS\s*\)/);
});

for (const selectionChanges of [false, true]) {
  test(`a cancelled Notes flush ${selectionChanges ? 'explains cancellation after the selection changes' : 'explains why profile duplication stopped'}`, async () => {
    const state = { activeProfileId: 'source' };
    const messages = [];
    const { policy } = loadFunctions(['handleDuplicateProfile'], {
      state,
      flushNotesDraft: async () => {
        if (selectionChanges) state.activeProfileId = 'destination';
        return false;
      },
      alert: message => messages.push(message)
    });
    await policy.handleDuplicateProfile('source');
    assert.deepEqual(messages, [selectionChanges ? 'The profile changed before it could be duplicated. Try again.' : 'Notes could not be saved. Use Retry in Notes before duplicating this profile.']);
  });
}
