const test = require("node:test");
const assert = require("node:assert/strict");
const {
  FINISH, STEPS, cellUnder, firstStep, groupMoved, instruction, isSiteName, nextStep,
  positionsOf, progressLabel, siteNameProblem, splitAddresses, stepAvailable, swapHappened
} = require("../tour-policy.js");
const { findRow } = require("../keyboard-help-policy.js");

const everything = { shortcutCount: 4, search: true, notes: false };
const at = (...cells) => positionsOf(cells.map(([id, x, y]) => ({ id, x, y })));

test("the tour visits every step, then finishes", () => {
  const visited = [];
  for (let step = firstStep({ ...everything, shortcutCount: 0 }); step !== FINISH; step = nextStep(step, everything)) visited.push(step);
  assert.deepEqual(visited, [...STEPS]);
});

test("steps that need shortcuts or a resizable widget are left out", () => {
  assert.equal(nextStep("add", { shortcutCount: 1, search: true }), "resize");
  assert.equal(nextStep("add", { shortcutCount: 0 }), "background");
  assert.equal(nextStep("group", { shortcutCount: 3, notes: true }), "resize");
  assert.equal(stepAvailable("swap", { shortcutCount: 1 }), false);
});

test("a page that already has shortcuts starts by moving them", () => {
  assert.equal(firstStep({ shortcutCount: 3 }), "swap");
  assert.equal(firstStep({ shortcutCount: 2 }), "add");
});

test("the count covers only the steps this page will show", () => {
  assert.equal(progressLabel("add", 1, { shortcutCount: 0, search: true }), "1 of 5");
  assert.equal(progressLabel("resize", 2, { shortcutCount: 1, search: true }), "2 of 3");
  assert.equal(progressLabel("background", 2, { shortcutCount: 0 }), "2 of 2");
});

test("only two shortcuts trading cells count as a swap", () => {
  const before = at(["a", 0, 0], ["b", 1, 0], ["c", 2, 0]);
  assert.equal(swapHappened(before, at(["a", 1, 0], ["b", 0, 0], ["c", 2, 0])), true);
  assert.equal(swapHappened(before, at(["a", 5, 0], ["b", 1, 0], ["c", 2, 0])), false);
  assert.equal(swapHappened(before, at(["a", 1, 0], ["b", 2, 0], ["c", 0, 0])), false);
  assert.equal(swapHappened(before, before), false);
});

test("a group move needs two or more selected shortcuts moving as one", () => {
  const before = at(["a", 0, 0], ["b", 1, 0]);
  const after = at(["a", 0, 2], ["b", 1, 2]);
  assert.equal(groupMoved(before, after, ["a", "b"]), true);
  assert.equal(groupMoved(before, after, ["a"]), false);
  assert.equal(groupMoved(before, before, ["a", "b"]), false);
  assert.equal(groupMoved(before, at(["a", 0, 2], ["b", 3, 0]), ["a", "b"]), false);
  assert.equal(groupMoved(before, at(["a", 0, 2]), ["a", "b"]), false);
});

test("sites line up under Search, row by row", () => {
  const band = { x: 3, y: 3, width: 2 };
  const bounds = { columns: 11, rows: 5 };
  const occupied = new Set();
  const cells = [];
  for (let cell; (cell = cellUnder(band, occupied, bounds));) {
    cells.push(`${cell.x}:${cell.y}`);
    occupied.add(`${cell.x}:${cell.y}`);
  }
  assert.deepEqual(cells, ["3:3", "4:3", "3:4", "4:4"]);
  assert.equal(cellUnder({ x: 0, y: 5, width: 5 }, new Set(), bounds), null);
});

test("a lone name is caught, and local addresses are not", () => {
  for (const name of ["youtube", "YouTube", "youtube/"]) assert.equal(isSiteName(name), true, name);
  for (const address of ["youtube.com", "localhost", "localhost:3000", "router:80", "http://router/", "[::1]"]) {
    assert.equal(isSiteName(address), false, address);
  }
  assert.equal(siteNameProblem("YouTube"), "Enter the full address, such as youtube.com.");
  assert.equal(siteNameProblem("b\u00fccher"), "Enter the full address, such as example.com.");
  // One word of several says nothing about the site's address.
  assert.equal(siteNameProblem("hacker", { alone: false }), "Enter the full address, such as example.com.");
});

test("several sites can be separated by spaces, lines, commas, or semicolons", () => {
  assert.deepEqual(splitAddresses(" a.com  b.com\nc.com "), ["a.com", "b.com", "c.com"]);
  assert.deepEqual(splitAddresses("a.com, b.com; c.com,"), ["a.com", "b.com", "c.com"]);
  assert.deepEqual(splitAddresses("a.com,b.com"), ["a.com", "b.com"]);
  assert.deepEqual(splitAddresses("https://a.com/x,https://b.com/, c.com"), ["https://a.com/x", "https://b.com/", "c.com"]);
  assert.deepEqual(splitAddresses("https://a.com/maps/@51.5,-0.1,12z"), ["https://a.com/maps/@51.5,-0.1,12z"]);
});

test("instructions name keys that the Help sheet lists", () => {
  const states = [{}, { selected: 2 }, { settingsOpen: true }, { settingsOpen: true, background: "solid" }];
  for (const step of [...STEPS, FINISH]) {
    for (const part of states.flatMap((state) => instruction(step, state))) {
      if (part.keys) assert.ok(findRow(part.keys)?.keys, part.keys);
    }
  }
});
