(function initializeLiaSearchPolicy(root, factory) {
  // newtab.html loads url-policy.js first.
  const urlPolicy = typeof module === "object" && module.exports
    ? require("./url-policy.js")
    : root.LiaUrlPolicy;
  const policy = factory(urlPolicy);
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaSearchPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, ({ MAX_URL_LENGTH }) => {
  const DEFAULT_SEARCH_WIDGET_WIDTH = 5;
  // Four cells is the narrowest bar whose controls all fit at the smallest
  // icon size, with room left to type.
  const MIN_SEARCH_WIDGET_WIDTH = 4;
  const SEARCH_WIDGET_HEIGHT = 1;
  const DEFAULT_SEARCH_MODE = "search";
  // The Chrome Web Store requires a new-tab page's search to default to the
  // browser's own search settings, which only chrome.search can reach.
  const BROWSER_SEARCH_ENGINE = "browser";
  const DEFAULT_SEARCH_ENGINE = BROWSER_SEARCH_ENGINE;
  const DEFAULT_CHATBOT = "chatgpt";
  const CUSTOM_PROVIDER_ID = "custom";
  const CUSTOM_QUERY_TOKEN = "%s";
  const MAX_CUSTOM_PROVIDER_NAME_LENGTH = 32;
  const COMMON_SECOND_LEVEL_DOMAINS = new Set([
    "ac",
    "co",
    "com",
    "edu",
    "gov",
    "net",
    "org"
  ]);
  const SEARCH_ENGINES = Object.freeze([
    Object.freeze({
      id: BROWSER_SEARCH_ENGINE,
      name: "Browser default",
      searchUrl: ""
    }),
    Object.freeze({
      id: "duckduckgo",
      name: "DuckDuckGo",
      searchUrl: "https://duckduckgo.com/?q={query}"
    }),
    Object.freeze({
      id: "google",
      name: "Google",
      searchUrl: "https://www.google.com/search?q={query}"
    }),
    Object.freeze({
      id: "brave",
      name: "Brave Search",
      searchUrl: "https://search.brave.com/search?q={query}"
    }),
    Object.freeze({
      id: "bing",
      name: "Bing",
      searchUrl: "https://www.bing.com/search?q={query}"
    }),
    Object.freeze({
      id: "startpage",
      name: "Startpage",
      searchUrl: "https://www.startpage.com/sp/search?query={query}"
    }),
    Object.freeze({
      id: "kagi",
      name: "Kagi",
      searchUrl: "https://kagi.com/search?q={query}"
    }),
    Object.freeze({
      id: "yandex",
      name: "Yandex",
      searchUrl: "https://yandex.com/search/?text={query}"
    })
  ]);
  const CHATBOTS = Object.freeze([
    Object.freeze({
      id: "chatgpt",
      name: "ChatGPT",
      chatUrl: "https://chatgpt.com/?q={query}"
    }),
    Object.freeze({
      id: "claude",
      name: "Claude",
      chatUrl: "https://claude.ai/new?q={query}"
    }),
    Object.freeze({
      id: "grok",
      name: "Grok",
      chatUrl: "https://grok.com/?q={query}"
    }),
    Object.freeze({
      id: "perplexity",
      name: "Perplexity",
      chatUrl: "https://www.perplexity.ai/search?q={query}"
    })
  ]);
  const SEARCH_ENGINE_BY_ID = new Map(SEARCH_ENGINES.map((engine) => [engine.id, engine]));
  const CHATBOT_BY_ID = new Map(CHATBOTS.map((chatbot) => [chatbot.id, chatbot]));

  function clampInteger(value, min, max, fallback) {
    if (typeof value === "boolean") return fallback;
    const parsed = Number(value);
    if (!Number.isInteger(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  }

  function normalizeCustomProviderName(value) {
    return typeof value === "string"
      ? value.replace(/\s+/g, " ").trim().slice(0, MAX_CUSTOM_PROVIDER_NAME_LENGTH)
      : "";
  }

  function customProviderUrlError(value) {
    if (typeof value !== "string" || !value.trim()) return "Enter a custom URL.";
    const template = value.trim();
    if (template.length > MAX_URL_LENGTH) {
      return `Custom URLs must be ${MAX_URL_LENGTH.toLocaleString("en-US")} characters or fewer.`;
    }
    if (template.split(CUSTOM_QUERY_TOKEN).length !== 2) {
      return `Include exactly one ${CUSTOM_QUERY_TOKEN} placeholder for your query or prompt.`;
    }
    if (/%%|%(?!s|[\da-f]{2})|\{query\}/i.test(template)) {
      return `Use ${CUSTOM_QUERY_TOKEN} once for your query or prompt. Use valid percent-encoding for other URL characters.`;
    }
    if (/\s/.test(template)) return "Enter a valid HTTPS URL.";
    let parsed;
    try {
      parsed = new URL(template.replace(CUSTOM_QUERY_TOKEN, "lia-query"));
    } catch {
      return "Enter a valid HTTPS URL.";
    }
    if (parsed.protocol !== "https:" || !parsed.hostname) return "Enter a valid HTTPS URL.";
    if (parsed.username || parsed.password) {
      return "Custom URLs cannot include a username or password.";
    }
    const contentStart = template.slice("https://".length).search(/[/?#]/);
    if (
      contentStart < 0
      || template.indexOf(CUSTOM_QUERY_TOKEN) < "https://".length + contentStart
    ) {
      return `Place ${CUSTOM_QUERY_TOKEN} after the URL's hostname.`;
    }
    return "";
  }

  function customProviderNameFromUrl(value) {
    if (customProviderUrlError(value)) return "";
    const parsed = new URL(value.trim().replace(CUSTOM_QUERY_TOKEN, "lia-query"));
    const hostname = parsed.hostname.replace(/\.$/, "").toLowerCase();
    if (!hostname) return "";
    if (hostname === "localhost" || hostname.includes(":") || /^\d+(?:\.\d+){3}$/.test(hostname)) {
      return hostname;
    }
    const labels = hostname.split(".").filter(Boolean);
    if (labels[0] === "www" && labels.length > 1) labels.shift();
    let nameIndex = Math.max(0, labels.length - 2);
    if (
      labels.length >= 3
      && labels.at(-1).length === 2
      && COMMON_SECOND_LEVEL_DOMAINS.has(labels.at(-2))
    ) {
      nameIndex = labels.length - 3;
    }
    const label = labels[nameIndex] || labels[0] || "";
    return label
      .split(/[-_]+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ")
      .slice(0, MAX_CUSTOM_PROVIDER_NAME_LENGTH);
  }

  function sanitizeCustomProvider(name, url) {
    const normalizedUrl = typeof url === "string" ? url.trim() : "";
    if (customProviderUrlError(normalizedUrl)) return { name: "", url: "" };
    return {
      name: normalizeCustomProviderName(name) || customProviderNameFromUrl(normalizedUrl),
      url: normalizedUrl
    };
  }

  // Records without a width predate resizable Search and keep the original 5.
  function searchWidgetWidth(widget) {
    return Number.isInteger(widget?.width) ? widget.width : DEFAULT_SEARCH_WIDGET_WIDTH;
  }

  function defaultSearchPosition(bounds) {
    const columns = Math.max(1, Math.trunc(Number(bounds?.columns)) || 1);
    const rows = Math.max(1, Math.trunc(Number(bounds?.rows)) || 1);
    return {
      x: Math.max(0, Math.floor((columns - DEFAULT_SEARCH_WIDGET_WIDTH) / 2)),
      y: Math.max(0, Math.trunc(rows / 2) - 1)
    };
  }

  function createDefaultSearchWidget(bounds) {
    return {
      enabled: true,
      mode: DEFAULT_SEARCH_MODE,
      engine: DEFAULT_SEARCH_ENGINE,
      chatbot: DEFAULT_CHATBOT,
      customSearchName: "",
      customSearchUrl: "",
      customChatbotName: "",
      customChatbotUrl: "",
      ...defaultSearchPosition(bounds),
      width: DEFAULT_SEARCH_WIDGET_WIDTH
    };
  }

  function sanitizeSearchWidget(raw, bounds) {
    const defaults = createDefaultSearchWidget(bounds);
    const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const columns = Math.max(1, Math.trunc(Number(bounds?.columns)) || 1);
    const rows = Math.max(1, Math.trunc(Number(bounds?.rows)) || 1);
    // A width larger than the grid shrinks to fit, but never below the minimum.
    const widthLimit = Math.max(MIN_SEARCH_WIDGET_WIDTH, columns);
    const width = clampInteger(
      source.width,
      MIN_SEARCH_WIDGET_WIDTH,
      widthLimit,
      Math.min(DEFAULT_SEARCH_WIDGET_WIDTH, widthLimit)
    );
    const maxX = Math.max(0, columns - width);
    const maxY = Math.max(0, rows - SEARCH_WIDGET_HEIGHT);
    const customSearch = sanitizeCustomProvider(source.customSearchName, source.customSearchUrl);
    const customChatbot = sanitizeCustomProvider(
      source.customChatbotName,
      source.customChatbotUrl
    );
    const engineIsValid = SEARCH_ENGINE_BY_ID.has(source.engine)
      || (source.engine === CUSTOM_PROVIDER_ID && customSearch.url);
    const chatbotIsValid = CHATBOT_BY_ID.has(source.chatbot)
      || (source.chatbot === CUSTOM_PROVIDER_ID && customChatbot.url);
    return {
      enabled: typeof source.enabled === "boolean" ? source.enabled : defaults.enabled,
      mode: source.mode === "chat" || source.mode === "search" ? source.mode : defaults.mode,
      engine: engineIsValid ? source.engine : defaults.engine,
      chatbot: chatbotIsValid ? source.chatbot : defaults.chatbot,
      customSearchName: customSearch.name,
      customSearchUrl: customSearch.url,
      customChatbotName: customChatbot.name,
      customChatbotUrl: customChatbot.url,
      x: clampInteger(source.x, 0, maxX, Math.min(defaults.x, maxX)),
      y: clampInteger(source.y, 0, maxY, defaults.y),
      width
    };
  }

  function searchPositionFits(position, bounds, width = searchWidgetWidth(position)) {
    return Number.isInteger(position?.x)
      && Number.isInteger(position?.y)
      && position.x >= 0
      && position.y >= 0
      && position.x + width <= bounds.columns
      && position.y + SEARCH_WIDGET_HEIGHT <= bounds.rows;
  }

  function positionKey(x, y) {
    return `${x}:${y}`;
  }

  function searchCellKeys(widget) {
    const cells = new Set();
    if (!widget?.enabled) return cells;
    const width = searchWidgetWidth(widget);
    for (let y = widget.y; y < widget.y + SEARCH_WIDGET_HEIGHT; y += 1) {
      for (let x = widget.x; x < widget.x + width; x += 1) {
        cells.add(positionKey(x, y));
      }
    }
    return cells;
  }

  // Covered shortcuts pair with vacated cells in on-screen reading order, so
  // the array order they happen to be stored in never reshuffles them.
  function collidingTilesInReadingOrder(tiles, cells) {
    return tiles
      .filter((tile) => cells.has(positionKey(tile.x, tile.y)))
      .sort((left, right) => left.y - right.y || left.x - right.x);
  }

  function profileLayoutHasSpace(tiles, widget, bounds) {
    const width = searchWidgetWidth(widget);
    const reserved = widget?.enabled ? width * SEARCH_WIDGET_HEIGHT : 0;
    return Number.isInteger(bounds?.columns)
      && Number.isInteger(bounds?.rows)
      && bounds.columns >= 1
      && bounds.rows >= 1
      && (!widget?.enabled || bounds.columns >= width)
      && tiles.length + reserved <= bounds.columns * bounds.rows;
  }

  function firstAvailablePositions(tiles, widget, bounds, count) {
    const occupied = new Set(tiles.map((tile) => positionKey(tile.x, tile.y)));
    for (const key of searchCellKeys(widget)) occupied.add(key);
    const positions = [];
    for (let y = 0; y < bounds.rows && positions.length < count; y += 1) {
      for (let x = 0; x < bounds.columns && positions.length < count; x += 1) {
        const key = positionKey(x, y);
        if (occupied.has(key)) continue;
        occupied.add(key);
        positions.push({ x, y });
      }
    }
    return positions;
  }

  function relocateTilesOutOfSearch(tiles, widget, bounds) {
    if (!widget.enabled) return { tiles: tiles.map((tile) => ({ ...tile })), changedTiles: [] };
    if (!searchPositionFits(widget, bounds) || !profileLayoutHasSpace(tiles, widget, bounds)) {
      return null;
    }
    const searchCells = searchCellKeys(widget);
    const colliding = collidingTilesInReadingOrder(tiles, searchCells);
    if (!colliding.length) {
      return { tiles: tiles.map((tile) => ({ ...tile })), changedTiles: [] };
    }
    const stationary = tiles.filter((tile) => !searchCells.has(positionKey(tile.x, tile.y)));
    const destinations = firstAvailablePositions(stationary, widget, bounds, colliding.length);
    if (destinations.length !== colliding.length) return null;
    const destinationById = new Map(
      colliding.map((tile, index) => [tile.id, destinations[index]])
    );
    const changedTiles = [];
    const nextTiles = tiles.map((tile) => {
      const destination = destinationById.get(tile.id);
      if (!destination) return { ...tile };
      const moved = { ...tile, ...destination };
      changedTiles.push(moved);
      return moved;
    });
    return { tiles: nextTiles, changedTiles };
  }

  function normalizeSearchLayout(tiles, widget, bounds) {
    const sanitized = sanitizeSearchWidget(widget, bounds);
    if (!sanitized.enabled) {
      return { tiles: tiles.map((tile) => ({ ...tile })), searchWidget: sanitized };
    }
    const relocated = relocateTilesOutOfSearch(tiles, sanitized, bounds);
    if (relocated) return { tiles: relocated.tiles, searchWidget: sanitized };
    return {
      tiles: tiles.map((tile) => ({ ...tile })),
      searchWidget: { ...sanitized, enabled: false }
    };
  }

  function prepareSearchDrop(tiles, widget, peerCells, target, bounds) {
    // Preserve the old call shape for external consumers while app.js moves
    // all production callers to the peer-aware form.
    if (!(peerCells instanceof Set)) {
      bounds = target;
      target = peerCells;
      peerCells = new Set();
    }
    const width = searchWidgetWidth(widget);
    if (!widget?.enabled || !searchPositionFits(target, bounds, width)) return null;
    for (let y = target.y; y < target.y + SEARCH_WIDGET_HEIGHT; y += 1) {
      for (let x = target.x; x < target.x + width; x += 1) {
        if (peerCells.has(positionKey(x, y))) return null;
      }
    }
    if (target.x === widget.x && target.y === widget.y) return null;
    const nextWidget = { ...widget, x: target.x, y: target.y };
    const oldCells = searchCellKeys(widget);
    const targetCells = searchCellKeys(nextWidget);
    const colliding = collidingTilesInReadingOrder(tiles, targetCells);
    const destinations = [...oldCells]
      .filter((key) => !targetCells.has(key) && !peerCells.has(key))
      .map((key) => {
        const [x, y] = key.split(":").map(Number);
        return { x, y };
      })
      .sort((left, right) => left.y - right.y || left.x - right.x);
    if (colliding.length > destinations.length) return null;
    const destinationById = new Map(
      colliding.map((tile, index) => [tile.id, destinations[index]])
    );
    const changedTiles = [];
    const nextTiles = tiles.map((tile) => {
      const destination = destinationById.get(tile.id);
      if (!destination) return { ...tile };
      const moved = { ...tile, ...destination };
      changedTiles.push(moved);
      return moved;
    });
    return { tiles: nextTiles, searchWidget: nextWidget, changedTiles };
  }

  function searchEngine(engineId) {
    return SEARCH_ENGINE_BY_ID.get(engineId) || SEARCH_ENGINE_BY_ID.get(DEFAULT_SEARCH_ENGINE);
  }

  function searchProvider(widget) {
    const custom = sanitizeCustomProvider(widget?.customSearchName, widget?.customSearchUrl);
    if (widget?.engine === CUSTOM_PROVIDER_ID && custom.url) {
      return {
        id: CUSTOM_PROVIDER_ID,
        name: custom.name,
        searchUrl: custom.url
      };
    }
    return searchEngine(widget?.engine);
  }

  function buildProviderUrl(template, query) {
    const normalizedQuery = String(query).trim();
    if (!normalizedQuery) return "";
    const token = template.includes(CUSTOM_QUERY_TOKEN) ? CUSTOM_QUERY_TOKEN : "{query}";
    return template.replace(token, encodeURIComponent(normalizedQuery));
  }

  function searchUrl(engineId, query) {
    return buildProviderUrl(searchEngine(engineId).searchUrl, query);
  }

  function chatbot(chatbotId) {
    return CHATBOT_BY_ID.get(chatbotId) || CHATBOT_BY_ID.get(DEFAULT_CHATBOT);
  }

  function chatbotProvider(widget) {
    const custom = sanitizeCustomProvider(widget?.customChatbotName, widget?.customChatbotUrl);
    if (widget?.chatbot === CUSTOM_PROVIDER_ID && custom.url) {
      return {
        id: CUSTOM_PROVIDER_ID,
        name: custom.name,
        chatUrl: custom.url
      };
    }
    return chatbot(widget?.chatbot);
  }

  function chatUrl(chatbotId, query) {
    return buildProviderUrl(chatbot(chatbotId).chatUrl, query);
  }

  function usesBrowserSearch(widget) {
    return widget?.mode !== "chat" && searchProvider(widget).id === BROWSER_SEARCH_ENGINE;
  }

  // Only Lia-built provider URLs send the text from Lia itself, so only they
  // need online features. Browser default hands the text to the browser,
  // like its address bar.
  function searchSubmissionNeedsOnlineFeatures(widget) {
    return !usesBrowserSearch(widget);
  }

  function searchWidgetUrl(widget, query) {
    if (widget?.mode === "chat") return buildProviderUrl(chatbotProvider(widget).chatUrl, query);
    if (usesBrowserSearch(widget)) return "";
    return buildProviderUrl(searchProvider(widget).searchUrl, query);
  }

  // Describes how a submission opens: a browser search with the trimmed text,
  // or a provider URL. Returns null when there is nothing to submit.
  function searchWidgetSubmission(widget, query) {
    if (usesBrowserSearch(widget)) {
      const text = String(query).trim();
      return text ? { kind: "browser", text } : null;
    }
    const url = searchWidgetUrl(widget, query);
    return url ? { kind: "url", url } : null;
  }

  return Object.freeze({
    BROWSER_SEARCH_ENGINE,
    CHATBOTS,
    CUSTOM_PROVIDER_ID,
    CUSTOM_QUERY_TOKEN,
    DEFAULT_CHATBOT,
    DEFAULT_SEARCH_ENGINE,
    DEFAULT_SEARCH_MODE,
    DEFAULT_SEARCH_WIDGET_WIDTH,
    MAX_CUSTOM_PROVIDER_NAME_LENGTH,
    MIN_SEARCH_WIDGET_WIDTH,
    SEARCH_ENGINES,
    SEARCH_WIDGET_HEIGHT,
    chatUrl,
    chatbot,
    chatbotProvider,
    createDefaultSearchWidget,
    customProviderNameFromUrl,
    customProviderUrlError,
    defaultSearchPosition,
    normalizeSearchLayout,
    prepareSearchDrop,
    profileLayoutHasSpace,
    relocateTilesOutOfSearch,
    sanitizeSearchWidget,
    searchCellKeys,
    searchEngine,
    searchPositionFits,
    searchProvider,
    searchUrl,
    searchSubmissionNeedsOnlineFeatures,
    searchWidgetSubmission,
    searchWidgetUrl,
    searchWidgetWidth,
    usesBrowserSearch
  });
}));
