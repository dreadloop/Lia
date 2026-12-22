const test = require("node:test");
const assert = require("node:assert/strict");
const {
  backgroundDerivativeCovers,
  backgroundDerivativeDimensions,
  backgroundDerivativeRequirement,
  imageNeedsNormalization,
  imageDimensionsWithinLimit,
  isIco,
  isStaticPng,
  isStaticWebp,
  readRasterDimensions,
  MAX_BACKGROUND_UPLOAD_BYTES,
  MAX_STORED_ASSET_ICON_READ_BYTES,
  isSafeImageDataUrl,
  isSafeTileImageDataUrl,
  isSupportedStaticBackgroundBytes,
  staticBackgroundFormatContentType
} = require("../image-policy.js");

test("background derivative requirements bucket physical viewport pixels", () => {
  assert.deepEqual(
    backgroundDerivativeRequirement({ width: 1280, height: 720, pixelRatio: 2 }),
    { width: 2560, height: 1536 }
  );
  assert.deepEqual(
    backgroundDerivativeRequirement({ width: 1000, height: 700, pixelRatio: 1.5 }),
    { width: 1536, height: 1280 }
  );
  assert.equal(backgroundDerivativeRequirement({ width: 0, height: 700, pixelRatio: 2 }), null);
});

test("background derivatives preserve source aspect ratio and never upscale", () => {
  assert.deepEqual(
    backgroundDerivativeDimensions(
      { width: 3840, height: 2160 },
      { width: 1280, height: 768 }
    ),
    { width: 1365, height: 768 }
  );
  assert.deepEqual(
    backgroundDerivativeDimensions(
      { width: 800, height: 600 },
      { width: 1536, height: 1024 }
    ),
    { width: 800, height: 600 }
  );
});

test("background derivative coverage checks both physical dimensions", () => {
  assert.equal(
    backgroundDerivativeCovers({ width: 2048, height: 1280 }, { width: 1920, height: 1080 }),
    true
  );
  assert.equal(
    backgroundDerivativeCovers({ width: 2048, height: 900 }, { width: 1920, height: 1080 }),
    false
  );
});

const ICON_DECODE_LIMITS = {
  maxDimension: 4096,
  maxPixels: 4_000_000
};
const ICON_OUTPUT_LIMITS = {
  maxDimension: 1000,
  maxPixels: 1_000_000
};
const BACKGROUND_LIMITS = {
  maxDimension: 16_384,
  maxPixels: 40_000_000
};

function pngDimensions(width, height) {
  const bytes = new Uint8Array(24);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
  writeUint32BigEndian(bytes, 8, 13);
  bytes.set([73, 72, 68, 82], 12);
  writeUint32BigEndian(bytes, 16, width);
  writeUint32BigEndian(bytes, 20, height);
  return bytes;
}

function jpegDimensions(width, height) {
  return Uint8Array.from([
    0xff, 0xd8,
    0xff, 0xc0,
    0x00, 0x11,
    0x08,
    (height >>> 8) & 0xff, height & 0xff,
    (width >>> 8) & 0xff, width & 0xff,
    0x03,
    0x01, 0x11, 0x00,
    0x02, 0x11, 0x00,
    0x03, 0x11, 0x00,
    0xff, 0xd9
  ]);
}

function webpDimensions(width, height) {
  return riff(vp8xChunk(width, height), losslessChunk(width, height));
}

function icoWithPng(width, height) {
  const png = pngDimensions(width, height);
  const bytes = new Uint8Array(22 + png.length);
  bytes.set([0, 0, 1, 0, 1, 0], 0);
  bytes[6] = width >= 256 ? 0 : width;
  bytes[7] = height >= 256 ? 0 : height;
  writeUint32LittleEndian(bytes, 14, png.length);
  writeUint32LittleEndian(bytes, 18, 22);
  bytes.set(png, 22);
  return bytes;
}

function writeUint24LittleEndian(bytes, offset, value) {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
}

function writeUint32BigEndian(bytes, offset, value) {
  bytes[offset] = (value >>> 24) & 0xff;
  bytes[offset + 1] = (value >>> 16) & 0xff;
  bytes[offset + 2] = (value >>> 8) & 0xff;
  bytes[offset + 3] = value & 0xff;
}

