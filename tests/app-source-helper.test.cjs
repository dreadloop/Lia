const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { extractFunctionFrom } = require("./app-source-helper.cjs");

// Each case is one function followed by a sentinel function. The extractor must
// stop at the first function's closing brace, so the slice must equal `body`
// and parse as standalone JavaScript.
const SENTINEL = "\nfunction sentinel() { return 1; }\n";

function assertExtracts(name, body) {
  const slice = extractFunctionFrom(`${body}${SENTINEL}`, name);
  assert.equal(slice, body);
  assert.doesNotThrow(() => new vm.Script(slice));
}

test("braces inside quoted strings do not change the depth", () => {
  assertExtracts("quoted", String.raw`function quoted() {
  const open = "{";
  const close = '}}';
  const escaped = "\"{ and \\";
  const single = 'it\'s }';
  return open + close + escaped + single;
}`);
});

test("braces inside plain and nested template literals are ignored", () => {
  assertExtracts("templated", [
    "function templated(value) {",
    "  const text = `{ ${value} }`;",
    "  const nested = `outer ${`inner } ${value + \"}\"} {`} done }`;",
    "  const object = `${ { a: 1 }.a } and ${ (() => { return \"}\"; })() }`;",
    "  return text + nested + object + `\\${ not an expression }`;",
    "}"
  ].join("\n"));
});

test("braces inside line and block comments are ignored", () => {
  assertExtracts("commented", [
    "function commented() {",
    "  // an unmatched } in a line comment",
    "  /* an unmatched { in a block",
    "     comment } { */",
    "  return 1; // trailing {",
    "}"
  ].join("\n"));
});

test("braces and slashes inside regular expression literals are ignored", () => {
  assertExtracts("patterns", [
    "function patterns(text) {",
    "  const a = /{/;",
    "  const b = /[}/]/g;",
    "  const c = /\\//.test(text);",
    "  if (/}/.test(text)) return [a, b, c];",
    "  return text.match(/\\}+/);",
    "}"
  ].join("\n"));
});

test("a regex after return, typeof, or an operator is read as a regex", () => {
  assertExtracts("afterKeyword", [
    "function afterKeyword(text) {",
    "  const first = text ? /}/ : /{/;",
    "  const list = [/}/, /{/];",
    "  return /}/.test(text) || first || list;",
    "}"
  ].join("\n"));
});

test("a division next to a regex is not read as a regex", () => {
  assertExtracts("division", [
    "function division(total, count, text) {",
    "  const half = total / 2;",
    "  const average = (total + count) / count / 2;",
    "  const pattern = /}/g;",
    "  const ratio = total /2/ count;",
    "  const brace = \"{\";",
    "  return half / average + ratio + pattern.test(text) + brace;",
    "}"
  ].join("\n"));
});

test("a property named like a keyword is a value, so the next slash divides", () => {
  assertExtracts("property", [
    "function property(options, total) {",
    "  const share = options.return / total;",
    "  const other = options.in / total;",
    "  return share + other + \"{\";",
    "}"
  ].join("\n"));
});

test("parameter lists with default values containing brackets and strings", () => {
  assertExtracts("defaults", [
    "function defaults(a = \")\", b = { key: \"{\" }, c = (1 + 2) / 3, d = /\\)/) {",
    "  return [a, b, c, d];",
    "}"
  ].join("\n"));
});

test("an async function keeps its async prefix", () => {
  assertExtracts("later", "async function later() {\n  await Promise.resolve(\"}\");\n}");
});

test("a missing function name or unterminated literal fails loudly", () => {
  assert.throws(() => extractFunctionFrom("function other() {}", "missing"), /define missing/);
  assert.throws(() => extractFunctionFrom("function broken() { const s = \"{; }", "broken"), /Unterminated string/);
  assert.throws(() => extractFunctionFrom("function broken() { return `{ ", "broken"), /Unterminated template/);
  assert.throws(() => extractFunctionFrom("function broken() { if (x) {", "broken"), /Unbalanced/);
});
