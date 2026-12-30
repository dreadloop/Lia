(function initializeLiaTourPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaTourPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  // The optional tour after setup. Each step is one direct action on the
  // user's own page, and everything they do is kept. `context` says what the
  // open profile has: { shortcutCount, search, notes }, where `search` and
  // `notes` mean the widget is on and has room to change size.
  const STEPS = Object.freeze(["add", "swap", "group", "resize", "background"]);
  const FINISH = "finish";
  // Three shortcuts are enough for the later steps to look like something.
  const ENOUGH_SHORTCUTS = 3;

  function stepAvailable(step, context) {
    if (step === "swap" || step === "group") return context.shortcutCount >= 2;
    if (step === "resize") return Boolean(context.search || context.notes);
    return true;
  }

  // A restored backup already has shortcuts, so its tour starts by moving them.
  function firstStep(context) {
    return context.shortcutCount >= ENOUGH_SHORTCUTS ? "swap" : "add";
  }

  function stepsAfter(step, context) {
    return STEPS.slice(STEPS.indexOf(step) + 1).filter((next) => stepAvailable(next, context));
  }

  function nextStep(step, context) {
    return stepsAfter(step, context)[0] || FINISH;
  }

  // `shown` counts the steps shown so far, with the current one. While sites
  // are still being added, the total assumes there will be enough to move.
  function progressLabel(step, shown, context) {
    const expected = step === "add" ? { ...context, shortcutCount: Math.max(2, context.shortcutCount) } : context;
    return `${shown} of ${shown + stepsAfter(step, expected).length}`;
  }

  // Copy as strings and parts: { label } is a control's exact name, { keys }
  // the first chord of that Help row, and { icon } a glyph.
  function instruction(step, { search = false, selected = 0, settingsOpen = false, background = "default" } = {}) {
    switch (step) {
      case "add": return ["Add a few sites you use."];
      case "swap": return ["Drag one shortcut onto another to swap them."];
      case "group": return selected > 1
        ? ["Drag any selected shortcut to move them together."]
        : ["Hold ", { keys: "Select with a box" }, " and drag across several shortcuts."];
      case "resize": return [`Drag an edge of ${search ? "Search" : "Notes"} to resize it.`];
      case "background":
        if (!settingsOpen) return ["Open ", { label: "Settings", icon: "settings" }, " to choose a background."];
        if (background === "solid") return ["Choose a ", { label: "Color" }, "."];
        if (background === "image") return ["Add a background image."];
        return ["Choose a background under ", { label: "Colors" }, "."];
      default: return ["To add a website while you're on it, right-click the page and select ", { label: "Add page to Lia" }, "."];
    }
  }

  function positionsOf(tiles) {
    return new Map(tiles.map(({ id, x, y }) => [id, { x, y }]));
  }

  const samePosition = (left, right) => Boolean(left && right) && left.x === right.x && left.y === right.y;

  // Two shortcuts traded cells. A move to an empty cell is not a swap.
  function swapHappened(before, after) {
    const moved = [...after].filter(([id, at]) => before.has(id) && !samePosition(before.get(id), at));
    return moved.some(([id, at]) => moved.some(([otherId, otherAt]) => (
      otherId !== id && samePosition(at, before.get(otherId)) && samePosition(otherAt, before.get(id))
    )));
  }

  // Every selected shortcut moved by the same offset.
  function groupMoved(before, after, ids) {
    if (ids.length < 2) return false;
    const offsets = ids.map((id) => {
      const from = before.get(id);
      const to = after.get(id);
      return from && to ? `${to.x - from.x}:${to.y - from.y}` : "";
    });
    return offsets[0] !== "" && offsets[0] !== "0:0" && offsets.every((offset) => offset === offsets[0]);
  }

  // The first free cell in the rows under Search, inside its width, so a few
  // sites line up beneath it. `null` when those rows are full.
  function cellUnder(band, occupied, bounds) {
    const right = Math.min(bounds.columns, band.x + band.width);
    for (let y = Math.max(0, band.y); y < bounds.rows; y += 1) {
      for (let x = Math.max(0, band.x); x < right; x += 1) {
        if (!occupied.has(`${x}:${y}`)) return { x, y };
      }
    }
    return null;
  }

  // Several sites can be typed or pasted at once, with spaces, commas, or
  // semicolons between them. An address never contains a space, but its path
  // can contain a comma, so after a slash one separates only before a scheme
  // or a space.
  function splitAddresses(text) {
    return String(text)
      .split(/\s+/)
      .flatMap((part) => part.split(part.includes("/") ? /[,;]+(?=https?:\/\/|$)/i : /[,;]+/))
      .filter(Boolean);
  }

  // A lone word such as "youtube" is a valid host name, but a site's name is
  // far more likely than a computer on the local network. Those still work
  // with a scheme or a port.
  function isSiteName(address) {
    return /^[^\s./:?#@[\]]+\/?$/.test(address) && !/^localhost\/?$/i.test(address);
  }

  // One word of several, as in "hacker news", would suggest an unrelated site.
  function siteNameProblem(address, { alone = true } = {}) {
    const name = address.replace(/\/$/, "").toLowerCase();
    return `Enter the full address, such as ${alone && /^[a-z0-9-]{1,40}$/.test(name) ? name : "example"}.com.`;
  }

  return Object.freeze({
    ENOUGH_SHORTCUTS,
    FINISH,
    STEPS,
    cellUnder,
    firstStep,
    groupMoved,
    instruction,
    isSiteName,
    nextStep,
    positionsOf,
    progressLabel,
    siteNameProblem,
    splitAddresses,
    stepAvailable,
    swapHappened
  });
}));