function writeUint32LittleEndian(bytes, offset, value) {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

test("PNG dimension checks reject an invalid IHDR chunk length", () => {
  for (const length of [0, 12, 14, 0xffffffff]) {
    const bytes = pngDimensions(512, 512);
    writeUint32BigEndian(bytes, 8, length);
    assert.deepEqual(readRasterDimensions(bytes, "image/png"), []);
    assert.equal(imageDimensionsWithinLimit(bytes, "image/png", ICON_DECODE_LIMITS), false);
  }
});

test("icons at the stored-size ceiling do not need resizing", () => {
  assert.equal(
    imageDimensionsWithinLimit(pngDimensions(1000, 1000), "image/png", ICON_OUTPUT_LIMITS),
    true
  );
});

test("icons over the stored-size ceiling are selected for resizing", () => {
  assert.equal(
    imageDimensionsWithinLimit(pngDimensions(1001, 1000), "image/png", ICON_OUTPUT_LIMITS),
    false
  );
});

test("icons within the dimension limit are recompressed when their file is too large", () => {
  const bytes = pngDimensions(512, 512);
  assert.equal(
    imageNeedsNormalization(bytes, "image/png", 600_000, ICON_OUTPUT_LIMITS, 512_000),
    true
  );
});

test("icons within both stored limits remain byte-for-byte unchanged", () => {
  const bytes = pngDimensions(512, 512);
  assert.equal(
    imageNeedsNormalization(bytes, "image/png", 100_000, ICON_OUTPUT_LIMITS, 512_000),
    false
  );
});

test("reasonably large icon sources remain eligible for resizing", () => {
  assert.equal(
    imageDimensionsWithinLimit(pngDimensions(2000, 2000), "image/png", ICON_DECODE_LIMITS),
    true
  );
});

test("absurd icon dimensions are rejected before decode", () => {
  assert.equal(
    imageDimensionsWithinLimit(pngDimensions(4097, 1024), "image/png", ICON_DECODE_LIMITS),
    false
  );
});

test("standard 8K backgrounds remain supported", () => {
  assert.equal(
    imageDimensionsWithinLimit(jpegDimensions(7680, 4320), "image/jpeg", BACKGROUND_LIMITS),
    true
  );
});

test("backgrounds exceeding the pixel budget are rejected", () => {
  assert.equal(
    imageDimensionsWithinLimit(webpDimensions(10_000, 5_000), "image/webp", BACKGROUND_LIMITS),
    false
  );
});

test("extreme panoramas exceeding the side limit are rejected", () => {
  assert.equal(
    imageDimensionsWithinLimit(webpDimensions(16_385, 1000), "image/webp", BACKGROUND_LIMITS),
    false
  );
});

test("embedded ICO image dimensions are inspected rather than trusting the directory", () => {
  assert.equal(
    imageDimensionsWithinLimit(icoWithPng(5000, 1000), "image/x-icon", ICON_DECODE_LIMITS),
    false
  );
});

test("PNG, JPEG, and WebP dimensions are read from their headers", () => {
  assert.deepEqual(readRasterDimensions(pngDimensions(320, 240), "image/png"), [
    { width: 320, height: 240 }
  ]);
  assert.deepEqual(readRasterDimensions(jpegDimensions(1920, 1080), "image/jpeg"), [
    { width: 1920, height: 1080 }
  ]);
  assert.deepEqual(readRasterDimensions(webpDimensions(3840, 2160), "image/webp"), [
    { width: 3840, height: 2160 }
  ]);
});

// Byte-array builders for the format tests. Each helper exposes the fields a
// case needs to break.

const ascii = (text) => [...text].map((character) => character.charCodeAt(0));
const le16 = (value) => [value & 0xff, (value >>> 8) & 0xff];
const le24 = (value) => [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff];
const le32 = (value) => [...le24(value), (value >>> 24) & 0xff];
const be32 = (value) => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];

// A RIFF chunk. Odd payloads get the pad byte RIFF requires after them.
function riffChunk(type, payload, { pad = payload.length % 2 === 1 } = {}) {
  return [...ascii(type), ...le32(payload.length), ...payload, ...(pad ? [0] : [])];
}

// A WebP file whose RIFF size matches its chunks.
function riff(...chunks) {
  const body = [...ascii("WEBP"), ...chunks.flat()];
  return Uint8Array.from([...ascii("RIFF"), ...le32(body.length), ...body]);
}

const VP8X_ANIMATION_FLAG = 0x02;

