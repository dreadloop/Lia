const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");
const { FakeElement, createFakeDocument } = require("./fake-dom.cjs");

const DELEGATED_FUNCTIONS = [
  "renderProfilesMenu", "profileDisplayName", "handleProfilesListClick", "handleProfilesListDragStart",
  "handleProfilesListDragEnd", "handleProfilesListDragOver", "handleProfilesListDrop"
];

// Builds the profiles flyout on a fake DOM and runs the real render and
// delegated handlers against it. Collaborators outside the menu are recorded.
function menuHarness({ profileCount = 3, activeIndex = 0, functions = DELEGATED_FUNCTIONS, overrides = {} } = {}) {
  const profilesMenu = new FakeElement("div");
  const profilesList = new FakeElement("div");
  const addProfileButton = new FakeElement("button");
  profilesMenu.isDocumentRoot = true;
  profilesMenu.append(profilesList, addProfileButton);
  const profiles = Array.from({ length: profileCount }, (_, index) => ({ id: `p${index + 1}`, name: `Profile ${index + 1}` }));
  const calls = {
    appends: [], fragments: 0, positioned: [], renamed: [], duplicated: [], deleted: [],
    switched: [], reordered: [], reported: []
  };
  const originalAppend = profilesList.append.bind(profilesList);
  profilesList.append = (...nodes) => { calls.appends.push(nodes.length); originalAppend(...nodes); };
  const fakeDocument = createFakeDocument();
  const document = {
    createElement: fakeDocument.createElement,
    createDocumentFragment: () => { calls.fragments += 1; return fakeDocument.createDocumentFragment(); }
  };
  const failure = (name) => (overrides.failures && overrides.failures[name]) || null;
  const settle = (name, record) => async (...args) => {
    record(...args);
    if (failure(name)) throw failure(name);
  };
  const context = {
    state: { profiles, activeProfileId: profiles[activeIndex].id },
    MAX_PROFILES: 5, document, profilesMenu, profilesList, addProfileButton, draggedProfileId: null,
    updateProfileSwitcher() {},
    positionControlFlyout: (menu) => calls.positioned.push({ menu, rows: profilesList.children.length }),
    startInlineRename: (row, profile) => calls.renamed.push({ row, profile }),
    handleDuplicateProfile: settle("duplicate", (id) => calls.duplicated.push(id)),
    openProfileDeleteDialog: (id, event, button) => calls.deleted.push({ id, event, button }),
    switchProfile: settle("switch", (id) => calls.switched.push(id)),
    reorderProfiles: settle("reorder", (from, to) => calls.reordered.push([from, to])),
    reportStorageChangeError: (error) => calls.reported.push(error),
    ...overrides.context
  };
  const sandbox = loadFunctions(functions, context);
  const rows = () => profilesList.children;
  const row = (index) => rows()[index];
  const button = (index, action) => row(index).querySelector(`[data-profile-action="${action}"]`);
  const event = (target, extra = {}) => {
    const result = { target, stopped: 0, prevented: 0, ...extra };
    result.stopPropagation = () => { result.stopped += 1; };
    result.preventDefault = () => { result.prevented += 1; };
    return result;
  };
  return { sandbox, policy: sandbox.policy, profilesMenu, profilesList, addProfileButton, profiles, calls, rows, row, button, event };
}

const settled = () => new Promise((resolve) => setImmediate(resolve));

test("rendering builds rows without any per-row listeners", () => {
  const h = menuHarness();
  h.policy.renderProfilesMenu();
  assert.equal(h.rows().length, 3);
  const withListeners = h.profilesList.descendants().filter((node) => node.listeners.length);
  assert.deepEqual(withListeners, []);
  assert.deepEqual(h.profilesList.listeners, []);
});

