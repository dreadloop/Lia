(function initializeLiaTitlePolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaTitlePolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  // Legacy pages declare their encoding in a <meta> tag near the top of <head>.
  // The HTML standard's prescan also looks only at the first 1024 bytes.
  const TITLE_ENCODING_SNIFF_BYTES = 1024;
  const MAX_SHORTCUT_TITLE_LENGTH = 48;

  function truncateCodePoints(value, maximum) {
    return [...String(value || "")].slice(0, maximum).join("");
  }

  function isHtmlResponse(response) {
    const contentType = response.headers.get("content-type") || "";
    return /^(text\/html|application\/xhtml\+xml)(?:;|$)/i.test(contentType.trim());
  }

  async function readTitleFromResponse(response, maxBytes) {
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Title lookup response could not be streamed");

    // Without a usable Content-Type charset, hold back the first bytes until the
    // page's own declaration can be read.
    let decoder = titleDecoderFromContentType(response.headers.get("content-type"));
    const sniffChunks = [];
    let sniffedBytes = 0;
    let totalBytes = 0;
    let html = "";
    let closedTitleChecked = false;
    try {
      while (true) {
        const { done, value } = await reader.read();
        let chunk = value;
        if (!decoder) {
          if (!done) {
            sniffChunks.push(value);
            sniffedBytes += value.byteLength;
            if (sniffedBytes < Math.min(TITLE_ENCODING_SNIFF_BYTES, maxBytes)) continue;
          }
          chunk = concatByteChunks(sniffChunks, sniffedBytes);
          decoder = sniffHtmlTextDecoder(chunk);
        }

        if (chunk) {
          const remainingBytes = maxBytes - totalBytes;
          const bytes = chunk.byteLength > remainingBytes
            ? chunk.subarray(0, remainingBytes)
            : chunk;
          totalBytes += bytes.byteLength;
          html += decoder.decode(bytes, { stream: totalBytes < maxBytes });

          let completeTitle = "";
          if (!closedTitleChecked && /<\/title\s*>/i.test(html)) {
            closedTitleChecked = true;
            completeTitle = extractTitleMetadata(html);
          }
          if (completeTitle || /<\/head\s*>/i.test(html)) {
            await cancelResponseReader(reader);
            html += decoder.decode();
            return completeTitle || extractTitleMetadata(html);
          }

          if (totalBytes >= maxBytes) {
            await cancelResponseReader(reader);
            html += decoder.decode();
            break;
          }
        }

        if (done) {
          html += decoder.decode();
          break;
        }
      }
    } finally {
      reader.releaseLock();
    }
    return extractTitleMetadata(html);
  }

  async function cancelResponseReader(reader) {
    try {
      await reader.cancel();
    } catch {
      // A timeout or completed connection may close the stream first. The title
      // already collected remains usable.
    }
  }

  function concatByteChunks(chunks, totalBytes) {
    const bytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes;
  }

  // Returns null for a missing or unsupported label, and for the "replacement"
  // encodings, which decode every byte to U+FFFD.
  function textDecoderForLabel(label) {
    try {
      const decoder = new TextDecoder(label);
      return decoder.encoding === "replacement" ? null : decoder;
    } catch {
      return null;
    }
  }

  function titleDecoderFromContentType(contentType) {
    const label = String(contentType || "").match(/charset\s*=\s*["']?([^;\s"']+)/i)?.[1];
    return label ? textDecoderForLabel(label) : null;
  }

  // Simplified HTML encoding sniffing for a page whose Content-Type header names
  // no usable charset: a byte order mark first, then a <meta> declaration in the
  // leading bytes, then UTF-8.
  function sniffHtmlTextDecoder(bytes) {
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder("utf-8");
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le");
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be");

    const prefix = new TextDecoder("windows-1252")
      .decode(bytes.subarray(0, TITLE_ENCODING_SNIFF_BYTES));
    let label = findMetaCharsetLabel(prefix).toLowerCase();
    // A <meta> tag is itself ASCII text, so a page declaring UTF-16 there must
    // really be UTF-8. x-user-defined is treated as windows-1252, as browsers do.
    if (label === "x-user-defined") label = "windows-1252";
    const decoder = label ? textDecoderForLabel(label) : null;
    if (!decoder || decoder.encoding.startsWith("utf-16")) return new TextDecoder("utf-8");
    return decoder;
  }

  function findMetaCharsetLabel(text) {
    const withoutComments = text.replace(/<!--[\s\S]*?(?:-->|$)/g, "");
    for (const [, tagBody] of withoutComments.matchAll(/<meta(?=[\s/])((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi)) {
      const attributes = new Map();
      for (const [, name, quotedDouble, quotedSingle, bare] of tagBody.matchAll(
        /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g
      )) {
        const key = name.toLowerCase();
        if (!attributes.has(key)) attributes.set(key, quotedDouble ?? quotedSingle ?? bare ?? "");
      }
      const charset = attributes.get("charset")?.trim();
      if (charset) return charset;
      if (attributes.get("http-equiv")?.trim().toLowerCase() === "content-type") {
        const declared = attributes.get("content")?.match(/charset\s*=\s*["']?\s*([^\s;"']+)/i)?.[1];
        if (declared) return declared;
      }
    }
    return "";
  }

  function extractTitleMetadata(html) {
    const document = new DOMParser().parseFromString(html, "text/html");
    const title = normalizeFetchedTitle(document.querySelector("title")?.textContent);
    if (title) return title;

    for (const meta of document.querySelectorAll("meta")) {
      const key = (meta.getAttribute("property") || meta.getAttribute("name") || "").toLowerCase();
      if (key === "og:title" || key === "twitter:title") {
        const content = normalizeFetchedTitle(meta.getAttribute("content"));
        if (content) return content;
      }
    }
    return "";
  }

  function normalizeFetchedTitle(value) {
    return typeof value === "string"
      ? truncateCodePoints(value.replace(/\s+/g, " ").trim(), MAX_SHORTCUT_TITLE_LENGTH)
      : "";
  }

  // Names a copy "X copy", "X copy 2", and so on, whichever is free first. A copy
  // of a copy counts on from the original name. A long name gives up its own end,
  // never the suffix.
  function copyTitle(title, takenTitles, maximum = MAX_SHORTCUT_TITLE_LENGTH) {
    const source = String(title || "Shortcut").trim() || "Shortcut";
    const base = source.replace(/\s+copy(?: \d+)?$/i, "");
    const taken = new Set(takenTitles.map((taken) => taken.toLocaleLowerCase()));
    for (let number = 1; ; number += 1) {
      const suffix = number === 1 ? " copy" : ` copy ${number}`;
      const name = `${truncateCodePoints(base, maximum - suffix.length).trimEnd()}${suffix}`;
      if (!taken.has(name.toLocaleLowerCase())) return name;
    }
  }

  return Object.freeze({
    MAX_SHORTCUT_TITLE_LENGTH,
    copyTitle,
    isHtmlResponse,
    readTitleFromResponse,
    sniffHtmlTextDecoder,
    truncateCodePoints
  });
}));
