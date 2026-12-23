const test = require("node:test");
const assert = require("node:assert/strict");
const {
  isSelectionChord,
  openResultMessage,
  prepareGroupDrop,
  selectedInReadingOrder,
  selectionAfterBox,
  selectionCountMessage,
  tilesInBox
} = require("../tile-selection-policy.js");

const bounds = { columns: 6, rows: 4 };
const none = new Set();

function tile(id, x, y) {
  return { id, title: id, x, y };
}

function positions(tiles) {
  return Object.fromEntries(tiles.map(({ id, x, y }) => [id, [x, y]]));
}

test("the chord is Cmd+Option on macOS and Ctrl+Alt elsewhere", () => {
  assert.equal(isSelectionChord({ metaKey: true, altKey: true }, "macOS"), true);
  assert.equal(isSelectionChord({ metaKey: true, altKey: true, shiftKey: true }, "MacIntel"), true);
  assert.equal(isSelectionChord({ ctrlKey: true, altKey: true }, "macOS"), false);
  assert.equal(isSelectionChord({ metaKey: true, altKey: true, ctrlKey: true }, "macOS"), false);
  assert.equal(isSelectionChord({ metaKey: true }, "macOS"), false);
  assert.equal(isSelectionChord({ altKey: true }, "macOS"), false);

  assert.equal(isSelectionChord({ ctrlKey: true, altKey: true }, "Windows"), true);
  assert.equal(isSelectionChord({ ctrlKey: true, altKey: true, shiftKey: true }, "Linux x86_64"), true);
  assert.equal(isSelectionChord({ metaKey: true, altKey: true }, "Windows"), false);
  assert.equal(isSelectionChord({ ctrlKey: true, altKey: true, metaKey: true }, "Win32"), false);
  assert.equal(isSelectionChord({ ctrlKey: true }, "Win32"), false);
  assert.equal(isSelectionChord(null, "Win32"), false);
});

test("a group keeps its shape and moves into empty cells without touching anything else", () => {
  const tiles = [tile("a", 0, 0), tile("b", 1, 1), tile("other", 5, 3)];
  const drop = prepareGroupDrop(tiles, ["a", "b"], { x: 2, y: 1 }, none, bounds);
  assert.equal(drop.valid, true);
  assert.equal(drop.moved, true);
  assert.deepEqual(positions(drop.tiles), { a: [2, 1], b: [3, 2], other: [5, 3] });
  assert.deepEqual(drop.changedTiles.map(({ id }) => id), ["a", "b"]);
  assert.deepEqual(drop.displacedIds, []);
  assert.deepEqual(drop.targets, [{ id: "a", x: 2, y: 1 }, { id: "b", x: 3, y: 2 }]);
});

test("shortcuts the group lands on move into the cells it vacated", () => {
  // Row 0: a b c d e. Moving a, b, c two cells right lands on d and e.
  const tiles = [tile("e", 4, 0), tile("a", 0, 0), tile("b", 1, 0), tile("c", 2, 0), tile("d", 3, 0), tile("z", 0, 3)];
  const drop = prepareGroupDrop(tiles, ["a", "b", "c"], { x: 2, y: 0 }, none, bounds);
  assert.equal(drop.valid, true);
  assert.deepEqual(positions(drop.tiles), {
    a: [2, 0], b: [3, 0], c: [4, 0], d: [0, 0], e: [1, 0], z: [0, 3]
  });
  assert.deepEqual(drop.displacedIds, ["d", "e"]);
  // The stored order is preserved; only positions change.
  assert.deepEqual(drop.tiles.map(({ id }) => id), tiles.map(({ id }) => id));
});

test("shortcuts a group lands on keep their arrangement", () => {
  // The group is an L: its top-right cell is empty.
  const tiles = [tile("a", 0, 0), tile("b", 0, 1), tile("c", 1, 1), tile("x", 4, 1), tile("beside", 4, 0)];
  const drop = prepareGroupDrop(tiles, ["a", "b", "c"], { x: 3, y: 0 }, none, bounds);
  assert.deepEqual(positions(drop.tiles), { a: [3, 0], b: [3, 1], c: [4, 1], x: [1, 1], beside: [4, 0] });
});

test("an overlapping move never shuffles shortcuts outside the group's footprint", () => {
  // A 2×2 block moves down one row onto x and y.
  const tiles = [
    tile("a", 1, 0), tile("b", 2, 0), tile("c", 1, 1), tile("d", 2, 1),
    tile("x", 1, 2), tile("y", 2, 2), tile("bystander", 3, 2)
  ];
  const drop = prepareGroupDrop(tiles, ["a", "b", "c", "d"], { x: 0, y: 1 }, none, bounds);
  assert.deepEqual(positions(drop.tiles), {
    a: [1, 1], b: [2, 1], c: [1, 2], d: [2, 2], x: [1, 0], y: [2, 0], bystander: [3, 2]
  });
  const cells = new Set(drop.tiles.map(({ x, y }) => `${x}:${y}`));
  assert.equal(cells.size, drop.tiles.length);
});

test("a drop that puts any member off the grid is invalid and changes nothing", () => {
  const tiles = [tile("a", 4, 0), tile("b", 5, 0)];
  for (const offset of [{ x: 1, y: 0 }, { x: 0, y: -1 }, { x: 0, y: 4 }, { x: -5, y: 0 }]) {
    const drop = prepareGroupDrop(tiles, ["a", "b"], offset, none, bounds);
    assert.equal(drop.valid, false, JSON.stringify(offset));
    assert.equal(drop.tiles, null);
    assert.deepEqual(drop.changedTiles, []);
  }
});

