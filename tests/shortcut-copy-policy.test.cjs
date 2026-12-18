const test = require("node:test");
const assert = require("node:assert/strict");
const {
  clipboardCopyMessage,
  copyResultMessage,
  linksFromText,
  noRoomMessage,
  pasteNoRoomMessage,
  pasteResultMessage,
  planShortcutCopy,
  sameClipboardText,
  tooManyLinesMessage,
  tooManyPastedLines
} = require("../shortcut-copy-policy.js");
const { MAX_URL_LENGTH, canonicalShortcutUrl, isSupportedShortcutUrl } = require("../url-policy.js");

function shortcut(id, x, y, url = `https://${id}.example/`) {
  return { id, title: id, url, x, y };
}

function plan(shortcuts, destinationShortcuts, { blockedKeys = [], columns = 4, rows = 3 } = {}) {
  return planShortcutCopy({
    shortcuts, destinationShortcuts, blockedKeys, columns, rows, canonicalUrl: canonicalShortcutUrl
  });
}

function placed(result) {
  return result.placements.map(({ shortcut: { id }, x, y }) => [id, x, y]);
}

test("copies fill the first free cells in reading order, in the source's reading order", () => {
  // The source layout is not kept: a far-apart group lands packed.
  const result = plan(
    [shortcut("c", 3, 2), shortcut("a", 2, 0), shortcut("b", 0, 1)],
    [shortcut("x", 0, 0), shortcut("y", 2, 0)]
  );
  assert.equal(result.fits, true);
  assert.deepEqual(placed(result), [["a", 1, 0], ["b", 3, 0], ["c", 0, 1]]);
  assert.equal(result.duplicates, 0);
});

test("widget cells are never used, and existing shortcuts never move", () => {
  // Search fills row 0 and Notes the 2×2 block at the start of row 1.
  const blockedKeys = ["0:0", "1:0", "2:0", "3:0", "0:1", "1:1", "0:2", "1:2"];
  const existing = [shortcut("x", 2, 1)];
  const result = plan([shortcut("a", 0, 0), shortcut("b", 1, 0)], existing, { blockedKeys });
  assert.deepEqual(placed(result), [["a", 3, 1], ["b", 2, 2]]);
  assert.deepEqual(existing, [shortcut("x", 2, 1)]);
});

test("a smaller destination grid only offers its own cells", () => {
  const result = plan(
    [shortcut("a", 5, 5), shortcut("b", 6, 5)],
    [shortcut("x", 0, 0)],
    { columns: 2, rows: 1 }
  );
  assert.equal(result.fits, false);
  assert.equal(result.room, 1);
  assert.equal(result.needed, 2);
  assert.deepEqual(result.placements, []);
});

test("not enough room copies nothing and reports how many fit", () => {
  const result = plan(
    ["a", "b", "c", "d", "e"].map((id, index) => shortcut(id, index, 0)),
    [],
    { columns: 2, rows: 1 }
  );
  assert.deepEqual(
    { fits: result.fits, room: result.room, needed: result.needed, placements: result.placements },
    { fits: false, room: 2, needed: 5, placements: [] }
  );
  assert.equal(noRoomMessage(result, "Work"), "Work has room for 2 of 5 shortcuts.");
  assert.equal(noRoomMessage({ room: 0, needed: 1 }, "Work"), "Work has no room for this shortcut.");
  assert.equal(noRoomMessage({ room: 0, needed: 3 }, "Work"), "Work has no room for 3 shortcuts.");
});

test("shortcuts the destination already has are skipped before counting room", () => {
  // Canonical URLs match regardless of a bare host or letter case.
  const result = plan(
    [
      shortcut("a", 0, 0, "https://A.example/"),
      shortcut("b", 1, 0),
      shortcut("c", 2, 0)
    ],
    [shortcut("x", 0, 0, "a.example"), shortcut("y", 1, 0, "https://b.example/"), shortcut("z", 2, 0)],
    { columns: 4, rows: 1 }
  );
  // One free cell is enough once a and b are skipped.
  assert.equal(result.fits, true);
  assert.equal(result.duplicates, 2);
  assert.deepEqual(placed(result), [["c", 3, 0]]);
  assert.equal(result.needed, 1);
});

