(function initializeLiaStateTransaction(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaStateTransaction = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  // Callers must serialize changes to the same committed state and reject stale
  // candidates. This helper orders one write and commit; it does not lock either.
  async function persistThenCommit(candidate, persist, commit) {
    await persist(candidate);
    commit(candidate);
    return candidate;
  }

  return Object.freeze({
    persistThenCommit
  });
}));
