const STORAGE_KEY = "lia:v1";
const SETTINGS_KEY = "liaSettings:v1";
const PROFILES_ENABLED_KEY = "liaProfilesEnabled:v1";
const PROFILES_LIST_KEY = "liaProfilesList:v1";
const ACTIVE_PROFILE_KEY = "liaActiveProfileId:v1";
const ICON_CACHE_KEY = "liaIconCache:v1";
const ICON_CACHE_TTL = 7 * 24 * 60 * 60 * 1000; // 1 week in ms
const MAX_PROFILES = 5;

const fallbackTiles = [
  {
    id: crypto.randomUUID(),
    title: "Chromium",
    url: "https://www.chromium.org/",
    image: "",
    x: 0,
    y: 0
  },
  {
    id: crypto.randomUUID(),
    title: "MDN",
    url: "https://developer.mozilla.org/",
    image: "",
    x: 1,
    y: 0
  }
];

const state = {
  tiles: [],
  settings: {
    showLabels: true,
    columns: 12,
    rows: 6,
    bgType: "default",
    bgVal: "",
    bgTexture: "none",
    iconSize: 64,
    labelSize: 12
  },
  layout: {
    cell: 76,
    gap: 8
  },
  zoom: 1,
  dragging: null,
  suppressNextClick: false,
  profilesEnabled: false,
  profiles: [],
  activeProfileId: null,
  iconCache: {}
};

const grid = document.querySelector("#grid");
const boardWrap = document.querySelector(".board-wrap");
const template = document.querySelector("#tileTemplate");
const dialog = document.querySelector("#tileDialog");
const form = document.querySelector("#tileForm");
const addButton = document.querySelector("#addTileButton");
const deleteButton = document.querySelector("#deleteTileButton");
const duplicateButton = document.querySelector("#duplicateTileButton");
const clock = document.querySelector("#clock");
const settingsButton = document.querySelector("#settingsButton");
const settingsMenu = document.querySelector("#settingsMenu");
const showLabelsToggle = document.querySelector("#showLabelsToggle");
const bulkAddButton = document.querySelector("#bulkAddButton");
const bulkAddDialog = document.querySelector("#bulkAddDialog");
const bulkAddForm = document.querySelector("#bulkAddForm");
const bulkUrlsInput = document.querySelector("#bulkUrlsInput");
const profilesContainer = document.querySelector("#profilesContainer");
const profilesButton = document.querySelector("#profilesButton");
const profilesMenu = document.querySelector("#profilesMenu");
const profilesList = document.querySelector("#profilesList");
const addProfileButton = document.querySelector("#addProfileButton");
const enableProfilesToggle = document.querySelector("#enableProfilesToggle");
const fields = {
  id: document.querySelector("#tileId"),
  title: document.querySelector("#tileTitle"),
  url: document.querySelector("#tileUrl"),
  image: document.querySelector("#tileImage"),
  file: document.querySelector("#tileFile")
};

init();

async function init() {
  await loadProfilesState();
  await loadSettings();
  await loadIconCache();
  pruneIconCache(); // fire-and-forget cleanup
  state.tiles = await loadTiles();
  updateGridLayout();
  applySettings();
  updateClock();
  renderTiles();
  setInterval(updateClock, 1000);
  addButton.addEventListener("click", openUrlPrompt);
  form.addEventListener("submit", handleSave);
  let dialogMouseDownTarget = null;
  dialog.addEventListener("mousedown", (e) => {
    dialogMouseDownTarget = e.target;
  });
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog && dialogMouseDownTarget === dialog) {
      closeEditor();
    }
  });
  document.addEventListener("click", handleDocumentClick);
  settingsButton.addEventListener("click", toggleSettingsMenu);
  bulkAddButton.addEventListener("click", openBulkAddDialog);
  bulkAddForm.addEventListener("submit", handleBulkAdd);
  deleteButton.addEventListener("click", handleDelete);
  duplicateButton.addEventListener("click", handleDuplicate);
  document.querySelectorAll('input[name="imageSource"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      updateImageSourceUI();
      updateFaviconPreview();
    });
  });
  fields.url.addEventListener("input", updateFaviconPreview);
  fields.image.addEventListener("input", updateFaviconPreview);
  fields.file.addEventListener("change", updateFaviconPreview);
  document.querySelectorAll("[data-close-dialog]").forEach((button) => {
    button.addEventListener("click", closeEditor);
  });
  document.querySelectorAll("[data-close-bulk-dialog]").forEach((button) => {
    button.addEventListener("click", closeBulkAddDialog);
  });
  grid.addEventListener("pointerdown", handlePointerDown);
  grid.addEventListener("click", handleGridClick);
  addEventListener("resize", debounce(handleResize, 150));

  // Profiles toggle
  enableProfilesToggle.checked = state.profilesEnabled;
  enableProfilesToggle.addEventListener("change", async () => {
    state.profilesEnabled = enableProfilesToggle.checked;
    await storageSet(PROFILES_ENABLED_KEY, state.profilesEnabled);
    if (state.profilesEnabled) {
      await ensureDefaultProfile();
    }
    updateProfilesVisibility();
  });

  // Profiles dropdown button
  profilesButton.addEventListener("click", toggleProfilesMenu);

  // Add profile button
  addProfileButton.addEventListener("click", handleAddProfile);

  // Apply profiles UI initial state
  updateProfilesVisibility();
  if (state.profilesEnabled) {
    renderProfilesMenu();
  }

  let panState = null;
  boardWrap.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".tile")) return;
    if (e.button !== 0) return;
    panState = {
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: boardWrap.scrollLeft,
      scrollTop: boardWrap.scrollTop
    };
    boardWrap.setPointerCapture(e.pointerId);
  });
  boardWrap.addEventListener("pointermove", (e) => {
    if (!panState) return;
    const dx = e.clientX - panState.startX;
    const dy = e.clientY - panState.startY;
    boardWrap.scrollLeft = panState.scrollLeft - dx;
    boardWrap.scrollTop = panState.scrollTop - dy;
  });
  const stopPan = (e) => {
    if (!panState) return;
    boardWrap.releasePointerCapture(e.pointerId);
    panState = null;
  };
  boardWrap.addEventListener("pointerup", stopPan);
  boardWrap.addEventListener("pointercancel", stopPan);

  if (globalThis.chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener(async (changes, namespace) => {
      if (namespace === "local") {
        if (changes[STORAGE_KEY] && !state.profilesEnabled) {
          state.tiles = normalizeTilePositions(changes[STORAGE_KEY].newValue || []);
          renderTiles();
        }
        if (changes[SETTINGS_KEY] && !state.profilesEnabled) {
          const s = changes[SETTINGS_KEY].newValue;
          if (s && typeof s === "object") {
            mergeSettings(s);
            syncSettingsToUI();
            updateBackgroundSettingsUI();
            renderBackground();
            updateGridLayout();
            renderTiles();
          }
        }
        if (changes[PROFILES_ENABLED_KEY]) {
          state.profilesEnabled = changes[PROFILES_ENABLED_KEY].newValue === true;
          updateProfilesVisibility();
          await loadProfilesState();
          state.tiles = await loadTiles();
          await loadSettings();
          syncSettingsToUI();
          updateBackgroundSettingsUI();
          renderBackground();
          updateGridLayout();
          renderTiles();
          if (state.profilesEnabled) {
            renderProfilesMenu();
          }
        }
        if (changes[ACTIVE_PROFILE_KEY] && state.profilesEnabled) {
          state.activeProfileId = changes[ACTIVE_PROFILE_KEY].newValue;
          state.tiles = await loadTiles();
          await loadSettings();
          syncSettingsToUI();
          updateBackgroundSettingsUI();
          renderBackground();
          updateGridLayout();
          renderTiles();
          renderProfilesMenu();
        }
        if (changes[PROFILES_LIST_KEY] && state.profilesEnabled) {
          state.profiles = changes[PROFILES_LIST_KEY].newValue || [];
          state.tiles = await loadTiles();
          await loadSettings();
          syncSettingsToUI();
          updateBackgroundSettingsUI();
          renderBackground();
          updateGridLayout();
          renderTiles();
          renderProfilesMenu();
        }
      }
    });
  }
}

