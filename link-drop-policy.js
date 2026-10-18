(function initializeLiaLinkDropPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaLinkDropPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  function extractLinkUrl(dataTransfer, normalize, isValid) {
    if (!dataTransfer || typeof normalize !== "function" || typeof isValid !== "function") return "";
    const uriList = dataTransfer.getData?.("text/uri-list") || "";
    const uri = uriList.split(/\r?\n/).map(line => line.trim()).find(line => line && !line.startsWith("#"));
    if (uri) {
      const normalized = normalize(uri);
      if (isValid(normalized)) return normalized;
    }
    // Selected text arrives as text/plain. Bare words would normalize to
    // https://word, so plain text must be one token that is either an explicit
    // http(s) address or a dotted host name.
    const plain = (dataTransfer.getData?.("text/plain") || "").trim();
    if (!plain || /\s/.test(plain)) return "";
    const normalized = normalize(plain);
    if (!isValid(normalized)) return "";
    if (!/^https?:\/\//i.test(plain) && !new URL(normalized).hostname.includes(".")) return "";
    return normalized;
  }

  function evaluateLinkDropTarget(clientX, clientY, rect, cell, gap, columns, rows, occupied) {
    const stride = cell + gap;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const width = (columns - 1) * stride + cell;
    const height = (rows - 1) * stride + cell;
    if (x < 0 || y < 0 || x > width || y > height) return { target: null, valid: false };
    // The pointer is a point inside a cell, so floor it. Rounding (as shortcut
    // drags do for a tile's top-left corner) would pick the next cell once the
    // pointer passes a cell's midpoint.
    const target = { x: Math.min(columns - 1, Math.floor(x / stride)), y: Math.min(rows - 1, Math.floor(y / stride)) };
    const valid = target.x >= 0 && target.x < columns && target.y >= 0 && target.y < rows
      && !occupied.has(`${target.x}:${target.y}`);
    return { target, valid };
  }

  return Object.freeze({ extractLinkUrl, evaluateLinkDropTarget });
}));
