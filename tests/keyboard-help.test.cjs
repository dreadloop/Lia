const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadFunctions } = require("./app-source-helper.cjs");
const {
  SECTIONS,
  SETUP_TIPS,
  findRow,
  guideKeys,
  highlightRows,
  setupTipParts,
  keyParts,
  platformKind,
  rowNote,
  visibleSections
} = require("../keyboard-help-policy.js");

// The guide's "## Help and keyboard shortcuts" section, as { title, rows: [cells] }
// for each "###" heading and the table rows under it.
function guideSections() {
  const guide = fs.readFileSync(path.join(__dirname, "../docs/USER_GUIDE.md"), "utf8");
  const start = guide.indexOf("\n## Help and keyboard shortcuts\n");
  assert.notEqual(start, -1, "docs/USER_GUIDE.md needs a ## Help and keyboard shortcuts section");
  const end = guide.indexOf("\n## ", start + 1);
  const sections = [];
  for (const line of guide.slice(start, end === -1 ? undefined : end).split("\n")) {
    const heading = /^### (.+)$/.exec(line);
    if (heading) {
      sections.push({ title: heading[1], rows: [] });
      continue;
    }
    if (!line.startsWith("|") || /^\|\s*(Action|---)/.test(line)) continue;
    sections.at(-1).rows.push(line.split("|").slice(1, -1).map((cell) => cell.trim()));
  }
  return sections;
}

test("the user guide lists the same keyboard shortcuts as the sheet", () => {
  // A section of gestures only has one How column; a section with keys has
  // one per platform, and a gesture there fills both.
  const expected = SECTIONS.map((section) => {
    const howOnly = section.rows.every((row) => row.how);
    return {
      title: section.title,
      rows: section.rows.map((row) => (howOnly
        ? [row.action, row.how]
        : [row.action, guideKeys(row, "mac"), guideKeys(row, "other")]))
    };
  });
  assert.deepEqual(guideSections(), expected,
    "Update keyboard-help-policy.js and the Help and keyboard shortcuts section of docs/USER_GUIDE.md together");
});

test("macOS keys show as symbols with spoken names; other platforms spell them out", () => {
  const undo = SECTIONS[0].rows.find((row) => row.action === "Undo the last change");
  assert.deepEqual(keyParts(undo, "mac"), [{ visual: "\u2318Z", spoken: "Command+Z" }]);
  assert.deepEqual(keyParts(undo, "other"), [{ visual: "Ctrl+Z", spoken: "Ctrl+Z" }]);

  const box = SECTIONS[3].rows.find((row) => row.action === "Add a box to the selection");
  assert.deepEqual(keyParts(box, "mac"), [
    { visual: "\u2318\u2325\u21e7", spoken: "Command+Option+Shift" },
    "+ drag"
  ]);

  const switching = SECTIONS[0].rows.find((row) => row.action === "Switch profiles");
  assert.deepEqual(keyParts(switching, "other"), [
    { visual: "Alt+1", spoken: "Alt+1" },
    "to",
    { visual: "Alt+5", spoken: "Alt+5" }
  ]);

  const remove = SECTIONS[3].rows.find((row) => row.action === "Delete them");
  assert.equal(keyParts(remove, "mac").length, 1, "Macs show only the Delete (Backspace) key");
  assert.equal(keyParts(remove, "other").length, 3);
  assert.equal(rowNote(remove, "other"), "Let go of Ctrl+Alt, then press Delete.");
  assert.equal(rowNote(remove, "mac"), "", "on a Mac, Delete works with the chord held");
  assert.equal(rowNote(box, "other"), "");

  assert.deepEqual(keyParts({ action: "Pan", how: "Drag empty space" }, "mac"), ["Drag empty space"]);
  assert.deepEqual(keyParts(findRow("Move Search or Notes"), "mac"),
    ["Drag its three-dot", { icon: "three-dot", word: "button" }], "the icon stays with the word before it");
});

test("platform detection treats only macOS as a Mac", () => {
  assert.equal(platformKind("macOS"), "mac");
  assert.equal(platformKind("MacIntel"), "mac");
  assert.equal(platformKind("Windows"), "other");
  assert.equal(platformKind("Linux x86_64"), "other");
  assert.equal(platformKind(""), "other");
});

