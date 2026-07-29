const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const appSource = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");

function extractFunction(name) {
  const marker = `function ${name}(`;
  const functionStart = appSource.indexOf(marker);
  assert.notEqual(functionStart, -1, `Expected app.js to define ${name}`);
  const start = appSource.slice(Math.max(0, functionStart - 6), functionStart) === "async "
    ? functionStart - 6
    : functionStart;
  const parametersStart = appSource.indexOf("(", functionStart);
  let parameterDepth = 0;
  let bodyStart = -1;
  for (let index = parametersStart; index < appSource.length; index += 1) {
    if (appSource[index] === "(") parameterDepth += 1;
    if (appSource[index] === ")") {
      parameterDepth -= 1;
      if (parameterDepth === 0) {
        bodyStart = appSource.indexOf("{", index + 1);
        break;
      }
    }
  }
  assert.notEqual(bodyStart, -1, `Could not find the body of ${name}`);
  let depth = 0;
  for (let index = bodyStart; index < appSource.length; index += 1) {
    if (appSource[index] === "{") depth += 1;
    if (appSource[index] === "}") depth -= 1;
    if (depth === 0) return appSource.slice(start, index + 1);
  }
  throw new Error(`Could not extract ${name}`);
}

function loadFunctions(names, context = {}) {
  const sandbox = { ...context };
  vm.createContext(sandbox);
  vm.runInContext([
    ...names.map(extractFunction),
    `this.policy = { ${names.join(", ")} };`
  ].join("\n"), sandbox);
  return sandbox;
}

module.exports = {
  appSource,
  extractFunction,
  loadFunctions
};