function vp8xChunk(width, height, flags = 0) {
  return riffChunk("VP8X", [flags, 0, 0, 0, ...le24(width - 1), ...le24(height - 1)]);
}

// Lossy frame: 3-byte frame tag, start code, then 14-bit sizes plus 2 scale bits.
function lossyChunk(width, height, { startCode = [0x9d, 0x01, 0x2a], scale = 0, length = 10 } = {}) {
  const payload = [0, 0, 0, ...startCode, ...le16(width | (scale << 14)), ...le16(height)];
  return riffChunk("VP8 ", payload.slice(0, length));
}

// Lossless frame: signature byte, then 14-bit width-1 and height-1.
function losslessChunk(width, height, { signature = 0x2f, length = 5 } = {}) {
  const packed = (width - 1) + (height - 1) * 0x4000;
  const payload = [signature, packed & 0xff, (packed >>> 8) & 0xff, (packed >>> 16) & 0xff, (packed >>> 24) & 0x0f];
  return riffChunk("VP8L", payload.slice(0, length));
}

const dimensionsOf = (bytes, type) => readRasterDimensions(bytes, type);
const webpFits = (bytes, limits) => imageDimensionsWithinLimit(bytes, "image/webp", limits);

test("lossy WebP dimensions are read from the VP8 frame header", () => {
  assert.deepEqual(dimensionsOf(riff(lossyChunk(640, 480)), "image/webp"), [{ width: 640, height: 480 }]);
  assert.deepEqual(dimensionsOf(riff(lossyChunk(1, 1)), "image/webp"), [{ width: 1, height: 1 }]);
});

test("lossy WebP ignores the horizontal scale bits when reading the width", () => {
  assert.deepEqual(dimensionsOf(riff(lossyChunk(640, 480, { scale: 3 })), "image/webp"), [
    { width: 640, height: 480 }
  ]);
});

test("lossy WebP is accepted at the icon limit and rejected one pixel over", () => {
  assert.equal(webpFits(riff(lossyChunk(4096, 900)), ICON_DECODE_LIMITS), true);
  assert.equal(webpFits(riff(lossyChunk(4097, 900)), ICON_DECODE_LIMITS), false);
  assert.equal(webpFits(riff(lossyChunk(900, 4097)), ICON_DECODE_LIMITS), false);
});

test("lossy WebP reaches the largest size the format can store within the background limit", () => {
  // The frame header holds 14 bits, so 16,383 is the largest lossy side.
  assert.equal(webpFits(riff(lossyChunk(16_383, 2000)), BACKGROUND_LIMITS), true);
  assert.equal(webpFits(riff(lossyChunk(16_383, 2441)), BACKGROUND_LIMITS), true);
  assert.equal(webpFits(riff(lossyChunk(16_383, 2442)), BACKGROUND_LIMITS), false);
});

test("lossy WebP with a bad start code or truncated frame header is rejected", () => {
  for (const startCode of [[0x9d, 0x01, 0x2b], [0x00, 0x01, 0x2a], [0x9d, 0x00, 0x2a]]) {
    const bytes = riff(lossyChunk(64, 64, { startCode }));
    assert.deepEqual(dimensionsOf(bytes, "image/webp"), []);
    assert.equal(webpFits(bytes, ICON_DECODE_LIMITS), false);
  }
  for (const length of [0, 6, 9]) {
    assert.deepEqual(dimensionsOf(riff(lossyChunk(64, 64, { length })), "image/webp"), []);
  }
});

test("lossless WebP dimensions are read from the VP8L header", () => {
  assert.deepEqual(dimensionsOf(riff(losslessChunk(640, 480)), "image/webp"), [{ width: 640, height: 480 }]);
  assert.deepEqual(dimensionsOf(riff(losslessChunk(1, 1)), "image/webp"), [{ width: 1, height: 1 }]);
  assert.deepEqual(dimensionsOf(riff(losslessChunk(16_384, 16_384)), "image/webp"), [
    { width: 16_384, height: 16_384 }
  ]);
});

