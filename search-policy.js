(function initializeLiaSearchPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaSearchPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  const SEARCH_WIDGET_WIDTH = 5;
  const SEARCH_WIDGET_HEIGHT = 1;
  const DEFAULT_SEARCH_MODE = "search";
  const DEFAULT_SEARCH_ENGINE = "duckduckgo";
  const DEFAULT_CHATBOT = "chatgpt";
  const SEARCH_ENGINES = Object.freeze([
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
      chatUrl: "https://chatgpt.com/?q={query}",
      requiresLogin: false
    }),
    Object.freeze({
      id: "claude",
      name: "Claude",
      chatUrl: "https://claude.ai/new?q={query}",
      requiresLogin: true
    }),
    Object.freeze({
      id: "grok",
      name: "Grok",
      chatUrl: "https://grok.com/?q={query}",
      requiresLogin: true
    }),
    Object.freeze({
      id: "perplexity",
      name: "Perplexity",
      chatUrl: "https://www.perplexity.ai/search?q={query}",
      requiresLogin: false
    })
  ]);
  const SEARCH_ENGINE_BY_ID = new Map(SEARCH_ENGINES.map((engine) => [engine.id, engine]));
  const CHATBOT_BY_ID = new Map(CHATBOTS.map((chatbot) => [chatbot.id, chatbot]));

  function clampInteger(value, min, max, fallback) {
    const parsed = Number(value);
    if (!Number.isInteger(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  }

  function defaultSearchPosition(bounds) {
    const columns = Math.max(1, Math.trunc(Number(bounds?.columns)) || 1);
    const rows = Math.max(1, Math.trunc(Number(bounds?.rows)) || 1);
    return {
      x: Math.max(0, Math.floor((columns - SEARCH_WIDGET_WIDTH) / 2)),
      y: Math.floor((rows - SEARCH_WIDGET_HEIGHT) / 2)
    };
  }

  function createDefaultSearchWidget(bounds) {
    return {
      enabled: true,
      mode: DEFAULT_SEARCH_MODE,
      engine: DEFAULT_SEARCH_ENGINE,
      chatbot: DEFAULT_CHATBOT,
      openInNewTab: false,
      ...defaultSearchPosition(bounds)
    };
  }

  function sanitizeSearchWidget(raw, bounds) {
    const defaults = createDefaultSearchWidget(bounds);
    const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const columns = Math.max(1, Math.trunc(Number(bounds?.columns)) || 1);
    const rows = Math.max(1, Math.trunc(Number(bounds?.rows)) || 1);
    const maxX = Math.max(0, columns - SEARCH_WIDGET_WIDTH);
    const maxY = Math.max(0, rows - SEARCH_WIDGET_HEIGHT);
    return {
      enabled: typeof source.enabled === "boolean" ? source.enabled : defaults.enabled,
      mode: source.mode === "chat" || source.mode === "search" ? source.mode : defaults.mode,
      engine: SEARCH_ENGINE_BY_ID.has(source.engine) ? source.engine : defaults.engine,
      chatbot: CHATBOT_BY_ID.has(source.chatbot) ? source.chatbot : defaults.chatbot,
      openInNewTab: typeof source.openInNewTab === "boolean"
        ? source.openInNewTab
        : defaults.openInNewTab,
      x: clampInteger(source.x, 0, maxX, defaults.x),
      y: clampInteger(source.y, 0, maxY, defaults.y)
    };
  }

  function searchPositionFits(position, bounds) {
    return Number.isInteger(position?.x)
      && Number.isInteger(position?.y)
      && position.x >= 0
      && position.y >= 0
      && position.x + SEARCH_WIDGET_WIDTH <= bounds.columns
      && position.y + SEARCH_WIDGET_HEIGHT <= bounds.rows;
  }

  function positionKey(x, y) {
    return `${x}:${y}`;
  }

  function searchCellKeys(widget) {
    const cells = new Set();
    if (!widget?.enabled) return cells;
    for (let y = widget.y; y < widget.y + SEARCH_WIDGET_HEIGHT; y += 1) {
      for (let x = widget.x; x < widget.x + SEARCH_WIDGET_WIDTH; x += 1) {
        cells.add(positionKey(x, y));
      }
    }
    return cells;
  }

  function profileLayoutHasSpace(tiles, widget, bounds) {
    const reserved = widget?.enabled ? SEARCH_WIDGET_WIDTH * SEARCH_WIDGET_HEIGHT : 0;
    return Number.isInteger(bounds?.columns)
      && Number.isInteger(bounds?.rows)
      && bounds.columns >= 1
      && bounds.rows >= 1
      && (!widget?.enabled || bounds.columns >= SEARCH_WIDGET_WIDTH)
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
    const colliding = tiles.filter((tile) => searchCells.has(positionKey(tile.x, tile.y)));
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

  function prepareSearchDrop(tiles, widget, target, bounds) {
    if (!widget?.enabled || !searchPositionFits(target, bounds)) return null;
    if (target.x === widget.x && target.y === widget.y) return null;
    const nextWidget = { ...widget, x: target.x, y: target.y };
    const oldCells = searchCellKeys(widget);
    const targetCells = searchCellKeys(nextWidget);
    const colliding = tiles.filter((tile) => targetCells.has(positionKey(tile.x, tile.y)));
    const destinations = [...oldCells]
      .filter((key) => !targetCells.has(key))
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

  function searchUrl(engineId, query) {
    const normalizedQuery = String(query).trim();
    if (!normalizedQuery) return "";
    return searchEngine(engineId).searchUrl.replace("{query}", encodeURIComponent(normalizedQuery));
  }

  function chatbot(chatbotId) {
    return CHATBOT_BY_ID.get(chatbotId) || CHATBOT_BY_ID.get(DEFAULT_CHATBOT);
  }

  function chatUrl(chatbotId, query) {
    const normalizedQuery = String(query).trim();
    if (!normalizedQuery) return "";
    return chatbot(chatbotId).chatUrl.replace("{query}", encodeURIComponent(normalizedQuery));
  }

  function searchWidgetUrl(widget, query) {
    return widget?.mode === "chat"
      ? chatUrl(widget.chatbot, query)
      : searchUrl(widget?.engine, query);
  }

  return Object.freeze({
    CHATBOTS,
    DEFAULT_CHATBOT,
    DEFAULT_SEARCH_ENGINE,
    DEFAULT_SEARCH_MODE,
    SEARCH_ENGINES,
    SEARCH_WIDGET_HEIGHT,
    SEARCH_WIDGET_WIDTH,
    chatUrl,
    chatbot,
    createDefaultSearchWidget,
    defaultSearchPosition,
    normalizeSearchLayout,
    prepareSearchDrop,
    profileLayoutHasSpace,
    relocateTilesOutOfSearch,
    sanitizeSearchWidget,
    searchCellKeys,
    searchEngine,
    searchPositionFits,
    searchUrl,
    searchWidgetUrl
  });
}));
