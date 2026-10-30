const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { GRADIENT_CLOUDS, cloudGeometry, createGradientRenderer } = require("../gradient-renderer.js");

test("the WebGL clouds match the CSS fallback's positions and fade ends", () => {
  const css = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");
  const rule = css.match(/body\.bg-gradient \.background-image-layer::before \{[^}]*\}/)[0];
  assert.match(rule, /inset: -18%;/);
  assert.match(rule, /transform: scale\(1\.06\);/);
  const gradients = [...rule.matchAll(/ellipse at ([\d.]+)% ([\d.]+)%[\s\S]*?transparent ([\d.]+)%\s*\)/g)]
    .map((match) => ({ x: Number(match[1]) / 100, y: Number(match[2]) / 100, end: Number(match[3]) / 100 }));
  assert.deepEqual(gradients, GRADIENT_CLOUDS.map((cloud) => ({ ...cloud })));
});

test("cloud geometry follows CSS farthest-corner ellipse sizing in the overscanned box", () => {
  const [first, , , last] = cloudGeometry(1000, 500);
  const box = [1000 * 1.36 * 1.06, 500 * 1.36 * 1.06];
  const origin = [(1000 - box[0]) / 2, (500 - box[1]) / 2];
  assert.ok(Math.abs(first.x - (origin[0] + 0.12 * box[0])) < 1e-9);
  assert.ok(Math.abs(first.y - (origin[1] + 0.18 * box[1])) < 1e-9);
  assert.ok(Math.abs(first.radiusX - 0.88 * box[0] * Math.SQRT2 * 0.5) < 1e-9);
  assert.ok(Math.abs(first.radiusY - 0.82 * box[1] * Math.SQRT2 * 0.5) < 1e-9);
  // A center on the box edge measures to the opposite side.
  assert.ok(Math.abs(last.radiusY - box[1] * Math.SQRT2 * 0.5) < 1e-9);
});

test("a canvas without WebGL leaves the CSS gradient in place", () => {
  assert.equal(createGradientRenderer({ getContext: () => null }), null);
});

test("a failed shader link deletes the program and leaves the CSS gradient in place", () => {
  const deleted = [];
  const gl = new Proxy({
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
    createShader: () => ({}),
    getShaderParameter: () => true,
    createProgram: () => "program",
    getProgramParameter: () => false,
    deleteProgram: (program) => deleted.push(program)
  }, { get: (target, name) => target[name] ?? (() => {}) });
  assert.equal(createGradientRenderer({ getContext: () => gl }), null);
  assert.deepEqual(deleted, ["program"]);
});