async function loadTiles() {
  if (state.profilesEnabled && state.activeProfileId) {
    const profile = state.profiles.find((p) => p.id === state.activeProfileId);
    if (profile) return normalizeTilePositions((profile.tiles || []).filter(isTile));
  }

  try {
    let data = await storageGet(STORAGE_KEY);
    if (!data) {
      data = await storageGet("leanGridNewTab:v1");
      if (data) await storageSet(STORAGE_KEY, data);
    }
    
    if (Array.isArray(data)) {
      return normalizeTilePositions(data.filter(isTile));
    }
  } catch (e) {
    console.error(e);
  }
  await saveTiles(fallbackTiles);
  return fallbackTiles;
}

async function loadSettings() {
  try {
    let s;
    if (state.profilesEnabled && state.activeProfileId) {
      const profile = state.profiles.find((p) => p.id === state.activeProfileId);
      s = profile?.settings || null;
    } else {
      s = await storageGet(SETTINGS_KEY);
      if (!s) {
        s = await storageGet("leanGridSettings:v1");
        if (s) await storageSet(SETTINGS_KEY, s);
      }
    }
    if (s && typeof s === "object") {
      mergeSettings(s);
    }
  } catch (e) {
    console.error(e);
  }
}

function mergeSettings(s) {
  if (typeof s.showLabels === "boolean") state.settings.showLabels = s.showLabels;
  if (typeof s.columns === "number") state.settings.columns = s.columns;
  if (typeof s.rows === "number") state.settings.rows = s.rows;
  if (typeof s.bgType === "string") state.settings.bgType = s.bgType;
  if (typeof s.bgVal === "string") state.settings.bgVal = s.bgVal;
  if (typeof s.bgTexture === "string") state.settings.bgTexture = s.bgTexture;
  if (typeof s.iconSize === "number") state.settings.iconSize = s.iconSize;
  if (typeof s.labelSize === "number") state.settings.labelSize = s.labelSize;
}

async function saveSettings() {
  if (state.profilesEnabled && state.activeProfileId) {
    const profile = state.profiles.find((p) => p.id === state.activeProfileId);
    if (profile) {
      profile.settings = { ...state.settings };
      await saveProfiles();
    }
    return;
  }
  await storageSet(SETTINGS_KEY, state.settings);
}

function storageGet(key) {
  return new Promise((resolve) => {
    if (!globalThis.chrome?.storage?.local) {
      resolve(JSON.parse(localStorage.getItem(key) || "null"));
      return;
    }

    chrome.storage.local.get(key, (result) => resolve(result[key] ?? null));
  });
}

function storageSet(key, value) {
  return new Promise((resolve) => {
    if (!globalThis.chrome?.storage?.local) {
      localStorage.setItem(key, JSON.stringify(value));
      resolve();
      return;
    }

    chrome.storage.local.set({ [key]: value }, resolve);
  });
}

async function saveTiles(tiles = state.tiles) {
  if (state.profilesEnabled && state.activeProfileId) {
    const profile = state.profiles.find((p) => p.id === state.activeProfileId);
    if (profile) {
      profile.tiles = tiles;
      await saveProfiles();
    }
    return;
  }
  await storageSet(STORAGE_KEY, tiles);
}

function renderTiles() {
  const fragment = document.createDocumentFragment();

  for (const tile of state.tiles) {
    const element = template.content.firstElementChild.cloneNode(true);
    const link = element.querySelector(".tile-link");
    const icon = element.querySelector(".icon-art");

    element.dataset.id = tile.id;
    positionTile(element, tile.x, tile.y);

    link.href = normalizeUrl(tile.url);
    link.title = tile.title;
    element.querySelector(".tile-title").textContent = tile.title;

    if (tile.image) {
      // Apply immediately from cache (or fall back to URL)
      applyIconToElement(icon, tile.image);
    } else {
      icon.style.backgroundImage = `url("globe.svg")`;
      icon.style.backgroundColor = "rgba(128, 128, 128, 0.15)";
    }

    fragment.append(element);
  }

  grid.replaceChildren(fragment);
}

/**
 * Applies an icon to a DOM element, serving from cache when available and
 * triggering a background refresh when the entry is missing or stale.
 * @param {HTMLElement} el - The icon element to update
 * @param {string} imageUrl - The image URL to cache/display
 */
function applyIconToElement(el, imageUrl) {
  // Only cache external http/https URLs (not data URIs which are already inline)
  if (!imageUrl.startsWith("http://") && !imageUrl.startsWith("https://")) {
    el.style.backgroundImage = `url("${cssUrl(imageUrl)}")`;
    el.style.backgroundColor = "transparent";
    return;
  }

  const cached = state.iconCache[imageUrl];
  const now = Date.now();

  if (cached) {
    // Always render the cached version immediately
    el.style.backgroundImage = `url("${cached.dataUrl}")`;
    el.style.backgroundColor = "transparent";

    // Kick off a background refresh if the entry is stale
    if (now - cached.cachedAt > ICON_CACHE_TTL) {
      refreshIconCache(imageUrl);
    }
  } else {
    // Nothing in cache yet – show the raw URL optimistically while we fetch
    el.style.backgroundImage = `url("${cssUrl(imageUrl)}")`;
    el.style.backgroundColor = "transparent";
    refreshIconCache(imageUrl);
  }
}

/**
 * Fetches an icon URL, converts it to a base64 data URI and stores it in the
 * in-memory cache + chrome.storage.local.
 */
