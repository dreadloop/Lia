const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { extractFunction, appSource } = require("./app-source-helper.cjs");

function declaration(pattern) {
  const match = appSource.match(pattern);
  assert.ok(match, `Expected app.js to match ${pattern}`);
  return match[0];
}

function fakeElement() {
  const classes = new Set();
  const listeners = new Map();
  return {
    hidden: true,
    textContent: "",
    hovered: false,
    focusInside: false,
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name)
    },
    matches(selector) {
      return selector === ":hover" && this.hovered;
    },
    contains(node) {
      return this.focusInside && node === "focused";
    },
    addEventListener: (type, listener) => listeners.set(type, listener),
    emit: (type) => listeners.get(type)()
  };
}

// Runs app.js's two notification timers, and what wires them up, on a fake
// clock.
function createHarness() {
  let now = 0;
  let nextId = 0;
  const timeouts = new Map();
  const microtasks = [];
  const removed = [];
  const cleaned = [];
  const notifications = { undo: fakeElement(), copy: fakeElement() };
  const sandbox = vm.createContext({
    setTimeout: (run, delay) => {
      timeouts.set(++nextId, { run, at: now + delay });
      return nextId;
    },
    clearTimeout: (id) => timeouts.delete(id),
    performance: { now: () => now },
    queueMicrotask: (run) => microtasks.push(run),
    document: { activeElement: "focused" },
    shortcutUndoNotification: notifications.undo,
    shortcutUndoMessage: fakeElement(),
    shortcutUndoStatus: fakeElement(),
    shortcutUndoButton: fakeElement(),
    profileCopyNotification: notifications.copy,
    profileCopyMessage: fakeElement(),
    profileCopyStatus: fakeElement(),
    profileCopyActionButton: fakeElement(),
    labelShortcutUndoButton: () => {},
    showStackedNotification: (element) => { element.hidden = false; },
    removeStackedNotification: (element) => removed.push(element),
    scheduleProfileAssetCleanup: (ref) => cleaned.push(ref),
    undoAssetRefs: (pending) => pending?.refs || [],
    shortcutUndoRunning: false,
    boardUnchanged: true,
    fadedShortcutUndoCurrent: () => sandbox.boardUnchanged
  });
  vm.runInContext([
    declaration(/^const SHORTCUT_UNDO_TIMEOUT_MS = .*;$/m),
    declaration(/^const PROFILE_COPY_TIMEOUT_MS = .*;$/m),
    declaration(/^const NOTIFICATION_EXIT_MS = .*;$/m),
    "var pendingShortcutDeletion = null;",
    "var pendingLayoutUndo = null;",
    ...[
      "createNotificationTimer",
      "startShortcutUndoTimer",
      "pauseShortcutUndoTimer",
      "dismissShortcutUndoNotification",
      "fadeShortcutUndoNotification",
      "closeShortcutUndoNotification",
      "finishShortcutUndoDismissal",
      "showProfileCopyNotification",
      "dismissProfileCopyNotification"
    ].map(extractFunction),
    declaration(/^const shortcutUndoTimer = [\s\S]*?^\}\);$/m),
    declaration(/^const profileCopyTimer = [\s\S]*?^\}\);$/m),
    "shortcutUndoTimer.bindPauseListeners();",
    "profileCopyTimer.bindPauseListeners();"
  ].join("\n"), sandbox);

  const flushMicrotasks = () => {
    while (microtasks.length) microtasks.shift()();
  };
  return {
    sandbox,
    notifications,
    removed,
    cleaned,
    flushMicrotasks,
    pendingTimeouts: () => timeouts.size,
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...timeouts].filter(([, timeout]) => timeout.at <= end)
          .sort((left, right) => left[1].at - right[1].at)[0];
        if (!due) break;
        timeouts.delete(due[0]);
        now = due[1].at;
        due[1].run();
      }
      now = end;
    },
    showCopy() {
      sandbox.showProfileCopyNotification("Copied 1 shortcut to Work.");
      flushMicrotasks();
    },
    showUndo() {
      sandbox.pendingShortcutDeletion = { refs: ["icon"] };
      notifications.undo.hidden = false;
      sandbox.startShortcutUndoTimer();
      flushMicrotasks();
    }
  };
}

