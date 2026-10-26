const test = require("node:test");
const assert = require("node:assert/strict");
const policy = require("../gradient-policy.js");
const { DARK_LABEL_COLOR, LIGHT_LABEL_COLOR } = require("../label-color-policy.js");

function contrast(a, b) {
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5]
      .map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
      .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

test("the original artwork keeps the empty preset ID so existing profiles stay unchanged", () => {
  assert.equal(policy.DEFAULT_GRADIENT_ID, "");
  assert.equal(policy.GRADIENT_PRESETS[0].id, "");
  assert.deepEqual(policy.GRADIENT_PRESETS[0].light, ["#e6e8ed", "#b1a5df", "#eeb8a6", "#a6c8df", "#c2cfe6"]);
  assert.deepEqual(policy.GRADIENT_PRESETS[0].dark, ["#141820", "#3c355e", "#55383e", "#254c56", "#283455"]);
});

test("presets have unique IDs and names and five colors per theme", () => {
  const ids = policy.GRADIENT_PRESETS.map((preset) => preset.id);
  const names = policy.GRADIENT_PRESETS.map((preset) => preset.name);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(names).size, names.length);
  for (const preset of policy.GRADIENT_PRESETS) {
    for (const variant of [preset.light, preset.dark]) {
      assert.equal(variant.length, 5, preset.name);
      for (const color of variant) assert.match(color, /^#[\da-f]{6}$/, preset.name);
    }
  }
});

test("theme-following label colors stay readable over every preset color", () => {
  // Automatic labels follow the effective theme on gradients, so each light
  // variant must suit dark labels and each dark variant light labels.
  for (const preset of policy.GRADIENT_PRESETS) {
    for (const [variant, label] of [["light", DARK_LABEL_COLOR], ["dark", LIGHT_LABEL_COLOR]]) {
      for (const color of preset[variant]) {
        const ratio = contrast(color, label);
        assert.ok(ratio >= 4.5, `${preset.name} ${variant} ${color} is ${ratio.toFixed(2)}:1`);
      }
    }
  }
});

test("unknown or malformed preset IDs fall back to the original artwork", () => {
  assert.equal(policy.sanitizeGradientId("ocean"), "ocean");
  assert.equal(policy.sanitizeGradientId(""), "");
  for (const value of ["Ocean", "unknown", " ocean", null, undefined, 3, {}, ["ocean"]]) {
    assert.equal(policy.sanitizeGradientId(value), "");
  }
});

test("each preset exposes both theme variants as custom properties", () => {
  assert.deepEqual(policy.gradientCustomProperties("berry"), {
    "--gradient-light-base": "#efe4ee",
    "--gradient-light-cloud-1": "#d896d0",
    "--gradient-light-cloud-2": "#a8a2ea",
    "--gradient-light-cloud-3": "#f0a8b8",
    "--gradient-light-cloud-4": "#e2c6e6",
    "--gradient-dark-base": "#160f1c",
    "--gradient-dark-cloud-1": "#5a2160",
    "--gradient-dark-cloud-2": "#2e2a72",
    "--gradient-dark-cloud-3": "#62243a",
    "--gradient-dark-cloud-4": "#331e45"
  });
  assert.equal(policy.gradientBaseColor("berry", "dark"), "#160f1c");
  assert.equal(policy.gradientBaseColor("berry", "light"), "#efe4ee");
  assert.equal(policy.gradientBaseColor("bogus", "dark"), "#141820");
});

test("the policy and its presets are immutable", () => {
  assert.ok(Object.isFrozen(policy));
  assert.ok(Object.isFrozen(policy.GRADIENT_PRESETS));
  for (const preset of policy.GRADIENT_PRESETS) {
    assert.ok(Object.isFrozen(preset) && Object.isFrozen(preset.light) && Object.isFrozen(preset.dark));
  }
});

test("the page gradient fades through color stops instead of a banding blur filter", () => {
  const css = require("node:fs").readFileSync(require("node:path").join(__dirname, "../styles.css"), "utf8");
  const rule = css.match(/body\.bg-gradient \.background-image-layer::before \{[^}]*\}/)?.[0];
  assert.ok(rule, "the gradient cloud rule exists");
  // Chrome dithers directly painted gradients but not a filter's 8-bit output.
  assert.doesNotMatch(rule, /filter\s*:/);
  for (const index of [1, 2, 3, 4]) assert.match(rule, new RegExp(`--gradient-cloud-${index}\\) 0%`));
});