test("a second shortcut with the same URL in one copy counts as already there", () => {
  const result = plan(
    [shortcut("a", 0, 0, "https://same.example/"), shortcut("b", 1, 0, "https://same.example/")],
    []
  );
  assert.deepEqual(placed(result), [["a", 0, 0]]);
  assert.equal(result.duplicates, 1);
});

test("result messages name the count and the destination", () => {
  assert.equal(copyResultMessage({ copied: 1, duplicates: 0 }, "Work"), "Copied 1 shortcut to Work.");
  assert.equal(copyResultMessage({ copied: 3, duplicates: 0 }, "Work"), "Copied 3 shortcuts to Work.");
  assert.equal(copyResultMessage({ copied: 2, duplicates: 1 }, "Work"), "Copied 2 shortcuts to Work. 1 already in Work.");
  assert.equal(copyResultMessage({ copied: 0, duplicates: 2 }, "Work"), "2 already in Work.");
});

test("an edited shortcut saved to a profile says the one here is unchanged", () => {
  assert.equal(copyResultMessage({ copied: 1, duplicates: 0, edited: true }, "Work"),
    "Saved to Work. Your shortcut here is unchanged.");
  assert.equal(copyResultMessage({ copied: 0, duplicates: 1, edited: true }, "Work"),
    "Work already has this link. Nothing was saved there.");
  assert.equal(copyResultMessage({ copied: 0, duplicates: 1 }, "Work"), "1 already in Work.");
});

function links(text) {
  return linksFromText(text, {
    canonicalUrl: canonicalShortcutUrl,
    isSupportedUrl: (url) => isSupportedShortcutUrl(url, MAX_URL_LENGTH),
    maxLineLength: MAX_URL_LENGTH
  });
}

test("a pasted line longer than a shortcut URL may be is not a link", () => {
  // Checked before the URL parser sees the line, whatever the URL check allows.
  const options = { canonicalUrl: canonicalShortcutUrl, isSupportedUrl: () => true, maxLineLength: MAX_URL_LENGTH };
  const path = "a".repeat(MAX_URL_LENGTH - "https://example.com/".length);
  assert.deepEqual(linksFromText(`https://example.com/${path}`, options), [`https://example.com/${path}`]);
  assert.equal(linksFromText(`https://example.com/${path}a\nexample.com`, options), null);
  assert.equal(linksFromText(`${"a.".repeat(MAX_URL_LENGTH / 2)}com`, options), null);
});

test("a bare host of any length is checked without exhausting the stack", () => {
  const options = { canonicalUrl: canonicalShortcutUrl, isSupportedUrl: () => true, maxLineLength: Infinity };
  assert.equal(linksFromText(`${"a.".repeat(5_000_000)}1`, options), null);
  assert.equal(linksFromText("example.com:", options), null);
  assert.equal(linksFromText("example..com", options), null);
  assert.equal(linksFromText("example.com:80:90", options), null);
});

test("more pasted lines than the largest grid holds are too many", () => {
  const lines = (count) => Array.from({ length: count }, (_, index) => `site${index}.example`).join("\n");
  assert.equal(tooManyPastedLines(lines(625), 625), false);
  assert.equal(tooManyPastedLines(`\n\n${lines(625)}\n  \n`, 625), false);
  assert.equal(tooManyPastedLines(lines(626), 625), true);
  assert.equal(tooManyLinesMessage(625), "Too many lines to paste. Lia can hold up to 625 shortcuts.");
});

test("pasted text with an explicit http or https scheme reads as canonical links", () => {
  assert.deepEqual(links("https://Example.com\nHTTP://news.example/a?b=1"), [
    "https://example.com/",
    "http://news.example/a?b=1"
  ]);
});

