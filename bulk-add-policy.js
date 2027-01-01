(function initializeLiaBulkAddPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaBulkAddPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  // The Add multiple shortcuts list. Each row holds the text the user entered;
  // what Lia can do with it is worked out again on every change, because
  // removing one row can make room for, or stop repeating, another.

  // One entry per line. A line also splits at spaces, commas, and semicolons
  // when every piece is a link by itself, so "a.com, b.com" is two entries
  // and "hacker news" stays one. Reads at most `limit` entries.
  function splitEntries(text, { splitAddresses, isLink, limit = Infinity }) {
    const entries = [];
    for (const rawLine of String(text ?? "").split(/\r\n|\r|\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const parts = splitAddresses(line);
      const separate = parts.length > 1 && parts.every(isLink);
      for (const entry of separate ? parts : [parts.length === 1 ? parts[0] : line]) {
        if (entries.length >= limit) return entries;
        entries.push(entry);
      }
    }
    return entries;
  }

  // The address as people write it: no https://, and no slash after a bare
  // host. http:// stays, because it is a different address.
  function displayAddress(url) {
    const short = url.replace(/^https:\/\//i, "");
    return /^(?:http:\/\/)?[^/?#]+\/$/i.test(short) ? short.slice(0, -1) : short;
  }

  // What is wrong with an entry: `short` for its row, `full` under its field.
  function entryProblem(text, url, { maxLength, isSiteName, siteNameProblem, shortcutUrlProblem }) {
    if (isSiteName(text)) return { short: "Not a full address", full: siteNameProblem(text) };
    const full = shortcutUrlProblem(url, maxLength);
    if (!full) return null;
    if (url.length > maxLength) return { short: "Too long", full };
    const otherScheme = /^[a-z][a-z\d+.-]*:/i.test(url) && !/^https?:/i.test(url);
    return { short: otherScheme ? "Only http and https links" : "Not a web address", full };
  }

  /**
   * Says what adding would do with each entry, in order: "ready",
   * "invalid", "duplicate" (on the page already, or earlier in the list), or
   * "no-room". Ready entries take the page's free cells first come, first
   * served. `knownUrls` holds the page's canonical URLs.
   */
  function planEntries(entries, { knownUrls, room, canonicalUrl, ...rules }) {
    const known = new Set(knownUrls);
    let free = room;
    return entries.map((text) => {
      const url = canonicalUrl(text);
      const problem = entryProblem(text, url, rules);
      if (problem) return { status: "invalid", url: "", label: text, note: problem.short, problem: problem.full };
      const row = { url, label: displayAddress(url), problem: "" };
      if (known.has(url)) return { ...row, status: "duplicate", note: "Already added" };
      known.add(url);
      if (free <= 0) return { ...row, status: "no-room", note: "No room" };
      free -= 1;
      return { ...row, status: "ready", note: "" };
    });
  }

  function countStatus(plan, status) {
    return plan.filter((row) => row.status === status).length;
  }

  // The line above the list. It says only what the rows can't show at a
  // glance: what was just added, and how many won't be.
  function statusMessage(plan, { added = 0 } = {}) {
    const invalid = countStatus(plan, "invalid");
    const overflow = countStatus(plan, "no-room");
    const duplicates = countStatus(plan, "duplicate");
    const parts = [];
    if (invalid) parts.push(`${invalid} invalid`);
    if (overflow) parts.push(`no room for ${overflow}`);
    if (duplicates) parts.push(`${duplicates} already added`);
    const rest = parts.join(", ");
    return [
      added ? `Added ${added}.` : "",
      rest ? `${rest[0].toUpperCase()}${rest.slice(1)}.` : ""
    ].filter(Boolean).join(" ");
  }

  function submitLabel(ready) {
    if (!ready) return "Add shortcuts";
    return `Add ${ready} ${ready === 1 ? "shortcut" : "shortcuts"}`;
  }

  return Object.freeze({
    countStatus,
    displayAddress,
    planEntries,
    splitEntries,
    statusMessage,
    submitLabel
  });
}));
