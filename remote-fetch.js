(function initializeLiaRemoteFetch(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaRemoteFetch = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  /**
   * Every request to a remote host goes through here, from the page and the
   * background worker. Credentials are always omitted, so no cookies or HTTP
   * auth reach those hosts. A fetch then cannot be tied to the user's
   * accounts, and a personalized page cannot end up in saved shortcuts.
   * Callers cannot override this.
   */
  function fetchRemote(url, options = {}) {
    return fetch(url, { ...options, credentials: "omit" });
  }

  async function readLimitedImageBlob(response, contentType, maxBytes, label) {
    const reader = response.body?.getReader();
    if (!reader) {
      const blob = await response.blob();
      if (!blob.size || blob.size > maxBytes) throw new Error(`${label} exceeds the size limit`);
      return blob;
    }

    const chunks = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel();
          throw new Error(`${label} exceeds the size limit`);
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    if (!totalBytes) throw new Error(`empty ${label} response`);
    return new Blob(chunks, { type: contentType });
  }

  return Object.freeze({
    fetchRemote,
    readLimitedImageBlob
  });
}));
