#!/usr/bin/env node

const { readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { chromium } = require('@playwright/test');

const ROOT = resolve(__dirname, '..');
const SIZES = [16, 32, 48, 128];

async function main() {
  const svg = readFileSync(resolve(ROOT, 'assets/lia-icon.svg'), 'utf8');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const icons = await page.evaluate(async ({ svg, sizes }) => {
      const image = new Image();
      image.src = `data:image/svg+xml;base64,${btoa(svg)}`;
      await image.decode();
      return sizes.map((size) => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0, size, size);
        return { size, png: canvas.toDataURL('image/png').split(',')[1] };
      });
    }, { svg, sizes: SIZES });
    // Prepare every size before replacing the checked-in runtime assets.
    for (const { size, png } of icons) {
      writeFileSync(resolve(ROOT, `icon${size}.png`), Buffer.from(png, 'base64'));
    }
    console.log(`Generated ${SIZES.join(', ')} px icons from assets/lia-icon.svg.`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
