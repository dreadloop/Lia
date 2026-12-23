const test = require("node:test");
const assert = require("node:assert/strict");
const {
  canonicalShortcutUrl,
  isSupportedShortcutUrl,
  normalizeShortcutUrl,
  shortcutUrlProblem
} = require("../url-policy.js");

const MAX_URL_LENGTH = 2048;
const isSupported = (value) => isSupportedShortcutUrl(value, MAX_URL_LENGTH);

test("browser-internal shortcut URLs are preserved but rejected", () => {
  for (const scheme of ["chrome", "brave", "edge", "vivaldi", "opera"]) {
    const value = `${scheme}://extensions/`;
    assert.equal(normalizeShortcutUrl(value), value);
    assert.equal(isSupported(value), false);
  }
});

test("ordinary hostnames still default to HTTPS", () => {
  assert.equal(normalizeShortcutUrl("example.com"), "https://example.com");
  assert.equal(isSupported(normalizeShortcutUrl("example.com")), true);
});

test("shortcut normalization strips parser-ignored interior line controls", () => {
  assert.equal(normalizeShortcutUrl("exa\tmple.com\r\n/path"), "https://example.com/path");
});

test("bare host and port inputs are not mistaken for URL schemes", () => {
  assert.equal(normalizeShortcutUrl("localhost:3000"), "https://localhost:3000");
  assert.equal(normalizeShortcutUrl("127.0.0.1:8080/path"), "https://127.0.0.1:8080/path");
});

test("unsupported explicit protocols are preserved and rejected", () => {
  for (const value of [
    "steam://run/123",
    "mailto:user@example.com",
    "javascript:alert(1)"
  ]) {
    assert.equal(normalizeShortcutUrl(value), value);
    assert.equal(isSupported(value), false);
  }
});

test("only HTTP and HTTPS shortcut protocols are supported", () => {
  assert.equal(isSupported("http://example.com"), true);
  assert.equal(isSupported("https://example.com"), true);
  assert.equal(isSupported("file:///Users/example/file.txt"), false);
});

test("invalid and oversized shortcuts are rejected", () => {
  assert.equal(isSupported(""), false);
  assert.equal(isSupported("not a URL"), false);
  assert.equal(isSupported(`https://example.com/${"a".repeat(MAX_URL_LENGTH)}`), false);
});

test("canonical shortcut URLs settle slashes, case, and bare hosts", () => {
  assert.equal(canonicalShortcutUrl("//ex.com"), "https://ex.com/");
  assert.equal(canonicalShortcutUrl("http:/foo"), "http://foo/");
  assert.equal(canonicalShortcutUrl("HTTP://EX.COM"), "http://ex.com/");
  assert.equal(canonicalShortcutUrl("  example.com  "), "https://example.com/");
  assert.equal(canonicalShortcutUrl("localhost:3000"), "https://localhost:3000/");
  assert.equal(canonicalShortcutUrl("http://[::1]:80/"), "http://[::1]/");
});

test("canonical shortcut URLs keep path, query, and fragment and encode what the parser encodes", () => {
  assert.equal(
    canonicalShortcutUrl("https://Example.com:8443/A b/c?q=1&r=ä#Frag"),
    "https://example.com:8443/A%20b/c?q=1&r=%C3%A4#Frag"
  );
  assert.equal(canonicalShortcutUrl("https://example.com/#"), "https://example.com/#");
});

test("canonical shortcut URLs retain embedded credentials", () => {
  assert.equal(canonicalShortcutUrl("https://user:pa ss@EX.com/p"), "https://user:pa%20ss@ex.com/p");
  assert.equal(canonicalShortcutUrl("https://:pw@münchen.de"), "https://:pw@münchen.de/");
  assert.equal(canonicalShortcutUrl("https://a@b@bücher.de"), "https://a%40b@bücher.de/");
});

test("a typed Unicode host stays readable and means the same destination", () => {
  for (const [typed, readable, ascii] of [
    ["bücher.de", "https://bücher.de/", "https://xn--bcher-kva.de/"],
    ["https://BÜCHER.de:8080/Pfad?q=ä#f", "https://bücher.de:8080/Pfad?q=%C3%A4#f", "https://xn--bcher-kva.de:8080/Pfad?q=%C3%A4#f"],
    ["日本語.jp/パス", "https://日本語.jp/%E3%83%91%E3%82%B9", "https://xn--wgv71a119e.jp/%E3%83%91%E3%82%B9"],
    ["https://faß.de", "https://faß.de/", "https://xn--fa-hia.de/"]
  ]) {
    const canonical = canonicalShortcutUrl(typed);
    assert.equal(canonical, readable);
    assert.equal(new URL(canonical).href, ascii);
    assert.equal(isSupported(canonical), true);
    // Reloading and importing run the same normalizer over the stored value.
    assert.equal(normalizeShortcutUrl(canonical), canonical);
    assert.equal(canonicalShortcutUrl(canonical), canonical);
  }
});

test("punycode the user typed or a browser supplied stays as it is", () => {
  assert.equal(canonicalShortcutUrl("https://xn--bcher-kva.de/"), "https://xn--bcher-kva.de/");
  assert.equal(canonicalShortcutUrl("xn--bcher-kva.de/a"), "https://xn--bcher-kva.de/a");
  // A Unicode character outside the host does not make the host Unicode.
  assert.equal(canonicalShortcutUrl("https://xn--bcher-kva.de/ü"), "https://xn--bcher-kva.de/%C3%BC");
  assert.equal(canonicalShortcutUrl("https://üser@xn--bcher-kva.de/"), "https://%C3%BCser@xn--bcher-kva.de/");
});

test("input that is not a valid HTTP(S) URL is returned normalized for validation to reject", () => {
  for (const value of ["steam://run/123", "mailto:user@example.com", "javascript:alert(1)", "chrome://extensions/"]) {
    assert.equal(canonicalShortcutUrl(value), value);
    assert.equal(isSupported(canonicalShortcutUrl(value)), false);
  }
  assert.equal(canonicalShortcutUrl("not a URL"), "https://not a URL");
  assert.equal(isSupported(canonicalShortcutUrl("not a URL")), false);
  assert.equal(canonicalShortcutUrl(""), "");
  assert.equal(canonicalShortcutUrl(undefined), "");
});

test("the canonical form can exceed the input, so the limit applies to it", () => {
  const typed = `https://example.com/${"ä".repeat(MAX_URL_LENGTH / 2 - 20)}`;
  assert.equal(isSupported(typed), true);
  assert.equal(isSupported(canonicalShortcutUrl(typed)), false);
});

test("a link that can't be a shortcut gets the reason", () => {
  const problem = (value) => shortcutUrlProblem(canonicalShortcutUrl(value), 40);
  assert.equal(problem("example.com"), "");
  assert.equal(problem("  "), "Enter a web address.");
  for (const value of ["hello world", "http://"]) {
    assert.equal(problem(value), "This isn't a web address. Try one like example.com.", value);
  }
  for (const value of ["ftp://files.example.com", "mailto:user@example.com", "chrome://extensions/"]) {
    assert.equal(problem(value), "Shortcuts can only open http:// and https:// links.", value);
  }
  // The limit applies to the stored form, which can be longer than the text.
  assert.equal(problem(`example.com/${"a".repeat(30)}`),
    "This link is too long. Lia stores it as 50 characters, and the limit is 40.");
});