test("lossless WebP is accepted at the icon and background limits and rejected over them", () => {
  assert.equal(webpFits(riff(losslessChunk(4096, 900)), ICON_DECODE_LIMITS), true);
  assert.equal(webpFits(riff(losslessChunk(4097, 900)), ICON_DECODE_LIMITS), false);
  assert.equal(webpFits(riff(losslessChunk(900, 4097)), ICON_DECODE_LIMITS), false);
  assert.equal(webpFits(riff(losslessChunk(16_384, 2441)), BACKGROUND_LIMITS), true);
  // 14 bits cannot store 16,385, so the side limit is checked at its maximum
  // and the pixel budget one pixel over.
  assert.equal(webpFits(riff(losslessChunk(16_384, 2442)), BACKGROUND_LIMITS), false);
  assert.equal(webpFits(riff(losslessChunk(8000, 5000)), BACKGROUND_LIMITS), true);
  assert.equal(webpFits(riff(losslessChunk(8001, 5000)), BACKGROUND_LIMITS), false);
});

test("lossless WebP with a bad signature byte or truncated header is rejected", () => {
  assert.deepEqual(dimensionsOf(riff(losslessChunk(64, 64, { signature: 0x2e })), "image/webp"), []);
  for (const length of [0, 1, 4]) {
    assert.deepEqual(dimensionsOf(riff(losslessChunk(64, 64, { length })), "image/webp"), []);
  }
});

test("a WebP cut short of its declared RIFF size or chunk length is rejected", () => {
  const whole = riff(lossyChunk(64, 64));
  assert.deepEqual(dimensionsOf(whole.subarray(0, whole.length - 1), "image/webp"), []);
  assert.deepEqual(dimensionsOf(whole.subarray(0, 19), "image/webp"), []);
  const oversizedChunk = Uint8Array.from(whole);
  oversizedChunk.set(le32(0xffffffff), 16);
  assert.deepEqual(dimensionsOf(oversizedChunk, "image/webp"), []);
});

test("a bad first frame chunk is not skipped in favor of a later valid one", () => {
  const bytes = riff(losslessChunk(64, 64, { signature: 0x2e }), losslessChunk(64, 64));
  assert.deepEqual(dimensionsOf(bytes, "image/webp"), []);
});

test("extended WebP is accepted when the canvas and frame agree", () => {
  assert.deepEqual(
    dimensionsOf(riff(vp8xChunk(300, 200), losslessChunk(300, 200)), "image/webp"),
    [{ width: 300, height: 200 }]
  );
  assert.deepEqual(
    dimensionsOf(riff(vp8xChunk(300, 200), lossyChunk(300, 200)), "image/webp"),
    [{ width: 300, height: 200 }]
  );
});

test("extended WebP with a small canvas around a huge frame is rejected before decode", () => {
  for (const frame of [losslessChunk(16_000, 16_000), lossyChunk(16_000, 16_000)]) {
    const bytes = riff(vp8xChunk(10, 10), frame);
    assert.deepEqual(dimensionsOf(bytes, "image/webp"), []);
    assert.equal(webpFits(bytes, ICON_DECODE_LIMITS), false);
    assert.equal(webpFits(bytes, BACKGROUND_LIMITS), false);
  }
});

test("extended WebP is rejected when the canvas differs from the frame in either direction", () => {
  assert.deepEqual(dimensionsOf(riff(vp8xChunk(20, 10), losslessChunk(10, 10)), "image/webp"), []);
  assert.deepEqual(dimensionsOf(riff(vp8xChunk(10, 20), losslessChunk(10, 10)), "image/webp"), []);
  assert.deepEqual(dimensionsOf(riff(vp8xChunk(10, 10), losslessChunk(20, 10)), "image/webp"), []);
  // A huge claimed canvas must not make a small frame look unsafe or safe.
  assert.deepEqual(dimensionsOf(riff(vp8xChunk(16_385, 10), losslessChunk(16_384, 10)), "image/webp"), []);
});

test("extended WebP without a frame chunk, or with a malformed VP8X, is rejected", () => {
  assert.deepEqual(dimensionsOf(riff(vp8xChunk(10, 10)), "image/webp"), []);
  assert.deepEqual(dimensionsOf(riff(vp8xChunk(10, 10), riffChunk("EXIF", [1, 2, 3, 4])), "image/webp"), []);
  assert.deepEqual(dimensionsOf(riff(riffChunk("VP8X", [0, 0, 0, 0, 9, 0, 0, 9]), losslessChunk(10, 10)), "image/webp"), []);
  assert.deepEqual(
    dimensionsOf(riff(vp8xChunk(10, 10), vp8xChunk(10, 10), losslessChunk(10, 10)), "image/webp"),
    []
  );
});