test("a drop that puts any member on a widget cell is invalid", () => {
  const tiles = [tile("a", 0, 2), tile("b", 1, 2)];
  const widget = new Set(["2:1", "3:1", "4:1"]);
  assert.equal(prepareGroupDrop(tiles, ["a", "b"], { x: 1, y: -1 }, widget, bounds).valid, false);
  assert.equal(prepareGroupDrop(tiles, ["a", "b"], { x: 0, y: -1 }, widget, bounds).valid, true);
});

test("a zero offset is valid but moves nothing", () => {
  const tiles = [tile("a", 0, 0)];
  const drop = prepareGroupDrop(tiles, ["a"], { x: 0, y: 0 }, none, bounds);
  assert.equal(drop.valid, true);
  assert.equal(drop.moved, false);
  assert.deepEqual(drop.changedTiles, []);
});

test("a single selected shortcut swaps with the shortcut it lands on", () => {
  const tiles = [tile("a", 0, 0), tile("b", 3, 2)];
  const drop = prepareGroupDrop(tiles, ["a"], { x: 3, y: 2 }, none, bounds);
  assert.deepEqual(positions(drop.tiles), { a: [3, 2], b: [0, 0] });
});

test("a group whose member disappeared cannot be dropped", () => {
  const tiles = [tile("a", 0, 0)];
  assert.equal(prepareGroupDrop(tiles, ["a", "gone"], { x: 1, y: 0 }, none, bounds), null);
  assert.equal(prepareGroupDrop(tiles, [], { x: 1, y: 0 }, none, bounds), null);
});

test("the prepared drop does not mutate the caller's shortcuts", () => {
  const tiles = [tile("a", 0, 0), tile("b", 1, 0)];
  const before = structuredClone(tiles);
  prepareGroupDrop(tiles, ["a"], { x: 1, y: 0 }, none, bounds);
  assert.deepEqual(tiles, before);
});

test("a box selects every shortcut whose cell it overlaps, in either drag direction", () => {
  const metrics = { cell: 80, gap: 10 };
  const tiles = [tile("a", 0, 0), tile("b", 1, 0), tile("c", 0, 1), tile("far", 4, 3)];
  assert.deepEqual(tilesInBox(tiles, { x1: 10, y1: 10, x2: 100, y2: 20 }, metrics), ["a", "b"]);
  assert.deepEqual(tilesInBox(tiles, { x1: 100, y1: 100, x2: 10, y2: 10 }, metrics).sort(), ["a", "b", "c"]);
  // A box drawn only inside a gap touches no cell.
  assert.deepEqual(tilesInBox(tiles, { x1: 81, y1: 0, x2: 89, y2: 200 }, metrics), []);
  // A box starting outside the grid still reaches shortcuts it crosses.
  assert.deepEqual(tilesInBox(tiles, { x1: -40, y1: -40, x2: 5, y2: 5 }, metrics), ["a"]);
});

test("a box replaces the selection, and with Shift adds to it", () => {
  const current = new Set(["a", "b"]);
  assert.deepEqual([...selectionAfterBox(current, ["c"], false)], ["c"]);
  assert.deepEqual([...selectionAfterBox(current, ["b", "c"], true)], ["a", "b", "c"]);
  assert.deepEqual([...selectionAfterBox(current, [], false)], []);
});

test("selection count announcements name the count or the cleared state", () => {
  assert.equal(selectionCountMessage(0), "Selection cleared");
  assert.equal(selectionCountMessage(1), "1 shortcut selected");
  assert.equal(selectionCountMessage(4), "4 shortcuts selected");
});

test("Open orders the selected shortcuts top to bottom, then left to right", () => {
  const tiles = [tile("c", 0, 2), tile("a", 3, 0), tile("x", 1, 0), tile("b", 1, 1), tile("d", 0, 1)];
  assert.deepEqual(
    selectedInReadingOrder(tiles, ["c", "a", "b", "d"]).map(({ id }) => id),
    ["a", "d", "b", "c"]
  );
  assert.deepEqual(selectedInReadingOrder(tiles, ["b"]).map(({ id }) => id), ["b"]);
  assert.deepEqual(selectedInReadingOrder(tiles, ["gone"]), []);
});

test("Open reports how many shortcuts opened", () => {
  assert.equal(openResultMessage(1, 1), "Opened 1 shortcut.");
  assert.equal(openResultMessage(5, 5), "Opened 5 shortcuts.");
  assert.equal(openResultMessage(3, 5), "Opened 3 of 5 shortcuts. Lia could not open the rest.");
  assert.equal(openResultMessage(0, 5), "Lia could not open your shortcuts.");
  assert.equal(openResultMessage(0, 1), "Lia could not open your shortcut.");
  assert.equal(openResultMessage(4, 4, { inWindow: true }), "Opened 4 shortcuts in a new window.");
  assert.equal(openResultMessage(1, 1, { inWindow: true }), "Opened 1 shortcut in a new window.");
  assert.equal(openResultMessage(0, 4, { inWindow: true }), "Lia could not open your shortcuts.");
});
