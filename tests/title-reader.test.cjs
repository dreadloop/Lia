const test = require("node:test");
const assert = require("node:assert/strict");
const {
  MAX_SHORTCUT_TITLE_LENGTH,
  isHtmlResponse,
  readTitleFromResponse,
  sniffHtmlTextDecoder,
  truncateCodePoints
} = require("../title-policy.js");

// Node has no DOMParser. This stand-in finds the first <title> so the tests
// exercise the production reader, decoder selection, and normalization.
class FakeDOMParser {
  parseFromString(html) {
    const title = html.match(/<title[^>]*>([\s\S]*?)<\/title\s*>/i);
    return {
      querySelector: () => (title ? { textContent: title[1] } : null),
      querySelectorAll: () => []
    };
  }
}

globalThis.DOMParser = FakeDOMParser;
const TITLE_ENCODING_SNIFF_BYTES = 1024;

const bytes = (...parts) => Buffer.concat(parts.map((part) => (
  typeof part === "string" ? Buffer.from(part, "utf8") : Buffer.from(part)
)));

// A response whose body is a real ReadableStream that produces one chunk per
// read, recording how many chunks were pulled and whether it was cancelled.
function chunkedResponse(chunks, contentType = "text/html") {
  const record = { pulls: 0, cancelled: false };
  let index = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (index >= chunks.length) {
        controller.close();
        return;
      }
      record.pulls += 1;
      controller.enqueue(new Uint8Array(chunks[index]));
      index += 1;
    },
    cancel() {
      record.cancelled = true;
    }
  }, { highWaterMark: 0 });
  const headers = { get: (name) => (name.toLowerCase() === "content-type" ? contentType : null) };
  return { response: { body, headers }, record };
}

function splitEvery(buffer, size) {
  const chunks = [];
  for (let offset = 0; offset < buffer.length; offset += size) chunks.push(buffer.subarray(offset, offset + size));
  return chunks;
}

async function readTitle(buffer, { contentType = "text/html", chunkSize = 64, maxBytes = 2_000_000 } = {}) {
  const { response, record } = chunkedResponse(splitEvery(buffer, chunkSize), contentType);
  return { title: await readTitleFromResponse(response, maxBytes), record };
}

const CAFE_MUENCHEN_LATIN1 = bytes("Caf", [0xe9], " M", [0xfc], "nchen");

test("reads and normalizes a UTF-8 title split across chunks", async () => {
  const page = bytes("<html><head><title>\n  Zoë   and\t", "日本", "  </title></head><body>x</body></html>");
  for (const chunkSize of [1, 2, 3, 5, 7, 64]) {
    const { title } = await readTitle(page, { chunkSize });
    assert.equal(title, "Zoë and 日本", `chunk size ${chunkSize}`);
  }
});

test("decodes a multi-byte character split after the buffered prefix", async () => {
  const filler = `<!-- ${"x".repeat(TITLE_ENCODING_SNIFF_BYTES + 100)} -->`;
  const page = bytes("<html><head>", filler, "<title>日本語</title></head>");
  const splitAt = page.indexOf(bytes("本")) + 1;
  const { response } = chunkedResponse([page.subarray(0, splitAt), page.subarray(splitAt)]);
  assert.equal(await readTitleFromResponse(response, 2_000_000), "日本語");
});

test("stops reading and cancels after </title>", async () => {
  const chunks = [
    bytes("<html><head><title>Hi "),
    bytes("there</title>"),
    ...Array.from({ length: 8 }, () => bytes("<p>later</p>"))
  ];
  const { response, record } = chunkedResponse(chunks, "text/html; charset=utf-8");
  assert.equal(await readTitleFromResponse(response, 2_000_000), "Hi there");
  assert.equal(record.cancelled, true);
  assert.equal(record.pulls, 2);
});

test("stops reading and cancels after </head> when there is no title", async () => {
  const chunks = [
    bytes("<html><head><meta name=\"x\" content=\"y\">"),
    bytes("</head><body>"),
    ...Array.from({ length: 8 }, () => bytes("<p>later</p>"))
  ];
  const { response, record } = chunkedResponse(chunks, "text/html; charset=utf-8");
  assert.equal(await readTitleFromResponse(response, 2_000_000), "");
  assert.equal(record.cancelled, true);
  assert.equal(record.pulls, 2);
});

test("stops early after </title> while the encoding is still being sniffed", async () => {
  const chunks = [
    bytes("<html><head><title>Early</title>", " ".repeat(TITLE_ENCODING_SNIFF_BYTES)),
    ...Array.from({ length: 8 }, () => bytes("<p>later</p>"))
  ];
  const { response, record } = chunkedResponse(chunks);
  assert.equal(await readTitleFromResponse(response, 2_000_000), "Early");
  assert.equal(record.cancelled, true);
  assert.equal(record.pulls, 1);
});