const leaving = (element) => element.classList.contains("is-leaving");

test("a result notification lasts 3 seconds and then exits for 140 ms", () => {
  const harness = createHarness();
  const { copy } = harness.notifications;
  harness.showCopy();
  harness.advance(2999);
  assert.equal(leaving(copy), false);
  harness.advance(1);
  assert.equal(leaving(copy), true);
  assert.equal(copy.hidden, false);
  assert.equal(harness.sandbox.profileCopyStatus.textContent, "");
  harness.advance(139);
  assert.equal(copy.hidden, false);
  harness.advance(1);
  assert.equal(copy.hidden, true);
  assert.equal(leaving(copy), false);
  assert.equal(harness.sandbox.profileCopyMessage.textContent, "");
});

test("Undo fades after 5 seconds and keeps what it would undo", () => {
  const harness = createHarness();
  const { undo } = harness.notifications;
  harness.showUndo();
  harness.advance(4999);
  assert.equal(leaving(undo), false);
  harness.advance(1);
  assert.equal(leaving(undo), true);
  harness.advance(140);
  assert.equal(undo.hidden, true);
  assert.ok(harness.sandbox.pendingShortcutDeletion);
  assert.deepEqual(harness.cleaned, []);
});

for (const [name, hide] of [
  ["closing", (harness) => harness.sandbox.closeShortcutUndoNotification()],
  ["fading", (harness) => harness.advance(5000)]
]) {
  for (const unchanged of [true, false]) {
    test(`${name} ${unchanged ? "keeps an Undo that still applies" : "ends an Undo the board has moved past and releases its icons"}`, () => {
      const harness = createHarness();
      harness.showUndo();
      harness.sandbox.boardUnchanged = unchanged;
      hide(harness);
      assert.equal(Boolean(harness.sandbox.pendingShortcutDeletion), unchanged);
      assert.deepEqual(harness.cleaned, unchanged ? [] : ["icon"]);
      harness.advance(140);
      assert.equal(harness.notifications.undo.hidden, true);
    });
  }
}

test("closing cancels an Undo that is still saving, but running out of time does not", () => {
  for (const [hide, kept] of [["closeShortcutUndoNotification", false], ["fadeShortcutUndoNotification", true]]) {
    const harness = createHarness();
    harness.showUndo();
    harness.sandbox.shortcutUndoRunning = true;
    harness.sandbox[hide]();
    assert.equal(Boolean(harness.sandbox.pendingShortcutDeletion), kept, hide);
  }
});

for (const [pause, resume, flag] of [
  ["pointerenter", "pointerleave", "hovered"],
  ["focusin", "focusout", "focusInside"]
]) {
  test(`${pause} pauses the countdown and ${resume} resumes the time that was left`, () => {
    const harness = createHarness();
    const { copy } = harness.notifications;
    harness.showCopy();
    // Two pauses add up.
    for (const elapsed of [1000, 500]) {
      harness.advance(elapsed);
      copy[flag] = true;
      copy.emit(pause);
      harness.advance(60_000);
      assert.equal(leaving(copy), false);
      copy[flag] = false;
      copy.emit(resume);
      harness.flushMicrotasks();
    }
    harness.advance(1499);
    assert.equal(leaving(copy), false);
    harness.advance(1);
    assert.equal(leaving(copy), true);
  });
}

test("focus moving inside a notification keeps it paused", () => {
  const harness = createHarness();
  const { copy } = harness.notifications;
  harness.showCopy();
  copy.focusInside = true;
  copy.emit("focusin");
  copy.emit("focusout");
  harness.flushMicrotasks();
  assert.equal(harness.pendingTimeouts(), 0);
});