test("rendering tags each row's actions for delegation and follows the profile limits", () => {
  const actionsOf = (h, index) => h.row(index).querySelectorAll("[data-profile-action]").map((node) => node.dataset.profileAction);
  const draggable = (h, index) => Boolean(h.row(index).querySelector(".profile-drag-handle"));

  const several = menuHarness({ profileCount: 3, activeIndex: 1 });
  several.policy.renderProfilesMenu();
  assert.deepEqual(actionsOf(several, 0), ["rename", "duplicate", "delete"]);
  assert.equal(draggable(several, 0), true);
  assert.deepEqual(several.rows().map((node) => node.dataset.profileId), ["p1", "p2", "p3"]);
  assert.equal(several.row(1).classList.contains("active"), true);
  assert.equal(several.row(1).querySelector(".profile-row-name").getAttribute("aria-current"), "true");
  assert.equal(several.row(0).querySelector(".profile-row-name").getAttribute("aria-current"), null);

  const only = menuHarness({ profileCount: 1 });
  only.policy.renderProfilesMenu();
  assert.deepEqual(actionsOf(only, 0), ["rename", "duplicate"]);
  assert.equal(draggable(only, 0), false);

  const full = menuHarness({ profileCount: 5 });
  full.policy.renderProfilesMenu();
  assert.deepEqual(actionsOf(full, 0), ["rename", "delete"]);
  assert.equal(full.addProfileButton.disabled, true);
  assert.equal(full.profilesMenu.querySelector(".profiles-limit-note") !== null, true);
});

test("with two or more profiles each name button announces its Option/Alt number", () => {
  const shortcutsOf = (h) => h.rows().map((node) => node.querySelector(".profile-row-name").getAttribute("aria-keyshortcuts"));

  const several = menuHarness({ profileCount: 3 });
  several.policy.renderProfilesMenu();
  assert.deepEqual(shortcutsOf(several), ["Alt+1", "Alt+2", "Alt+3"]);
  // Nothing visible is added to the row.
  assert.deepEqual(several.row(0).children.map((node) => node.className), ["profile-row-name", "profile-row-actions"]);

  const only = menuHarness({ profileCount: 1 });
  only.policy.renderProfilesMenu();
  assert.deepEqual(shortcutsOf(only), [null]);
});

test("rendering replaces the rows with one batched insert", () => {
  const h = menuHarness();
  h.policy.renderProfilesMenu();
  h.profiles.pop();
  h.policy.renderProfilesMenu();
  assert.equal(h.rows().length, 2);
  assert.deepEqual(h.calls.appends, [1, 1], "each render hands the list a single fragment");
  assert.equal(h.calls.fragments, 2);
});

test("a hidden menu does not render its rows", () => {
  const h = menuHarness();
  h.profilesMenu.hidden = true;
  h.policy.renderProfilesMenu();
  assert.equal(h.rows().length, 0);
  assert.deepEqual(h.calls.positioned, []);
});

test("rendering re-anchors the flyout after the rows exist", () => {
  const h = menuHarness();
  h.policy.renderProfilesMenu();
  assert.equal(h.calls.positioned.length, 1);
  assert.equal(h.calls.positioned[0].menu, h.profilesMenu);
  assert.equal(h.calls.positioned[0].rows, 3, "the flyout is measured with its new rows in place");
});

test("clicking a row's rename button starts an inline rename", () => {
  const h = menuHarness();
  h.policy.renderProfilesMenu();
  const click = h.event(h.button(1, "rename"));
  h.policy.handleProfilesListClick(click);
  assert.equal(h.calls.renamed.length, 1);
  assert.equal(h.calls.renamed[0].row, h.row(1));
  assert.equal(h.calls.renamed[0].profile, h.profiles[1]);
  assert.deepEqual(h.calls.switched, []);
});

test("clicking a row's duplicate button duplicates that profile and reports a failure", async () => {
  const failure = new Error("duplicate failed");
  const h = menuHarness({ overrides: { failures: { duplicate: failure } } });
  h.policy.renderProfilesMenu();
  h.policy.handleProfilesListClick(h.event(h.button(2, "duplicate")));
  await settled();
  assert.deepEqual(h.calls.duplicated, ["p3"]);
  assert.deepEqual(h.calls.reported, [failure]);
  assert.deepEqual(h.calls.switched, []);
});

test("clicking a row's delete button opens the delete dialog with that profile", () => {
  const h = menuHarness();
  h.policy.renderProfilesMenu();
  const target = h.button(0, "delete");
  const click = h.event(target);
  h.policy.handleProfilesListClick(click);
  assert.equal(h.calls.deleted.length, 1);
  assert.equal(h.calls.deleted[0].id, "p1");
  assert.equal(h.calls.deleted[0].event, click);
  assert.equal(h.calls.deleted[0].button, target);
  assert.deepEqual(h.calls.switched, []);
});

