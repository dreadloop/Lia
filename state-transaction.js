(function initializeLiaStateTransaction(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaStateTransaction = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  async function persistThenCommit(candidate, persist, commit) {
    await persist(candidate);
    commit(candidate);
    return candidate;
  }

  return Object.freeze({
    persistThenCommit
  });
}));
