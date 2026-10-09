(function initializeLiaCachePolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaCachePolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  function selectUnreferencedAssetRefs(candidateRefs, referencedRefs) {
    const referenced = new Set(referencedRefs);
    return [...new Set(candidateRefs)].filter((ref) => !referenced.has(ref));
  }

  function selectIconEvictions(entries, {
    referencedUrls = [],
    protectedUrls = [],
    excludedUrls = [],
    maxEntries,
    maxBytes
  } = {}) {
    const referencedSet = new Set(referencedUrls);
    const protectedSet = new Set(protectedUrls);
    const excludedSet = new Set(excludedUrls);
    const remainingCount = Object.keys(entries).length;
    let totalBytes = 0;
    const candidates = [];

    for (const [url, entry] of Object.entries(entries)) {
      const byteSize = Number.isFinite(entry?.byteSize) && entry.byteSize > 0 ? entry.byteSize : 0;
      totalBytes += byteSize;
      if (excludedSet.has(url)) continue;
      const priority = protectedSet.has(url) ? 2 : referencedSet.has(url) ? 1 : 0;
      candidates.push({
        url,
        byteSize,
        priority,
        cachedAt: Number.isFinite(entry?.cachedAt) ? entry.cachedAt : 0
      });
    }

    candidates.sort((left, right) => (
      left.priority - right.priority || left.cachedAt - right.cachedAt
    ));

    const evicted = [];
    let candidateIndex = 0;
    let count = remainingCount;
    let bytes = totalBytes;

    while (
      (count > maxEntries || bytes > maxBytes)
      && candidateIndex < candidates.length
    ) {
      const candidate = candidates[candidateIndex];
      candidateIndex += 1;
      bytes -= candidate.byteSize;
      count -= 1;
      evicted.push(candidate.url);
    }
    return evicted;
  }

  function planIconAtlas(urls, entries, {
    iconSize,
    pixelRatio,
    minimumIcons = 16,
    cellStep = 32,
    maxCell = 400,
    maxDimension = 4_096,
    maxPixels = 16_000_000,
    version = 1
  } = {}) {
    const orderedUrls = [...new Set(urls)].filter((url) => entries[url]?.static === true);
    if (orderedUrls.length < minimumIcons) {
      return { eligible: false, reason: "too-few-icons", orderedUrls };
    }
    const requestedCell = Math.ceil(Number(iconSize) * Number(pixelRatio));
    if (!Number.isFinite(requestedCell) || requestedCell < 1 || requestedCell > maxCell) {
      return { eligible: false, reason: "unsupported-density", orderedUrls };
    }
    const cellSize = Math.ceil(requestedCell / cellStep) * cellStep;
    if (cellSize > maxCell) {
      return { eligible: false, reason: "unsupported-density", orderedUrls };
    }
    const columns = Math.ceil(Math.sqrt(orderedUrls.length));
    const rows = Math.ceil(orderedUrls.length / columns);
    const width = columns * cellSize;
    const height = rows * cellSize;
    if (width > maxDimension || height > maxDimension || width * height > maxPixels) {
      return { eligible: false, reason: "atlas-too-large", orderedUrls };
    }
    const cells = orderedUrls.map((url, index) => ({
      url,
      column: index % columns,
      row: Math.floor(index / columns)
    }));
    const fingerprintInput = JSON.stringify({
      version,
      iconSize,
      pixelRatio,
      cellSize,
      columns,
      rows,
      icons: orderedUrls.map((url) => {
        const entry = entries[url];
        return [url, entry.cachedAt, entry.byteSize, entry.contentType];
      })
    });
    return {
      eligible: true,
      reason: "eligible",
      version,
      iconSize: Number(iconSize),
      pixelRatio: Number(pixelRatio),
      orderedUrls,
      cells,
      cellSize,
      columns,
      rows,
      width,
      height,
      fingerprintInput
    };
  }

  function selectIconAtlasEvictions(entries, {
    protectedKeys = [],
    validKeys = [],
    maxEntries,
    maxBytes
  } = {}) {
    const protectedSet = new Set(protectedKeys);
    const validSet = new Set(validKeys);
    const candidates = entries.map((entry) => ({
      ...entry,
      byteSize: Number.isFinite(entry.byteSize) && entry.byteSize > 0 ? entry.byteSize : 0,
      priority: protectedSet.has(entry.key) ? 2 : validSet.has(entry.key) ? 1 : 0,
      createdAt: Number.isFinite(entry.createdAt) ? entry.createdAt : 0
    })).sort((left, right) => (
      left.priority - right.priority || left.createdAt - right.createdAt
    ));
    let count = candidates.length;
    let bytes = candidates.reduce((total, entry) => total + entry.byteSize, 0);
    const evicted = [];
    for (const candidate of candidates) {
      if ((!Number.isFinite(maxEntries) || count <= maxEntries)
          && (!Number.isFinite(maxBytes) || bytes <= maxBytes)) break;
      evicted.push(candidate.key);
      count -= 1;
      bytes -= candidate.byteSize;
    }
    return evicted;
  }

  return Object.freeze({
    planIconAtlas,
    selectIconAtlasEvictions,
    selectIconEvictions,
    selectUnreferencedAssetRefs
  });
}));
