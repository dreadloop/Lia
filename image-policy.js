(function initializeLiaImagePolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaImagePolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  const JPEG_START_OF_FRAME_MARKERS = new Set([
    0xc0, 0xc1, 0xc2, 0xc3,
    0xc5, 0xc6, 0xc7,
    0xc9, 0xca, 0xcb,
    0xcd, 0xce, 0xcf
  ]);

  // Stored assets that passed an earlier accepted ceiling remain readable. New
  // uploads are normalized to MAX_STORED_ICON_BYTES.
  const MAX_STORED_ASSET_ICON_READ_BYTES = 750_000;
  const ICON_DECODE_LIMITS = Object.freeze({
    // This is a pre-decode safety boundary, not the stored icon size. Sources
    // inside it can be decoded once and normalized to ICON_OUTPUT_LIMITS.
    maxDimension: 4_096,
    maxPixels: 4_000_000
  });
  const MAX_TILE_ICON_DATA_URL_LENGTH = Math.ceil(MAX_STORED_ASSET_ICON_READ_BYTES / 3) * 4 + 64;
  const MAX_BACKGROUND_UPLOAD_BYTES = 10_000_000;
  const BACKGROUND_DIMENSION_LIMITS = Object.freeze({
    // Standard 8K UHD (7680 × 4320) remains comfortably supported. The
    // independent side limit also permits high-resolution panoramic images.
    maxDimension: 16_384,
    maxPixels: 40_000_000
  });
  // A base64 data URL expands binary data by roughly 4/3, plus its MIME prefix.
  const MAX_BACKGROUND_DATA_URL_LENGTH = Math.ceil(MAX_BACKGROUND_UPLOAD_BYTES / 3) * 4
    + "data:image/webp;base64,".length;

  function imageDimensionsWithinLimit(bytes, contentType, limits) {
    if (!(bytes instanceof Uint8Array)
        || !Number.isInteger(limits?.maxDimension)
        || !Number.isInteger(limits?.maxPixels)
        || limits.maxDimension < 1
        || limits.maxPixels < 1) return false;

    const dimensions = readRasterDimensions(bytes, contentType);
    return dimensions.length > 0 && dimensions.every(({ width, height }) => (
      Number.isInteger(width)
      && Number.isInteger(height)
      && width > 0
      && height > 0
      && width <= limits.maxDimension
      && height <= limits.maxDimension
      && width <= Math.floor(limits.maxPixels / height)
    ));
  }

  function imageNeedsNormalization(bytes, contentType, byteSize, limits, maxBytes) {
    return !Number.isFinite(byteSize)
      || byteSize < 1
      || !Number.isFinite(maxBytes)
      || maxBytes < 1
      || byteSize > maxBytes
      || !imageDimensionsWithinLimit(bytes, contentType, limits);
  }

  function backgroundDerivativeRequirement(viewport, bucketSize = 256) {
    const cssWidth = Number(viewport?.width);
    const cssHeight = Number(viewport?.height);
    const pixelRatio = Number(viewport?.pixelRatio);
    if (!Number.isFinite(cssWidth) || cssWidth <= 0
        || !Number.isFinite(cssHeight) || cssHeight <= 0
        || !Number.isFinite(pixelRatio) || pixelRatio <= 0
        || !Number.isInteger(bucketSize) || bucketSize < 1) return null;
    const boundedRatio = Math.min(4, Math.max(1, pixelRatio));
    return {
      width: Math.ceil((cssWidth * boundedRatio) / bucketSize) * bucketSize,
      height: Math.ceil((cssHeight * boundedRatio) / bucketSize) * bucketSize
    };
  }

  function backgroundDerivativeDimensions(source, requirement) {
    const sourceWidth = Number(source?.width);
    const sourceHeight = Number(source?.height);
    const requiredWidth = Number(requirement?.width);
    const requiredHeight = Number(requirement?.height);
    if (![sourceWidth, sourceHeight, requiredWidth, requiredHeight].every((value) => (
      Number.isFinite(value) && value > 0
    ))) return null;
    const scale = Math.min(1, Math.max(
      requiredWidth / sourceWidth,
      requiredHeight / sourceHeight
    ));
    return {
      width: Math.max(1, Math.round(sourceWidth * scale)),
      height: Math.max(1, Math.round(sourceHeight * scale))
    };
  }

  function backgroundDerivativeCovers(dimensions, requirement) {
    return Number.isFinite(dimensions?.width)
      && Number.isFinite(dimensions?.height)
      && dimensions.width >= requirement?.width
      && dimensions.height >= requirement?.height;
  }

  function readRasterDimensions(bytes, contentType) {
    const normalizedType = String(contentType || "").toLowerCase();
    if (normalizedType === "image/png") return compactDimensions(readPngDimensions(bytes));
    if (normalizedType === "image/jpeg") return compactDimensions(readJpegDimensions(bytes));
    if (normalizedType === "image/webp") return compactDimensions(readWebpDimensions(bytes));
    if (normalizedType === "image/x-icon" || normalizedType === "image/vnd.microsoft.icon") {
      return readIcoDimensions(bytes);
    }
    return [];
  }

  function compactDimensions(dimensions) {
    return dimensions ? [dimensions] : [];
  }

  function readPngDimensions(bytes) {
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (bytes.length < 24
        || !signature.every((byte, index) => bytes[index] === byte)
        || readUint32BigEndian(bytes, 8) !== 13
        || asciiBytes(bytes, 12, 4) !== "IHDR") return null;
    return {
      width: readUint32BigEndian(bytes, 16),
      height: readUint32BigEndian(bytes, 20)
    };
  }

  function readJpegDimensions(bytes) {
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    let offset = 2;
    while (offset + 1 < bytes.length) {
      if (bytes[offset] !== 0xff) return null;
      while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
      if (offset >= bytes.length) return null;

      const marker = bytes[offset];
      offset += 1;
      if (marker === 0xd9 || marker === 0xda) return null;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
      if (offset + 2 > bytes.length) return null;

      const segmentLength = readUint16BigEndian(bytes, offset);
      if (segmentLength < 2 || offset + segmentLength > bytes.length) return null;
      if (JPEG_START_OF_FRAME_MARKERS.has(marker)) {
        if (segmentLength < 7) return null;
        return {
          height: readUint16BigEndian(bytes, offset + 3),
          width: readUint16BigEndian(bytes, offset + 5)
        };
      }
      offset += segmentLength;
    }
    return null;
  }

  function readWebpDimensions(bytes) {
    if (bytes.length < 20
        || asciiBytes(bytes, 0, 4) !== "RIFF"
        || asciiBytes(bytes, 8, 4) !== "WEBP") return null;
    const declaredEnd = readUint32LittleEndian(bytes, 4) + 8;
    if (!Number.isSafeInteger(declaredEnd) || declaredEnd > bytes.length || declaredEnd < 20) {
      return null;
    }

    // An extended file's VP8X canvas is only a claim. The decoder allocates
    // from the frame chunk, so read that too and require the two to agree.
    let canvas = null;
    let offset = 12;
    while (offset + 8 <= declaredEnd) {
      const type = asciiBytes(bytes, offset, 4);
      const length = readUint32LittleEndian(bytes, offset + 4);
      const dataOffset = offset + 8;
      const chunkEnd = dataOffset + length;
      if (!Number.isSafeInteger(chunkEnd) || chunkEnd > declaredEnd) return null;

      if (type === "VP8X") {
        if (canvas || length < 10) return null;
        canvas = {
          width: readUint24LittleEndian(bytes, dataOffset + 4) + 1,
          height: readUint24LittleEndian(bytes, dataOffset + 7) + 1
        };
      } else if (type === "VP8 " || type === "VP8L") {
        const frame = type === "VP8 "
          ? readLossyWebpFrame(bytes, dataOffset, length)
          : readLosslessWebpFrame(bytes, dataOffset, length);
        if (!frame) return null;
        if (canvas && (canvas.width !== frame.width || canvas.height !== frame.height)) return null;
        return frame;
      }
      offset = chunkEnd + (length % 2);
    }
    return null;
  }

  function readLossyWebpFrame(bytes, dataOffset, length) {
    if (length < 10
        || bytes[dataOffset + 3] !== 0x9d
        || bytes[dataOffset + 4] !== 0x01
        || bytes[dataOffset + 5] !== 0x2a) return null;
    return {
      width: readUint16LittleEndian(bytes, dataOffset + 6) & 0x3fff,
      height: readUint16LittleEndian(bytes, dataOffset + 8) & 0x3fff
    };
  }

  function readLosslessWebpFrame(bytes, dataOffset, length) {
    if (length < 5 || bytes[dataOffset] !== 0x2f) return null;
    const bits1 = bytes[dataOffset + 1];
    const bits2 = bytes[dataOffset + 2];
    const bits3 = bytes[dataOffset + 3];
    const bits4 = bytes[dataOffset + 4];
    return {
      width: 1 + bits1 + ((bits2 & 0x3f) << 8),
      height: 1 + (bits2 >> 6) + (bits3 << 2) + ((bits4 & 0x0f) << 10)
    };
  }

  function readIcoDimensions(bytes) {
    if (bytes.length < 22
        || bytes[0] !== 0
        || bytes[1] !== 0
        || bytes[2] !== 1
        || bytes[3] !== 0) return [];
    const imageCount = readUint16LittleEndian(bytes, 4);
    if (!imageCount || 6 + imageCount * 16 > bytes.length) return [];

    const dimensions = [];
    for (let index = 0; index < imageCount; index += 1) {
      const entryOffset = 6 + index * 16;
      const dataSize = readUint32LittleEndian(bytes, entryOffset + 8);
      const dataOffset = readUint32LittleEndian(bytes, entryOffset + 12);
      const dataEnd = dataOffset + dataSize;
      if (!dataSize
          || !Number.isSafeInteger(dataEnd)
          || dataOffset < 6 + imageCount * 16
          || dataEnd > bytes.length) return [];

      const payload = bytes.subarray(dataOffset, dataEnd);
      const pngDimensions = readPngDimensions(payload);
      if (pngDimensions) {
        dimensions.push(pngDimensions);
        continue;
      }

      const dibDimensions = readDibDimensions(payload);
      dimensions.push(dibDimensions || {
        width: bytes[entryOffset] || 256,
        height: bytes[entryOffset + 1] || 256
      });
    }
    return dimensions;
  }

  function readDibDimensions(bytes) {
    if (bytes.length < 12) return null;
    const headerSize = readUint32LittleEndian(bytes, 0);
    if (headerSize === 12) {
      return {
        width: readUint16LittleEndian(bytes, 4),
        height: Math.ceil(readUint16LittleEndian(bytes, 6) / 2)
      };
    }
    if (headerSize < 40 || headerSize > bytes.length) return null;
    return {
      width: Math.abs(readInt32LittleEndian(bytes, 4)),
      height: Math.ceil(Math.abs(readInt32LittleEndian(bytes, 8)) / 2)
    };
  }

  function isStaticPng(bytes) {
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (bytes.length < 20 || !signature.every((byte, index) => bytes[index] === byte)) return false;

    let offset = 8;
    let sawHeader = false;
    while (offset + 12 <= bytes.length) {
      const length = readUint32BigEndian(bytes, offset);
      const chunkEnd = offset + 12 + length;
      if (!Number.isSafeInteger(chunkEnd) || chunkEnd > bytes.length) return false;
      const type = asciiBytes(bytes, offset + 4, 4);
      if (!sawHeader) {
        if (type !== "IHDR" || length !== 13) return false;
        sawHeader = true;
      }
      if (type === "acTL" || type === "fcTL" || type === "fdAT") return false;
      if (type === "IEND") return sawHeader && length === 0;
      offset = chunkEnd;
    }
    return false;
  }

  function isStaticWebp(bytes) {
    if (bytes.length < 20
        || asciiBytes(bytes, 0, 4) !== "RIFF"
        || asciiBytes(bytes, 8, 4) !== "WEBP") return false;

    const declaredEnd = readUint32LittleEndian(bytes, 4) + 8;
    if (!Number.isSafeInteger(declaredEnd) || declaredEnd > bytes.length || declaredEnd < 20) return false;
    let offset = 12;
    let sawImageChunk = false;
    while (offset + 8 <= declaredEnd) {
      const type = asciiBytes(bytes, offset, 4);
      const length = readUint32LittleEndian(bytes, offset + 4);
      const chunkEnd = offset + 8 + length;
      if (!Number.isSafeInteger(chunkEnd) || chunkEnd > declaredEnd) return false;
      if (type === "ANIM" || type === "ANMF") return false;
      if (type === "VP8X") {
        if (length < 10 || (bytes[offset + 8] & 0x02) !== 0) return false;
        sawImageChunk = true;
      } else if (type === "VP8 " || type === "VP8L") {
        sawImageChunk = true;
      }
      offset = chunkEnd + (length % 2);
    }
    return sawImageChunk && offset === declaredEnd;
  }

  function isIco(bytes) {
    if (bytes.length < 22) return false;
    const imageCount = bytes[4] | (bytes[5] << 8);
    const directoryEnd = 6 + imageCount * 16;
    if (bytes[0] !== 0 || bytes[1] !== 0 || bytes[2] !== 1 || bytes[3] !== 0
        || !imageCount || directoryEnd > bytes.length) return false;
    for (let index = 0; index < imageCount; index += 1) {
      const entry = 6 + index * 16;
      const size = readUint32LittleEndian(bytes, entry + 8);
      const offset = readUint32LittleEndian(bytes, entry + 12);
      if (!size || offset < directoryEnd || offset + size > bytes.length) return false;
      const payload = bytes.subarray(offset, offset + size);
      if (payload[0] === 137 && !isStaticPng(payload)) return false;
    }
    return true;
  }

  function base64ToBytes(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    const chunkSize = 0x8000;
    for (let index = 0; index < binary.length; index += chunkSize) {
      const chunk = binary.slice(index, index + chunkSize);
      for (let offset = 0; offset < chunk.length; offset += 1) {
        bytes[index + offset] = chunk.charCodeAt(offset);
      }
    }
    return bytes;
  }

  function isSafeTileImageDataUrl(value) {
    if (typeof value !== "string" || value.length > MAX_TILE_ICON_DATA_URL_LENGTH) return false;
    const match = /^data:(image\/(?:png|jpeg|webp|x-icon|vnd\.microsoft\.icon));base64,([a-z\d+/=]+)$/i.exec(value);
    if (!match) return false;

    try {
      const bytes = base64ToBytes(match[2]);
      return isSupportedStaticIconBytes(bytes, match[1].toLowerCase());
    } catch {
      return false;
    }
  }

  /**
   * Verifies the encoded format and rejects the animation features supported by
   * PNG and WebP. GIF and AVIF are intentionally absent from the icon allowlist
   * because distinguishing every animated variant safely would require broader
   * container parsing. SVG is excluded because it is active vector content, not
   * a bounded static raster image.
   */
  function isSupportedStaticIconBytes(bytes, contentType) {
    return isSupportedStaticIconFormat(bytes, contentType)
      && iconDimensionsAreSafeToDecode(bytes, contentType);
  }

  function isSupportedStaticIconFormat(bytes, contentType) {
    if (!(bytes instanceof Uint8Array)) return false;
    if (contentType === "image/png") return isStaticPng(bytes);
    if (contentType === "image/jpeg") return isJpeg(bytes);
    if (contentType === "image/webp") return isStaticWebp(bytes);
    if (contentType === "image/x-icon" || contentType === "image/vnd.microsoft.icon") {
      return isIco(bytes);
    }
    return false;
  }

  function isSupportedStaticBackgroundBytes(bytes, contentType = "") {
    if (!(bytes instanceof Uint8Array)) return false;
    const detectedContentType = contentType || staticBackgroundFormatContentType(bytes);
    return Boolean(detectedContentType)
      && isSupportedStaticBackgroundFormat(bytes, detectedContentType)
      && backgroundDimensionsAreSafe(bytes, detectedContentType);
  }

  function staticBackgroundFormatContentType(bytes) {
    if (isStaticPng(bytes)) return "image/png";
    if (isJpeg(bytes)) return "image/jpeg";
    if (isStaticWebp(bytes)) return "image/webp";
    return "";
  }

  function isSupportedStaticBackgroundFormat(bytes, contentType) {
    if (contentType === "image/png") return isStaticPng(bytes);
    if (contentType === "image/jpeg") return isJpeg(bytes);
    if (contentType === "image/webp") return isStaticWebp(bytes);
    return false;
  }

  function iconDimensionsAreSafeToDecode(bytes, contentType) {
    return imageDimensionsWithinLimit(bytes, contentType, ICON_DECODE_LIMITS);
  }

  function backgroundDimensionsAreSafe(bytes, contentType) {
    return imageDimensionsWithinLimit(bytes, contentType, BACKGROUND_DIMENSION_LIMITS);
  }

  function isJpeg(bytes) {
    // Some encoders pad the file after EOI. Only tolerate zero/fill bytes;
    // dimension validation and decoding still validate the actual image.
    let end = bytes.length;
    while (end > 4 && (bytes[end - 1] === 0x00 || bytes[end - 1] === 0xff)) end -= 1;
    return end >= 4
      && bytes[0] === 0xff
      && bytes[1] === 0xd8
      && bytes[end - 2] === 0xff
      && bytes[end - 1] === 0xd9;
  }

  function isSafeImageDataUrl(value) {
    if (typeof value !== "string" || value.length > MAX_BACKGROUND_DATA_URL_LENGTH) return false;
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([a-z\d+/=]+)$/i.exec(value);
    if (!match) return false;

    try {
      const bytes = base64ToBytes(match[2]);
      return isSupportedStaticBackgroundBytes(bytes, match[1].toLowerCase());
    } catch {
      return false;
    }
  }

  function readUint16BigEndian(bytes, offset) {
    return (bytes[offset] << 8) + bytes[offset + 1];
  }

  function readUint16LittleEndian(bytes, offset) {
    return bytes[offset] + (bytes[offset + 1] << 8);
  }

  function readUint24LittleEndian(bytes, offset) {
    return bytes[offset] + (bytes[offset + 1] << 8) + (bytes[offset + 2] << 16);
  }

  function readUint32BigEndian(bytes, offset) {
    return ((bytes[offset] * 0x1000000)
      + (bytes[offset + 1] << 16)
      + (bytes[offset + 2] << 8)
      + bytes[offset + 3]) >>> 0;
  }

  function readUint32LittleEndian(bytes, offset) {
    return (bytes[offset]
      + (bytes[offset + 1] << 8)
      + (bytes[offset + 2] << 16)
      + (bytes[offset + 3] * 0x1000000)) >>> 0;
  }

  function readInt32LittleEndian(bytes, offset) {
    return (bytes[offset]
      | (bytes[offset + 1] << 8)
      | (bytes[offset + 2] << 16)
      | (bytes[offset + 3] << 24));
  }

  function asciiBytes(bytes, offset, length) {
    let result = "";
    for (let index = 0; index < length; index += 1) {
      result += String.fromCharCode(bytes[offset + index]);
    }
    return result;
  }

  return Object.freeze({
    BACKGROUND_DIMENSION_LIMITS,
    MAX_BACKGROUND_UPLOAD_BYTES,
    MAX_STORED_ASSET_ICON_READ_BYTES,
    backgroundDerivativeCovers,
    backgroundDerivativeDimensions,
    backgroundDerivativeRequirement,
    backgroundDimensionsAreSafe,
    base64ToBytes,
    iconDimensionsAreSafeToDecode,
    imageNeedsNormalization,
    imageDimensionsWithinLimit,
    isIco,
    isJpeg,
    isSafeImageDataUrl,
    isSafeTileImageDataUrl,
    isStaticPng,
    isStaticWebp,
    isSupportedStaticBackgroundBytes,
    isSupportedStaticIconBytes,
    isSupportedStaticIconFormat,
    readRasterDimensions,
    staticBackgroundFormatContentType
  });
}));