test("clicking a row outside its actions switches to it and reports a failure", async () => {
  const failure = new Error("switch failed");
  const h = menuHarness({ overrides: { failures: { switch: failure } } });
  h.policy.renderProfilesMenu();
  h.policy.handleProfilesListClick(h.event(h.row(1).querySelector(".profile-row-name")));
  h.policy.handleProfilesListClick(h.event(h.row(2)));
  await settled();
  assert.deepEqual(h.calls.switched, ["p2", "p3"]);
  assert.deepEqual(h.calls.reported, [failure, failure]);
});

test("clicks in the action strip, the rename field, or empty space switch nothing", () => {
  const h = menuHarness();
  h.policy.renderProfilesMenu();
  const field = new FakeElement("span");
  field.className = "profile-rename-field";
  const input = new FakeElement("input");
  field.append(input);
  h.row(0).append(field);
  for (const target of [h.row(0).querySelector(".profile-row-actions"), h.button(0, "rename").parentNode, input, h.profilesList]) {
    h.policy.handleProfilesListClick(h.event(target));
  }
  assert.deepEqual(h.calls.switched, []);
  assert.deepEqual(h.calls.renamed, []);
});

test("delegated action clicks stop propagation so the document handler cannot close the menu", () => {
  const h = menuHarness();
  h.policy.renderProfilesMenu();
  const clicks = ["rename", "duplicate", "delete"].map((action) => h.event(h.button(0, action)));
  for (const click of clicks) h.policy.handleProfilesListClick(click);
  assert.deepEqual(clicks.map((click) => click.stopped), [1, 1, 1]);
  const rowClick = h.event(h.row(1));
  h.policy.handleProfilesListClick(rowClick);
  assert.equal(rowClick.stopped, 0, "row-level clicks still reach the document handler");
});

test("dragging a row's handle marks the row and records the dragged profile", () => {
  const h = menuHarness();
  h.policy.renderProfilesMenu();
  const dataTransfer = { setData(type, value) { this.data = [type, value]; } };
  h.policy.handleProfilesListDragStart(h.event(h.row(1).querySelector(".profile-drag-handle"), { dataTransfer }));
  assert.equal(h.sandbox.draggedProfileId, "p2");
  assert.equal(h.row(1).classList.contains("dragging"), true);
  assert.equal(dataTransfer.effectAllowed, "move");
  assert.deepEqual(dataTransfer.data, ["text/plain", "p2"]);
});

test("dragging from anywhere but a row's handle starts nothing", () => {
  const h = menuHarness();
  h.policy.renderProfilesMenu();
  h.policy.handleProfilesListDragStart(h.event(h.row(1).querySelector(".profile-row-name")));
  h.policy.handleProfilesListDragStart(h.event(h.profilesList));
  assert.equal(h.sandbox.draggedProfileId, null);
  assert.equal(h.row(1).classList.contains("dragging"), false);
});

test("ending a drag clears the dragged profile and every drag class", () => {
  const h = menuHarness();
  h.policy.renderProfilesMenu();
  h.sandbox.draggedProfileId = "p1";
  h.row(0).classList.add("dragging");
  h.row(1).classList.add("drag-over");
  h.row(2).classList.add("dragging", "drag-over");
  h.policy.handleProfilesListDragEnd();
  assert.equal(h.sandbox.draggedProfileId, null);
  assert.deepEqual(h.rows().map((node) => node.className), ["profile-row active", "profile-row", "profile-row"]);
});

test("dragging over another row accepts the drop and highlights only that row", () => {
  const h = menuHarness();
  h.policy.renderProfilesMenu();
  h.sandbox.draggedProfileId = "p1";
  const over = (index) => {
    const dataTransfer = {};
    const hover = h.event(h.row(index).querySelector(".profile-row-name"), { dataTransfer });
    h.policy.handleProfilesListDragOver(hover);
    return { hover, dataTransfer };
  };
  const first = over(1);
  assert.equal(first.hover.prevented, 1);
  assert.equal(first.dataTransfer.dropEffect, "move");
  over(2);
  assert.deepEqual(h.rows().map((node) => node.classList.contains("drag-over")), [false, false, true]);
});

test("dragging over the dragged row, outside the rows, or with no drag is ignored", () => {
  const h = menuHarness();
  h.policy.renderProfilesMenu();
  h.sandbox.draggedProfileId = "p1";
  const ignored = [h.event(h.row(0), { dataTransfer: {} }), h.event(h.profilesList, { dataTransfer: {} })];
  h.sandbox.draggedProfileId = null;
  ignored.push(h.event(h.row(1), { dataTransfer: {} }));
  h.sandbox.draggedProfileId = "p1";
  h.policy.handleProfilesListDragOver(ignored[0]);
  h.policy.handleProfilesListDragOver(ignored[1]);
  h.sandbox.draggedProfileId = null;
  h.policy.handleProfilesListDragOver(ignored[2]);
  assert.deepEqual(ignored.map((hover) => hover.prevented), [0, 0, 0]);
  assert.equal(h.rows().some((node) => node.classList.contains("drag-over")), false);
});

