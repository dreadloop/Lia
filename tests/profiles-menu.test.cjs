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
  assert.match(source, /closest\("\.profile-rename-field"\)/);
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

test("handleProfilesListClick stops propagation so delegated rename/duplicate/delete does not close the menu", () => {
  // Delegated action buttons detach their target via startInlineRename/re-render,
  // so handleDocumentClick would see a detached target and close the profiles flyout
  // if the delegated click propagated. See 3d49509.
  const source = extractFunction("handleProfilesListClick");
  // Must remain inside the actionBtn branch before the early return.
  assert.match(source, /data-profile-action[\s\S]*event\.stopPropagation\(\)[\s\S]*return;/);
  assert.match(source, /openProfileDeleteDialog[\s\S]*event\.stopPropagation\(\)/);
});

test("renderProfilesMenu re-anchors the flyout after DOM mutations so it stays at controlBar.left - gap", () => {
  // Width expands/contracts during rename; without repositioning the right edge
  // shunts under the control bar or leaves a gap. See 3d49509.
  const source = extractFunction("renderProfilesMenu");
  assert.match(source, /profilesList\.append\(fragment\)[\s\S]*positionControlFlyout\(profilesMenu\)/);
  // Ensure the reposition is not only in toggleProfilesMenu but in the render path itself.
  assert.match(source, /positionControlFlyout\(profilesMenu\)/);
});

test("startInlineRename re-anchors the flyout after replacing the name button with the rename field", () => {
  const source = extractFunction("startInlineRename");
  assert.match(source, /nameBtn\.replaceWith\(field\)[\s\S]*positionControlFlyout\(profilesMenu\)/);
  // Focus must occur after repositioning so measurement uses the expanded width.
  assert.match(source, /positionControlFlyout\(profilesMenu\)[\s\S]*input\.focus\(\)/);
});