test("a notification shown under the pointer or with focus starts paused", () => {
  for (const flag of ["hovered", "focusInside"]) {
    const harness = createHarness();
    const { undo } = harness.notifications;
    undo[flag] = true;
    harness.showUndo();
    harness.advance(60_000);
    assert.equal(leaving(undo), false, flag);
    undo[flag] = false;
    undo.emit("pointerleave");
    harness.advance(5000);
    assert.equal(leaving(undo), true, flag);
  }
});

test("starting again replaces the running countdown", () => {
  const harness = createHarness();
  const { undo } = harness.notifications;
  harness.showUndo();
  harness.advance(4000);
  harness.sandbox.startShortcutUndoTimer();
  harness.advance(4999);
  assert.equal(leaving(undo), false);
  assert.equal(harness.pendingTimeouts(), 1);
  harness.advance(1);
  assert.equal(leaving(undo), true);
});

test("dismissing again during the exit finishes once", () => {
  const harness = createHarness();
  harness.showCopy();
  harness.sandbox.dismissProfileCopyNotification();
  harness.advance(100);
  harness.sandbox.dismissProfileCopyNotification();
  harness.advance(1000);
  assert.equal(harness.removed.length, 2, "one from showing, one from this exit");
  assert.equal(harness.pendingTimeouts(), 0);
});

test("hover during the exit neither restarts nor stops it", () => {
  const harness = createHarness();
  const { copy } = harness.notifications;
  harness.showCopy();
  harness.sandbox.dismissProfileCopyNotification();
  copy.emit("pointerenter");
  copy.emit("pointerleave");
  assert.equal(harness.pendingTimeouts(), 1);
  harness.advance(140);
  assert.equal(copy.hidden, true);
});

test("immediate dismissal finishes at once and leaves no timer, also mid-exit", () => {
  for (const exiting of [false, true]) {
    const harness = createHarness();
    const { undo } = harness.notifications;
    harness.showUndo();
    if (exiting) harness.sandbox.dismissShortcutUndoNotification({ keepUndo: true });
    harness.sandbox.dismissShortcutUndoNotification({ immediate: true });
    assert.equal(undo.hidden, true);
    assert.equal(leaving(undo), false);
    assert.equal(harness.pendingTimeouts(), 0);
  }
});

test("each notification keeps its own countdown", () => {
  const harness = createHarness();
  const { undo, copy } = harness.notifications;
  harness.showUndo();
  harness.showCopy();
  undo.emit("pointerenter");
  harness.advance(3000);
  assert.equal(leaving(copy), true);
  assert.equal(leaving(undo), false);
});

test("a held notification outlasts hover and its old countdown until it starts again", () => {
  const h = createHarness();
  h.showUndo();
  vm.runInContext("shortcutUndoTimer.hold()", h.sandbox);
  h.notifications.undo.emit("pointerenter");
  h.notifications.undo.emit("pointerleave");
  h.advance(60_000);
  assert.equal(h.notifications.undo.hidden, false);
  assert.equal(leaving(h.notifications.undo), false);
  h.showUndo();
  h.advance(6_000);
  assert.equal(h.notifications.undo.hidden, true);
});

test("a result with a button lasts 5 seconds, and its button closes it before acting", () => {
  const h = createHarness();
  const events = [];
  h.sandbox.showProfileCopyNotification("The grid is full.", {
    action: { label: "Change grid size", run: () => events.push(leaving(h.notifications.copy)) }
  });
  h.flushMicrotasks();
  assert.equal(h.sandbox.profileCopyActionButton.hidden, false);
  assert.equal(h.sandbox.profileCopyActionButton.textContent, "Change grid size");
  h.advance(4_900);
  assert.equal(leaving(h.notifications.copy), false);
  h.sandbox.profileCopyActionButton.onclick({});
  assert.deepEqual(events, [true]);
  h.advance(200);
  // The next result has no button.
  h.showCopy();
  assert.equal(h.sandbox.profileCopyActionButton.hidden, true);
});
