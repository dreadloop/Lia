const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");

const css = readFileSync(resolve(__dirname, "..", "styles.css"), "utf8");

function starfieldLayers(source, theme) {
  const block = /starfield:start \*\/([\s\S]*?)\/\* starfield:end/.exec(source)?.[1] || "";
  const layers = new RegExp(`--starfield-${theme}:([^;]*);`).exec(block)?.[1] || "";
  return [...layers.matchAll(/url\("data:image\/svg\+xml,([^"]*)"\)/g)].map((match) => {
    const svg = decodeURIComponent(match[1]);
    return {
      tile: Number(/width='(\d+)'/.exec(svg)[1]),
      circles: [...svg.matchAll(/<circle cx='([-\d.]+)' cy='([-\d.]+)' r='([\d.]+)'/g)]
        .map((circle) => circle.slice(1).map(Number)),
      fills: [...svg.matchAll(/fill='(#[0-9a-f]+)'/gi)].map((fill) => fill[1].toLowerCase())
    };
  });
}

const THEMES = ["light", "dark"];

test("the Starfield block holds three star layers for each theme", () => {
  for (const theme of THEMES) assert.equal(starfieldLayers(css, theme).length, 3, theme);
});

test("light and dark themes draw the same field, in white", () => {
  const light = starfieldLayers(css, "light");
  const dark = starfieldLayers(css, "dark");
  light.forEach((layer, index) => {
    // Light stars are larger, so a few more of them are also drawn again across
    // a tile edge. Folding every copy back into the tile compares the stars.
    const fold = (value) => Math.round(((value % layer.tile) + layer.tile) % layer.tile);
    const centers = ({ circles }) => [...new Set(circles.map(([x, y]) => `${fold(x)},${fold(y)}`))].sort();
    assert.equal(layer.tile, dark[index].tile);
    assert.deepEqual(centers(layer), centers(dark[index]));
    // Gray or inverted stars read as dust on a light page.
    assert.deepEqual([...new Set(layer.fills)], ["#fff"]);
  });
});

test("a star crossing a tile edge is drawn again on the far side", () => {
  for (const { tile, circles } of THEMES.flatMap((theme) => starfieldLayers(css, theme))) {
    const drawn = new Set(circles.map(([x, y, r]) => `${Math.round(x)},${Math.round(y)},${r}`));
    for (const [x, y, r] of circles) {
      const twins = [];
      if (x - r < 0) twins.push([x + tile, y]);
      if (x + r > tile) twins.push([x - tile, y]);
      if (y - r < 0) twins.push([x, y + tile]);
      if (y + r > tile) twins.push([x, y - tile]);
      for (const [twinX, twinY] of twins) {
        assert.ok(
          drawn.has(`${Math.round(twinX)},${Math.round(twinY)},${r}`),
          `a star of radius ${r} at ${x},${y} is cut off at the edge of its ${tile}px tile`
        );
      }
    }
  }
});
