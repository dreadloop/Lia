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

// A CPU copy of the fragment shader's blend: `1 - smoothstep(0, 1, reach)` is
// each cloud's opacity, applied in uniform-array order over the base color.
function shaderPixel(uniforms, x, y) {
  const smoothstep = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
  const alphaAt = (index) => 1 - smoothstep(Math.hypot(
    (x - uniforms.centers[index * 2]) * uniforms.inverseRadii[index * 2],
    (y - uniforms.centers[index * 2 + 1]) * uniforms.inverseRadii[index * 2 + 1]
  ));
  let color = [...uniforms.base];
  for (let index = 0; index < 4; index += 1) {
    const alpha = alphaAt(index);
    color = color.map((channel, c) => channel * (1 - alpha) + uniforms.colors[index * 3 + c] * alpha);
  }
  return color;
}

test("overlapping clouds stack as in the CSS fallback, where the first layer paints on top", () => {
  const { shaderUniforms } = require("../gradient-renderer.js");
  const { gradientPreset } = require("../gradient-policy.js");
  const colors = gradientPreset("").light;
  const [width, height] = [1200, 800];
  const uniforms = shaderUniforms(colors, width, height);
  const geometry = cloudGeometry(width, height);
  const hex = (color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
  const opacity = (cloud, x, y) => {
    const reach = Math.hypot((x - cloud.x) / cloud.radiusX, (y - cloud.y) / cloud.radiusY);
    const t = Math.min(1, reach);
    return 1 - t * t * (3 - 2 * t);
  };

  // Source-over painting in CSS order: the last layer goes down first.
  const cssPixel = (x, y) => [...geometry.keys()].reverse().reduce((below, index) => {
    const alpha = opacity(geometry[index], x, y);
    return below.map((channel, c) => channel * (1 - alpha) + hex(colors[index + 1])[c] * alpha);
  }, hex(colors[0]));

  // The pixel where the second-strongest cloud is strongest overlaps most.
  let best = { overlap: 0 };
  for (let x = 0; x < width; x += 20) {
    for (let y = 0; y < height; y += 20) {
      const [, second] = geometry.map((cloud) => opacity(cloud, x, y)).sort((a, b) => b - a);
      if (second > best.overlap) best = { overlap: second, x, y };
    }
  }
  assert.ok(best.overlap > 0.2, "the preset has a visible overlap to compare");

  const expected = cssPixel(best.x, best.y);
  const actual = shaderPixel(uniforms, best.x, best.y);
  actual.forEach((channel, c) => assert.ok(Math.abs(channel - expected[c]) < 1e-9));

  // Blending in CSS order instead would give a visibly different pixel here.
  const reversed = shaderPixel({
    ...uniforms,
    colors: colors.slice(1).flatMap(hex),
    centers: geometry.flatMap((cloud) => [cloud.x, cloud.y]),
    inverseRadii: geometry.flatMap((cloud) => [1 / cloud.radiusX, 1 / cloud.radiusY])
  }, best.x, best.y);
  assert.ok(reversed.some((channel, c) => Math.abs(channel - expected[c]) > 1 / 255));
});
