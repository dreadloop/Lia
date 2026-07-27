const test = require("node:test");
const assert = require("node:assert/strict");
const {
  persistThenCommit
} = require("../state-transaction.js");

test("a successful persistence commits the prepared state afterward", async () => {
  const events = [];
  const candidate = { tiles: ["new"] };

  const result = await persistThenCommit(
    candidate,
    async (value) => {
      assert.equal(value, candidate);
      events.push("persist");
    },
    (value) => {
      assert.equal(value, candidate);
      events.push("commit");
    }
  );

  assert.equal(result, candidate);
  assert.deepEqual(events, ["persist", "commit"]);
});

test("a failed persistence never commits the prepared state", async () => {
  const current = { tiles: ["old"] };
  const candidate = { tiles: ["new"] };
  const failure = new Error("storage unavailable");

  await assert.rejects(
    persistThenCommit(
      candidate,
      async () => {
        throw failure;
      },
      (value) => {
        current.tiles = value.tiles;
      }
    ),
    failure
  );

  assert.deepEqual(current, { tiles: ["old"] });
});
