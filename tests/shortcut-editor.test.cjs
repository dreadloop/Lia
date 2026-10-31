const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

test("the shortcut editor shows the image field only for the Image icon source", () => {
  const elements = { tileImageField: { hidden: false }, tileImage: { disabled: false } };
  let selected = "none";
  const { policy } = loadFunctions(["updateImageSourceUI"], {
    document: {
      querySelector: () => ({ value: selected }),
      getElementById: (id) => elements[id]
    }
  });
  const snapshot = () => [elements.tileImageField.hidden, elements.tileImage.disabled];
  policy.updateImageSourceUI();
  assert.deepEqual(snapshot(), [true, true]);
  selected = "monogram";
  policy.updateImageSourceUI();
  assert.deepEqual(snapshot(), [true, true]);
  selected = "image";
  policy.updateImageSourceUI();
  assert.deepEqual(snapshot(), [false, false]);
});

