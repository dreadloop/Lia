const test = require("node:test");
const assert = require("node:assert/strict");
const policy = require("../widget-layout-policy.js");

test("notes defaults off at 3x3-safe profile position", () => {
  assert.deepEqual(policy.createDefaultNotesWidget({ columns: 11, rows: 7 }), {
    enabled: false,
    text: "",
    colorMode: "default",
    customColor: "#f2e4b8",
    textSize: "default",
    x: 0,
    y: 2,
    width: 3,
    height: 3
  });
});

test("notes sanitation preserves whitespace and bounds untrusted values", () => {
  const result = policy.sanitizeNotesWidget({
    enabled: true,
    text: `  hello\n${"x".repeat(10_100)}`,
    colorMode: "custom",
    customColor: "#ABCDEF",
    x: 99,
    y: -1
  }, { columns: 11, rows: 7 });
  assert.equal(result.text.startsWith("  hello\n"), true);
  assert.equal(result.text.length, 10_000);
  assert.equal(result.customColor, "#abcdef");
  assert.deepEqual({ x: result.x, y: result.y }, { x: 8, y: 0 });
});

test("Notes background modes retain the custom color and reject unknown modes", () => {
  const bounds = { columns: 11, rows: 7 };
  for (const colorMode of ["default", "yellow", "custom"]) {
    const widget = policy.sanitizeNotesWidget({ colorMode, customColor: "#ABCDEF" }, bounds);
    assert.equal(widget.colorMode, colorMode);
    assert.equal(widget.customColor, "#abcdef");
    assert.deepEqual(policy.sanitizeNotesWidget(widget, bounds), widget);
  }
  for (const colorMode of [undefined, null, "glass", "transparent", {}, "Glass"]) {
    assert.equal(policy.sanitizeNotesWidget({ colorMode }, bounds).colorMode, "default");
  }
});

test("Notes text sizes keep the four choices and recover anything else to the default", () => {
  const bounds = { columns: 11, rows: 7 };
  assert.deepEqual(policy.NOTES_TEXT_SIZES, ["small", "default", "large", "extra-large"]);
  for (const textSize of policy.NOTES_TEXT_SIZES) {
    const widget = policy.sanitizeNotesWidget({ textSize }, bounds);
    assert.equal(widget.textSize, textSize);
    assert.deepEqual(policy.sanitizeNotesWidget(widget, bounds), widget);
  }
  for (const textSize of [undefined, null, "", "Large", "xl", 17, {}]) {
    assert.equal(policy.sanitizeNotesWidget({ textSize }, bounds).textSize, "default");
  }
});

test("notes placement retains its position and relocates only covered shortcuts", () => {
  const tiles = [{ id: "covered", x: 0, y: 2 }, { id: "still", x: 8, y: 6 }];
  const peer = new Set(["3:2", "4:2", "5:2", "6:2", "7:2"]);
  const result = policy.normalizeNotesLayout(tiles, {
    ...policy.createDefaultNotesWidget({ columns: 11, rows: 7 }), enabled: true
  }, peer, { columns: 11, rows: 7 });
  assert.equal(result.notesWidget.enabled, true);
  assert.deepEqual({ x: result.notesWidget.x, y: result.notesWidget.y }, { x: 0, y: 2 });
  assert.deepEqual(result.tiles.find((tile) => tile.id === "still"), tiles[1]);
  assert.notDeepEqual(result.tiles.find((tile) => tile.id === "covered"), tiles[0]);
});

test("notes placement scans for a peer-safe empty rectangle when its retained position is blocked", () => {
  const peer = new Set(["0:2"]);
  const tiles = [{ id: "unrelated", x: 3, y: 0 }];
  const result = policy.normalizeNotesLayout(tiles, {
    ...policy.createDefaultNotesWidget({ columns: 8, rows: 6 }), enabled: true
  }, peer, { columns: 8, rows: 6 });

  assert.equal(result.notesWidget.enabled, true);
  assert.notDeepEqual({ x: result.notesWidget.x, y: result.notesWidget.y }, { x: 0, y: 2 });
  assert.deepEqual(result.tiles, tiles);
});

