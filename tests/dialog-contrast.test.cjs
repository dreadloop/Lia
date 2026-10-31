const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const stylesSource = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");
const rootBlock = stylesSource.slice(0, stylesSource.indexOf("/* Opaque is fully solid."));

const hex = (name) => rootBlock.match(new RegExp(`${name}:\\s*#([\\da-f]{6});`, "i"))[1];
const rgba = (name) => rootBlock.match(new RegExp(`${name}:\\s*rgba\\((\\d+), (\\d+), (\\d+), ([\\d.]+)\\);`))
  .slice(1).map(Number);
const fromHex = (value) => [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16));
const over = (top, alpha, below) => top.map((value, index) => value * alpha + below[index] * (1 - alpha));
const channel = (value) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a, b) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

// The darkest wallpaper Lia can show is black. Light Glass dialogs composite
// the modal backdrop over it, then the 76% dialog fill, then the 8% ink veil
// under an unselected segment.
function lightGlassDialogSurfaces() {
  const backdrop = rgba("--modal-backdrop");
  const fill = rgba("--glass-surface");
  const behind = over(backdrop.slice(0, 3), backdrop[3], [0, 0, 0]);
  const surface = over(fill.slice(0, 3), fill[3], behind);
  const track = over(fromHex(hex("--ink")), 0.08, surface);
  return { surface, track };
}

test("light Glass dialog secondary text keeps 4.5:1 over a black wallpaper", () => {
  const { surface, track } = lightGlassDialogSurfaces();
  const muted = fromHex(hex("--glass-dialog-muted"));
  assert.ok(contrast(muted, track) >= 4.5, `muted on the segment track: ${contrast(muted, track)}`);
  assert.ok(contrast(muted, surface) >= 4.5);
});

test("the dialog secondary text is darker than the shared one but stays lighter than the ink", () => {
  const luminanceOf = (name) => luminance(fromHex(hex(name)));
  assert.ok(luminanceOf("--glass-dialog-muted") < luminanceOf("--muted"));
  assert.ok(luminanceOf("--glass-dialog-muted") > luminanceOf("--ink"));
});

test("only light Glass dialogs use the darker secondary text, and Delete keeps the shared red", () => {
  const css = stylesSource.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ");
  const rule = "{ --muted: var(--glass-dialog-muted); }";
  assert.ok(css.includes(`:root[data-theme="light"]:not([data-glass="opaque"]) dialog ${rule}`));
  assert.ok(css.includes(
    `@media (prefers-color-scheme: light) { :root:not([data-theme="dark"]):not([data-glass="opaque"]) dialog ${rule} }`
  ));
  assert.equal(css.split("var(--glass-dialog-muted)").length - 1, 2, "no other rule uses the dialog value");
  assert.ok(!/dialog[^{]*\{[^}]*--danger:/.test(css), "no dialog rule overrides --danger");
});
