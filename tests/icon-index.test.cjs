const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

function indexHarness(state = {}) {
  return loadFunctions([
    "indexRemoteIconElement",
    "unindexRemoteIconElement",
    "setRemoteIconUrl",
    "clearRemoteIconUrl",
    "preserveOrRevokeEvictedIconObjectUrl",
    "activeRemoteIconUrls",
    "visibleRemoteIconUrls"
  ], {
    state,
    isHttpUrl: (value) => /^https?:\/\//.test(value),
    URL: {
      revokeObjectURL: (objectUrl) => {
        state.revokedObjectUrls.push(objectUrl);
      }
    }
  });
}

function element(dataset = {}) {
  const el = { dataset: { ...dataset }, isConnected: true };
  el.closest = (selector) => {
    if (selector === "dialog") return el.dialog || null;
    if (selector === ".tile") return el.inTile ? {} : null;
    return null;
  };
  return el;
}

test("setRemoteIconUrl indexes the element under its URL", () => {
  const state = { remoteIconElements: new Map(), revokedObjectUrls: [] };
  const harness = indexHarness(state);
  const icon = element();
  harness.policy.setRemoteIconUrl(icon, "https://a.example/icon.png");

  assert.equal(icon.dataset.remoteIconUrl, "https://a.example/icon.png");
  assert.deepEqual([...state.remoteIconElements.get("https://a.example/icon.png")], [icon]);
});

test("assigning the same URL again is idempotent", () => {
  const state = { remoteIconElements: new Map(), revokedObjectUrls: [] };
  const harness = indexHarness(state);
  const icon = element();
  harness.policy.setRemoteIconUrl(icon, "https://a.example/icon.png");
  harness.policy.setRemoteIconUrl(icon, "https://a.example/icon.png");

  assert.equal(state.remoteIconElements.get("https://a.example/icon.png").size, 1);
});

test("reassigning a URL moves the element between index keys", () => {
  const state = { remoteIconElements: new Map(), revokedObjectUrls: [] };
  const harness = indexHarness(state);
  const icon = element();
  harness.policy.setRemoteIconUrl(icon, "https://a.example/icon.png");
  harness.policy.setRemoteIconUrl(icon, "https://b.example/icon.png");

  assert.equal(state.remoteIconElements.has("https://a.example/icon.png"), false);
  assert.deepEqual([...state.remoteIconElements.get("https://b.example/icon.png")], [icon]);
});

test("clearRemoteIconUrl drops the element and removes the key when it was last", () => {
  const state = { remoteIconElements: new Map(), revokedObjectUrls: [] };
  const harness = indexHarness(state);
  const first = element();
  const second = element();
  harness.policy.setRemoteIconUrl(first, "https://a.example/icon.png");
  harness.policy.setRemoteIconUrl(second, "https://a.example/icon.png");

  harness.policy.clearRemoteIconUrl(first);
  assert.equal(state.remoteIconElements.get("https://a.example/icon.png").size, 1);
  assert.equal(first.dataset.remoteIconUrl, undefined);

  harness.policy.clearRemoteIconUrl(second);
  assert.equal(state.remoteIconElements.has("https://a.example/icon.png"), false);
});

test("a shared URL keeps working for the remaining element after one clears", () => {
  const state = {
    remoteIconElements: new Map(),
    activeIconViewUrls: new Set(),
    iconViewGeneration: 0,
    tiles: [],
    revokedObjectUrls: []
  };
  const harness = indexHarness(state);
  const openPreview = element();
  openPreview.dialog = { open: true };
  const closedPreview = element();
  closedPreview.dialog = { open: false };
  const url = "https://preview.example/icon.png";
  harness.policy.setRemoteIconUrl(openPreview, url);
  harness.policy.setRemoteIconUrl(closedPreview, url);
  harness.policy.clearRemoteIconUrl(closedPreview);

  const visible = harness.policy.visibleRemoteIconUrls();
  assert.ok(visible.has(url));
  assert.deepEqual([...state.remoteIconElements.get(url)], [openPreview]);
});

test("preserveOrRevoke moves a visible URL to transient and revokes an invisible one", () => {
  const state = { remoteIconElements: new Map(), transientIconObjectUrls: new Map(), revokedObjectUrls: [] };
  const harness = indexHarness(state);
  const visibleUrl = "https://visible.example/icon.png";
  const hiddenUrl = "https://hidden.example/icon.png";
  const visibleElement = element();
  visibleElement.dialog = { open: true };
  const stateWithElements = {
    ...state,
    remoteIconElements: (() => {
      const map = new Map();
      map.set(visibleUrl, new Set([visibleElement]));
      return map;
    })(),
    tiles: []
  };
  const visibleHarness = indexHarness(stateWithElements);

  visibleHarness.policy.preserveOrRevokeEvictedIconObjectUrl(visibleUrl, { objectUrl: "blob:visible" });
  assert.equal(stateWithElements.transientIconObjectUrls.get(visibleUrl), "blob:visible");
  assert.deepEqual(stateWithElements.revokedObjectUrls, []);

  visibleHarness.policy.preserveOrRevokeEvictedIconObjectUrl(hiddenUrl, { objectUrl: "blob:hidden" });
  assert.equal(stateWithElements.transientIconObjectUrls.has(hiddenUrl), false);
  assert.deepEqual(stateWithElements.revokedObjectUrls, ["blob:hidden"]);
});

test("preserveOrRevoke honors an explicitly passed visible set without scanning", () => {
  const state = { remoteIconElements: new Map(), transientIconObjectUrls: new Map(), revokedObjectUrls: [] };
  const harness = indexHarness(state);
  const visible = new Set(["https://kept.example/icon.png"]);

  harness.policy.preserveOrRevokeEvictedIconObjectUrl(
    "https://kept.example/icon.png",
    { objectUrl: "blob:kept" },
    visible
  );
  assert.equal(state.transientIconObjectUrls.get("https://kept.example/icon.png"), "blob:kept");
  assert.deepEqual(state.revokedObjectUrls, []);
});

test("preserveOrRevoke is a no-op for entries without an object URL", () => {
  const state = { remoteIconElements: new Map(), transientIconObjectUrls: new Map(), revokedObjectUrls: [] };
  const harness = indexHarness(state);
  harness.policy.preserveOrRevokeEvictedIconObjectUrl(
    "https://empty.example/icon.png",
    { byteSize: 10 },
    new Set(["https://empty.example/icon.png"])
  );
  assert.equal(state.transientIconObjectUrls.size, 0);
  assert.deepEqual(state.revokedObjectUrls, []);
});
