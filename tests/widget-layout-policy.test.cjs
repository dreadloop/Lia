const test = require("node:test");
const assert = require("node:assert/strict");
const policy = require("../widget-layout-policy.js");

test("notes defaults off at 3x3-safe profile position", () => {
  assert.deepEqual(policy.createDefaultNotesWidget({ columns: 11, rows: 7 }), {
    enabled: false,
    text: "",
    colorMode: "default",
    customColor: "#f2e4b8",
    x: 0,
    y: 2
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
