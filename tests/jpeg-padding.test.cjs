const test = require('node:test');
const assert = require('node:assert/strict');
const { loadFunctions } = require('./app-source-helper.cjs');
const { imageDimensionsWithinLimit } = require('../image-policy.js');
const { policy } = loadFunctions([
  'isJpeg', 'isStaticPng', 'isStaticWebp', 'readUint32BigEndian',
  'readUint32LittleEndian', 'asciiBytes', 'isSupportedStaticIconBytes',
  'isSupportedStaticIconFormat', 'iconDimensionsAreSafeToDecode'
], { Uint8Array, imageDimensionsWithinLimit, ICON_DECODE_LIMITS: { maxDimension: 4096, maxPixels: 4_000_000 } });

function jpeg(width = 2, height = 2) {
  return [0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, height >> 8, height & 255,
    width >> 8, width & 255, 1, 1, 0x11, 0, 0xff, 0xd9];
}

test('JPEG format accepts only zero/fill padding after EOI', () => {
  for (const padding of [[], [0], [255], [0, 255, 0, 255]]) {
    assert.equal(policy.isJpeg(Uint8Array.from([...jpeg(), ...padding])), true);
  }
  for (const bytes of [[], [255, 216], jpeg().slice(0, -2), [...jpeg(), 1],
    [...jpeg().slice(0, -2), 0, 255, 0], [0, ...jpeg().slice(1)]]) {
    assert.equal(policy.isJpeg(Uint8Array.from(bytes)), false);
  }
});

test('padded JPEG still requires valid dimensions before decoding', () => {
  assert.equal(policy.isSupportedStaticIconBytes(Uint8Array.from([...jpeg(), 0, 255]), 'image/jpeg'), true);
  assert.equal(policy.isSupportedStaticIconBytes(Uint8Array.from([...jpeg(5000), 0]), 'image/jpeg'), false);
  assert.equal(policy.isSupportedStaticIconBytes(Uint8Array.from([255, 216, 255, 217, 0]), 'image/jpeg'), false);
});

test('PNG and WebP animation containers remain rejected', () => {
  const chunk = (type, data) => {
    const buffer = Buffer.alloc(12 + data.length);
    buffer.writeUInt32BE(data.length); buffer.write(type, 4); Buffer.from(data).copy(buffer, 8);
    return buffer;
  };
  const png = Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
    chunk('IHDR', Buffer.alloc(13)), chunk('acTL', Buffer.alloc(8)), chunk('IEND', [])]);
  assert.equal(policy.isStaticPng(new Uint8Array(png)), false);
  const webp = Buffer.alloc(30);
  webp.write('RIFF'); webp.writeUInt32LE(22, 4); webp.write('WEBPVP8X', 8);
  webp.writeUInt32LE(10, 16); webp[20] = 2;
  assert.equal(policy.isStaticWebp(new Uint8Array(webp)), false);
});
