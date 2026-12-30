#!/usr/bin/env node

// Builds the web demo into dist/demo: Lia's own page files, unchanged, plus the
// page in demo/ that wraps them. See demo/README.md.

const { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { dirname, join, resolve } = require("node:path");
const { collectPageReferences } = require("./package-release.cjs");
const { createSetup, createSites } = require("../demo/setup.cjs");

const ROOT = resolve(__dirname, "..");
const DEMO = join(ROOT, "demo");
const OUTPUT = join(ROOT, "dist", "demo");
const PAGE_FILES = ["index.html", "demo.css", "demo.js", "coach.js", "tasks.js", "extension-shim.js", "bridge.js"];
const ICON_FILES = ["icon32.png", "icon128.png"];
const APP_SCRIPT = '<script src="app.js" defer></script>';
const CHARSET = '<meta charset="utf-8">';

function replaceOnce(html, search, replacement) {
  if (html.split(search).length !== 2) throw new Error(`newtab.html must contain exactly one ${search}`);
  return html.replace(search, () => replacement);
}

// Lia's page with the stand-in for extension features before app.js.
function demoAppPage(newtab) {
  // Links open beside the demo instead of inside it. Scripts and styles come
  // only from this page. Images load only through Lia's own checks.
  const head = `${CHARSET}
    <meta name="robots" content="noindex">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' https: http: blob: data:; base-uri 'self'; form-action 'none'">
    <base target="_blank">`;
  const scripts = `<script src="extension-shim.js" defer></script>
    ${APP_SCRIPT}
    <script src="bridge.js" defer></script>`;
  return replaceOnce(replaceOnce(newtab, CHARSET, head), APP_SCRIPT, scripts);
}

function buildDemo(output = OUTPUT) {
  const newtab = readFileSync(join(ROOT, "newtab.html"), "utf8");
  rmSync(output, { recursive: true, force: true });
  mkdirSync(output, { recursive: true });
  for (const file of [...collectPageReferences(newtab), ...ICON_FILES]) {
    mkdirSync(dirname(join(output, file)), { recursive: true });
    copyFileSync(join(ROOT, file), join(output, file));
  }
  for (const file of PAGE_FILES) copyFileSync(join(DEMO, file), join(output, file));
  cpSync(join(DEMO, "media"), join(output, "media"), { recursive: true });
  writeFileSync(join(output, "lia.html"), demoAppPage(newtab));
  writeFileSync(join(output, "setup.json"), JSON.stringify(createSetup()));
  writeFileSync(join(output, "sites.json"), JSON.stringify(createSites()));
  return output;
}

if (require.main === module) {
  try {
    console.log(`Built the demo in ${buildDemo()}`);
  } catch (error) {
    console.error(`Demo build failed: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { buildDemo, demoAppPage };