async function refreshIconCache(imageUrl) {
  // Guard against concurrent fetches for the same URL
  if (refreshIconCache._pending?.has(imageUrl)) return;
  if (!refreshIconCache._pending) refreshIconCache._pending = new Set();
  refreshIconCache._pending.add(imageUrl);

  try {
    const resp = await fetch(imageUrl, { cache: "reload" });
    const blob = await resp.blob();
    if (!blob.size) throw new Error("empty blob");

    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });

    const entry = { dataUrl, cachedAt: Date.now() };
    state.iconCache[imageUrl] = entry;

    // Persist the full cache map
    await storageSet(ICON_CACHE_KEY, state.iconCache);

    // Update any visible tiles using this URL right now
    document.querySelectorAll(".icon-art").forEach((el) => {
      const tile = state.tiles.find(
        (t) => t.image === imageUrl && el.closest(".tile")?.dataset.id === t.id
      );
      if (tile) {
        el.style.backgroundImage = `url("${dataUrl}")`;
      }
    });
  } catch {
    // Silently fail – the raw URL stays displayed
  } finally {
    refreshIconCache._pending.delete(imageUrl);
  }
}

/** Loads the icon cache from storage into state.iconCache */
async function loadIconCache() {
  const raw = await storageGet(ICON_CACHE_KEY);
  state.iconCache = (raw && typeof raw === "object") ? raw : {};
}

/** Removes entries older than ICON_CACHE_TTL from storage to keep it tidy */
async function pruneIconCache() {
  const now = Date.now();
  let changed = false;
  for (const [url, entry] of Object.entries(state.iconCache)) {
    if (now - entry.cachedAt > ICON_CACHE_TTL * 2) {
      delete state.iconCache[url];
      changed = true;
    }
  }
  if (changed) await storageSet(ICON_CACHE_KEY, state.iconCache);
}

function positionTile(element, x, y) {
  const { cell, gap } = gridMetrics();
  element.style.setProperty("--tile-x", `${x * (cell + gap)}px`);
  element.style.setProperty("--tile-y", `${y * (cell + gap)}px`);
}

function positionTilePixels(element, x, y) {
  element.style.setProperty("--tile-x", `${x}px`);
  element.style.setProperty("--tile-y", `${y}px`);
}



function handleGridClick(event) {
  if (state.suppressNextClick) {
    event.preventDefault();
    state.suppressNextClick = false;
    return;
  }

  const editButton = event.target.closest(".tile-edit");
  if (!editButton) return;

  event.preventDefault();
  const tile = findTile(editButton.closest(".tile")?.dataset.id);
  if (tile) openEditor(tile);
}

function handlePointerDown(event) {
  const tileElement = event.target.closest(".tile");
  if (!tileElement || event.button !== 0 || event.target.closest(".tile-edit")) return;

  const tile = findTile(tileElement.dataset.id);
  if (!tile) return;

  const start = {
    pointerX: event.clientX,
    pointerY: event.clientY,
    tileX: tile.x,
    tileY: tile.y,
    pixelX: tile.x * (gridMetrics().cell + gridMetrics().gap),
    pixelY: tile.y * (gridMetrics().cell + gridMetrics().gap),
    moved: false
  };

  state.dragging = { tile, tileElement, start };
  document.addEventListener("pointermove", handlePointerMove);
  document.addEventListener("pointerup", handlePointerUp);
  document.addEventListener("pointercancel", handlePointerUp);
}

function handlePointerMove(event) {
  if (!state.dragging) return;

  const { tileElement, start } = state.dragging;
  const dx = (event.clientX - start.pointerX) / state.zoom;
  const dy = (event.clientY - start.pointerY) / state.zoom;

  if (Math.abs(dx) + Math.abs(dy) > 6) {
    start.moved = true;
    tileElement.classList.add("dragging");
  }

  if (!start.moved) return;

  positionTilePixels(tileElement, start.pixelX + dx, start.pixelY + dy);
}

function updateClock() {
  const now = new Date();
  clock.dateTime = now.toISOString();
  clock.textContent = now.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit"
  });
}

function applySettings() {
  document.body.classList.toggle("hide-labels", !state.settings.showLabels);
  const columnsInput = document.getElementById("columnsInput");
  const rowsInput = document.getElementById("rowsInput");
  const iconSizeSlider = document.getElementById("iconSizeSlider");
  const iconSizeValue = document.getElementById("iconSizeValue");
  const labelSizeSlider = document.getElementById("labelSizeSlider");
  const labelSizeValue = document.getElementById("labelSizeValue");

  showLabelsToggle.checked = state.settings.showLabels;
  showLabelsToggle.addEventListener("change", async () => {
    state.settings.showLabels = showLabelsToggle.checked;
    document.body.classList.toggle("hide-labels", !state.settings.showLabels);
    renderTiles();
    await saveSettings();
  });

  columnsInput.value = state.settings.columns;
  columnsInput.addEventListener("input", async () => {
    state.settings.columns = parseInt(columnsInput.value, 10) || 12;
    state.tiles = normalizeTilePositions(state.tiles);
    updateGridLayout();
    renderTiles();
    await saveTiles();
    await saveSettings();
  });

  rowsInput.value = state.settings.rows;
  rowsInput.addEventListener("input", async () => {
    state.settings.rows = parseInt(rowsInput.value, 10) || 6;
    state.tiles = normalizeTilePositions(state.tiles);
    updateGridLayout();
    renderTiles();
    await saveTiles();
    await saveSettings();
  });

  // Icon size slider
  iconSizeSlider.value = state.settings.iconSize ?? 64;
  iconSizeValue.textContent = iconSizeSlider.value;
  applyIconSize();
  iconSizeSlider.addEventListener("input", async () => {
    state.settings.iconSize = parseInt(iconSizeSlider.value, 10);
    iconSizeValue.textContent = iconSizeSlider.value;
    applyIconSize();
    await saveSettings();
  });

  // Label size slider
  labelSizeSlider.value = state.settings.labelSize ?? 12;
  labelSizeValue.textContent = labelSizeSlider.value;
  applyLabelSize();
  labelSizeSlider.addEventListener("input", async () => {
    state.settings.labelSize = parseInt(labelSizeSlider.value, 10);
    labelSizeValue.textContent = labelSizeSlider.value;
    applyLabelSize();
    await saveSettings();
  });

  // Background Settings DOM Elements
  const bgTypeSelect = document.getElementById("bgTypeSelect");
  const bgColorInput = document.getElementById("bgColorInput");
  const bgTextureSelect = document.getElementById("bgTextureSelect");
  const bgUrlInput = document.getElementById("bgUrlInput");
  const bgUploadInput = document.getElementById("bgUploadInput");

  // Populate from settings state
  bgTypeSelect.value = state.settings.bgType || "default";
  bgColorInput.value = (state.settings.bgType === "solid" && state.settings.bgVal) ? state.settings.bgVal : "#f7f8fb";
  bgTextureSelect.value = state.settings.bgTexture || "none";
  bgUrlInput.value = state.settings.bgType === "url" ? (state.settings.bgVal || "") : "";

  // Show/Hide relevant options & Apply current background
  updateBackgroundSettingsUI();
  renderBackground();

  // Background Type change
  bgTypeSelect.addEventListener("change", async () => {
    const val = bgTypeSelect.value;
    state.settings.bgType = val;

    if (val === "solid") {
      state.settings.bgVal = bgColorInput.value || "#f7f8fb";
    } else if (val === "url") {
      state.settings.bgVal = bgUrlInput.value.trim();
    } else if (val === "upload") {
      state.settings.bgVal = state.settings.bgVal && state.settings.bgVal.startsWith("data:") ? state.settings.bgVal : "";
    } else {
      state.settings.bgVal = "";
    }

    updateBackgroundSettingsUI();
    renderBackground();
    await saveSettings();
  });

  // Color picker change
  bgColorInput.addEventListener("input", debounce(async () => {
    if (state.settings.bgType === "solid") {
      state.settings.bgVal = bgColorInput.value;
      renderBackground();
      await saveSettings();
    }
  }, 50));

  // Texture change
  bgTextureSelect.addEventListener("change", async () => {
    state.settings.bgTexture = bgTextureSelect.value;
    renderBackground();
    await saveSettings();
  });

  // Custom URL change
  bgUrlInput.addEventListener("input", debounce(async () => {
    if (state.settings.bgType === "url") {
      state.settings.bgVal = bgUrlInput.value.trim();
      renderBackground();
      await saveSettings();
    }
  }, 300));

  // File Upload change
  bgUploadInput.addEventListener("change", async () => {
    if (state.settings.bgType === "upload") {
      const file = bgUploadInput.files?.[0];
      if (!file) return;

      // Restrict upload to 3.5 MB
      if (file.size > 3_500_000) {
        alert("Background image file is too large. Please select an image under 3.5 MB.");
        bgUploadInput.value = "";
        return;
      }

      const reader = new FileReader();
      reader.onload = async () => {
        state.settings.bgVal = reader.result;
        renderBackground();
        await saveSettings();
      };
      reader.onerror = () => {
        alert("Failed to read image file.");
      };
      reader.readAsDataURL(file);
    }
  });
}

