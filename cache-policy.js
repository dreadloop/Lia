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
      candidates.push({ url, byteSize, priority, cachedAt: entry.cachedAt });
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

  return Object.freeze({
    selectIconEvictions,
    selectUnreferencedAssetRefs
  });
}));
