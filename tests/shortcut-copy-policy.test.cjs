const test = require("node:test");
const assert = require("node:assert/strict");
const {
  copyResultMessage,
  noRoomMessage,
  planShortcutCopy
} = require("../shortcut-copy-policy.js");
const { canonicalShortcutUrl } = require("../url-policy.js");

function shortcut(id, x, y, url = `https://${id}.example/`) {
  return { id, title: id, url, x, y };
}

function plan(shortcuts, destinationShortcuts, { blockedKeys = [], columns = 4, rows = 3 } = {}) {
  return planShortcutCopy({
    shortcuts, destinationShortcuts, blockedKeys, columns, rows, canonicalUrl: canonicalShortcutUrl
  });
}

function placed(result) {
  return result.placements.map(({ shortcut: { id }, x, y }) => [id, x, y]);
}

test("copies fill the first free cells in reading order, in the source's reading order", () => {
  // The source layout is not kept: a far-apart group lands packed.
  const result = plan(
    [shortcut("c", 3, 2), shortcut("a", 2, 0), shortcut("b", 0, 1)],
    [shortcut("x", 0, 0), shortcut("y", 2, 0)]
  );
  assert.equal(result.fits, true);
  assert.deepEqual(placed(result), [["a", 1, 0], ["b", 3, 0], ["c", 0, 1]]);
  assert.equal(result.duplicates, 0);
});

test("widget cells are never used, and existing shortcuts never move", () => {
  // Search fills row 0 and Notes the 2×2 block at the start of row 1.
  const blockedKeys = ["0:0", "1:0", "2:0", "3:0", "0:1", "1:1", "0:2", "1:2"];
  const existing = [shortcut("x", 2, 1)];
  const result = plan([shortcut("a", 0, 0), shortcut("b", 1, 0)], existing, { blockedKeys });
  assert.deepEqual(placed(result), [["a", 3, 1], ["b", 2, 2]]);
  assert.deepEqual(existing, [shortcut("x", 2, 1)]);
});

test("a smaller destination grid only offers its own cells", () => {
  const result = plan(
    [shortcut("a", 5, 5), shortcut("b", 6, 5)],
    [shortcut("x", 0, 0)],
    { columns: 2, rows: 1 }
  );
  assert.equal(result.fits, false);
  assert.equal(result.room, 1);
  assert.equal(result.needed, 2);
  assert.deepEqual(result.placements, []);
});

test("not enough room copies nothing and reports how many fit", () => {
  const result = plan(
    ["a", "b", "c", "d", "e"].map((id, index) => shortcut(id, index, 0)),
    [],
    { columns: 2, rows: 1 }
  );
  assert.deepEqual(
    { fits: result.fits, room: result.room, needed: result.needed, placements: result.placements },
    { fits: false, room: 2, needed: 5, placements: [] }
  );
  assert.equal(noRoomMessage(result, "Work"), "Work has room for 2 of 5 shortcuts.");
  assert.equal(noRoomMessage({ room: 0, needed: 1 }, "Work"), "Work has no room for this shortcut.");
  assert.equal(noRoomMessage({ room: 0, needed: 3 }, "Work"), "Work has no room for 3 shortcuts.");
});

test("shortcuts the destination already has are skipped before counting room", () => {
  // Canonical URLs match regardless of a bare host or letter case.
  const result = plan(
    [
      shortcut("a", 0, 0, "https://A.example/"),
      shortcut("b", 1, 0),
      shortcut("c", 2, 0)
    ],
    [shortcut("x", 0, 0, "a.example"), shortcut("y", 1, 0, "https://b.example/"), shortcut("z", 2, 0)],
    { columns: 4, rows: 1 }
  );
  // One free cell is enough once a and b are skipped.
  assert.equal(result.fits, true);
  assert.equal(result.duplicates, 2);
  assert.deepEqual(placed(result), [["c", 3, 0]]);
  assert.equal(result.needed, 1);
});

test("a second shortcut with the same URL in one copy counts as already there", () => {
  const result = plan(
    [shortcut("a", 0, 0, "https://same.example/"), shortcut("b", 1, 0, "https://same.example/")],
    []
  );
  assert.deepEqual(placed(result), [["a", 0, 0]]);
  assert.equal(result.duplicates, 1);
});

test("result messages name the count and the destination", () => {
  assert.equal(copyResultMessage({ copied: 1, duplicates: 0 }, "Work"), "Copied 1 shortcut to Work.");
  assert.equal(copyResultMessage({ copied: 3, duplicates: 0 }, "Work"), "Copied 3 shortcuts to Work.");
  assert.equal(copyResultMessage({ copied: 2, duplicates: 1 }, "Work"), "Copied 2 shortcuts to Work. 1 already in Work.");
  assert.equal(copyResultMessage({ copied: 0, duplicates: 2 }, "Work"), "2 already in Work.");
});