function updateBackgroundSettingsUI() {
  const type = state.settings.bgType || "default";
  document.getElementById("bgSolidOptions").hidden = type !== "solid";
  document.getElementById("bgUrlOptions").hidden = type !== "url";
  document.getElementById("bgUploadOptions").hidden = type !== "upload";
}

function renderBackground() {
  const { bgType, bgVal, bgTexture } = state.settings;

  // Reset body background styles
  document.body.style.backgroundColor = "";
  document.body.style.backgroundImage = "";
  document.body.style.backgroundSize = "";
  document.body.style.backgroundPosition = "";
  document.body.style.backgroundAttachment = "";

  // Remove existing texture classes
  document.body.classList.remove("bg-texture-grid", "bg-texture-dots", "bg-texture-hstripes", "bg-texture-vstripes", "bg-texture-plaid");

  // Apply new background based on type
  if (bgType === "solid") {
    document.body.style.backgroundColor = bgVal || "#f7f8fb";
  } else if (bgType === "url") {
    if (bgVal) {
      document.body.style.backgroundImage = `url("${cssUrl(bgVal)}")`;
      document.body.style.backgroundSize = "cover";
      document.body.style.backgroundPosition = "center";
      document.body.style.backgroundAttachment = "fixed";
    }
  } else if (bgType === "upload") {
    if (bgVal) {
      document.body.style.backgroundImage = `url("${cssUrl(bgVal)}")`;
      document.body.style.backgroundSize = "cover";
      document.body.style.backgroundPosition = "center";
      document.body.style.backgroundAttachment = "fixed";
    }
  }

  // Textures can be applied on Default and Solid backgrounds
  if ((bgType === "default" || bgType === "solid") && bgTexture && bgTexture !== "none") {
    document.body.classList.add(`bg-texture-${bgTexture}`);
  }
}

function toggleSettingsMenu() {
  const willOpen = settingsMenu.hidden;
  settingsMenu.hidden = !willOpen;
  settingsButton.setAttribute("aria-expanded", String(willOpen));
}

function closeSettingsMenu() {
  settingsMenu.hidden = true;
  settingsButton.setAttribute("aria-expanded", "false");
}

function syncSettingsToUI() {
  const columnsInput = document.getElementById("columnsInput");
  const rowsInput = document.getElementById("rowsInput");
  const bgTypeSelect = document.getElementById("bgTypeSelect");
  const bgColorInput = document.getElementById("bgColorInput");
  const bgTextureSelect = document.getElementById("bgTextureSelect");
  const bgUrlInput = document.getElementById("bgUrlInput");
  const iconSizeSlider = document.getElementById("iconSizeSlider");
  const iconSizeValue = document.getElementById("iconSizeValue");
  const labelSizeSlider = document.getElementById("labelSizeSlider");
  const labelSizeValue = document.getElementById("labelSizeValue");

  if (columnsInput) columnsInput.value = state.settings.columns;
  if (rowsInput) rowsInput.value = state.settings.rows;
  if (showLabelsToggle) showLabelsToggle.checked = state.settings.showLabels;
  if (bgTypeSelect) bgTypeSelect.value = state.settings.bgType;
  if (bgColorInput) bgColorInput.value = (state.settings.bgType === "solid" && state.settings.bgVal) ? state.settings.bgVal : "#f7f8fb";
  if (bgTextureSelect) bgTextureSelect.value = state.settings.bgTexture;
  if (bgUrlInput) bgUrlInput.value = state.settings.bgType === "url" ? state.settings.bgVal : "";
  if (iconSizeSlider) {
    iconSizeSlider.value = state.settings.iconSize ?? 64;
    if (iconSizeValue) iconSizeValue.textContent = iconSizeSlider.value;
  }
  if (labelSizeSlider) {
    labelSizeSlider.value = state.settings.labelSize ?? 12;
    if (labelSizeValue) labelSizeValue.textContent = labelSizeSlider.value;
  }
  document.body.classList.toggle("hide-labels", !state.settings.showLabels);
  applyIconSize();
  applyLabelSize();
}

// ── Profiles ──────────────────────────────────────────────────────────────

async function loadProfilesState() {
  try {
    const enabled = await storageGet(PROFILES_ENABLED_KEY);
    state.profilesEnabled = enabled === true;

    const profiles = await storageGet(PROFILES_LIST_KEY);
    state.profiles = Array.isArray(profiles) ? profiles : [];

    const activeId = await storageGet(ACTIVE_PROFILE_KEY);
    // Validate the stored active ID still exists
    const match = state.profiles.find((p) => p.id === activeId);
    state.activeProfileId = match ? activeId : (state.profiles[0]?.id || null);
  } catch (e) {
    console.error(e);
  }
}