test("extended WebP scans past other chunks to the frame, padding odd sizes", () => {
  const withAlpha = riff(vp8xChunk(30, 20), riffChunk("ALPH", [1, 2, 3]), lossyChunk(30, 20));
  assert.deepEqual(dimensionsOf(withAlpha, "image/webp"), [{ width: 30, height: 20 }]);
  assert.deepEqual(
    dimensionsOf(riff(vp8xChunk(30, 20), riffChunk("ICCP", [1, 2, 3, 4]), losslessChunk(30, 20)), "image/webp"),
    [{ width: 30, height: 20 }]
  );
  // Without its pad byte the odd chunk misaligns the scan, so the frame is missed.
  const unpadded = riff(vp8xChunk(30, 20), riffChunk("ALPH", [1, 2, 3], { pad: false }), lossyChunk(30, 20));
  assert.deepEqual(dimensionsOf(unpadded, "image/webp"), []);
});

test("the frame scan does not read an animated WebP's frames", () => {
  const animated = riff(
    vp8xChunk(10, 10, VP8X_ANIMATION_FLAG),
    riffChunk("ANIM", [0, 0, 0, 0, 0, 0]),
    riffChunk("ANMF", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...losslessChunk(10, 10)])
  );
  assert.deepEqual(dimensionsOf(animated, "image/webp"), []);
  assert.equal(isStaticWebp(animated), false);
});

test("static WebP detection accepts lossy, lossless, and extended files", () => {
  assert.equal(isStaticWebp(riff(lossyChunk(8, 8))), true);
  assert.equal(isStaticWebp(riff(losslessChunk(8, 8))), true);
  assert.equal(isStaticWebp(riff(vp8xChunk(8, 8), riffChunk("ALPH", [1]), lossyChunk(8, 8))), true);
  // Odd-sized frame chunk, padded and counted in the RIFF size.
  assert.equal(isStaticWebp(riff(riffChunk("VP8L", [0x2f, 0, 0, 0, 0]))), true);
});

test("static WebP detection rejects animation flags and animation chunks", () => {
  assert.equal(isStaticWebp(riff(vp8xChunk(8, 8, VP8X_ANIMATION_FLAG), losslessChunk(8, 8))), false);
  assert.equal(isStaticWebp(riff(vp8xChunk(8, 8), riffChunk("ANIM", [0, 0, 0, 0, 0, 0]), losslessChunk(8, 8))), false);
  assert.equal(isStaticWebp(riff(vp8xChunk(8, 8), riffChunk("ANMF", new Array(16).fill(0)))), false);
});

test("static WebP detection rejects malformed containers", () => {
  const good = riff(lossyChunk(8, 8));
  assert.equal(isStaticWebp(good.subarray(0, good.length - 1)), false);
  assert.equal(isStaticWebp(riff(riffChunk("EXIF", [1, 2, 3, 4]))), false);
  assert.equal(isStaticWebp(riff(riffChunk("VP8X", [0, 0, 0, 0, 0, 0, 0, 0]))), false);
  const wrongTag = Uint8Array.from(good);
  wrongTag.set(ascii("RIFX"), 0);
  assert.equal(isStaticWebp(wrongTag), false);
  const trailing = riff(lossyChunk(8, 8), [1, 2, 3, 4]);
  assert.equal(isStaticWebp(trailing), false);
  // A RIFF size that leaves out the pad byte lands mid-chunk.
  const shortSize = riff(riffChunk("VP8L", [0x2f, 0, 0, 0, 0]));
  new DataView(shortSize.buffer).setUint32(4, shortSize.length - 9, true);
  assert.equal(isStaticWebp(shortSize.subarray(0, shortSize.length - 1)), false);
});

// ICO builders. Each entry is { payload, width, height } where width and
// height are the directory's single bytes (0 means 256).
function ico(entries, { type = 1, count = entries.length, directoryOnly = false } = {}) {
  const directoryLength = 6 + entries.length * 16;
  let dataOffset = directoryLength;
  const directory = [0, 0, type, 0, ...le16(count)];
  const payloads = [];
  for (const { payload, width = 0, height = 0, size = payload.length, offset = dataOffset } of entries) {
    directory.push(width, height, 0, 0, 1, 0, 32, 0, ...le32(size), ...le32(offset));
    payloads.push(payload);
    dataOffset += payload.length;
  }
  return Uint8Array.from(directoryOnly ? directory : [...directory, ...payloads.flat()]);
}

