const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

const MAX_TOTAL_UPLOADED_ASSET_BYTES = 75_000_000;

function createHarness({ records = {}, activeProfile = null, profiles } = {}) {
  const activeProfileId = activeProfile ? activeProfile.id : null;
  const state = { profiles, activeProfile, activeProfileId };
  const storageCalls = [];
  const sanitizeCalls = [];
  const harness = loadFunctions(
    ["loadAllProfileRecords", "loadProfileRecord", "sanitizeProfileRecord"],
    {
      state,
      profileRecordKey: (id) => `lia:profile:${id}`,
      storageGetItems: async (keys) => {
        storageCalls.push([...keys]);
        const items = {};
        for (const key of keys) {
          const id = key.slice("lia:profile:".length);
          if (records[id] !== undefined) items[key] = records[id];
        }
        return items;
      },
      storageGet: async (key) => {
        const id = key.slice("lia:profile:".length);
        return records[id] ?? null;
      },
      sanitizeStoredProfile: (raw, profileIds, profileIndex, budget) => {
        sanitizeCalls.push({ profileIds, profileIndex, budget });
        return { ...raw };
      },
      MAX_TOTAL_UPLOADED_ASSET_BYTES
    }
  );
  return { harness, state, storageCalls, sanitizeCalls };
}

test("loadAllProfileRecords batches inactive records into one storage read", async () => {
  const profileA = { id: "A", name: "Alpha" };
  const profileB = { id: "B", name: "Beta" };
  const profileC = { id: "C", name: "Gamma" };
  const { harness, storageCalls, sanitizeCalls } = createHarness({
    profiles: [profileA, profileB, profileC],
    activeProfile: profileB,
    records: {
      A: { id: "A", name: "Alpha stored" },
      C: { id: "C", name: "Gamma stored" }
    }
  });

  const loaded = await harness.policy.loadAllProfileRecords();

  assert.deepEqual(storageCalls, [["lia:profile:A", "lia:profile:C"]]);
  assert.equal(loaded.length, 3);
  assert.equal(loaded[0].name, "Alpha stored");
  assert.equal(loaded[1], profileB);
  assert.equal(loaded[2].name, "Gamma stored");
  assert.equal(sanitizeCalls.length, 2);
  for (const call of sanitizeCalls) {
    assert.equal(call.profileIds.size, 0);
    assert.equal(call.budget.remaining, MAX_TOTAL_UPLOADED_ASSET_BYTES);
  }
});

test("loadAllProfileRecords drops missing records without disturbing order", async () => {
  const profileA = { id: "A", name: "Alpha" };
  const profileC = { id: "C", name: "Gamma" };
  const { harness, storageCalls } = createHarness({
    profiles: [profileA, profileC],
    activeProfile: null,
    records: { C: { id: "C", name: "Gamma stored" } }
  });

  const loaded = await harness.policy.loadAllProfileRecords();

  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].id, "C");
  assert.deepEqual(storageCalls, [["lia:profile:A", "lia:profile:C"]]);
});

test("loadProfileRecord reads a single inactive record through sanitizeProfileRecord", async () => {
  const active = { id: "A", name: "Active" };
  const { harness, sanitizeCalls } = createHarness({
    profiles: [active, { id: "B", name: "Beta" }],
    activeProfile: active,
    records: { B: { id: "B", name: "Beta stored" } }
  });

  const loaded = await harness.policy.loadProfileRecord("B");

  assert.equal(loaded.id, "B");
  assert.equal(loaded.name, "Beta stored");
  assert.equal(sanitizeCalls.length, 1);
  assert.equal(sanitizeCalls[0].profileIndex, 1);
});

test("loadProfileRecord returns the active profile without a storage read", async () => {
  const active = { id: "A", name: "Active" };
  const { harness, storageCalls } = createHarness({
    profiles: [active],
    activeProfile: active,
    records: {}
  });

  const loaded = await harness.policy.loadProfileRecord("A");

  assert.equal(loaded, active);
  assert.deepEqual(storageCalls, []);
});

test("loadAllProfileRecords makes no storage read when only the active profile is loaded", async () => {
  const active = { id: "A", name: "Active" };
  const { harness, storageCalls, sanitizeCalls } = createHarness({
    profiles: [active],
    activeProfile: active,
    records: {}
  });

  const loaded = await harness.policy.loadAllProfileRecords();

  assert.equal(loaded.length, 1);
  assert.equal(loaded[0], active);
  assert.deepEqual(storageCalls, []);
  assert.equal(sanitizeCalls.length, 0);
});