async function saveProfiles() {
  await storageSet(PROFILES_LIST_KEY, state.profiles);
  await storageSet(ACTIVE_PROFILE_KEY, state.activeProfileId);
}

/**
 * If profiles are enabled but the list is empty, migrate current tiles/settings
 * into a "Default" profile so the user doesn't lose their data.
 */
async function ensureDefaultProfile() {
  if (state.profiles.length > 0) return;

  // Read existing flat tiles + settings from legacy storage
  let existingTiles = [];
  let existingSettings = { ...state.settings };
  try {
    const rawTiles = await storageGet(STORAGE_KEY);
    if (Array.isArray(rawTiles)) existingTiles = rawTiles.filter(isTile);
    const rawSettings = await storageGet(SETTINGS_KEY);
    if (rawSettings && typeof rawSettings === "object") existingSettings = { ...existingSettings, ...rawSettings };
  } catch (_) {}

  const defaultProfile = {
    id: crypto.randomUUID(),
    name: "Default",
    tiles: existingTiles,
    settings: existingSettings
  };

  state.profiles = [defaultProfile];
  state.activeProfileId = defaultProfile.id;
  state.tiles = normalizeTilePositions(existingTiles);
  state.settings = { ...existingSettings };
  await saveProfiles();
  renderProfilesMenu();
}

function updateProfilesVisibility() {
  profilesContainer.hidden = !state.profilesEnabled;
  if (!state.profilesEnabled) {
    closeProfilesMenu();
  }
}

function toggleProfilesMenu() {
  const willOpen = profilesMenu.hidden;
  if (willOpen) {
    closeSettingsMenu(); // Only one dropdown open at a time
    renderProfilesMenu();
  }
  profilesMenu.hidden = !willOpen;
  profilesButton.setAttribute("aria-expanded", String(willOpen));
}

function closeProfilesMenu() {
  profilesMenu.hidden = true;
  profilesButton.setAttribute("aria-expanded", "false");
}

function renderProfilesMenu() {
  profilesList.innerHTML = "";
  const atLimit = state.profiles.length >= MAX_PROFILES;

  for (const profile of state.profiles) {
    const isActive = profile.id === state.activeProfileId;
    const row = document.createElement("div");
    row.className = "profile-row" + (isActive ? " active" : "");
    row.dataset.profileId = profile.id;

    // Name button (click to switch)
    const nameBtn = document.createElement("button");
    nameBtn.className = "profile-row-name";
    nameBtn.type = "button";
    nameBtn.textContent = profile.name;
    nameBtn.title = profile.name;
    nameBtn.addEventListener("click", () => {
      if (!isActive) switchProfile(profile.id);
    });

    // Action buttons
    const actions = document.createElement("div");
    actions.className = "profile-row-actions";

    // Rename button
    const renameBtn = document.createElement("button");
    renameBtn.className = "profile-icon-btn";
    renameBtn.type = "button";
    renameBtn.title = "Rename";
    renameBtn.setAttribute("aria-label", `Rename ${profile.name}`);
    renameBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>`;
    renameBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      startInlineRename(row, profile);
    });

    actions.append(renameBtn);

    // Duplicate button (only when below the profile limit)
    if (!atLimit) {
      const dupBtn = document.createElement("button");
      dupBtn.className = "profile-icon-btn";
      dupBtn.type = "button";
      dupBtn.title = "Duplicate";
      dupBtn.setAttribute("aria-label", `Duplicate ${profile.name}`);
      dupBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
      dupBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        handleDuplicateProfile(profile.id);
      });
      actions.append(dupBtn);
    }

    // Delete button (only if more than 1 profile)
    if (state.profiles.length > 1) {
      const deleteBtn = document.createElement("button");
      deleteBtn.className = "profile-icon-btn danger";
      deleteBtn.type = "button";
      deleteBtn.title = "Delete";
      deleteBtn.setAttribute("aria-label", `Delete ${profile.name}`);
      deleteBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>`;
      deleteBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        handleDeleteProfile(profile.id);
      });
      actions.append(deleteBtn);
    }

    row.append(nameBtn, actions);
    profilesList.append(row);
  }

  // Update add button
  addProfileButton.disabled = atLimit;
  addProfileButton.title = atLimit ? `Maximum of ${MAX_PROFILES} profiles reached` : "";

  // Show/hide limit note
  let limitNote = profilesMenu.querySelector(".profiles-limit-note");
  if (atLimit) {
    if (!limitNote) {
      limitNote = document.createElement("p");
      limitNote.className = "profiles-limit-note";
      limitNote.textContent = `${MAX_PROFILES}/${MAX_PROFILES} profiles`;
      profilesMenu.insertBefore(limitNote, addProfileButton);
    }
  } else if (limitNote) {
    limitNote.remove();
  }
}

function startInlineRename(row, profile) {
  // Replace the name button with an input
  const existingInput = row.querySelector(".profile-rename-input");
  if (existingInput) return; // Already editing

  const nameBtn = row.querySelector(".profile-row-name");
  const input = document.createElement("input");
  input.className = "profile-rename-input";
  input.type = "text";
  input.value = profile.name;
  input.maxLength = 32;
  input.setAttribute("aria-label", "Profile name");

  // Replace name button actions with save/cancel
  const actions = row.querySelector(".profile-row-actions");
  const originalActions = actions.innerHTML;
  actions.innerHTML = "";

  const saveBtn = document.createElement("button");
  saveBtn.className = "profile-icon-btn";
  saveBtn.type = "button";
  saveBtn.title = "Save";
  saveBtn.setAttribute("aria-label", "Save name");
  saveBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;

  const cancelBtn = document.createElement("button");
  cancelBtn.className = "profile-icon-btn";
  cancelBtn.type = "button";
  cancelBtn.title = "Cancel";
  cancelBtn.setAttribute("aria-label", "Cancel rename");
  cancelBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;

  const commitRename = async () => {
    const newName = input.value.trim();
    if (newName && newName !== profile.name) {
      await renameProfile(profile.id, newName);
    } else {
      renderProfilesMenu();
    }
  };

  const cancelRename = () => renderProfilesMenu();

  saveBtn.addEventListener("click", (e) => { e.stopPropagation(); commitRename(); });
  cancelBtn.addEventListener("click", (e) => { e.stopPropagation(); cancelRename(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); commitRename(); }
    if (e.key === "Escape") cancelRename();
  });

  actions.append(saveBtn, cancelBtn);
  nameBtn.replaceWith(input);
  input.focus();
  input.select();
}