test("stops at the byte cap and cancels when no title closes", async () => {
  for (const contentType of ["text/html; charset=utf-8", "text/html"]) {
    const chunks = Array.from({ length: 12 }, () => bytes("<p>0123456789012345678901234567890123456789</p>"));
    const { response, record } = chunkedResponse(chunks, contentType);
    assert.equal(await readTitleFromResponse(response, 100), "", contentType);
    assert.equal(record.cancelled, true, contentType);
    assert.equal(record.pulls, 3, contentType);
  }
});

test("the byte cap counts the buffered prefix and ignores a title beyond it", async () => {
  const page = bytes("<head>", " ".repeat(200), "<title>Too late</title>");
  const { title, record } = await readTitle(page, { chunkSize: 50, maxBytes: 100 });
  assert.equal(title, "");
  assert.equal(record.cancelled, true);
});

test("a Content-Type charset wins over a conflicting <meta> declaration", async () => {
  const page = bytes("<meta charset=\"utf-8\"><title>", CAFE_MUENCHEN_LATIN1, "</title>");
  const { title } = await readTitle(page, { contentType: "text/html; charset=windows-1252" });
  assert.equal(title, "Café München");
});

test("a <meta charset> declaration decodes a windows-1252 title", async () => {
  const page = bytes("<html><head><meta charset=\"windows-1252\"><title>", CAFE_MUENCHEN_LATIN1, "</title></head>");
  for (const chunkSize of [1, 9, 64, 4096]) {
    const { title } = await readTitle(page, { chunkSize });
    assert.equal(title, "Café München", `chunk size ${chunkSize}`);
  }
});

test("a <meta charset> is used when the Content-Type charset is unsupported", async () => {
  const page = bytes("<meta charset=windows-1252><title>", CAFE_MUENCHEN_LATIN1, "</title>");
  const { title } = await readTitle(page, { contentType: "text/html; charset=not-a-charset" });
  assert.equal(title, "Café München");
});

test("a <meta http-equiv=Content-Type> charset decodes the title", async () => {
  const inOrder = bytes(
    "<META HTTP-EQUIV='Content-Type' CONTENT='text/html; charset=ISO-8859-1'><title>", CAFE_MUENCHEN_LATIN1, "</title>"
  );
  const reordered = bytes(
    "<meta content=\"text/html;charset=windows-1252\" http-equiv=\"content-type\"><title>", CAFE_MUENCHEN_LATIN1, "</title>"
  );
  for (const page of [inOrder, reordered]) {
    const { title } = await readTitle(page);
    assert.equal(title, "Café München");
  }
});

test("meta declarations are recognized unquoted, uppercase, and after other tags", () => {
  for (const html of [
    "<meta charset=windows-1252>",
    "<META CHARSET=\"WINDOWS-1252\" />",
    "<!doctype html><html><head><meta name=viewport content=\"width=1\"><meta charset = 'windows-1252'>"
  ]) {
    assert.equal(sniffHtmlTextDecoder(bytes(html)).encoding, "windows-1252", html);
  }
});

test("meta declarations in comments or past the first 1024 bytes are ignored", () => {
  assert.equal(sniffHtmlTextDecoder(bytes("<!-- <meta charset=windows-1252> --><title>x")).encoding, "utf-8");
  const late = bytes("<!-- ", "x".repeat(TITLE_ENCODING_SNIFF_BYTES), " --><meta charset=windows-1252>");
  assert.equal(sniffHtmlTextDecoder(late).encoding, "utf-8");
});

test("a byte order mark wins over a <meta> declaration", async () => {
  assert.equal(sniffHtmlTextDecoder(bytes([0xef, 0xbb, 0xbf], "<meta charset=windows-1252>")).encoding, "utf-8");
  assert.equal(sniffHtmlTextDecoder(bytes([0xff, 0xfe, 0x3c, 0x00])).encoding, "utf-16le");
  assert.equal(sniffHtmlTextDecoder(bytes([0xfe, 0xff, 0x00, 0x3c])).encoding, "utf-16be");

  const utf8 = bytes([0xef, 0xbb, 0xbf], "<meta charset=windows-1252><title>Café</title>");
  assert.equal((await readTitle(utf8)).title, "Café");
  const utf16le = bytes([0xff, 0xfe], Buffer.from("<title>Café 日</title>", "utf16le"));
  assert.equal((await readTitle(utf16le, { chunkSize: 5 })).title, "Café 日");
  const utf16be = Buffer.from(Buffer.from("<title>Café 日</title>", "utf16le")).swap16();
  assert.equal((await readTitle(bytes([0xfe, 0xff], utf16be), { chunkSize: 5 })).title, "Café 日");
});