test("rows for features that are off are hidden", () => {
  const titles = (sections) => sections.map((section) => section.title);
  const actions = (sections) => sections.flatMap((section) => section.rows.map((row) => row.action));

  const all = visibleSections({ search: true, profileSwitching: true, widgets: true });
  assert.deepEqual(titles(all), SECTIONS.map((section) => section.title));
  assert.ok(actions(all).includes("Focus Search"));
  assert.ok(actions(all).includes("Switch profiles"));
  assert.ok(actions(all).includes("Resize Search or Notes"));

  const none = visibleSections({});
  assert.ok(!titles(none).includes("Search"));
  assert.ok(!actions(none).includes("Focus Search"));
  assert.ok(!actions(none).includes("Switch profiles"));
  assert.ok(!actions(none).includes("Move Search or Notes"));
  assert.ok(!actions(none).includes("Resize Search or Notes"));
  assert.ok(actions(none).includes("Open Help"));
});

test("setup tips take their keys from the sheet and name the three-dot button", () => {
  for (const tip of SETUP_TIPS) {
    assert.equal(tip.text.includes("{keys}"), Boolean(tip.keysFrom), `${tip.hint} shows keys only with keysFrom`);
    if (tip.keysFrom) assert.ok(findRow(tip.keysFrom), `${tip.hint} names a row the sheet has: ${tip.keysFrom}`);
  }
  const parts = (hint, platform) => setupTipParts(SETUP_TIPS.find((tip) => tip.hint === hint), platform);
  assert.deepEqual(parts("add", "other"), [
    "Drop a link on an empty cell, or paste links with ", { visual: "Ctrl+V", spoken: "Ctrl+V" }, "."
  ]);
  assert.deepEqual(parts("add", "mac")[1], { visual: "\u2318V", spoken: "Command+V" });
  assert.deepEqual(parts("select", "other"), [
    "To select several, hold ", { visual: "Ctrl+Alt", spoken: "Ctrl+Alt" }, " and drag across them."
  ]);
  assert.deepEqual(parts("select", "mac")[1], { visual: "\u2318\u2325", spoken: "Command+Option" });
  assert.deepEqual(parts("widgets", "mac"), [
    "Drag an edge to resize, or ", { icon: "three-dot", spoken: "the three-dot button" }, " to move."
  ]);
});

test("More hidden actions lists highlighted rows for features that are on", () => {
  const actions = (features) => highlightRows(features).map((row) => row.action);
  assert.deepEqual(actions({ search: true, profileSwitching: true }), [
    "Focus Search", "Undo the last change", "Switch profiles", "Add the page you're on", "Search in a background tab"
  ]);
  assert.deepEqual(actions({}), ["Undo the last change", "Add the page you're on"]);
});

function keyEvent(overrides = {}) {
  return {
    key: "?",
    shiftKey: true,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    repeat: false,
    defaultPrevented: false,
    getModifierState: () => false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    ...overrides
  };
}

function handlerHarness({ blocked = false } = {}) {
  const opened = [];
  const context = loadFunctions(["handleKeyboardHelpShortcut"], {
    selectionShortcutsBlocked: () => blocked,
    openKeyboardHelp: (event) => opened.push(event)
  });
  return { ...context, opened };
}

test("? opens the sheet and claims the key", () => {
  const harness = handlerHarness();
  const event = keyEvent();
  harness.handleKeyboardHelpShortcut(event);
  assert.deepEqual(harness.opened, [event]);
  assert.equal(event.defaultPrevented, true);
});

test("? does nothing while typing, dragging, or with a dialog or menu open", () => {
  const harness = handlerHarness({ blocked: true });
  const event = keyEvent();
  harness.handleKeyboardHelpShortcut(event);
  assert.deepEqual(harness.opened, []);
  assert.equal(event.defaultPrevented, false);
});

test("? leaves held, Cmd, and Ctrl presses and other keys to the browser", () => {
  const harness = handlerHarness();
  for (const event of [
    keyEvent({ repeat: true }),
    keyEvent({ metaKey: true }),
    keyEvent({ ctrlKey: true }),
    keyEvent({ key: "/" })
  ]) {
    harness.handleKeyboardHelpShortcut(event);
    assert.equal(event.defaultPrevented, false);
  }
  assert.deepEqual(harness.opened, []);
});

test("? typed with AltGr opens the sheet", () => {
  const harness = handlerHarness();
  harness.handleKeyboardHelpShortcut(keyEvent({
    ctrlKey: true,
    altKey: true,
    getModifierState: (name) => name === "AltGraph"
  }));
  assert.equal(harness.opened.length, 1);
});
