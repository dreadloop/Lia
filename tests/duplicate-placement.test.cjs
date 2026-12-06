const test = require("node:test");
const assert = require("node:assert/strict");
const { nearestFreeCell, rectangleCellKeys } = require("../widget-layout-policy.js");

const key = (x, y) => `${x}:${y}`;

function fullGrid(columns, rows) {
  const occupied = new Set();
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) occupied.add(key(x, y));
  }
  return occupied;
}

test("a copy takes the free cell nearest its original, not the first in reading order", () => {
  const bounds = { columns: 6, rows: 4 };
  const occupied = fullGrid(6, 4);
  occupied.delete(key(0, 0));
  occupied.delete(key(4, 3));
  assert.deepEqual(nearestFreeCell({ x: 5, y: 3 }, occupied, bounds), { x: 4, y: 3 });
});

test("equal distances prefer right, then left, then below, then above", () => {
  const bounds = { columns: 5, rows: 5 };
  const origin = { x: 2, y: 2 };
  const order = [[3, 2], [1, 2], [2, 3], [2, 1]];
  const occupied = fullGrid(5, 5);
  for (const [x, y] of order) occupied.delete(key(x, y));
  for (const [x, y] of order) {
    assert.deepEqual(nearestFreeCell(origin, occupied, bounds), { x, y });
    occupied.add(key(x, y));
  }
});

test("diagonal ties prefer the row below, right side first", () => {
  const bounds = { columns: 5, rows: 5 };
  const origin = { x: 2, y: 2 };
  const order = [[3, 3], [1, 3], [3, 1], [1, 1]];
  const occupied = fullGrid(5, 5);
  for (const [x, y] of order) occupied.delete(key(x, y));
  for (const [x, y] of order) {
    assert.deepEqual(nearestFreeCell(origin, occupied, bounds), { x, y });
    occupied.add(key(x, y));
  }
});

test("among equal distances, the closest row wins over a closer column", () => {
  const bounds = { columns: 7, rows: 7 };
  const occupied = fullGrid(7, 7);
  // Both are 5 squared units away; (5, 4) stays one row from the original.
  occupied.delete(key(4, 5));
  occupied.delete(key(5, 4));
  assert.deepEqual(nearestFreeCell({ x: 3, y: 3 }, occupied, bounds), { x: 5, y: 4 });
});

test("cells under visible Search and Notes footprints are never chosen", () => {
  const bounds = { columns: 8, rows: 4 };
  const occupied = new Set([key(1, 1)]);
  const search = { enabled: true, x: 2, y: 1, width: 5, height: 1 };
  const notes = { enabled: true, x: 0, y: 2, width: 3, height: 2 };
  for (const cell of rectangleCellKeys(search, search.width, search.height)) occupied.add(cell);
  for (const cell of rectangleCellKeys(notes, notes.width, notes.height)) occupied.add(cell);
  occupied.add(key(0, 1));
  occupied.add(key(1, 0));
  // Left, right, and below are widgets or shortcuts, so the copy goes above
  // on the diagonal rather than into a widget.
  assert.deepEqual(nearestFreeCell({ x: 1, y: 1 }, occupied, bounds), { x: 2, y: 0 });
});

test("a full grid has no free cell", () => {
  assert.equal(nearestFreeCell({ x: 1, y: 1 }, fullGrid(3, 3), { columns: 3, rows: 3 }), null);
});