test("a bare host with a dot reads as an HTTPS link, with a port or path", () => {
  assert.deepEqual(links("example.com\nsub.example.org:8080/path\n192.168.0.1"), [
    "https://example.com/",
    "https://sub.example.org:8080/path",
    "https://192.168.0.1/"
  ]);
});

test("blank lines and surrounding spaces are ignored, and line order is kept", () => {
  assert.deepEqual(links("\r\n  b.example  \r\n\n\ta.example\n\n"), [
    "https://b.example/",
    "https://a.example/"
  ]);
});

test("version numbers are not links, but a dotted-quad IPv4 address is", () => {
  // The URL parser would read "1.2.3" as the IPv4 address 1.2.0.3.
  assert.equal(links("1.2.3"), null);
  assert.equal(links("v1.2.3"), null);
  assert.equal(links("2.0"), null);
  assert.equal(links("http://1.2.3"), null);
  assert.equal(links("999.1.1.1"), null);
  assert.deepEqual(links("10.0.0.1:8080\nhttp://192.168.1.20/admin"), [
    "https://10.0.0.1:8080/",
    "http://192.168.1.20/admin"
  ]);
});

test("a word without a dot is not a link", () => {
  assert.equal(links("hello"), null);
  assert.equal(links("localhost:3000"), null);
  // A dot at either end does not make a host.
  assert.equal(links("Hi."), null);
  assert.equal(links(".example"), null);
});

test("a line with spaces is not a link", () => {
  assert.equal(links("example.com is great"), null);
  assert.equal(links("https://example.com/a b"), null);
});

test("a scheme other than http or https is not a link", () => {
  for (const text of ["ftp://example.com", "mailto:someone@example.com", "javascript:alert(1)", "file:///etc/hosts"]) {
    assert.equal(links(text), null, text);
  }
  // A bare email address names no site.
  assert.equal(links("someone@example.com"), null);
});

test("one line that is not a link rejects the whole paste", () => {
  assert.equal(links("https://a.example/\nnot a link\nb.example"), null);
  assert.equal(links("a.example\nnotes"), null);
});

test("an empty paste has no links", () => {
  assert.equal(links(""), null);
  assert.equal(links(" \n\n\t"), null);
  assert.equal(links(undefined), null);
});

test("Lia's clipboard text matches across line-ending conversions only", () => {
  assert.equal(sameClipboardText("https://a/\nhttps://b/", "https://a/\r\nhttps://b/"), true);
  assert.equal(sameClipboardText("https://a/\nhttps://b/", "https://a/\nhttps://b/\n"), false);
  assert.equal(sameClipboardText(undefined, ""), false);
});

test("copy messages count the shortcuts and say when only links were copied", () => {
  assert.equal(clipboardCopyMessage(1), "Copied 1 shortcut.");
  assert.equal(clipboardCopyMessage(3), "Copied 3 shortcuts.");
  assert.equal(clipboardCopyMessage(3, { linksOnly: true }), "Copied 3 shortcuts as links. Their names and icons won't paste.");
});

test("paste messages count pasted and already added shortcuts", () => {
  assert.equal(pasteResultMessage({ pasted: 1, duplicates: 0 }), "Pasted 1 shortcut.");
  assert.equal(pasteResultMessage({ pasted: 3, duplicates: 1 }), "Pasted 3 shortcuts. 1 already added.");
  assert.equal(pasteResultMessage({ pasted: 0, duplicates: 2 }), "2 already added.");
  assert.equal(pasteNoRoomMessage({ room: 2, needed: 5 }), "Room for 2 of 5 shortcuts. Increase the grid size.");
  assert.equal(pasteNoRoomMessage({ room: 0, needed: 1 }), "No room for this shortcut. Increase the grid size.");
  assert.equal(pasteNoRoomMessage({ room: 0, needed: 3 }), "No room for 3 shortcuts. Increase the grid size.");
  // At the 25 × 25 maximum there is no larger grid to suggest.
  assert.equal(pasteNoRoomMessage({ room: 2, needed: 5 }, { canGrow: false }), "Room for 2 of 5 shortcuts.");
});