// BITMAPINFOHEADER. The stored height covers the XOR and AND masks, so it is
// twice the image height.
function dibPayload({ width, storedHeight, headerSize = 40, length = 40 + 16 }) {
  const header = [...le32(headerSize), ...le32(width), ...le32(storedHeight >>> 0), ...le16(1), ...le16(32)];
  const bytes = new Array(length).fill(0);
  bytes.splice(0, header.length, ...header);
  return bytes;
}

// BITMAPCOREHEADER, with 16-bit dimensions.
function coreDibPayload(width, storedHeight) {
  return [...le32(12), ...le16(width), ...le16(storedHeight), ...le16(1), ...le16(24), 0, 0, 0, 0];
}

const pngBytes = (width, height) => [...pngDimensions(width, height)];
const icoFits = (bytes, limits) => imageDimensionsWithinLimit(bytes, "image/x-icon", limits);

test("ICO bitmap entries report their width and half the stored height", () => {
  const bytes = ico([{ payload: dibPayload({ width: 32, storedHeight: 64 }), width: 32, height: 32 }]);
  assert.deepEqual(dimensionsOf(bytes, "image/x-icon"), [{ width: 32, height: 32 }]);
  assert.deepEqual(dimensionsOf(bytes, "image/vnd.microsoft.icon"), [{ width: 32, height: 32 }]);
});

test("ICO bitmap heights round up and accept top-down bitmaps", () => {
  const odd = ico([{ payload: dibPayload({ width: 16, storedHeight: 65 }) }]);
  assert.deepEqual(dimensionsOf(odd, "image/x-icon"), [{ width: 16, height: 33 }]);
  const topDown = ico([{ payload: dibPayload({ width: 16, storedHeight: -64 }) }]);
  assert.deepEqual(dimensionsOf(topDown, "image/x-icon"), [{ width: 16, height: 32 }]);
});

test("ICO bitmap entries use the old 12-byte header layout when present", () => {
  const bytes = ico([{ payload: coreDibPayload(48, 96) }]);
  assert.deepEqual(dimensionsOf(bytes, "image/x-icon"), [{ width: 48, height: 48 }]);
});

test("ICO bitmap entries are limited by the bitmap header, not the directory bytes", () => {
  assert.equal(icoFits(ico([{ payload: dibPayload({ width: 4096, storedHeight: 1800 }), width: 1, height: 1 }]), ICON_DECODE_LIMITS), true);
  assert.equal(icoFits(ico([{ payload: dibPayload({ width: 4097, storedHeight: 1800 }), width: 1, height: 1 }]), ICON_DECODE_LIMITS), false);
  assert.equal(icoFits(ico([{ payload: dibPayload({ width: 64, storedHeight: 8194 }), width: 1, height: 1 }]), ICON_DECODE_LIMITS), false);
});

test("ICO entries with an unreadable bitmap header fall back to the directory, where 0 means 256", () => {
  const unreadable = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
  assert.deepEqual(dimensionsOf(ico([{ payload: unreadable, width: 0, height: 0 }]), "image/x-icon"), [
    { width: 256, height: 256 }
  ]);
  assert.deepEqual(dimensionsOf(ico([{ payload: unreadable, width: 0, height: 48 }]), "image/x-icon"), [
    { width: 256, height: 48 }
  ]);
  assert.deepEqual(dimensionsOf(ico([{ payload: unreadable, width: 24, height: 0 }]), "image/x-icon"), [
    { width: 24, height: 256 }
  ]);
  // A short payload and a header size that exceeds the payload take the same path.
  assert.deepEqual(dimensionsOf(ico([{ payload: [1, 2, 3], width: 16, height: 16 }]), "image/x-icon"), [
    { width: 16, height: 16 }
  ]);
  const oversizedHeader = dibPayload({ width: 8, storedHeight: 16, headerSize: 500 });
  assert.deepEqual(dimensionsOf(ico([{ payload: oversizedHeader, width: 8, height: 8 }]), "image/x-icon"), [
    { width: 8, height: 8 }
  ]);
});

test("ICO directories with several entries report each, and one oversized entry fails them all", () => {
  const small = { payload: dibPayload({ width: 16, storedHeight: 32 }) };
  const embeddedPng = { payload: pngBytes(64, 48), width: 64, height: 48 };
  assert.deepEqual(dimensionsOf(ico([small, embeddedPng]), "image/x-icon"), [
    { width: 16, height: 16 },
    { width: 64, height: 48 }
  ]);
  assert.equal(icoFits(ico([small, embeddedPng]), ICON_DECODE_LIMITS), true);
  const hugePng = { payload: pngBytes(5000, 10), width: 0, height: 10 };
  assert.equal(icoFits(ico([small, hugePng]), ICON_DECODE_LIMITS), false);
});