test("dropping on another row reorders the profiles and reports a failure", async () => {
  const failure = new Error("reorder failed");
  const h = menuHarness({ overrides: { failures: { reorder: failure } } });
  h.policy.renderProfilesMenu();
  h.sandbox.draggedProfileId = "p1";
  h.row(2).classList.add("drag-over");
  const drop = h.event(h.row(2).querySelector(".profile-row-name"));
  h.policy.handleProfilesListDrop(drop);
  await settled();
  assert.equal(drop.prevented, 1);
  assert.equal(h.row(2).classList.contains("drag-over"), false);
  assert.deepEqual(h.calls.reordered, [["p1", "p3"]]);
  assert.deepEqual(h.calls.reported, [failure]);
});

test("dropping a profile on its own row reorders nothing", () => {
  const h = menuHarness();
  h.policy.renderProfilesMenu();
  h.sandbox.draggedProfileId = "p2";
  h.policy.handleProfilesListDrop(h.event(h.row(1)));
  assert.deepEqual(h.calls.reordered, []);
});

test("a drop with no drag in progress is ignored", () => {
  const h = menuHarness();
  h.policy.renderProfilesMenu();
  h.row(1).classList.add("drag-over");
  const drop = h.event(h.row(1));
  h.policy.handleProfilesListDrop(drop);
  assert.equal(drop.prevented, 0);
  assert.deepEqual(h.calls.reordered, []);
  assert.equal(h.row(1).classList.contains("drag-over"), true);
});

test("starting a rename swaps in the field, re-anchors the flyout, then focuses the input", () => {
  const events = [];
  const h = menuHarness({ functions: ["renderProfilesMenu", "startInlineRename", "profileDisplayName"] });
  h.policy.renderProfilesMenu();
  const row = h.row(1);
  const nameBtn = row.querySelector(".profile-row-name");
  const document = h.sandbox.document;
  const createElement = document.createElement;
  document.createElement = (tag) => {
    const element = createElement(tag);
    if (tag === "input") element.focus = () => events.push("focus");
    return element;
  };
  h.sandbox.positionControlFlyout = () => events.push({
    nameButtonAttached: nameBtn.parentNode !== null,
    fieldAttached: row.querySelector(".profile-rename-input")?.closest(".profile-rename-field") != null
  });
  h.policy.startInlineRename(row, h.profiles[1]);
  assert.deepEqual(JSON.parse(JSON.stringify(events)), [{ nameButtonAttached: false, fieldAttached: true }, "focus"]);
  assert.equal(row.querySelector(".profile-rename-input").value, "Profile 2");
});

test("an unnamed profile shows its place everywhere in the menu and follows it", () => {
  const h = menuHarness();
  Object.assign(h.profiles[1], { name: "Profile 9", unnamed: true });
  h.policy.renderProfilesMenu();
  const labels = () => [...h.row(1).querySelectorAll("button")].map((button) => button.getAttribute("aria-label")).filter(Boolean);
  assert.equal(h.row(1).querySelector(".profile-row-name").textContent, "Profile 2");
  assert.ok(labels().length >= 3);
  assert.ok(labels().every((label) => label.includes("Profile 2")), labels().join());
  h.profiles.reverse();
  h.policy.renderProfilesMenu();
  const index = h.profiles.findIndex((profile) => profile.unnamed);
  assert.equal(h.row(index).querySelector(".profile-row-name").textContent, `Profile ${index + 1}`);
});

test("renaming an unnamed profile starts empty with its shown name as the placeholder", () => {
  const h = menuHarness({ functions: ["renderProfilesMenu", "startInlineRename", "profileDisplayName"] });
  Object.assign(h.profiles[1], { name: "Profile 9", unnamed: true });
  h.policy.renderProfilesMenu();
  h.policy.startInlineRename(h.row(1), h.profiles[1]);
  const input = h.row(1).querySelector(".profile-rename-input");
  assert.equal(input.value || "", "");
  assert.equal(input.placeholder, "Profile 2");
});
