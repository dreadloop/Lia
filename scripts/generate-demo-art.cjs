#!/usr/bin/env node

// Draws the web demo's icons and wallpaper into demo/media. Development only.

const { mkdirSync, writeFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { chromium } = require("@playwright/test");
const icons = require("../demo/art/icons.cjs");

const MEDIA = resolve(__dirname, "../demo/media");
const ICON_SIZE = 256;

// Runs in the page. Ridges of hills under an evening sky, each layer hazier
// the farther away it is. The seed is fixed, so every run draws the same view.
function drawWallpaper() {
  const width = 2560;
  const height = 1440;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d");
  let seed = 20;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  const sky = c.createLinearGradient(0, 0, 0, height * 0.72);
  [[0, "#1c2350"], [0.35, "#4a3f7d"], [0.62, "#a45a86"], [0.82, "#e58a78"], [1, "#f9c58b"]]
    .forEach(([stop, color]) => sky.addColorStop(stop, color));
  c.fillStyle = sky;
  c.fillRect(0, 0, width, height);

  for (let i = 0; i < 150; i += 1) {
    const y = random() ** 1.8 * height * 0.42;
    c.globalAlpha = (0.2 + random() * 0.6) * (1 - y / (height * 0.46));
    c.fillStyle = "#fff";
    c.beginPath();
    c.arc(random() * width, y, 0.8 + random() * 1.5, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;

  const sunX = width * 0.64;
  const sunY = height * 0.6;
  const glow = c.createRadialGradient(sunX, sunY, 0, sunX, sunY, 760);
  glow.addColorStop(0, "rgba(255,226,170,.75)");
  glow.addColorStop(0.25, "rgba(255,190,140,.32)");
  glow.addColorStop(1, "rgba(255,170,140,0)");
  c.fillStyle = glow;
  c.fillRect(0, 0, width, height);
  c.fillStyle = "#fff0cf";
  c.beginPath();
  c.arc(sunX, sunY, 62, 0, Math.PI * 2);
  c.fill();

  const layers = [
    { base: 0.63, rise: 120, color: "#c9788a", haze: "#f0a58c" },
    { base: 0.69, rise: 150, color: "#94598a", haze: "#cf7f8c" },
    { base: 0.76, rise: 150, color: "#5f4580", haze: "#95608f" },
    { base: 0.84, rise: 140, color: "#39305f", haze: "#5d467f" },
    { base: 0.93, rise: 110, color: "#1c1b3c", haze: "#322b58" }
  ];
  layers.forEach((layer, index) => {
    const waves = Array.from({ length: 7 }, (_, octave) => ({
      frequency: (1.3 + index * 0.35) * 1.95 ** octave,
      phase: random() * Math.PI * 2,
      weight: 0.55 ** octave
    }));
    const ridge = (x) => {
      const sum = waves.reduce((total, wave) => (
        total + wave.weight * (1 - Math.abs(Math.sin((x / width) * Math.PI * wave.frequency + wave.phase)) * 2)
      ), 0);
      return height * layer.base - sum * layer.rise * 0.6;
    };
    const fill = c.createLinearGradient(0, height * layer.base - layer.rise, 0, height * layer.base + 260);
    fill.addColorStop(0, layer.color);
    fill.addColorStop(1, layer.haze);
    c.fillStyle = fill;
    c.beginPath();
    c.moveTo(0, height);
    for (let x = 0; x <= width; x += 2) c.lineTo(x, ridge(x));
    c.lineTo(width, height);
    c.fill();

    if (index < 3) return;
    // Pines along the two nearest ridges.
    c.fillStyle = layer.color;
    for (let x = -20; x < width + 20; x += (index === 4 ? 13 : 9) * (0.5 + random())) {
      if (Math.sin(x / 210 + index * 2) + random() * 0.9 < 0.25) continue;
      const tall = (index === 4 ? 64 : 30) * (0.55 + random() * 0.75);
      const ground = ridge(x) + 8;
      c.beginPath();
      for (let tier = 0; tier < 4; tier += 1) {
        const top = ground - tall + tier * tall * 0.2;
        const half = tall * (0.09 + tier * 0.05);
        c.moveTo(x, top);
        c.lineTo(x + half, top + tall * 0.34);
        c.lineTo(x - half, top + tall * 0.34);
      }
      c.fill();
    }
  });
  return canvas.toDataURL("image/webp", 0.86);
}

async function main() {
  mkdirSync(MEDIA, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const drawn = await page.evaluate(async ({ icons, size }) => {
      const result = {};
      for (const [name, [background, glyph]] of Object.entries(icons)) {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 96 96"><rect width="96" height="96" fill="${background}"/>${glyph}</svg>`;
        const image = new Image();
        image.src = `data:image/svg+xml;base64,${btoa(svg)}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        canvas.getContext("2d").drawImage(image, 0, 0);
        result[name] = canvas.toDataURL("image/webp", 0.92);
      }
      return result;
    }, { icons, size: ICON_SIZE });
    drawn.wallpaper = await page.evaluate(drawWallpaper);
    for (const [name, url] of Object.entries(drawn)) {
      writeFileSync(resolve(MEDIA, `${name}.webp`), Buffer.from(url.split(",")[1], "base64"));
    }
    console.log(`Drew ${Object.keys(drawn).length} images into demo/media.`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