async function switchProfile(profileId) {
  if (profileId === state.activeProfileId) return;

  // Persist current profile state before switching
  const currentProfile = state.profiles.find((p) => p.id === state.activeProfileId);
  if (currentProfile) {
    currentProfile.tiles = [...state.tiles];
    currentProfile.settings = { ...state.settings };
  }

  // Load new profile
  const newProfile = state.profiles.find((p) => p.id === profileId);
  if (!newProfile) return;

  state.activeProfileId = profileId;

  // Apply the destination profile's settings FIRST so grid bounds
  // (columns/rows) are correct before normalizeTilePositions runs.
  state.settings = {
    showLabels: true, columns: 12, rows: 6,
    bgType: "default", bgVal: "", bgTexture: "none", iconSize: 64, labelSize: 12
  };
  if (newProfile.settings) mergeSettings(newProfile.settings);

  // Now the grid layout CSS vars reflect the new profile's constraints.
  updateGridLayout();

  // Normalize tile positions against the correct (new) grid bounds.
  state.tiles = normalizeTilePositions((newProfile.tiles || []).filter(isTile));

  await saveProfiles();

  syncSettingsToUI();
  updateBackgroundSettingsUI();
  renderBackground();
  renderTiles();
  renderProfilesMenu();
  closeProfilesMenu();
}

async function handleAddProfile() {
  if (state.profiles.length >= MAX_PROFILES) return;

  const newProfile = {
    id: crypto.randomUUID(),
    name: `Profile ${state.profiles.length + 1}`,
    tiles: [],
    settings: {
      showLabels: true, columns: 12, rows: 6,
      bgType: "default", bgVal: "", bgTexture: "none", iconSize: 64, labelSize: 12
    }
  };

  state.profiles.push(newProfile);
  await switchProfile(newProfile.id);
}

async function renameProfile(profileId, newName) {
  const profile = state.profiles.find((p) => p.id === profileId);
  if (!profile) return;
  profile.name = newName.slice(0, 32) || profile.name;
  await saveProfiles();
  renderProfilesMenu();
}

async function handleDeleteProfile(profileId) {
  if (state.profiles.length <= 1) return; // Cannot delete last profile

  const idx = state.profiles.findIndex((p) => p.id === profileId);
  if (idx === -1) return;

  state.profiles.splice(idx, 1);

  // If we're deleting the active profile, switch to the nearest one
  if (state.activeProfileId === profileId) {
    const fallback = state.profiles[Math.max(0, idx - 1)];
    state.activeProfileId = fallback.id;

    // Apply destination settings FIRST so grid bounds are correct
    // before normalizeTilePositions runs (mirrors switchProfile fix).
    state.settings = {
      showLabels: true, columns: 12, rows: 6,
      bgType: "default", bgVal: "", bgTexture: "none", iconSize: 64, labelSize: 12
    };
    if (fallback.settings) mergeSettings(fallback.settings);
    updateGridLayout();

    state.tiles = normalizeTilePositions((fallback.tiles || []).filter(isTile));

    syncSettingsToUI();
    updateBackgroundSettingsUI();
    renderBackground();
    renderTiles();
  }

  await saveProfiles();
  renderProfilesMenu();
}

async function handleDuplicateProfile(profileId) {
  if (state.profiles.length >= MAX_PROFILES) return;

  const source = state.profiles.find((p) => p.id === profileId);
  if (!source) return;

  // If duplicating the active profile, snapshot the live state first
  // so any unsaved in-flight changes are captured.
  if (profileId === state.activeProfileId) {
    source.tiles = [...state.tiles];
    source.settings = { ...state.settings };
  }

  const copy = {
    id: crypto.randomUUID(),
    name: copyTitle(source.name),
    tiles: source.tiles.map((t) => ({ ...t, id: crypto.randomUUID() })),
    settings: { ...source.settings }
  };

  // Insert the copy right after its source in the list
  const sourceIdx = state.profiles.indexOf(source);
  state.profiles.splice(sourceIdx + 1, 0, copy);

  await switchProfile(copy.id);
}

function handleDocumentClick(event) {
  // Close settings menu if click is outside settings container
  if (!settingsMenu.hidden && !event.target.closest(".settings")) {
    closeSettingsMenu();
  }
  // Close profiles menu if click is outside profiles container
  if (!profilesMenu.hidden && !event.target.closest(".profiles-container")) {
    closeProfilesMenu();
  }
}

async function handlePointerUp(event) {
  const drag = state.dragging;
  if (!drag) return;

  document.removeEventListener("pointermove", handlePointerMove);
  document.removeEventListener("pointerup", handlePointerUp);
  document.removeEventListener("pointercancel", handlePointerUp);

  const { tile, tileElement, start } = drag;
  const dx = (event.clientX - start.pointerX) / state.zoom;
  const dy = (event.clientY - start.pointerY) / state.zoom;

  drag.tileElement.classList.remove("dragging");
  state.dragging = null;

  if (drag.start.moved) {
    event.preventDefault();
    state.suppressNextClick = true;
    dropTile(tile, tileElement, start, dx, dy);
    await saveTiles();
  }
}

function dropTile(tile, tileElement, start, dx, dy) {
  const { cell, gap } = gridMetrics();
  const { columns, rows } = gridBounds();
  const stride = cell + gap;
  const targetX = clamp(Math.round((start.pixelX + dx) / stride), 0, columns - 1);
  const targetY = clamp(Math.round((start.pixelY + dy) / stride), 0, rows - 1);
  const occupant = state.tiles.find((candidate) => {
    return candidate.id !== tile.id && candidate.x === targetX && candidate.y === targetY;
  });

  if (occupant) {
    occupant.x = start.tileX;
    occupant.y = start.tileY;
    positionTileById(occupant.id);
  }

  tile.x = targetX;
  tile.y = targetY;
  positionTile(tileElement, tile.x, tile.y);
  
  // Recalculate grid bounds if tile was dragged outside current bounds
  updateGridLayout();
}

function positionTileById(id) {
  const tile = findTile(id);
  const element = grid.querySelector(`[data-id="${CSS.escape(id)}"]`);
  if (tile && element) positionTile(element, tile.x, tile.y);
}

function openEditor(tile = null) {
  const nextPosition = findOpenPosition();
  fields.id.value = tile?.id || "";
  fields.title.value = tile?.title || "";
  fields.url.value = tile?.url || "";
  fields.image.value = tile?.image?.startsWith("data:") ? "" : tile?.image || "";
  fields.file.value = "";
  form.dataset.x = String(tile?.x ?? nextPosition.x);
  form.dataset.y = String(tile?.y ?? nextPosition.y);
  deleteButton.hidden = !tile?.id;
  duplicateButton.hidden = !tile?.id;

  // Initialize icon source selection
  const isUpload = tile?.image?.startsWith("data:");
  const isCustomUrl = tile?.image && !tile.image.startsWith("data:") && !tile.image.includes("google.com/s2/favicons");
  
  if (isUpload) {
    document.getElementById("sourceUpload").checked = true;
  } else if (isCustomUrl) {
    document.getElementById("sourceUrl").checked = true;
  } else {
    document.getElementById("sourceNone").checked = true;
  }
  updateImageSourceUI();
  
  // Hide loading overlay by default
  const loadingOverlay = document.getElementById("dialogLoadingOverlay");
  if (loadingOverlay) {
    loadingOverlay.hidden = true;
  }

  updateFaviconPreview();

  openDialog();
  fields.title.focus();
}