test("notes drops reject peer overlap and use only vacated cells", () => {
  const widget = { enabled: true, x: 0, y: 2 };
  const peer = new Set(["3:2", "4:2", "5:2", "6:2", "7:2"]);
  assert.equal(policy.prepareNotesDrop([], widget, peer, { x: 2, y: 2 }, { columns: 11, rows: 7 }), null);
  const moved = policy.prepareNotesDrop(
    [{ id: "covered", x: 5, y: 3 }], widget, peer, { x: 5, y: 3 }, { columns: 11, rows: 7 }
  );
  assert.ok(moved);
  assert.equal(policy.notesCellKeys(moved.notesWidget).has(`${moved.tiles[0].x}:${moved.tiles[0].y}`), false);
});

test("combined capacity includes all visible rectangles", () => {
  assert.equal(policy.profileLayoutHasSpace(new Array(12).fill({}), [
    { widget: { enabled: true }, width: 5, height: 1 },
    { widget: { enabled: true }, width: 3, height: 3 }
  ], { columns: 5, rows: 5 }), false);
});

test("boolean Notes coordinates fall back while numeric strings remain supported", () => {
  const bounds = { columns: 11, rows: 7 };
  const defaults = policy.createDefaultNotesWidget(bounds);
  for (const value of [true, false]) {
    const widget = policy.sanitizeNotesWidget({ x: value, y: value }, bounds);
    assert.equal(widget.x, defaults.x);
    assert.equal(widget.y, defaults.y);
  }
  const widget = policy.sanitizeNotesWidget({ x: "2", y: "3" }, bounds);
  assert.equal(widget.x, 2);
  assert.equal(widget.y, 3);
});

function screenGrid(tiles, columns, rows) {
  const grid = [];
  for (let y = 0; y < rows; y += 1) {
    const cells = [];
    for (let x = 0; x < columns; x += 1) cells.push(tiles.find((item) => item.x === x && item.y === y)?.id ?? ".");
    grid.push(cells.join(""));
  }
  return grid.join("/");
}

test("a Notes drop keeps covered shortcuts in on-screen order whatever the array order", () => {
  const bounds = { columns: 8, rows: 4 };
  const widget = { ...policy.createDefaultNotesWidget(bounds), enabled: true, x: 0, y: 0 };
  const block = [];
  [..."ABCDEFGHI"].forEach((id, index) => {
    block.push({ id, x: 3 + (index % 3), y: Math.floor(index / 3) });
  });
  const orders = [
    [...block].reverse(),
    [block[4], block[8], block[0], block[2], block[6], block[1], block[7], block[3], block[5]],
    block
  ];
  for (const tiles of orders) {
    const result = policy.prepareNotesDrop(tiles, widget, new Set(), { x: 3, y: 0 }, bounds);
    assert.equal(screenGrid(result.tiles, 3, 3), "ABC/DEF/GHI");
  }
});

test("a Notes drop swaps with the shortcuts it covers and moving straight back restores them", () => {
  const bounds = { columns: 9, rows: 8 };
  const widget = { ...policy.createDefaultNotesWidget(bounds), enabled: true, x: 3, y: 3 };
  // Every third cell around the note, so the arrangement has gaps to keep.
  const tiles = [];
  for (let y = 0; y < bounds.rows; y += 1) {
    for (let x = 0; x < bounds.columns; x += 1) {
      if (!policy.notesCellKeys(widget).has(`${x}:${y}`) && (x + 2 * y) % 3 === 0) tiles.push({ id: `${x}:${y}`, x, y });
    }
  }
  const far = policy.prepareNotesDrop(
    [{ id: "a", x: 7, y: 0 }, { id: "b", x: 6, y: 1 }, { id: "c", x: 8, y: 2 }],
    { ...widget, x: 0, y: 0 }, new Set(), { x: 6, y: 0 }, bounds
  );
  assert.equal(screenGrid(far.tiles, 3, 3), ".a./b../..c");

  for (let y = 0; y <= bounds.rows - 3; y += 1) {
    for (let x = 0; x <= bounds.columns - 3; x += 1) {
      if (x === widget.x && y === widget.y) continue;
      const there = policy.prepareNotesDrop(tiles, widget, new Set(), { x, y }, bounds);
      const taken = new Set([...policy.notesCellKeys(there.notesWidget), ...there.tiles.map((tile) => `${tile.x}:${tile.y}`)]);
      assert.equal(taken.size, 9 + tiles.length, `overlap at ${x},${y}`);
      const back = policy.prepareNotesDrop(there.tiles, there.notesWidget, new Set(), { x: 3, y: 3 }, bounds);
      assert.deepEqual(back.tiles, tiles, `not restored from ${x},${y}`);
    }
  }
});

