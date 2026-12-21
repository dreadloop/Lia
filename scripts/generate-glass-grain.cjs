#!/usr/bin/env node

// Writes the glass grain tile into styles.css, between the glass-grain:start
// and glass-grain:end markers, as a PNG data URL. Edit the settings here and
// run `npm run grain:generate` instead of editing the CSS by hand.
//
// The tile dithers the blurred backdrop of Glass surfaces. styles.css draws
// it under the surface's tint, so it varies the backdrop by a few levels
// before the tint scales the backdrop down to about a quarter and the
// browser rounds the result, which makes the rings fainter. Drawn over the
// tint instead, after that rounding, noise only covers the rings with grain:
// a blurred capture still shows them.
//
// The pattern is blue noise made with the void-and-cluster method: every
// pixel gets a rank, and neighboring ranks sit as far apart as possible, so
// the noise never clumps into visible grain.

const { readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { crc32, deflateSync } = require('node:zlib');

const STYLES = resolve(__dirname, '..', 'styles.css');

// Tile width and height in pixels. styles.css draws it at one tile pixel per
// device pixel, so the noise stays as fine as the screen allows.
// The high-density --glass-grain-size rules in styles.css are this size
// divided by 2 and 3; change them with it.
const SIZE = 64;
// Each pixel is mid-gray, so it moves light and dark backdrops alike, at an
// alpha of 0 to this many 255ths, spread evenly. That moves the backdrop by
// up to about four levels, about one after the tint. Less leaves rings;
// more shows as grain.
const STRENGTH = 8;
const SIGMA = 1.5;
const INITIAL_SHARE = 0.1;

// A fixed seed keeps the tile identical between runs.
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// Toroidal Gaussian, so the tile repeats without seams.
const kernel = new Float64Array(SIZE * SIZE);
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const dx = Math.min(x, SIZE - x);
    const dy = Math.min(y, SIZE - y);
    kernel[y * SIZE + x] = Math.exp(-(dx * dx + dy * dy) / (2 * SIGMA * SIGMA));
  }
}

function addEnergy(energy, index, sign) {
  const px = index % SIZE;
  const py = Math.floor(index / SIZE);
  for (let y = 0; y < SIZE; y++) {
    const ky = ((y - py + SIZE) % SIZE) * SIZE;
    for (let x = 0; x < SIZE; x++) energy[y * SIZE + x] += sign * kernel[ky + ((x - px + SIZE) % SIZE)];
  }
}

// The tightest cluster is the set pixel with the most energy; the largest
// void is the empty pixel with the least.
function extreme(pattern, energy, wantSet) {
  let best = -1;
  for (let index = 0; index < pattern.length; index++) {
    if (pattern[index] !== wantSet) continue;
    if (best === -1 || (wantSet ? energy[index] > energy[best] : energy[index] < energy[best])) best = index;
  }
  return best;
}

function patternEnergy(pattern) {
  const energy = new Float64Array(pattern.length);
  pattern.forEach((set, index) => { if (set) addEnergy(energy, index, 1); });
  return energy;
}

function blueNoiseRanks() {
  const count = SIZE * SIZE;
  const initial = new Array(count).fill(false);
  for (let placed = 0; placed < Math.round(count * INITIAL_SHARE);) {
    const index = Math.floor(random() * count);
    if (!initial[index]) { initial[index] = true; placed++; }
  }
  // Move the tightest cluster into the largest void until that settles.
  let energy = patternEnergy(initial);
  for (;;) {
    const cluster = extreme(initial, energy, true);
    initial[cluster] = false;
    addEnergy(energy, cluster, -1);
    const gap = extreme(initial, energy, false);
    initial[gap] = true;
    addEnergy(energy, gap, 1);
    if (gap === cluster) break;
  }
  const ones = initial.filter(Boolean).length;
  const ranks = new Int32Array(count);
  let pattern = [...initial];
  energy = patternEnergy(pattern);
  for (let rank = ones - 1; rank >= 0; rank--) {
    const cluster = extreme(pattern, energy, true);
    pattern[cluster] = false;
    addEnergy(energy, cluster, -1);
    ranks[cluster] = rank;
  }
  pattern = [...initial];
  energy = patternEnergy(pattern);
  for (let rank = ones; rank < count; rank++) {
    const gap = extreme(pattern, energy, false);
    pattern[gap] = true;
    addEnergy(energy, gap, 1);
    ranks[gap] = rank;
  }
  return ranks;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

// An 8-bit gray-and-alpha PNG with no filtering.
function grainPng(ranks) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(SIZE, 0);
  header.writeUInt32BE(SIZE, 4);
  header.set([8, 4, 0, 0, 0], 8);
  const rows = Buffer.alloc(SIZE * (1 + SIZE * 2));
  for (let y = 0; y < SIZE; y++) {
    const row = y * (1 + SIZE * 2);
    for (let x = 0; x < SIZE; x++) {
      rows[row + 1 + x * 2] = 128;
      rows[row + 2 + x * 2] = Math.floor((ranks[y * SIZE + x] * (STRENGTH + 1)) / ranks.length);
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(rows, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function main() {
  const css = readFileSync(STYLES, 'utf8');
  const pattern = /(\/\* glass-grain:start \*\/)[\s\S]*?(\/\* glass-grain:end \*\/)/;
  if (!pattern.test(css)) throw new Error('styles.css has no glass-grain:start and glass-grain:end markers');
  const png = grainPng(blueNoiseRanks());
  const block = [
    `  --glass-grain: url("data:image/png;base64,${png.toString('base64')}");`,
    `  --glass-grain-size: ${SIZE}px;`
  ].join('\n');
  writeFileSync(STYLES, css.replace(pattern, `$1\n${block}\n  $2`));
  console.log(`Wrote a ${SIZE}×${SIZE} glass grain tile (${png.length} bytes) to styles.css.`);
}

main();
