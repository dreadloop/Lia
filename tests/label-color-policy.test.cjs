const test = require("node:test");
const assert = require("node:assert/strict");
const { loadFunctions } = require("./app-source-helper.cjs");
const {
  DARK_LABEL_COLOR,
  LIGHT_LABEL_COLOR,
  sanitizeLabelColorMode,
  sanitizeLabelCustomColor,
  resolveLabelColor,
  higherContrastLabelColor
} = require("../label-color-policy.js");

test("label color settings sanitize unknown modes and malformed custom colors", () => {
  assert.equal(sanitizeLabelColorMode("white"), "white");
  assert.equal(sanitizeLabelColorMode("sepia"), "auto");
  assert.equal(sanitizeLabelCustomColor("#A1B2C3"), "#a1b2c3");
  assert.equal(sanitizeLabelCustomColor("color(display-p3 1 0 0)"), "");
});

test("explicit label colors ignore the background and system appearance", () => {
  const settings = { bgType: "solid", bgVal: "#ffffff" };

  assert.equal(resolveLabelColor({ ...settings, labelColorMode: "white" }), LIGHT_LABEL_COLOR);
  assert.equal(resolveLabelColor({ ...settings, labelColorMode: "black" }), DARK_LABEL_COLOR);
  assert.equal(resolveLabelColor({
    ...settings,
    labelColorMode: "custom",
    labelCustomColor: "#BADA55",
    labelCustomColorSet: true
  }), "#bada55");
});

test("an unset custom color falls back to automatic resolution", () => {
  assert.equal(resolveLabelColor({
    labelColorMode: "custom",
    labelCustomColor: "",
    labelCustomColorSet: false,
    bgType: "solid",
    bgVal: "#14161b"
  }), LIGHT_LABEL_COLOR);
});

test("automatic label color maximizes contrast for solid backgrounds", () => {
  assert.equal(resolveLabelColor({
    labelColorMode: "auto",
    bgType: "solid",
    bgVal: "#dce2e9"
  }), DARK_LABEL_COLOR);
  assert.equal(resolveLabelColor({
    labelColorMode: "auto",
    bgType: "solid",
    bgVal: "#14161b"
  }), LIGHT_LABEL_COLOR);
});

test("automatic image color uses the sanitized representative color hint", () => {
  assert.equal(resolveLabelColor({
    labelColorMode: "auto",
    bgType: "url",
    bgVal: "https://example.com/light.jpg",
    bgColorHint: "#eeeeee"
  }), DARK_LABEL_COLOR);
  assert.equal(resolveLabelColor({
    labelColorMode: "auto",
    bgType: "upload",
    bgVal: "lia-asset:v1:background:100",
    bgColorHint: "#20242d"
  }), LIGHT_LABEL_COLOR);
});

test("automatic default and unavailable image colors follow system appearance", () => {
  const defaultSettings = { labelColorMode: "auto", bgType: "default" };
  const pendingImage = {
    labelColorMode: "auto",
    bgType: "url",
    bgVal: "https://example.com/pending.jpg",
    bgColorHint: ""
  };

  assert.equal(resolveLabelColor(defaultSettings), DARK_LABEL_COLOR);
  assert.equal(resolveLabelColor(defaultSettings, { prefersDark: true }), LIGHT_LABEL_COLOR);
  assert.equal(resolveLabelColor(pendingImage, { prefersDark: true }), LIGHT_LABEL_COLOR);
});

test("shortcut edit controls retain automatic contrast independently of a chosen label color", () => {
  for (const [background, expected] of [["#ffffff", DARK_LABEL_COLOR], ["#000000", LIGHT_LABEL_COLOR]]) {
    const properties = new Map();
    const { policy } = loadFunctions(["applyTileLabelColor", "applyLabelColor"], {
      state: { settings: { bgType: "solid", bgVal: background, labelColorMode: "custom",
        labelCustomColorSet: true, labelCustomColor: "#ff0000" } }, resolveLabelColor,
      higherContrastLabelColor, LIGHT_LABEL_COLOR,
      effectiveThemeIsDark: () => false,
      document: { documentElement: { dataset: {},
        style: { setProperty: (name, value) => properties.set(name, value) } } }
    });
    policy.applyLabelColor();
    assert.equal(properties.get("--tile-label-color"), "#ff0000");
    assert.equal(properties.get("--tile-edit-color"), expected);
  }
});

test("the label shadow tone follows the applied label color, not the page background", () => {
  const cases = [
    [{ labelColorMode: "white" }, "light"],
    [{ labelColorMode: "black" }, "dark"],
    [{ labelColorMode: "custom", labelCustomColorSet: true, labelCustomColor: "#ffe08a" }, "light"],
    [{ labelColorMode: "custom", labelCustomColorSet: true, labelCustomColor: "#3b1d6e" }, "dark"],
    [{ labelColorMode: "auto", bgType: "solid", bgVal: "#101010" }, "light"],
    [{ labelColorMode: "auto", bgType: "solid", bgVal: "#f4f4f4" }, "dark"]
  ];
  for (const [settings, tone] of cases) {
    const documentElement = { dataset: {}, style: { setProperty() {} } };
    const { policy } = loadFunctions(["applyTileLabelColor", "applyLabelColor"], {
      state: { settings }, resolveLabelColor, higherContrastLabelColor, LIGHT_LABEL_COLOR,
      effectiveThemeIsDark: () => false,
      document: { documentElement }
    });
    policy.applyLabelColor();
    assert.equal(documentElement.dataset.labelTone, tone, JSON.stringify(settings));
  }
});
