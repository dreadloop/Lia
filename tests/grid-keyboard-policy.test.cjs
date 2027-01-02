const test = require("node:test");
const assert = require("node:assert/strict");
const {
  gridKey,
  groupName,
  heldMessage,
  nearestShortcut,
  nextPlace,
  nextShortcut,
  placedMessage,
  rowEndShortcut
} = require("../grid-keyboard-policy.js");

const at = (id, x, y) => ({ id, x, y });
const press = (key, modifiers = {}) => gridKey({ key, ...modifiers });
const DIRECTIONS = ["left", "right", "up", "down"];

test("arrows move focus, Shift with an arrow moves the item, and other modifiers are not Lia's", () => {
  assert.deepEqual(press("ArrowLeft"), { to: "left", moving: false });
  assert.deepEqual(press("ArrowUp", { shiftKey: true }), { to: "up", moving: true });
  assert.deepEqual(press("Home"), { to: "home", moving: false });
  assert.equal(press("End", { shiftKey: true }), null);
  for (const modifier of ["altKey", "ctrlKey", "metaKey"]) {
    assert.equal(press("ArrowLeft", { [modifier]: true }), null, modifier);
    assert.equal(press("ArrowLeft", { [modifier]: true, shiftKey: true }), null, `Shift and ${modifier}`);
  }
  assert.equal(gridKey({ key: "ArrowLeft", getModifierState: (name) => name === "AltGraph" }), null);
  for (const key of ["a", "Enter", "PageDown", "toString", undefined]) assert.equal(press(key), null, String(key));
  assert.equal(gridKey(null), null);
});

test("Left and Right stay in the row, pass over gaps, and stop at the ends", () => {
  const tiles = [at("a", 0, 1), at("b", 4, 1), at("other", 2, 0)];
  assert.equal(nextShortcut(tiles, tiles[0], "right").id, "b");
  assert.equal(nextShortcut(tiles, tiles[1], "left").id, "a");
  assert.equal(nextShortcut(tiles, tiles[1], "right"), null);
  assert.equal(nextShortcut(tiles, tiles[0], "left"), null);
});

test("Up and Down take the nearest row with a shortcut, closest to the column", () => {
  const tiles = [at("top", 3, 0), at("left", 0, 2), at("right", 5, 2), at("bottom", 3, 5)];
  assert.equal(nextShortcut(tiles, tiles[0], "down").id, "right", "5 is closer to 3 than 0 is");
  assert.equal(nextShortcut(tiles, tiles[2], "down", 3).id, "bottom");
  assert.equal(nextShortcut(tiles, tiles[3], "up", 2).id, "left");
  assert.equal(nextShortcut([at("l", 1, 1), at("r", 3, 1)], at("from", 2, 0), "down").id, "l", "a tie goes left");
  assert.equal(nextShortcut(tiles, tiles[3], "down"), null);
});

test("a widget's rectangle is left from its own edges", () => {
  const notes = { x: 2, y: 1, width: 3, height: 2 };
  const tiles = [at("beside", 5, 2), at("under", 4, 3), at("over", 2, 0), at("before", 0, 1)];
  assert.equal(nextShortcut(tiles, notes, "right").id, "beside");
  assert.equal(nextShortcut(tiles, notes, "left").id, "before");
  assert.equal(nextShortcut(tiles, notes, "down", 4).id, "under");
  assert.equal(nextShortcut(tiles, notes, "up").id, "over");
});

test("arrows reach every shortcut from every other one, however sparse the grid", () => {
  let seed = 7;
  const random = (limit) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * limit);
  };
  for (let round = 0; round < 60; round += 1) {
    const cells = new Map();
    for (let index = 0; index < 1 + random(12); index += 1) {
      const [x, y] = [random(9), random(6)];
      cells.set(`${x}:${y}`, at(`${x}:${y}`, x, y));
    }
    const tiles = [...cells.values()];
    for (const start of tiles) {
      const reached = new Set([start.id]);
      const queue = [start];
      while (queue.length) {
        const from = queue.pop();
        for (const direction of DIRECTIONS) {
          const next = nextShortcut(tiles, from, direction);
          if (next && !reached.has(next.id)) {
            reached.add(next.id);
            queue.push(next);
          }
        }
      }
      assert.equal(reached.size, tiles.length, `from ${start.id} in ${[...cells.keys()]}`);
    }
  }
});

test("Home and End find the ends of a row", () => {
  const tiles = [at("b", 4, 1), at("a", 1, 1), at("other", 0, 0)];
  assert.equal(rowEndShortcut(tiles, 1, "home").id, "a");
  assert.equal(rowEndShortcut(tiles, 1, "end").id, "b");
  assert.equal(rowEndShortcut(tiles, 3, "end"), null);
});

test("a lost shortcut hands over to the nearest one, and a new view starts at the first", () => {
  const tiles = [at("far", 0, 4), at("near", 5, 2), at("first", 3, 0)];
  assert.equal(nearestShortcut(tiles, { x: 5, y: 3 }).id, "near");
  assert.equal(nearestShortcut(tiles, null).id, "first");
  assert.equal(nearestShortcut([], null), null);
});

test("a held item passes over places it can't take and stops when none is left", () => {
  const bounds = { columns: 7, rows: 3 };
  const clear = ({ x, y }) => y !== 0 || x < 1 || x > 5;
  assert.deepEqual(nextPlace(at("a", 0, 0), "right", bounds, clear), { x: 6, y: 0 });
  assert.equal(nextPlace(at("a", 6, 0), "right", bounds, clear), null);
  assert.equal(nextPlace(at("a", 3, 1), "up", bounds, clear), null, "Search fills the row above");
  const notes = { x: 3, y: 0, width: 3, height: 2 };
  assert.deepEqual(nextPlace(notes, "down", bounds, () => true), { x: 3, y: 1 });
  assert.equal(nextPlace({ ...notes, y: 1 }, "down", bounds, () => true), null, "the whole rectangle must fit");
});

test("messages name the item, its row and column from 1, and what else moves", () => {
  assert.equal(heldMessage("Maps", { x: 2, y: 0 }), "Maps: row 1, column 3.");
  assert.equal(heldMessage("Maps", { x: 2, y: 0 }, { swapsWith: "News", displaced: 1 }), "Maps: row 1, column 3, swaps with News.");
  assert.equal(heldMessage(groupName("Maps", 3), { x: 0, y: 1 }, { displaced: 1 }), "Maps and 2 others: row 2, column 1, moves 1 shortcut.");
  assert.equal(groupName("Maps", 2), "Maps and 1 other");
  assert.equal(groupName("Maps", 1), "Maps");
  assert.equal(placedMessage("Search", { x: 1, y: 3 }), "Moved Search to row 4, column 2.");
  assert.equal(placedMessage("Maps", { x: 1, y: 3 }, "News"), "Swapped Maps with News.");
});
