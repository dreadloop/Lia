#!/usr/bin/env node

// Writes the Starfield pattern's three star layers into styles.css, between
// the starfield:start and starfield:end markers, painted once for light themes
// and once for dark. The layers use tiles of different sizes, so the field
// does not visibly repeat. Edit the layers here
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
// A few bright stars lean cool or warm in dark themes.
const TINTS = ['#fff', '#d6e4ff', '#ffeccf', '#fff'];

// Both themes draw the same field in white. Dark themes use the layer
// settings as they are. On a light background white reads as a glint of
// light only at full strength: the bright stars are drawn solid white with a
// full glow, and the smaller stars a little larger and about twice as opaque.
// Darkening the stars for light themes made them look like dust instead.
const PAINTS = {
  dark: {
    star: (star) => ({ r: star.r, opacity: star.opacity, fill: star.tint, glow: star.opacity / 2 })
  },
  light: {
    star: (star, glow) => (glow
      ? { r: star.r * 1.1, opacity: 1, fill: '#fff', glow: 1 }
      : { r: star.r * 1.15, opacity: Math.min(1, star.opacity * 1.9), fill: '#fff' })
  }
};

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

function layerStars({ tile, count, radius, opacity, glow }) {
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
    const tint = glow ? TINTS[Math.floor(random() * TINTS.length)] : '#fff';
    stars.push({ x, y, r, opacity: alpha, tint });
  }
  return stars;
}

function layerSvg({ tile, glow }, stars, paint) {
  const shapes = [];
  for (const star of stars) {
    const { r, opacity, fill, glow: glowOpacity } = paint.star(star, glow);
    const glowRadius = round(r * 5, 1);
    const reach = glow ? r * 5 : r;
    for (const [cx, cy] of wrappedCenters(star.x, star.y, reach, tile)) {
      const at = `cx='${round(cx, 1)}' cy='${round(cy, 1)}'`;
      if (glow) shapes.push(`<circle ${at} r='${glowRadius}' fill='url(%23g)' opacity='${round(glowOpacity, 2)}'/>`);
      shapes.push(`<circle ${at} r='${round(r, 2)}' fill='${fill}' opacity='${round(opacity, 2)}'/>`);
    }
  }
  const defs = glow
    ? "<defs><radialGradient id='g'><stop offset='0' stop-color='%23fff' stop-opacity='.55'/><stop offset='1' stop-color='%23fff' stop-opacity='0'/></radialGradient></defs>"
    : '';
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${tile}' height='${tile}'>${defs}${shapes.join('')}</svg>`;
  return `url("data:image/svg+xml,${svg.replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E')}")`;
}

function main() {
  const css = readFileSync(STYLES, 'utf8');
  const pattern = /(\/\* starfield:start \*\/)[\s\S]*?(\/\* starfield:end \*\/)/;
  if (!pattern.test(css)) throw new Error('styles.css has no starfield:start and starfield:end markers');
  const stars = LAYERS.map(layerStars);
  const images = (paint) => LAYERS.map((layer, index) => layerSvg(layer, stars[index], paint)).join(',\n    ');
  const sizes = LAYERS.map(({ tile }) => `${tile}px ${tile}px`).join(', ');
  const block = [
    `  --starfield-light:\n    ${images(PAINTS.light)};`,
    `  --starfield-dark:\n    ${images(PAINTS.dark)};`,
    '  background-image: var(--starfield-light);',
    `  background-size: ${sizes};`
  ].join('\n');
  writeFileSync(STYLES, css.replace(pattern, `$1\n${block}\n  $2`));
  console.log(`Wrote ${LAYERS.length} starfield layers for each theme to styles.css.`);
}

main();
