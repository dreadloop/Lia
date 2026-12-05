(function initializeLiaCachePolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaCachePolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  // The background worker stores favicons for context-menu adds here. The page
  // validates them before moving them into its own icon cache.
  const ICON_PREFETCH_CACHE_NAME = "lia-icon-prefetch-v1";
  const ICON_PREFETCHED_AT_HEADER = "x-lia-fetched-at";

  function selectUnreferencedAssetRefs(candidateRefs, referencedRefs) {
    const referenced = new Set(referencedRefs);
    return [...new Set(candidateRefs)].filter((ref) => !referenced.has(ref));
  }

  // HTTP statuses that mean "try again later" rather than "this URL is bad".
  const TEMPORARY_HTTP_STATUSES = new Set([408, 429]);

  // Maps the stage that failed to how long Lia should avoid the URL. Only
  // answers the remote host or the bytes will give again are lasting. Network
  // errors, timeouts, server errors, and local storage failures are temporary.
  // `kind` is "http" (with `status`), "validation", "timeout", "network", or
  // "storage"; anything else counts as temporary.
  function classifyIconFailure(kind, status) {
    if (kind === "validation") return "lasting";
    if (kind === "http") {
      return Number.isInteger(status) && status >= 400 && status < 500
        && !TEMPORARY_HTTP_STATUSES.has(status) ? "lasting" : "temporary";
    }
    return "temporary";
  }

  // Names the failing stage from what the icon pipeline throws: an Error with
  // `iconHttpStatus` for a rejected response, a TypeError from fetch or a
  // dropped body stream, and plain Errors from content, size, and decode checks.
  function iconFailureKind(error, { timedOut = false, storage = false } = {}) {
    if (timedOut) return "timeout";
    if (storage) return "storage";
    if (Number.isInteger(error?.iconHttpStatus)) return "http";
    if (error instanceof TypeError) return "network";
    return "validation";
  }

  // Three-way merge of one cache metadata map (URL or identity to entry). All
  // tabs share the stored copy, and each tab holds the state it last synced:
  // `baseline` maps every key to the `cachedAt` this tab last saw in storage.
  //
  // - Both sides have a key: the newer `cachedAt` wins, and a tie keeps this tab's.
  // - Only this tab has it: absent from storage means another tab removed it,
  //   unless this tab created or refreshed it since the last sync or still
  //   needs it (`keepKeys`).
  // - Only storage has it: a key in the baseline means this tab removed it, so
  //   it stays removed, unless storage holds a newer copy than the one removed.
  //
  // `sanitizeEntry(key, entry)` returns the usable entry or null; stored data
  // is untrusted. Returns the map to store, the keys whose entry came from
  // storage, the keys to remove from this tab, and the sanitized stored map.
  function mergeCacheMetadata({
    local = {},
    stored,
    baseline = new Map(),
    keepKeys = [],
    sanitizeEntry = (_key, entry) => entry
  } = {}) {
    const keep = new Set(keepKeys);
    const timestamp = (entry) => (Number.isFinite(entry?.cachedAt) ? entry.cachedAt : 0);
    const remote = new Map();
    if (stored && typeof stored === "object" && !Array.isArray(stored)) {
      for (const [key, value] of Object.entries(stored)) {
        const entry = sanitizeEntry(key, value);
        if (entry) remote.set(key, entry);
      }
    }
    const mine = new Map(Object.entries(local || {}));
    const merged = new Map();
    const adopted = [];
    const dropped = [];
    for (const key of new Set([...mine.keys(), ...remote.keys()])) {
      const ours = mine.get(key);
      const theirs = remote.get(key);
      const synced = baseline.get(key);
      if (ours && theirs) {
        if (timestamp(theirs) > timestamp(ours)) {
          merged.set(key, theirs);
          adopted.push(key);
        } else {
          merged.set(key, ours);
        }
      } else if (ours) {
        if (synced !== undefined && timestamp(ours) <= synced && !keep.has(key)) dropped.push(key);
        else merged.set(key, ours);
      } else if (synced === undefined || timestamp(theirs) > synced) {
        merged.set(key, theirs);
        adopted.push(key);
      }
    }
    return {
      merged: Object.fromEntries(merged),
      adopted,
      dropped,
      stored: Object.fromEntries(remote)
    };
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
    ICON_PREFETCHED_AT_HEADER,
    ICON_PREFETCH_CACHE_NAME,
    classifyIconFailure,
    iconFailureKind,
    mergeCacheMetadata,
    planIconAtlas,
    selectIconAtlasEvictions,
    selectIconEvictions,
    selectUnreferencedAssetRefs
  });
}));
