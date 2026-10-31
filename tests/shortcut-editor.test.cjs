const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");

test("the shortcut editor shows only the field for the selected icon source", () => {
  const elements = {
    imageInputUrlContainer: { hidden: false }, imageInputUploadContainer: { hidden: false },
    tileImage: { disabled: false }, tileFile: { disabled: false }
  };
  let selected = "none";
  const { policy } = loadFunctions(["updateImageSourceUI"], {
    document: {
      querySelector: () => ({ value: selected }),
      getElementById: (id) => elements[id]
    }
  });
  const snapshot = () => [
    elements.imageInputUrlContainer.hidden, elements.tileImage.disabled,
    elements.imageInputUploadContainer.hidden, elements.tileFile.disabled
  ];
  policy.updateImageSourceUI();
  assert.deepEqual(snapshot(), [true, true, true, true]);
  selected = "url";
  policy.updateImageSourceUI();
  assert.deepEqual(snapshot(), [false, false, true, true]);
  selected = "upload";
  policy.updateImageSourceUI();
  assert.deepEqual(snapshot(), [true, true, false, false]);
});
