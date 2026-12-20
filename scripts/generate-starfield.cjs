#!/usr/bin/env node

// Writes the Starfield pattern's three star layers into styles.css, between
// the starfield:start and starfield:end markers. The layers use tiles of
// different sizes, so the field does not visibly repeat. Edit the layers here
// and run `npm run starfield:generate` instead of editing the CSS by hand.

const { readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

const STYLES = resolve(__dirname, '..', 'styles.css');

// Bright stars with a soft glow, mid stars, and faint specks. Radii and
// opacities are ranges; `band` is the share of stars drawn along a loose
// diagonal band instead of evenly.
const LAYERS = [
  { tile: 769, count: 12, radius: [0.9, 1.5], opacity: [0.6, 0.95], glow: true },
  { tile: 487, count: 56, radius: [0.55, 0.95], opacity: [0.25, 0.6] },
  { tile: 373, count: 162, radius: [0.3, 0.6], opacity: [0.1, 0.32] }
];
const BAND = 0.55;
// A few bright stars lean cool or warm. Light themes invert the layers.
const TINTS = ['#fff', '#d6e4ff', '#ffeccf', '#fff'];

// A fixed seed keeps the field identical between runs.
let seed = 11;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const spread = () => (random() + random() + random() + random()) / 4 - 0.5;
const between = ([low, high]) => low + random() * (high - low);
const round = (value, places) => Number(value.toFixed(places));

// A star whose glow or dot crosses the tile's edge is drawn again on the far
// side, so the neighboring tile completes it instead of the edge cutting it off.
function wrappedCenters(x, y, reach, tile) {
  const shifts = (value) => [0, -tile, tile].filter((shift) => (
    value + shift > -reach && value + shift < tile + reach
  ));
  return shifts(x).flatMap((dx) => shifts(y).map((dy) => [x + dx, y + dy]));
}

function layerSvg({ tile, count, radius, opacity, glow }) {
  const stars = [];
  for (let index = 0; index < count; index++) {
    let x;
    let y;
    if (random() < BAND) {
      const along = random() * tile;
      const across = spread() * tile * 0.35;
      x = (along + across + tile) % tile;
      y = (tile - along + across + tile) % tile;
    } else {
      x = random() * tile;
      y = random() * tile;
    }
    const r = between(radius);
    const alpha = between(opacity);
    const fill = glow ? TINTS[Math.floor(random() * TINTS.length)] : '#fff';
    const reach = glow ? r * 5 : r;
    for (const [cx, cy] of wrappedCenters(x, y, reach, tile)) {
      const at = `cx='${round(cx, 1)}' cy='${round(cy, 1)}'`;
      if (glow) stars.push(`<circle ${at} r='${round(r * 5, 1)}' fill='url(%23g)' opacity='${round(alpha / 2, 2)}'/>`);
      stars.push(`<circle ${at} r='${round(r, 2)}' fill='${fill}' opacity='${round(alpha, 2)}'/>`);
    }
  }
  const defs = glow
    ? "<defs><radialGradient id='g'><stop offset='0' stop-color='%23fff' stop-opacity='.55'/><stop offset='1' stop-color='%23fff' stop-opacity='0'/></radialGradient></defs>"
    : '';
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${tile}' height='${tile}'>${defs}${stars.join('')}</svg>`;
  return `url("data:image/svg+xml,${svg.replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E')}")`;
}

function main() {
  const css = readFileSync(STYLES, 'utf8');
  const pattern = /(\/\* starfield:start \*\/)[\s\S]*?(\/\* starfield:end \*\/)/;
  if (!pattern.test(css)) throw new Error('styles.css has no starfield:start and starfield:end markers');
  const images = LAYERS.map(layerSvg).join(',\n    ');
  const sizes = LAYERS.map(({ tile }) => `${tile}px ${tile}px`).join(', ');
  const block = `  background-image:\n    ${images};\n  background-size: ${sizes};`;
  writeFileSync(STYLES, css.replace(pattern, `$1\n${block}\n  $2`));
  console.log(`Wrote ${LAYERS.length} starfield layers to styles.css.`);
}

main();