test("ICO entries holding PNG data report the PNG header size", () => {
  assert.deepEqual(dimensionsOf(ico([{ payload: pngBytes(128, 96), width: 1, height: 1 }]), "image/x-icon"), [
    { width: 128, height: 96 }
  ]);
});

test("ICO files with a bad header, truncated directory, or truncated entry data are rejected", () => {
  const entry = { payload: dibPayload({ width: 16, storedHeight: 32 }) };
  const good = ico([entry]);
  assert.deepEqual(dimensionsOf(good, "image/x-icon"), [{ width: 16, height: 16 }]);
  assert.deepEqual(dimensionsOf(ico([entry], { type: 2 }), "image/x-icon"), []);
  assert.deepEqual(dimensionsOf(ico([entry], { count: 0 }), "image/x-icon"), []);
  assert.deepEqual(dimensionsOf(ico([entry], { count: 3 }), "image/x-icon"), []);
  assert.deepEqual(dimensionsOf(good.subarray(0, 21), "image/x-icon"), []);
  assert.deepEqual(dimensionsOf(good.subarray(0, good.length - 1), "image/x-icon"), []);
  assert.deepEqual(dimensionsOf(ico([{ ...entry, size: 0 }]), "image/x-icon"), []);
  assert.deepEqual(dimensionsOf(ico([{ ...entry, offset: 10 }]), "image/x-icon"), []);
  assert.deepEqual(dimensionsOf(ico([{ ...entry, size: 0xffffffff }]), "image/x-icon"), []);
  assert.deepEqual(dimensionsOf(ico([entry], { directoryOnly: true }), "image/x-icon"), []);
});

test("static PNG detection accepts a complete static file", () => {
  assert.equal(isStaticPng(Uint8Array.from(pngFile())), true);
  assert.equal(isStaticPng(Uint8Array.from(pngFile([pngChunk("IDAT", [1, 2, 3])]))), true);
});

test("static PNG detection rejects every animation chunk", () => {
  for (const type of ["acTL", "fcTL", "fdAT"]) {
    assert.equal(isStaticPng(Uint8Array.from(pngFile([pngChunk(type, new Array(8).fill(0))]))), false);
  }
  // acTL after image data is still animation.
  const late = pngFile([pngChunk("IDAT", [0]), pngChunk("acTL", [0, 0, 0, 1, 0, 0, 0, 0])]);
  assert.equal(isStaticPng(Uint8Array.from(late)), false);
});

test("static PNG detection rejects malformed files", () => {
  const good = pngFile();
  assert.equal(isStaticPng(Uint8Array.from(good.slice(0, good.length - 1))), false);
  assert.equal(isStaticPng(Uint8Array.from(good.slice(0, 33))), false);
  assert.equal(isStaticPng(Uint8Array.from([0, ...good.slice(1)])), false);
  assert.equal(isStaticPng(Uint8Array.from(pngFile([], { header: pngChunk("IDAT", new Array(13).fill(0)) }))), false);
  assert.equal(isStaticPng(Uint8Array.from(pngFile([], { header: pngChunk("IHDR", new Array(12).fill(0)) }))), false);
  assert.equal(isStaticPng(Uint8Array.from(pngFile([], { end: pngChunk("IEND", [0]) }))), false);
  const oversized = Uint8Array.from(good);
  oversized.set(be32(0xffffffff), 8);
  assert.equal(isStaticPng(oversized), false);
});

test("ICO detection checks every directory entry's embedded PNG for animation", () => {
  const animatedPng = pngFile([pngChunk("acTL", new Array(8).fill(0))]);
  const staticEntry = { payload: pngFile() };
  assert.equal(isIco(ico([staticEntry])), true);
  assert.equal(isIco(ico([{ payload: dibPayload({ width: 16, storedHeight: 32 }) }])), true);
  assert.equal(isIco(ico([staticEntry, { payload: animatedPng }])), false);
  assert.equal(isIco(ico([staticEntry]).subarray(0, 30)), false);
  assert.equal(isIco(ico([staticEntry], { type: 2 })), false);
  assert.equal(isIco(ico([{ ...staticEntry, size: 0 }])), false);
});

