const test = require("node:test");
const assert = require("node:assert/strict");
const {
  backgroundDerivativeCovers,
  backgroundDerivativeDimensions,
  backgroundDerivativeRequirement,
  imageNeedsNormalization,
  imageDimensionsWithinLimit,
  readRasterDimensions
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
  const bytes = new Uint8Array(30);
  bytes.set([82, 73, 70, 70], 0);
  writeUint32LittleEndian(bytes, 4, 22);
  bytes.set([87, 69, 66, 80], 8);
  bytes.set([86, 80, 56, 88], 12);
  writeUint32LittleEndian(bytes, 16, 10);
  writeUint24LittleEndian(bytes, 24, width - 1);
  writeUint24LittleEndian(bytes, 27, height - 1);
  return bytes;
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
    imageNeedsNormalization(bytes, "image/png", 600_000, ICON_OUTPUT_LIMITS, 512 * 1024),
    true
  );
});

test("icons within both stored limits remain byte-for-byte unchanged", () => {
  const bytes = pngDimensions(512, 512);
  assert.equal(
    imageNeedsNormalization(bytes, "image/png", 100_000, ICON_OUTPUT_LIMITS, 512 * 1024),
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
