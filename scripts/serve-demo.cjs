#!/usr/bin/env node

// Builds the web demo, serves it on this computer only, and opens it.
//   npm run demo -- --port 4173 --no-open

const { createReadStream, statSync } = require("node:fs");
const { createServer } = require("node:http");
const { spawn } = require("node:child_process");
const { extname, join, normalize, sep } = require("node:path");
const { buildDemo } = require("./build-demo.cjs");

const TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".webp": "image/webp"
};

function serveDemo(root, port) {
  const server = createServer((request, response) => {
    let path;
    try {
      path = normalize(decodeURIComponent(new URL(request.url, "http://localhost").pathname));
    } catch {
      response.writeHead(400).end();
      return;
    }
    const file = join(root, path.endsWith(sep) ? join(path, "index.html") : path);
    if (!file.startsWith(root + sep) || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
      response.writeHead(404).end("Not found");
      return;
    }
    response.writeHead(200, {
      "content-type": TYPES[extname(file)] || "application/octet-stream",
      "cache-control": "no-cache"
    });
    createReadStream(file).pipe(response);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

async function main() {
  const args = process.argv.slice(2);
  const port = args.includes("--port") ? Number(args[args.indexOf("--port") + 1]) : 4173;
  const server = await serveDemo(buildDemo(), port);
  const url = `http://localhost:${server.address().port}/`;
  console.log(`The Lia demo is at ${url}\nPress Ctrl+C to stop it.`);
  if (!args.includes("--no-open")) {
    const opener = { darwin: "open", win32: "explorer" }[process.platform] || "xdg-open";
    spawn(opener, [url], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.code === "EADDRINUSE"
      ? "That port is in use. Try: npm run demo -- --port 4174"
      : error.message);
    process.exitCode = 1;
  });
}

module.exports = { serveDemo };