test("an invalid <meta> label falls back to UTF-8", async () => {
  for (const label of ["not-a-charset", "", "iso-2022-kr"]) {
    const page = bytes(`<meta charset="${label}"><title>Café</title>`);
    assert.equal(sniffHtmlTextDecoder(page).encoding, "utf-8", label);
    assert.equal((await readTitle(page)).title, "Café", label);
  }
});

test("a UTF-16 <meta> label is read as UTF-8 and x-user-defined as windows-1252", () => {
  for (const label of ["utf-16", "utf-16le", "UTF-16BE"]) {
    assert.equal(sniffHtmlTextDecoder(bytes(`<meta charset="${label}">`)).encoding, "utf-8", label);
  }
  assert.equal(sniffHtmlTextDecoder(bytes("<meta charset=\"x-user-defined\">")).encoding, "windows-1252");
});

test("a page shorter than the sniffing window still yields its title", async () => {
  const short = bytes("<meta charset=windows-1252><title>", CAFE_MUENCHEN_LATIN1, "</title>");
  assert.ok(short.length < TITLE_ENCODING_SNIFF_BYTES);
  assert.equal((await readTitle(short, { chunkSize: 4 })).title, "Café München");
  assert.equal((await readTitle(bytes("<p>no title</p>"))).title, "");
  assert.equal((await readTitle(bytes(""))).title, "");
});

test("an aborted read rejects and leaves the stream unlocked", async () => {
  const controller = new AbortController();
  const body = new ReadableStream({
    pull() {
      return new Promise((_, reject) => {
        controller.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      });
    }
  }, { highWaterMark: 0 });
  const response = { body, headers: { get: () => "text/html" } };
  const pending = readTitleFromResponse(response, 2_000_000);
  await new Promise((resolve) => setTimeout(resolve, 0));
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(body.locked, false);
});

test("truncation counts code points, so a surrogate pair is never split", () => {
  assert.equal(truncateCodePoints("ab😀cd", 3), "ab😀");
  assert.equal(truncateCodePoints("short", 48), "short");
  assert.equal(truncateCodePoints(null, 3), "");
});

test("a fetched title is cut to the shortcut title length", async () => {
  const page = bytes("<title>", "😀".repeat(MAX_SHORTCUT_TITLE_LENGTH + 5), "</title>");
  assert.equal((await readTitle(page)).title, "😀".repeat(MAX_SHORTCUT_TITLE_LENGTH));
});

test("og:title and twitter:title stand in for a missing <title>", async (t) => {
  const meta = (attributes) => ({ getAttribute: (name) => attributes[name] ?? null });
  let metas = [];
  t.mock.method(FakeDOMParser.prototype, "parseFromString", () => ({
    querySelector: () => null,
    querySelectorAll: () => metas
  }));
  const read = async () => (await readTitle(bytes("<head></head>"))).title;

  metas = [meta({ name: "description", content: "no" }), meta({ property: "OG:Title", content: "  Open\n Graph " })];
  assert.equal(await read(), "Open Graph");
  metas = [meta({ property: "og:title" }), meta({ name: "twitter:title", content: "Card" })];
  assert.equal(await read(), "Card");
  metas = [meta({ content: "unnamed" })];
  assert.equal(await read(), "");
});

test("only HTML content types count as an HTML response", () => {
  const response = (value) => ({ headers: { get: () => value } });
  for (const value of ["text/html", " TEXT/HTML; charset=utf-8", "application/xhtml+xml"]) {
    assert.equal(isHtmlResponse(response(value)), true, value);
  }
  for (const value of ["text/htmlx", "text/plain", "", null]) {
    assert.equal(isHtmlResponse(response(value)), false, String(value));
  }
});

test("a response without a readable body is rejected", async () => {
  await assert.rejects(readTitleFromResponse({ body: null }, 100), /could not be streamed/);
});

test("a title already read survives a failed stream cancellation", async () => {
  const chunks = [bytes("<title>Kept</title>")];
  const reader = {
    read: async () => (chunks.length ? { done: false, value: chunks.shift() } : { done: true }),
    cancel: async () => { throw new Error("already closed"); },
    releaseLock() {}
  };
  const response = { body: { getReader: () => reader }, headers: { get: () => "text/html; charset=utf-8" } };
  assert.equal(await readTitleFromResponse(response, 1_000), "Kept");
});
