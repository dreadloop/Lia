const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");

const css = readFileSync(resolve(__dirname, "..", "styles.css"), "utf8");

function starfieldLayers(source) {
  const block = /starfield:start \*\/([\s\S]*?)\/\* starfield:end/.exec(source)?.[1] || "";
  return [...block.matchAll(/url\("data:image\/svg\+xml,([^"]*)"\)/g)].map((match) => {
    const svg = decodeURIComponent(match[1]);
    return {
      tile: Number(/width='(\d+)'/.exec(svg)[1]),
      circles: [...svg.matchAll(/<circle cx='([-\d.]+)' cy='([-\d.]+)' r='([\d.]+)'/g)]
        .map((circle) => circle.slice(1).map(Number))
    };
  });
}

test("the Starfield block holds three star layers", () => {
  assert.equal(starfieldLayers(css).length, 3);
});

test("a star crossing a tile edge is drawn again on the far side", () => {
  for (const { tile, circles } of starfieldLayers(css)) {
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
