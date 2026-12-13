const test = require("node:test");
const assert = require("node:assert/strict");
const { readSource } = require("./app-source-helper.cjs");
const {
  MAX_UNSEEN_SHORTCUTS,
  MAX_UNSEEN_SHORTCUT_ID_LENGTH,
  addedUnseenShortcutIds,
  applyUnseenShortcutChanges,
  sameUnseenShortcutIds,
  sanitizeUnseenShortcutIds
} = require("../new-shortcut-policy.js");

function ids(count, prefix = "id") {
  return Array.from({ length: count }, (_value, index) => `${prefix}-${index}`);
}

test("the cap holds one full 25 by 25 grid", () => {
  assert.equal(MAX_UNSEEN_SHORTCUTS, 625);
});

test("sanitizing keeps only ID strings, once each, at their newest place", () => {
  assert.deepEqual(sanitizeUnseenShortcutIds(undefined), []);
  assert.deepEqual(sanitizeUnseenShortcutIds({ a: "b" }), []);
  assert.deepEqual(sanitizeUnseenShortcutIds("a"), []);
  assert.deepEqual(
    sanitizeUnseenShortcutIds(["a", 1, null, "", " b", "x".repeat(129), "b", { id: "c" }, "a"]),
    ["b", "a"]
  );
  assert.deepEqual(sanitizeUnseenShortcutIds(["x".repeat(128)]), ["x".repeat(128)]);
});

test("sanitizing a list past the cap keeps the newest IDs", () => {
  const stored = ids(MAX_UNSEEN_SHORTCUTS + 10);
  const sanitized = sanitizeUnseenShortcutIds(stored);
  assert.equal(sanitized.length, MAX_UNSEEN_SHORTCUTS);
  assert.equal(sanitized[0], "id-10");
  assert.equal(sanitized.at(-1), `id-${MAX_UNSEEN_SHORTCUTS + 9}`);
});

test("sanitizing a huge stored value reads only its newest end", () => {
  const sanitized = sanitizeUnseenShortcutIds(ids(1_000_000));
  assert.equal(sanitized.length, MAX_UNSEEN_SHORTCUTS);
  assert.equal(sanitized.at(-1), "id-999999");
});

test("changes apply in order and an add moves the ID to the newest end", () => {
  assert.deepEqual(
    applyUnseenShortcutChanges(["a", "b", "c"], [["a", "add"], ["b", "remove"], ["d", "add"]]),
    ["c", "a", "d"]
  );
  // Removing an ID the list no longer holds, another tab having cleared it, is harmless.
  assert.deepEqual(applyUnseenShortcutChanges(["a"], [["z", "remove"]]), ["a"]);
  // An add cleared before it was written leaves nothing behind.
  assert.deepEqual(applyUnseenShortcutChanges([], [["a", "add"], ["a", "remove"]]), []);
  assert.deepEqual(applyUnseenShortcutChanges(null, [["a", "add"], [7, "add"]]), ["a"]);
});

test("adding past the cap drops the oldest IDs first", () => {
  const full = ids(MAX_UNSEEN_SHORTCUTS);
  const next = applyUnseenShortcutChanges(full, [["new-1", "add"], ["new-2", "add"]]);
  assert.equal(next.length, MAX_UNSEEN_SHORTCUTS);
  assert.equal(next[0], "id-2");
  assert.deepEqual(next.slice(-2), ["new-1", "new-2"]);
});

test("another write's additions are the IDs its new value adds", () => {
  assert.deepEqual(addedUnseenShortcutIds(["a", "b"], ["b", "c", "d"]), ["c", "d"]);
  assert.deepEqual(addedUnseenShortcutIds(undefined, ["a"]), ["a"]);
  assert.deepEqual(addedUnseenShortcutIds(["a"], undefined), []);
});

test("lists compare by order and content", () => {
  assert.equal(sameUnseenShortcutIds(["a", "b"], ["a", "b"]), true);
  assert.equal(sameUnseenShortcutIds(["a", "b"], ["b", "a"]), false);
  assert.equal(sameUnseenShortcutIds(["a"], ["a", "b"]), false);
});

test("the longest unseen ID matches the longest stored shortcut ID", () => {
  const match = readSource("app.js").match(/^const MAX_STORED_ID_LENGTH = (\d+);$/m);
  assert.ok(match);
  assert.equal(MAX_UNSEEN_SHORTCUT_ID_LENGTH, Number(match[1]));
  assert.deepEqual(sanitizeUnseenShortcutIds(["x".repeat(MAX_UNSEEN_SHORTCUT_ID_LENGTH), "y".repeat(MAX_UNSEEN_SHORTCUT_ID_LENGTH + 1)]),
    ["x".repeat(MAX_UNSEEN_SHORTCUT_ID_LENGTH)]);
});
