const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

test("the shortcut editor shows each source's own field: Image's field and Monogram's character row", () => {
  const elements = { tileImageField: { hidden: false }, tileImage: { disabled: false } };
  const monogramField = { hidden: false };
  let selected = "none";
  const { policy } = loadFunctions(["updateImageSourceUI"], {
    monogramField,
    document: {
      querySelector: () => ({ value: selected }),
      getElementById: (id) => elements[id]
    }
  });
  const snapshot = () => [elements.tileImageField.hidden, elements.tileImage.disabled, monogramField.hidden];
  policy.updateImageSourceUI();
  assert.deepEqual(snapshot(), [true, true, true]);
  selected = "monogram";
  policy.updateImageSourceUI();
  assert.deepEqual(snapshot(), [true, true, false]);
  selected = "image";
  policy.updateImageSourceUI();
  assert.deepEqual(snapshot(), [false, false, true]);
});


test("when the retry button hides, focus moves to a control that can take it", () => {
  const focused = [];
  const button = (name) => ({
    name, hidden: false, disabled: false, title: "", attributes: {},
    setAttribute(key, value) { this.attributes[key] = value; },
    focus() { focused.push(name); }
  });
  const dialogIconActionButton = button("action");
  const dialogIconRetryButton = button("retry");
  const sourceRadio = { value: "none", focus: () => focused.push("source") };
  const dialogIconPreview = { dataset: { fallbackLetter: "X", refreshState: "idle", editorRemoteIconUrl: "https://example.test/icon" } };
  const context = {
    dialogIconActionButton,
    dialogIconRetryButton,
    dialogIconPreview,
    fallbackIconElements: new Set([dialogIconPreview]),
    editorLocalIcon: null,
    fields: { image: { value: "" } },
    editorMonogramFill: false,
    connectedFeaturesEnabled: () => true,
    iconUrlIsBlocked: () => false,
    document: { activeElement: dialogIconRetryButton, querySelector: () => sourceRadio }
  };
  const { policy } = loadFunctions(["syncEditorIconAction"], context);

  // With Fill off, the color button is hidden, so the icon source takes focus.
  policy.syncEditorIconAction();
  assert.equal(dialogIconRetryButton.hidden, true);
  assert.equal(dialogIconActionButton.hidden, true);
  assert.deepEqual(focused, ["source"]);

  // With Fill on, the color button takes it, as before.
  focused.length = 0;
  dialogIconRetryButton.hidden = false;
  context.document.activeElement = dialogIconRetryButton;
  const withFill = loadFunctions(["syncEditorIconAction"], { ...context, editorMonogramFill: true });
  withFill.policy.syncEditorIconAction();
  assert.equal(dialogIconActionButton.hidden, false);
  assert.deepEqual(focused, ["action"]);
});
