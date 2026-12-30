#!/usr/bin/env node

const { spawnSync } = require("node:child_process");
const { readdirSync } = require("node:fs");
const { resolve } = require("node:path");
const { RUNTIME_FILES } = require("./package-release.cjs");

const root = resolve(__dirname, "..");
const files = [
  ...RUNTIME_FILES.filter((file) => file.endsWith(".js")),
  ...readdirSync(__dirname).filter((file) => file.endsWith(".cjs")).map((file) => `scripts/${file}`),
  ...readdirSync(resolve(root, "demo"), { recursive: true }).filter((file) => /\.c?js$/.test(file)).map((file) => `demo/${file}`)
];

for (const file of [...new Set(files)].sort()) {
  const result = spawnSync(process.execPath, ["--check", file], { cwd: root, encoding: "utf8" });
  if (result.status !== 0) {
    process.stderr.write(result.stderr || result.stdout);
    process.exitCode = 1;
    break;
  }
}

if (!process.exitCode) console.log(`Syntax checked ${new Set(files).size} runtime, release, and demo files.`);
