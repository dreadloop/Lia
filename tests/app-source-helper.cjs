const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const appSource = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");

// Words after which a "/" starts a regular expression instead of dividing.
const REGEX_PRECEDING_WORDS = new Set([
  "return", "typeof", "instanceof", "in", "of", "new", "delete", "void",
  "throw", "case", "do", "else", "yield", "await"
]);

function isWhitespace(character) {
  return character === " " || character === "\n" || character === "\t" || character === "\r";
}

function isWordCharacter(character) {
  return /[A-Za-z0-9_$]/.test(character);
}

// Returns the index just past a quoted string that opens at `index`.
function skipQuoted(source, index) {
  const quote = source[index];
  for (let cursor = index + 1; cursor < source.length; cursor += 1) {
    if (source[cursor] === "\\") cursor += 1;
    else if (source[cursor] === quote) return cursor + 1;
  }
  throw new Error("Unterminated string literal");
}

// Returns the index just past a regular expression that opens at `index`.
// A "/" inside a character class such as [/] does not end the literal.
function skipRegex(source, index) {
  let inClass = false;
  let cursor = index + 1;
  for (; cursor < source.length; cursor += 1) {
    const character = source[cursor];
    if (character === "\\") cursor += 1;
    else if (character === "[") inClass = true;
    else if (character === "]") inClass = false;
    else if (character === "/" && !inClass) break;
  }
  if (cursor >= source.length) throw new Error("Unterminated regular expression");
  cursor += 1;
  while (cursor < source.length && isWordCharacter(source[cursor])) cursor += 1;
  return cursor;
}

// Scans template text from `index`, which follows a backtick or the "}" that
// closes a "${" expression. Returns where code resumes and whether a "${" opened.
function skipTemplateText(source, index) {
  for (let cursor = index; cursor < source.length; cursor += 1) {
    if (source[cursor] === "\\") cursor += 1;
    else if (source[cursor] === "`") return { end: cursor + 1, opensExpression: false };
    else if (source[cursor] === "$" && source[cursor + 1] === "{") return { end: cursor + 2, opensExpression: true };
  }
  throw new Error("Unterminated template literal");
}

// Returns the index of the bracket that closes the one at `openIndex`, ignoring
// brackets inside strings, templates (including nested "${...}"), comments, and
// regular expressions.
//
// Regex heuristic: a "/" starts a regex when the previous significant token is
// nothing, an operator or punctuation other than ")" and "]", or a keyword such
// as return. Known limits: a "/" after ")" is always division, so
// `if (x) /re/.test(y)` misreads; after "++" or "--" it is read as a regex; and
// a "/" after "}" is read as a regex even when it divides an object literal.
function findClosingBracket(source, openIndex) {
  let depth = 0;
  const expressionDepths = [];
  let previous = "";
  let previousWord = "";
  let cursor = openIndex;
  while (cursor < source.length) {
    const character = source[cursor];
    const next = source[cursor + 1];
    if (isWhitespace(character)) {
      cursor += 1;
    } else if (character === "/" && next === "/") {
      const lineEnd = source.indexOf("\n", cursor);
      cursor = lineEnd === -1 ? source.length : lineEnd;
    } else if (character === "/" && next === "*") {
      const commentEnd = source.indexOf("*/", cursor + 2);
      if (commentEnd === -1) throw new Error("Unterminated block comment");
      cursor = commentEnd + 2;
    } else if (character === "'" || character === '"') {
      cursor = skipQuoted(source, cursor);
      previous = "value";
    } else if (character === "`") {
      const text = skipTemplateText(source, cursor + 1);
      if (text.opensExpression) expressionDepths.push(depth);
      cursor = text.end;
      previous = "value";
    } else if (character === "/") {
      const startsRegex = previous === "" || previous === "}" || "(,=:[!&|?{;+-*%<>~^".includes(previous)
        || (previous === "word" && REGEX_PRECEDING_WORDS.has(previousWord));
      if (startsRegex) {
        cursor = skipRegex(source, cursor);
        previous = "value";
      } else {
        cursor += 1;
        previous = "/";
      }
    } else if (isWordCharacter(character)) {
      let wordEnd = cursor;
      while (wordEnd < source.length && isWordCharacter(source[wordEnd])) wordEnd += 1;
      // A keyword used as a property name (obj.return) is a value, not a keyword.
      previousWord = previous === "." ? "" : source.slice(cursor, wordEnd);
      previous = "word";
      cursor = wordEnd;
    } else {
      if (character === "}" && expressionDepths.length && expressionDepths[expressionDepths.length - 1] === depth) {
        expressionDepths.pop();
        const text = skipTemplateText(source, cursor + 1);
        if (text.opensExpression) expressionDepths.push(depth);
        cursor = text.end;
        previous = "value";
        continue;
      }
      if ("({[".includes(character)) depth += 1;
      if (")}]".includes(character)) {
        depth -= 1;
        if (depth === 0) return cursor;
      }
      previous = character;
      cursor += 1;
    }
  }
  throw new Error("Unbalanced brackets");
}

function extractFunctionFrom(source, name) {
  const marker = `function ${name}(`;
  const functionStart = source.indexOf(marker);
  assert.notEqual(functionStart, -1, `Expected the source to define ${name}`);
  const start = source.slice(Math.max(0, functionStart - 6), functionStart) === "async "
    ? functionStart - 6
    : functionStart;
  const parametersStart = source.indexOf("(", functionStart);
  const parametersEnd = findClosingBracket(source, parametersStart);
  const bodyStart = source.indexOf("{", parametersEnd + 1);
  assert.notEqual(bodyStart, -1, `Could not find the body of ${name}`);
  return source.slice(start, findClosingBracket(source, bodyStart) + 1);
}

function extractFunction(name) {
  return extractFunctionFrom(appSource, name);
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

function readSource(relativePath) {
  return fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
}

module.exports = {
  appSource,
  extractFunction,
  extractFunctionFrom,
  loadFunctions,
  readSource
};