// ── URL Prompt (two-step add shortcut) ────────────────────────────────────

const urlPromptDialog = document.querySelector("#urlPromptDialog");
const urlPromptInput  = document.querySelector("#urlPromptInput");
const urlPromptForm   = document.querySelector("#urlPromptForm");

function openUrlPrompt() {
  closeSettingsMenu();
  closeProfilesMenu();
  urlPromptInput.value = "";
  urlPromptDialog.showModal();
  urlPromptInput.focus();
}

function closeUrlPrompt() {
  urlPromptDialog.close();
}

urlPromptForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  const raw = urlPromptInput.value.trim();
  if (!raw) return;
  const url = normalizeUrl(raw);
  closeUrlPrompt();

  const parsedUrl = parseUrl(url);
  const initialTitle = parsedUrl ? titleFromUrl(parsedUrl) : url;
  const faviconUrl = parsedUrl ? faviconForUrl(parsedUrl) : "";

  const nextPosition = findOpenPosition();
  const syntheticTile = {
    id: "",
    title: initialTitle,
    url: url,
    image: faviconUrl,
    x: nextPosition.x,
    y: nextPosition.y
  };

  // Open editor immediately
  openEditor(syntheticTile);

  // Show loading overlay
  const loadingOverlay = document.getElementById("dialogLoadingOverlay");
  if (loadingOverlay) {
    loadingOverlay.hidden = false;
  }

  // Fetch title in background (non-blocking)
  if (parsedUrl && /^https?:$/.test(parsedUrl.protocol)) {
    fetch(url, { signal: AbortSignal.timeout(4000) })
      .then((resp) => resp.text())
      .then((html) => {
        const match = html.match(/<title[^>]*>([^<]{1,200})<\/title>/i);
        if (match?.[1]) {
          const title = match[1].trim().slice(0, 48);
          fields.title.value = title;
        }
      })
      .catch((err) => {
        console.warn("Autofill fetch failed", err);
      })
      .finally(() => {
        if (loadingOverlay) {
          loadingOverlay.hidden = true;
        }
        updateFaviconPreview();
      });
  } else {
    if (loadingOverlay) {
      loadingOverlay.hidden = true;
    }
    updateFaviconPreview();
  }
});

document.querySelectorAll("[data-close-url-prompt]").forEach((btn) =>
  btn.addEventListener("click", closeUrlPrompt)
);

urlPromptDialog?.addEventListener("click", (e) => {
  if (e.target === urlPromptDialog) closeUrlPrompt();
});

function updateImageSourceUI() {
  const selectedSource = document.querySelector('input[name="imageSource"]:checked').value;
  
  const urlContainer = document.getElementById("imageInputUrlContainer");
  const uploadContainer = document.getElementById("imageInputUploadContainer");
  
  const urlInput = document.getElementById("tileImage");
  const uploadInput = document.getElementById("tileFile");
  
  if (selectedSource === "none") {
    urlContainer.classList.add("disabled");
    uploadContainer.classList.add("disabled");
    urlInput.disabled = true;
    uploadInput.disabled = true;
  } else if (selectedSource === "url") {
    urlContainer.classList.remove("disabled");
    uploadContainer.classList.add("disabled");
    urlInput.disabled = false;
    uploadInput.disabled = true;
  } else if (selectedSource === "upload") {
    urlContainer.classList.add("disabled");
    uploadContainer.classList.remove("disabled");
    urlInput.disabled = true;
    uploadInput.disabled = false;
  }
}

async function updateFaviconPreview() {
  const previewEl = document.getElementById("dialogIconPreview");
  if (!previewEl) return;

  const selectedSource = document.querySelector('input[name="imageSource"]:checked')?.value || "none";
  let imageSrc = "";

  if (selectedSource === "url") {
    imageSrc = fields.image.value.trim();
  } else if (selectedSource === "upload") {
    if (fields.file.files?.[0]) {
      imageSrc = await readUploadedImage(fields.file.files[0]);
    } else {
      const existing = findTile(fields.id.value);
      if (existing?.image?.startsWith("data:")) {
        imageSrc = existing.image;
      }
    }
  } else {
    // Default Favicon
    const tileUrl = normalizeUrl(fields.url.value.trim());
    if (tileUrl) {
      const parsed = parseUrl(tileUrl);
      if (parsed) {
        imageSrc = faviconForUrl(parsed);
      }
    }
  }

  if (imageSrc) {
    previewEl.style.backgroundImage = `url("${cssUrl(imageSrc)}")`;
    previewEl.style.backgroundColor = "transparent";
  } else {
    previewEl.style.backgroundImage = `url("globe.svg")`;
    previewEl.style.backgroundColor = "rgba(128, 128, 128, 0.15)";
  }
}

async function handleSave(event) {
  event.preventDefault();

  const existing = findTile(fields.id.value);
  const selectedSource = document.querySelector('input[name="imageSource"]:checked').value;
  let image = "";

  if (selectedSource === "url") {
    image = fields.image.value.trim();
  } else if (selectedSource === "upload") {
    const uploadedImage = await readUploadedImage(fields.file.files?.[0]);
    if (uploadedImage) {
      image = uploadedImage;
    } else if (existing?.image?.startsWith("data:")) {
      image = existing.image;
    }
  }

  const tileUrl = normalizeUrl(fields.url.value.trim());

  if (!image && tileUrl) {
    try {
      const hostname = new URL(tileUrl).hostname;
      image = `https://www.google.com/s2/favicons?domain=${hostname}&sz=128`;
    } catch (e) {
      // Invalid URL
    }
  }

  const tile = {
    id: existing?.id || crypto.randomUUID(),
    title: fields.title.value.trim(),
    url: tileUrl,
    image,
    x: Number(form.dataset.x || 0),
    y: Number(form.dataset.y || 0)
  };

  if (!tile.title || !tile.url) return;

  if (existing) {
    Object.assign(existing, tile);
  } else {
    state.tiles.push(tile);
  }

  await saveTiles();
  updateGridLayout();
  renderTiles();
  closeEditor();
}

async function handleDelete() {
  const id = fields.id.value;
  state.tiles = state.tiles.filter((tile) => tile.id !== id);
  await saveTiles();
  updateGridLayout();
  renderTiles();
  closeEditor();
}

