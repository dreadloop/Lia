(function initializeLiaTransferPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaTransferPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  function dataUrlDecodedByteSize(value) {
    if (typeof value !== "string") return -1;
    const match = /^data:[^;,]+;base64,([a-z\d+/]*={0,2})$/i.exec(value);
    if (!match || !match[1] || match[1].length % 4 !== 0) return -1;
    const padding = match[1].endsWith("==") ? 2 : match[1].endsWith("=") ? 1 : 0;
    return (match[1].length / 4) * 3 - padding;
  }

  return Object.freeze({
    dataUrlDecodedByteSize
  });
}));
