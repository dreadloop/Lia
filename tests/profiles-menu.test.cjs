const test = require("node:test");
const assert = require("node:assert/strict");
const { extractFunction } = require("./app-source-helper.cjs");

test("renderProfilesMenu does not attach per-row event listeners", () => {
  const source = extractFunction("renderProfilesMenu");
  assert.doesNotMatch(source, /row\.addEventListener/);
  assert.doesNotMatch(source, /nameBtn\.addEventListener/);
  assert.doesNotMatch(source, /renameBtn\.addEventListener/);
  assert.doesNotMatch(source, /dupBtn\.addEventListener/);
  assert.doesNotMatch(source, /deleteBtn\.addEventListener/);
  assert.doesNotMatch(source, /dragHandle\.addEventListener/);
});

test("renderProfilesMenu uses data-profile-action attributes for delegation", () => {
  const source = extractFunction("renderProfilesMenu");
  assert.match(source, /dataset\.profileAction\s*=\s*"rename"/);
  assert.match(source, /dataset\.profileAction\s*=\s*"duplicate"/);
  assert.match(source, /dataset\.profileAction\s*=\s*"delete"/);
});

test("renderProfilesMenu batches DOM inserts via DocumentFragment", () => {
  const source = extractFunction("renderProfilesMenu");
  assert.match(source, /createDocumentFragment/);
  assert.match(source, /fragment\.append/);
  assert.match(source, /profilesList\.append\(fragment\)/);
});

test("init registers delegated profiles list handlers", () => {
  // Profiling defers secondary listener bindings past the first paint.
  // Delegated profile row handlers live in bindSecondaryListeners now.
  const source = extractFunction("bindSecondaryListeners");
  assert.match(source, /profilesList\.addEventListener\("click"/);
  assert.match(source, /handleProfilesListClick/);
  assert.match(source, /profilesList\.addEventListener\("dragstart"/);
  assert.match(source, /handleProfilesListDragStart/);
  assert.match(source, /profilesList\.addEventListener\("dragend"/);
  assert.match(source, /handleProfilesListDragEnd/);
  assert.match(source, /profilesList\.addEventListener\("dragover"/);
  assert.match(source, /handleProfilesListDragOver/);
  assert.match(source, /profilesList\.addEventListener\("drop"/);
  assert.match(source, /handleProfilesListDrop/);
});

test("applySettings does NOT contain per-row profile listeners", () => {
  const source = extractFunction("applySettings");
  assert.doesNotMatch(source, /row\.addEventListener/);
  assert.doesNotMatch(source, /profilesList\.addEventListener/);
});

test("handleProfilesListClick dispatches rename via delegated handler", () => {
  const source = extractFunction("handleProfilesListClick");
  assert.match(source, /data-profile-action/);
  assert.match(source, /action === "rename"/);
  assert.match(source, /startInlineRename/);
});

test("handleProfilesListClick dispatches duplicate via delegated handler", () => {
  const source = extractFunction("handleProfilesListClick");
  assert.match(source, /action === "duplicate"/);
  assert.match(source, /void handleDuplicateProfile\(profileId\)\.catch\(reportStorageChangeError\)/);
});

test("handleProfilesListClick dispatches delete via delegated handler", () => {
  const source = extractFunction("handleProfilesListClick");
  assert.match(source, /action === "delete"/);
  assert.match(source, /openProfileDeleteDialog/);
});

test("handleProfilesListClick switches profile on row click outside actions", () => {
  const source = extractFunction("handleProfilesListClick");
  assert.match(source, /closest\("\.profile-row-actions"\)/);
  assert.match(source, /closest\("\.profile-rename-input"\)/);
  assert.match(source, /void switchProfile\(profileId\)\.catch\(reportStorageChangeError\)/);
});

test("handleProfilesListDragStart finds the row via closest", () => {
  const source = extractFunction("handleProfilesListDragStart");
  assert.match(source, /closest\("\.profile-drag-handle"\)/);
  assert.match(source, /closest\("\.profile-row"\)/);
  assert.match(source, /draggedProfileId\s*=\s*row\.dataset\.profileId/);
  assert.match(source, /effectAllowed\s*=\s*"move"/);
});

test("handleProfilesListDragEnd clears all drag classes", () => {
  const source = extractFunction("handleProfilesListDragEnd");
  assert.match(source, /draggedProfileId\s*=\s*null/);
  assert.match(source, /querySelectorAll\(".profile-row"\)/);
  assert.match(source, /classList\.remove\("dragging", "drag-over"\)/);
});

test("handleProfilesListDragOver guards and toggles drag-over", () => {
  const source = extractFunction("handleProfilesListDragOver");
  assert.match(source, /draggedProfileId\s*===\s*row\.dataset\.profileId/);
  assert.match(source, /preventDefault\(\)/);
  assert.match(source, /classList\.remove\("drag-over"\)/);
  assert.match(source, /classList\.add\("drag-over"\)/);
});

test("handleProfilesListDrop reorders on non-matching target", () => {
  const source = extractFunction("handleProfilesListDrop");
  assert.match(source, /draggedProfileId\s*!==\s*targetProfileId/);
  assert.match(source, /reorderProfiles/);
});

test("handleProfilesListDrop ignores when no drag is active", () => {
  const source = extractFunction("handleProfilesListDrop");
  assert.match(source, /!draggedProfileId/);
});