function pngChunk(type, data) {
  return [...be32(data.length), ...ascii(type), ...data, 0, 0, 0, 0];
}

function pngFile(chunks = [], { header = pngChunk("IHDR", [...be32(1), ...be32(1), 8, 6, 0, 0, 0]), end = pngChunk("IEND", []) } = {}) {
  return [137, 80, 78, 71, 13, 10, 26, 10, ...header, ...chunks.flat(), ...end];
}

test('ICO embedded PNG rejects animation and validates every directory entry', () => {
  const chunk = (type, data = Buffer.alloc(0)) => {
    const result = Buffer.alloc(data.length + 12);
    result.writeUInt32BE(data.length); result.write(type, 4); data.copy(result, 8);
    return result;
  };
  const png = animated => Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', Buffer.alloc(13)),
    ...(animated ? [chunk('acTL', Buffer.alloc(8))] : []), chunk('IEND')
  ]);
  const ico = payloads => {
    const directory = Buffer.alloc(6 + payloads.length * 16);
    directory.writeUInt16LE(1, 2); directory.writeUInt16LE(payloads.length, 4);
    let offset = directory.length;
    payloads.forEach((payload, i) => {
      directory.writeUInt32LE(payload.length, 6 + i * 16 + 8);
      directory.writeUInt32LE(offset, 6 + i * 16 + 12); offset += payload.length;
    });
    return Buffer.concat([directory, ...payloads]);
  };
  assert.equal(isIco(ico([png(false)])), true);
  assert.equal(isIco(ico([png(false), png(true)])), false);
  assert.equal(isIco(ico([png(false)]).subarray(0, 30)), false);
});

const STATIC_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==",
  "base64"
);
const dataUrl = (type, bytes) => `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;

test("data URL checks accept a static image under an allowed type that matches its bytes", () => {
  for (const check of [isSafeTileImageDataUrl, isSafeImageDataUrl]) {
    assert.equal(check(dataUrl("image/png", STATIC_PNG)), true);
    assert.equal(check(dataUrl("IMAGE/PNG", STATIC_PNG)), true);
    assert.equal(check(dataUrl("image/jpeg", STATIC_PNG)), false);
    assert.equal(check(dataUrl("image/gif", STATIC_PNG)), false);
    assert.equal(check(dataUrl("image/svg+xml", STATIC_PNG)), false);
    assert.equal(check("data:image/png;base64,A"), false);
    assert.equal(check("https://example.com/image.png"), false);
    assert.equal(check(null), false);
  }
});

test("data URL checks reject a value over their length limit", () => {
  // Trailing bytes after IEND keep the PNG valid, so only the length can fail it.
  const padded = (size) => dataUrl("image/png", Buffer.concat([STATIC_PNG, Buffer.alloc(size)]));
  assert.equal(isSafeTileImageDataUrl(padded(MAX_STORED_ASSET_ICON_READ_BYTES - STATIC_PNG.length)), true);
  assert.equal(isSafeTileImageDataUrl(padded(MAX_STORED_ASSET_ICON_READ_BYTES + 100)), false);
  assert.equal(isSafeImageDataUrl(padded(MAX_STORED_ASSET_ICON_READ_BYTES + 100)), true);
  assert.equal(isSafeImageDataUrl(padded(MAX_BACKGROUND_UPLOAD_BYTES + 100)), false);
});

test("background bytes are identified from their content and must be static", () => {
  const bytes = new Uint8Array(STATIC_PNG);
  assert.equal(staticBackgroundFormatContentType(bytes), "image/png");
  assert.equal(staticBackgroundFormatContentType(new Uint8Array([0xff, 0xd8, 0xff, 0xd9])), "image/jpeg");
  assert.equal(staticBackgroundFormatContentType(riff(lossyChunk(16, 16))), "image/webp");
  assert.equal(staticBackgroundFormatContentType(new Uint8Array(32)), "");
  assert.equal(isSupportedStaticBackgroundBytes(bytes), true);
  assert.equal(isSupportedStaticBackgroundBytes(bytes, "image/webp"), false);
  assert.equal(isSupportedStaticBackgroundBytes(bytes, "image/x-icon"), false);
  assert.equal(isSupportedStaticBackgroundBytes(new Uint8Array(32)), false);
  assert.equal(isSupportedStaticBackgroundBytes(STATIC_PNG.toString("base64")), false);
});