test("nudging Notes over shortcuts keeps their order", () => {
  const widget = { ...policy.createDefaultNotesWidget({ columns: 8, rows: 4 }), enabled: true, x: 0, y: 0 };
  const row = [..."ABC"].map((id, y) => [{ id, x: 3, y }, { id: id.toLowerCase(), x: 4, y }]).flat();
  const result = policy.prepareNotesDrop(row, widget, new Set(), { x: 2, y: 0 }, { columns: 8, rows: 4 });
  assert.equal(screenGrid(result.tiles, 2, 3), "Aa/Bb/Cc");
});

test("enabling Notes moves covered shortcuts to the nearest empty cells whatever the array order", () => {
  const bounds = { columns: 6, rows: 4 };
  const widget = { ...policy.createDefaultNotesWidget(bounds), enabled: true, x: 0, y: 0 };
  const tiles = [
    { id: "D", x: 0, y: 1 }, { id: "B", x: 1, y: 0 }, { id: "A", x: 0, y: 0 }, { id: "C", x: 2, y: 0 }
  ];
  const placement = policy.findRectanglePlacement(
    tiles, widget, new Set(), bounds, widget.width, widget.height
  );
  assert.deepEqual({ x: placement.widget.x, y: placement.widget.y }, { x: 0, y: 0 });
  const byId = Object.fromEntries(placement.tiles.map((item) => [item.id, `${item.x},${item.y}`]));
  assert.deepEqual(byId, { A: "3,0", B: "3,1", C: "4,0", D: "0,3" });
});

test("placementBlocker names the cause when a 3x3 widget has no placement", () => {
  const search = { enabled: true, x: 1, y: 1 };
  const blocker = (peer, bounds) => policy.placementBlocker(3, 3, peer, 5, 1, bounds);
  // A middle-row Search leaves no 3x3 on 4 rows, but a top-row Search would.
  assert.equal(blocker(search, { columns: 8, rows: 4 }), "peer");
  assert.equal(blocker(search, { columns: 7, rows: 4 }), "peer");
  // Search already leaves room, so only shortcuts can be in the way.
  assert.equal(blocker({ enabled: true, x: 1, y: 0 }, { columns: 8, rows: 4 }), "shortcuts");
  // No Search position leaves a 3x3 beside it on 7 columns and 3 rows.
  assert.equal(blocker({ enabled: true, x: 0, y: 0 }, { columns: 7, rows: 3 }), "size");
  // Without a visible Search the grid itself is too short.
  assert.equal(blocker({ enabled: false, x: 1, y: 1 }, { columns: 8, rows: 2 }), "size");
  assert.equal(blocker({ enabled: false, x: 1, y: 1 }, { columns: 8, rows: 4 }), "shortcuts");
});

test("placementBlocker names Notes when it keeps a 5x1 Search from fitting", () => {
  const notes = { enabled: true, x: 2, y: 0 };
  const blocker = (peer, bounds) => policy.placementBlocker(5, 1, peer, 3, 3, bounds);
  // Notes at x=2 splits 8 columns into 2 and 3; at x=0 it leaves 5 free.
  assert.equal(blocker(notes, { columns: 8, rows: 3 }), "peer");
  assert.equal(blocker({ enabled: true, x: 0, y: 0 }, { columns: 8, rows: 3 }), "shortcuts");
  assert.equal(blocker(notes, { columns: 7, rows: 3 }), "size");
});
