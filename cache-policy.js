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
    const remaining = Object.entries(entries);
    let totalBytes = remaining.reduce((total, [, entry]) => (
      total + (Number.isFinite(entry?.byteSize) && entry.byteSize > 0 ? entry.byteSize : 0)
    ), 0);
    const candidates = remaining
      .filter(([url]) => !excludedSet.has(url))
      .sort(([leftUrl, left], [rightUrl, right]) => {
        const leftPriority = protectedSet.has(leftUrl) ? 2 : referencedSet.has(leftUrl) ? 1 : 0;
        const rightPriority = protectedSet.has(rightUrl) ? 2 : referencedSet.has(rightUrl) ? 1 : 0;
        return leftPriority - rightPriority || left.cachedAt - right.cachedAt;
      });
    const evicted = [];
    let candidateIndex = 0;
    let remainingCount = remaining.length;

    while (
      (remainingCount > maxEntries || totalBytes > maxBytes)
      && candidateIndex < candidates.length
    ) {
      const [url, entry] = candidates[candidateIndex];
      candidateIndex += 1;
      totalBytes -= Number.isFinite(entry?.byteSize) && entry.byteSize > 0 ? entry.byteSize : 0;
      remainingCount -= 1;
      evicted.push(url);
    }
    return evicted;
  }

  return Object.freeze({
    selectIconEvictions,
    selectUnreferencedAssetRefs
  });
}));
