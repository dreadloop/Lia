const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");
const { searchWidgetUrl } = require("../search-policy.js");

function keyboardEvent(overrides = {}) {
  return {
    key: "Enter", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false,
    isComposing: false, repeat: false, defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; },
    ...overrides
  };
}

function harness(overrides = {}) {
  const created = [];
  const assigned = [];
  const alerts = [];
  let disclosures = 0;
  const context = loadFunctions([
    "isSearchNewTabShortcut", "handleSearchSubmitKeydown", "handleSearchSubmit"
  ], {
    navigator: { userAgentData: { platform: "macOS" }, platform: "MacIntel" },
    state: { searchSelectionSaving: false, searchWidget: { mode: "search" } },
    searchInput: { value: "Keep & reuse this draft" },
    searchWidgetUrl,
    connectedFeaturesEnabled: () => true,
    showConnectedFeaturesDialog: () => { disclosures += 1; },
    chrome: { tabs: { create: async (options) => { created.push({ ...options }); } } },
    window: { location: { assign: (url) => assigned.push(url) } },
    alert: (message) => alerts.push(message),
    ...overrides
  });
  return { context, created, assigned, alerts, disclosures: () => disclosures };
}

for (const platform of ["macOS", "MacIntel", "Windows", "Linux x86_64"]) {
  test(`${platform} uses its primary modifier for one background submission`, async () => {
    const mac = /mac/i.test(platform);
    const { context, created, assigned } = harness({ navigator: { platform } });
    const event = keyboardEvent({ metaKey: mac, ctrlKey: !mac });
    await context.policy.handleSearchSubmitKeydown(event);
    assert.equal(event.defaultPrevented, true);
    assert.deepEqual(created, [{
      url: "https://duckduckgo.com/?q=Keep%20%26%20reuse%20this%20draft", active: false
    }]);
    assert.deepEqual(assigned, []);
    assert.equal(context.searchInput.value, "Keep & reuse this draft");
  });
}

test("the user-agent platform takes precedence over the legacy platform", async () => {
  const { context, created } = harness({
    navigator: { userAgentData: { platform: "Windows" }, platform: "MacIntel" }
  });
  await context.policy.handleSearchSubmitKeydown(keyboardEvent({ metaKey: false, ctrlKey: true }));
  assert.equal(created.length, 1);
});

test("ordinary Enter remains a current-tab form submission", async () => {
  const { context, created, assigned } = harness();
  const event = keyboardEvent({ metaKey: false });
  await context.policy.handleSearchSubmitKeydown(event);
  assert.equal(event.defaultPrevented, false);
  await context.policy.handleSearchSubmit(event);
  assert.equal(assigned.length, 1);
  assert.equal(created.length, 0);
});

test("other keys, wrong or mixed modifiers, and handled events do not open tabs", async () => {
  for (const overrides of [
    { key: "a" }, { metaKey: false, ctrlKey: true }, { ctrlKey: true },
    { altKey: true }, { shiftKey: true }, { getModifierState: () => true },
    { defaultPrevented: true }
  ]) {
    const { context, created, assigned } = harness();
    const event = keyboardEvent(overrides);
    await context.policy.handleSearchSubmitKeydown(event);
    assert.equal(event.defaultPrevented, Boolean(overrides.defaultPrevented));
    assert.equal(created.length, 0);
    assert.equal(assigned.length, 0);
  }
});

test("modified composition and repeated Enter are cancelled while plain Enter stays native", async () => {
  for (const metaKey of [true, false]) {
    for (const overrides of [{ isComposing: true }, { keyCode: 229 }, { repeat: true }]) {
      const { context, created, assigned } = harness();
      const event = keyboardEvent({ metaKey, ...overrides });
      await context.policy.handleSearchSubmitKeydown(event);
      assert.equal(event.defaultPrevented, metaKey);
      assert.equal(created.length, 0);
      assert.equal(assigned.length, 0);
    }
  }
});

test("empty queries do not create tabs", async () => {
  const { context, created } = harness({ searchInput: { value: "   " } });
  await context.policy.handleSearchSubmitKeydown(keyboardEvent());
  assert.equal(created.length, 0);
});

for (const outcome of ["committed", "uncommitted", "failed", "revoked"]) {
  test(`background submission respects an in-flight selection save (${outcome})`, async () => {
    let resolve;
    let reject;
    let accepted = true;
    const pending = new Promise((res, rej) => { resolve = res; reject = rej; });
    const { context, created, assigned } = harness({
      state: { searchSelectionSaving: true, searchWidget: { mode: "search" } },
      searchSelectionChangeOperation: pending,
      connectedFeaturesEnabled: () => accepted
    });
    const event = keyboardEvent();
    const submission = context.policy.handleSearchSubmitKeydown(event);
    assert.equal(event.defaultPrevented, true);
    assert.equal(created.length, 0);
    context.state.searchWidget = { mode: "chat", chatbot: "custom",
      customChatbotName: "Assistant", customChatbotUrl: "https://assistant.example/?q=%s" };
    if (outcome === "revoked") accepted = false;
    if (outcome === "failed") reject(new Error("storage unavailable"));
    else resolve(outcome !== "uncommitted");
    await submission;
    assert.deepEqual(created, outcome === "committed" ? [{
      url: "https://assistant.example/?q=Keep%20%26%20reuse%20this%20draft", active: false
    }] : []);
    assert.equal(assigned.length, 0);
    assert.equal(context.searchInput.value, "Keep & reuse this draft");
  });
}

test("local-only submission shows disclosure and does not create a tab", async () => {
  const { context, created, disclosures } = harness({ connectedFeaturesEnabled: () => false });
  await context.policy.handleSearchSubmitKeydown(keyboardEvent());
  assert.equal(disclosures(), 1);
  assert.equal(created.length, 0);
});

test("tab-creation failure offers recovery without navigating or losing the draft", async () => {
  const { context, assigned, alerts } = harness({
    chrome: { tabs: { create: async () => { throw new Error("tab unavailable"); } } }
  });
  await context.policy.handleSearchSubmitKeydown(keyboardEvent());
  assert.equal(assigned.length, 0);
  assert.equal(context.searchInput.value, "Keep & reuse this draft");
  assert.deepEqual(alerts, ["Lia could not open a new tab. Try again or press Enter to open here."]);
});
