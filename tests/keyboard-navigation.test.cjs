const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { appSource, loadFunctions, readSource: read } = require("./app-source-helper.cjs");

const htmlSource = fs.readFileSync(path.join(__dirname, "../newtab.html"), "utf8");

const document = { activeElement: null };

function createElement(id) {
  return {
    id,
    parentElement: null,
    contains(node) { return node === this; },
    focus() { document.activeElement = this; },
    get nextElementSibling() {
      if (!this.parentElement) return null;
      const index = this.parentElement.children.indexOf(this);
      return this.parentElement.children[index + 1] || null;
    }
  };
}

function createList(elements) {
  const list = {
    children: [],
    get firstElementChild() {
      return this.children[0] || null;
    },
    insertBefore(element, reference) {
      // As in a browser, taking a node out of the document drops its focus.
      if (document.activeElement === element) document.activeElement = null;
      const oldIndex = this.children.indexOf(element);
      if (oldIndex >= 0) this.children.splice(oldIndex, 1);
      const referenceIndex = reference ? this.children.indexOf(reference) : -1;
      this.children.splice(referenceIndex >= 0 ? referenceIndex : this.children.length, 0, element);
      element.parentElement = this;
    }
  };
  for (const element of elements) list.insertBefore(element, null);
  return list;
}

test("the page establishes native search, Notes, control-bar, then shortcut-list order", () => {
  assert.doesNotMatch(htmlSource, /tabindex\s*=\s*["'][1-9]/i);
  assert.match(htmlSource, /id="searchInput"[\s\S]*id="searchModeButton"[\s\S]*id="chatModeButton"[\s\S]*id="searchConfigButton"/);
  assert.match(htmlSource, /id="searchWidget"[\s\S]*id="notesInput"[\s\S]*id="notesConfigButton"[\s\S]*id="shortcutList"/);
  assert.match(appSource, /grid\.insertBefore\(controlBar, shortcutList\)/);
});

test("shortcut reconciliation uses row-major order and retains existing nodes", () => {
  const state = {
    tiles: [
      { id: "late", x: 4, y: 2 },
      { id: "right", x: 3, y: 0 },
      { id: "left", x: 1, y: 0 }
    ]
  };
  const late = createElement("late");
  const right = createElement("right");
  const left = createElement("left");
  const shortcutList = createList([late, right, left]);
  const tileElements = new Map([["late", late], ["right", right], ["left", left]]);
  const harness = loadFunctions(["compareTileReadingOrder", "reconcileTileDomOrder"], {
    state,
    shortcutList,
    tileElements,
    document
  });

  harness.policy.reconcileTileDomOrder();
  assert.deepEqual(shortcutList.children, [left, right, late]);
  assert.equal(shortcutList.children[0], left);

  state.tiles = [
    { id: "late", x: 0, y: 0 },
    { id: "right", x: 1, y: 1 },
    { id: "left", x: 2, y: 1 }
  ];
  late.focus();
  harness.policy.reconcileTileDomOrder();
  assert.equal(document.activeElement, late, "a shortcut that moves up in the order keeps its focus");
  assert.deepEqual(shortcutList.children, [late, right, left]);
  assert.equal(shortcutList.children[0], late);
});

// Glass flyouts must stay outside the control bar's backdrop root; the Tab
// order fix in handleControlFlyoutTab depends on this placement.
test("flyouts stay at the end of the body", () => {
  assert.match(appSource, /document\.body\.append\(settingsMenu, profilesMenu, widgetsMenu\)/);
});

test("profile controls expose current state and semantic icon choices", () => {
  const source = read("app.js");
  assert.match(source, /setAttribute\("aria-current", "true"\)/);
  assert.match(read("newtab.html"), /<fieldset class="field-group">\s*<legend>Icon<\/legend>/);
});