async function handleDuplicate() {
  const original = findTile(fields.id.value);
  if (!original) return;

  const nextPosition = findOpenPosition();
  const duplicate = {
    ...original,
    id: crypto.randomUUID(),
    title: copyTitle(original.title),
    x: nextPosition.x,
    y: nextPosition.y
  };

  state.tiles.push(duplicate);
  await saveTiles();
  updateGridLayout();
  renderTiles();
  closeEditor();
}

function openBulkAddDialog() {
  closeSettingsMenu();
  bulkUrlsInput.value = "";

  if (typeof bulkAddDialog.showModal === "function") {
    bulkAddDialog.showModal();
  } else {
    bulkAddDialog.setAttribute("open", "");
  }

  document.body.classList.add("modal-open");
  bulkUrlsInput.focus();
}

function closeBulkAddDialog() {
  if (typeof bulkAddDialog.close === "function") {
    bulkAddDialog.close();
  } else {
    bulkAddDialog.removeAttribute("open");
  }

  document.body.classList.remove("modal-open");
}

async function handleBulkAdd(event) {
  event.preventDefault();

  const urls = bulkUrlsInput.value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (urls.length === 0) return;

  const occupied = new Set(state.tiles.map((tile) => positionKey(tile.x, tile.y)));
  const additions = [];
  const skipped = [];

  for (const rawUrl of urls) {
    const url = normalizeUrl(rawUrl);
    const parsed = parseUrl(url);
    const position = findAvailablePositionInSet(occupied);

    if (!parsed || !position) {
      skipped.push(rawUrl);
      continue;
    }

    occupied.add(positionKey(position.x, position.y));
    additions.push(createTileFromUrl(parsed, position));
  }

  if (additions.length > 0) {
    state.tiles.push(...additions);
    await saveTiles();
    updateGridLayout();
    renderTiles();
  }

  closeBulkAddDialog();

  if (skipped.length > 0) {
    alert(`Skipped ${skipped.length} URL${skipped.length === 1 ? "" : "s"}. Check for invalid URLs or available grid space.`);
  }
}


function openDialog() {
  if (typeof dialog.showModal === "function") {
    dialog.showModal();
  } else {
    dialog.setAttribute("open", "");
  }

  document.body.classList.add("modal-open");
}

function closeEditor() {
  if (typeof dialog.close === "function") {
    dialog.close();
  } else {
    dialog.removeAttribute("open");
  }

  document.body.classList.remove("modal-open");
}

function findTile(id) {
  return state.tiles.find((tile) => tile.id === id);
}

function findOpenPosition() {
  const occupied = new Set();
  for (const t of state.tiles) occupied.add(positionKey(t.x, t.y));
  return findAvailablePositionInSet(occupied) || { x: 0, y: 0 };
}

function copyTitle(title) {
  const base = String(title || "Shortcut").trim() || "Shortcut";
  const copy = `${base} Copy`;
  return copy.length > 48 ? copy.slice(0, 48).trim() : copy;
}

function readUploadedImage(file) {
  return new Promise((resolve) => {
    if (!file) {
      resolve("");
      return;
    }

    if (!file.type.startsWith("image/") || file.size > 750_000) {
      resolve("");
      return;
    }

    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result || "")), { once: true });
    reader.addEventListener("error", () => resolve(""), { once: true });
    reader.readAsDataURL(file);
  });
}

function normalizeUrl(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return "";
  if (/^(https?|file|chrome):\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function parseUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function createTileFromUrl(parsedUrl, position) {
  return {
    id: crypto.randomUUID(),
    title: titleFromUrl(parsedUrl),
    url: parsedUrl.href,
    image: faviconForUrl(parsedUrl),
    x: position.x,
    y: position.y
  };
}

function titleFromUrl(parsedUrl) {
  const hostname = parsedUrl.hostname.replace(/^www\./, "");
  return hostname || parsedUrl.href;
}

function faviconForUrl(parsedUrl) {
  if (!/^https?:$/.test(parsedUrl.protocol) || !parsedUrl.hostname) return "";
  return `https://www.google.com/s2/favicons?domain=${parsedUrl.hostname}&sz=128`;
}

function gridMetrics() {
  return {
    cell: state.layout.cell,
    gap: state.layout.gap
  };
}

function handleResize() {
  updateGridLayout();
  renderTiles();
}

function gridBounds() {
  return {
    columns: state.settings.columns,
    rows: state.settings.rows
  };
}

function updateGridLayout() {
  const compact = matchMedia("(max-width: 760px)").matches;
  const iconSize = state.settings.iconSize ?? 64;
  // Keep a fixed margin around the icon (matches the original 92-64=28 / 82-58=24)
  const cellPad = compact ? 24 : 28;
  const cell = iconSize + cellPad;
  const gap = compact ? 6 : 8;
  
  const columns = state.settings.columns;
  const rows = state.settings.rows;

  state.layout = { columns, rows, cell, gap };
  document.documentElement.style.setProperty("--columns", String(columns));
  document.documentElement.style.setProperty("--rows", String(rows));
  document.documentElement.style.setProperty("--cell", `${cell}px`);
  document.documentElement.style.setProperty("--gap", `${gap}px`);
  document.documentElement.style.setProperty("--icon", `${iconSize}px`);
  
  grid.style.zoom = 1;
  state.zoom = 1;
}

/**
 * Applies the current iconSize setting by recalculating the full grid layout
 * (--icon, --cell, state.layout) and re-rendering tile positions so the
 * whole shortcut — icon, label and surrounding space — scales together.
 */
function applyIconSize() {
  updateGridLayout();
  renderTiles();
}

function applyLabelSize() {
  const labelSize = state.settings.labelSize ?? 12;
  document.documentElement.style.setProperty("--label-size", `${labelSize}px`);
}

function isTile(tile) {
  return (
    tile &&
    typeof tile.id === "string" &&
    typeof tile.title === "string" &&
    typeof tile.url === "string" &&
    Number.isFinite(tile.x) &&
    Number.isFinite(tile.y)
  );
}

function normalizeTilePositions(tiles) {
  const occupied = new Set();
  const { columns, rows } = gridBounds();
  return tiles.map((tile) => {
    let x = clamp(tile.x, 0, columns - 1);
    let y = clamp(tile.y, 0, rows - 1);

    if (occupied.has(positionKey(x, y))) {
      const open = findAvailablePositionInSet(occupied) || { x: 0, y: 0 };
      x = open.x;
      y = open.y;
    }

    occupied.add(positionKey(x, y));
    return { ...tile, x, y };
  });
}

function findAvailablePositionInSet(occupied) {
  const { columns, rows } = gridBounds();
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      if (!occupied.has(positionKey(x, y))) return { x, y };
    }
  }
  return null;
}

function positionKey(x, y) {
  return `${x}:${y}`;
}

function cssUrl(value) {
  return String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function debounce(callback, delay) {
  let timeout = 0;
  return (...args) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => callback(...args), delay);
  };
}
