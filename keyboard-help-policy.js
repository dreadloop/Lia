(function initializeLiaKeyboardHelpPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaKeyboardHelpPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  // The Help sheet. The user guide's "Help and keyboard shortcuts" section
  // lists the same rows in the same order, and a test keeps the two equal, so
  // change both together.
  //
  // A row has either `keys` (chords of key tokens, optionally followed by a
  // pointer action in `then`) or `how` (a pointer gesture in words).
  // `macKeys` replaces `keys` on macOS. `join: "to"` reads as a range.
  // `otherNote` is a line under the row everywhere but macOS.
  // `requires` hides a row, or a whole section, while that feature is off.
  // `requires: "widgets"` means Search or Notes is on.
  // A ⋮ in `how` shows as the three-dot button's icon in the sheet.
  // `highlight` puts the row in the last setup step's More hidden actions list.
  const SECTIONS = Object.freeze([
    {
      title: "Anywhere on the page",
      rows: [
        { action: "Open Help", keys: [["?"]] },
        { action: "Focus Search", keys: [["/"]], requires: "search", highlight: true },
        { action: "Undo the last change", keys: [["Mod", "Z"]], highlight: true },
        { action: "Paste links as shortcuts", keys: [["Mod", "V"]] },
        { action: "Switch profiles", keys: [["Alt", "1"], ["Alt", "5"]], join: "to", requires: "profileSwitching", highlight: true },
        { action: "Cancel a move, or close a menu or notification", keys: [["Escape"]] }
      ]
    },
    {
      title: "Select shortcuts",
      rows: [
        { action: "Select or deselect one", keys: [["Mod", "Alt"]], then: "click" },
        { action: "Select with a box", keys: [["Mod", "Alt"]], then: "drag" },
        { action: "Add a box to the selection", keys: [["Mod", "Alt", "Shift"]], then: "drag" },
        { action: "Select the focused shortcut", keys: [["Mod", "Alt", "Enter"]] },
        { action: "Move them", how: "Drag one, or Shift + arrow keys" },
        { action: "Copy their links", keys: [["Mod", "C"]] },
        // Windows, and many Linux desktops, take Ctrl+Alt+Delete before the
        // browser sees it. On macOS, Delete works with the chord still held.
        { action: "Delete them", keys: [["Delete"], ["Backspace"]], macKeys: [["Backspace"]],
          otherNote: "Let go of Ctrl+Alt, then press Delete." },
        { action: "Open them in a new window", keys: [["Shift"]], then: "click Open" },
        { action: "End the selection", keys: [["Escape"]] },
        { action: "Same, with the mouse", how: "Click empty space" }
      ]
    },
    {
      title: "Mouse",
      rows: [
        { action: "Add a link", how: "Drop it on an empty cell" },
        { action: "Add the page you're on", how: "Right-click it, then Add page to Lia", highlight: true },
        { action: "Move a shortcut", how: "Drag it to an empty cell" },
        { action: "Swap two shortcuts", how: "Drag one onto the other" },
        { action: "Move Search or Notes", how: "Drag its three-dot button \u22ee", requires: "widgets" },
        { action: "Resize Search or Notes", how: "Drag an edge", requires: "widgets" },
        { action: "Pan a large grid", how: "Drag empty space" }
      ]
    },
    {
      title: "Keyboard",
      rows: [
        { action: "Go to a shortcut", how: "Arrow keys" },
        { action: "Go to the first or last in a row", keys: [["Home"], ["End"]] },
        { action: "Open its details", how: "Tab, then Enter" },
        { action: "Move it", keys: [["Shift"]], then: "arrow keys, then let go" },
        { action: "Move a widget", how: "Same, from its button \u22ee", requires: "widgets" },
        { action: "Reorder profiles", keys: [["Shift"]], then: "\u2191 or \u2193 on a handle", requires: "profileSwitching" }
      ]
    },
    {
      title: "Search",
      requires: "search",
      rows: [
        { action: "Search in this tab", keys: [["Enter"]] },
        { action: "Search in a background tab", keys: [["Mod", "Enter"]], highlight: true },
        { action: "Same, from the arrow", keys: [["Mod"]], then: "click, or middle-click" }
      ]
    }
  ].map((section) => Object.freeze({
    ...section,
    rows: Object.freeze(section.rows.map((row) => Object.freeze(row)))
  })));

  // Lines the last setup step adds under its hints, keyed by the hint's
  // `data-setup-tip`. `{keys}` shows the first chord of the `keysFrom` row, and
  // a ⋮ shows the three-dot button's icon.
  const SETUP_TIPS = Object.freeze([
    {
      hint: "add",
      text: "Drop a link on an empty cell, or paste links with {keys}.",
      keysFrom: "Paste links as shortcuts"
    },
    {
      hint: "select",
      text: "To select several, hold {keys} and drag across them.",
      keysFrom: "Select with a box"
    },
    { hint: "widgets", text: "Drag an edge to resize, or \u22ee to move." },
    { hint: "edit", text: "Select \u22ee on a shortcut to edit it." }
  ].map((tip) => Object.freeze(tip)));

  // [macOS symbol, macOS spoken name, name elsewhere]. Spoken names go to
  // screen readers, which read most of the symbols poorly.
  const KEY_NAMES = Object.freeze({
    Mod: ["\u2318", "Command", "Ctrl"],
    Alt: ["\u2325", "Option", "Alt"],
    Shift: ["\u21e7", "Shift", "Shift"],
    Enter: ["\u21a9", "Return", "Enter"],
    Escape: ["Esc", "Escape", "Esc"],
    Backspace: ["\u232b", "Delete", "Backspace"],
    Delete: ["\u2326", "Forward Delete", "Delete"]
  });

  function keyName(token, platform, style) {
    const names = KEY_NAMES[token];
    if (!names) return token;
    if (platform !== "mac") return names[2];
    return style === "symbols" ? names[0] : names[1];
  }

  // The guide spells macOS keys as Cmd and Option rather than the spoken names.
  const GUIDE_MAC_NAMES = Object.freeze({
    Mod: "Cmd", Alt: "Option", Enter: "Enter", Escape: "Esc", Backspace: "Delete"
  });

  // macOS shows a chord as run-together symbols (⌘⌥⇧); elsewhere, and in
  // words, its keys join with "+".
  function formatChord(tokens, platform, style) {
    if (style === "guide") {
      return tokens.map((token) => (
        platform === "mac" ? GUIDE_MAC_NAMES[token] || keyName(token, platform, "spoken") : keyName(token, platform, style)
      )).join("+");
    }
    const names = tokens.map((token) => keyName(token, platform, style));
    return platform === "mac" && style === "symbols" ? names.join("") : names.join("+");
  }

  function rowChords(row, platform) {
    return platform === "mac" && row.macKeys ? row.macKeys : row.keys;
  }

  function rowNote(row, platform) {
    return platform === "mac" ? "" : row.otherNote || "";
  }

  function keyCap(chord, platform) {
    return {
      visual: formatChord(chord, platform, "symbols"),
      spoken: formatChord(chord, platform, "spoken")
    };
  }

  // The row's keys as parts for the sheet: { visual, spoken } for each key
  // cap, plain strings between them, and for a \u22ee in `how`,
  // { icon: "three-dot", word } with the word before it, so the icon never
  // wraps onto a line of its own.
  function keyParts(row, platform) {
    if (!row.keys) {
      const match = /^(.*?)(\S+)\s*\u22ee(.*)$/.exec(row.how);
      if (!match) return [row.how];
      return [match[1].trim(), { icon: "three-dot", word: match[2] }, match[3].trim()].filter(Boolean);
    }
    const parts = [];
    rowChords(row, platform).forEach((chord, index) => {
      if (index) parts.push(row.join === "to" ? "to" : "or");
      parts.push(keyCap(chord, platform));
    });
    if (row.then) parts.push(`+ ${row.then}`);
    return parts;
  }

  function findRow(action) {
    for (const section of SECTIONS) {
      const row = section.rows.find((candidate) => candidate.action === action);
      if (row) return row;
    }
    return null;
  }

  // A setup tip as strings, key caps, and { icon: "three-dot", spoken } for a
  // ⋮, which takes the place of the button's name.
  function setupTipParts(tip, platform) {
    return tip.text.split(/(\{keys\}|\u22ee)/).filter(Boolean).map((text) => {
      if (text === "{keys}") return keyCap(rowChords(findRow(tip.keysFrom), platform)[0], platform);
      if (text === "\u22ee") return { icon: "three-dot", spoken: "the three-dot button" };
      return text;
    });
  }

  // The row's keys as the guide's table writes them, such as "Cmd+Option + click",
  // followed by its note.
  function guideKeys(row, platform) {
    if (!row.keys) return row.how;
    const separator = row.join === "to" ? " to " : " or ";
    const chords = rowChords(row, platform).map((chord) => formatChord(chord, platform, "guide"));
    const note = rowNote(row, platform);
    return chords.join(separator) + (row.then ? ` + ${row.then}` : "") + (note ? `. ${note}` : "");
  }

  function platformKind(platformName) {
    return /mac/i.test(String(platformName || "")) ? "mac" : "other";
  }

  // The sections and rows to show, given which optional features are on.
  function visibleSections(features = {}) {
    const shown = (item) => !item.requires || Boolean(features[item.requires]);
    return SECTIONS
      .filter(shown)
      .map((section) => ({ title: section.title, rows: section.rows.filter(shown) }))
      .filter((section) => section.rows.length > 0);
  }

  // The last setup step's More hidden actions rows, in sheet order.
  function highlightRows(features = {}) {
    return visibleSections(features).flatMap((section) => section.rows.filter((row) => row.highlight));
  }

  return Object.freeze({
    SECTIONS,
    SETUP_TIPS,
    findRow,
    highlightRows,
    setupTipParts,
    guideKeys,
    keyParts,
    platformKind,
    rowNote,
    visibleSections
  });
}));
