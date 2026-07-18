const PROFILES_LIST_KEY = "liaProfilesList:v1";
const ACTIVE_PROFILE_KEY = "liaActiveProfileId:v1";
const PENDING_NOTICE_KEY = "liaPendingNotice:v1";

const defaultSettings = {
  showLabels: true,
  columns: 12,
  rows: 6,
  bgType: "default",
  bgVal: "",
  bgTexture: "none",
  iconSize: 64,
  labelSize: 12
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "add-to-lia",
      title: "Add to Lia",
      contexts: ["page", "link"]
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "add-to-lia") return;

  const url = info.linkUrl || info.pageUrl || tab?.url;
  if (!url) return;

  let image = "";
  try {
    image = `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=128`;
  } catch (_) {}

  const data = await chrome.storage.local.get([PROFILES_LIST_KEY, ACTIVE_PROFILE_KEY]);

  let profiles = Array.isArray(data[PROFILES_LIST_KEY]) ? data[PROFILES_LIST_KEY] : [];
  let activeProfile = profiles.find((profile) => profile.id === data[ACTIVE_PROFILE_KEY]);

  if (!activeProfile && profiles.length > 0) {
    activeProfile = profiles[0];
  }

  // Create the first profile when the context-menu action runs before Lia opens.
  if (!activeProfile) {
    activeProfile = {
      id: crypto.randomUUID(),
      name: "Default",
      tiles: [],
      settings: { ...defaultSettings }
    };
    profiles = [activeProfile];
  }

  const tiles = Array.isArray(activeProfile.tiles) ? activeProfile.tiles : [];
  const occupied = new Set(
    tiles
      .filter((tile) => typeof tile.x === "number" && typeof tile.y === "number")
      .map((tile) => `${tile.x}:${tile.y}`)
  );

  const columns = clampInteger(activeProfile.settings?.columns, 1, 50, defaultSettings.columns);
  const rows = clampInteger(activeProfile.settings?.rows, 1, 50, defaultSettings.rows);
  let position = null;
  for (let y = 0; y < rows && !position; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      if (!occupied.has(`${x}:${y}`)) {
        position = { x, y };
        break;
      }
    }
  }

  if (!position) {
    await chrome.storage.local.set({
      [PENDING_NOTICE_KEY]: {
        message: "Grid is full. Increase its rows or columns before adding another shortcut."
      }
    });
    return;
  }

  tiles.push({
    id: crypto.randomUUID(),
    title: tab?.title || "New Shortcut",
    url,
    image,
    x: position.x,
    y: position.y
  });
  activeProfile.tiles = tiles;

  await chrome.storage.local.set({
    [PROFILES_LIST_KEY]: profiles,
    [ACTIVE_PROFILE_KEY]: activeProfile.id
  });
});

function clampInteger(value, min, max, fallback) {
  const numeric = Number(value);
  if (!Number.isInteger(numeric)) return fallback;
  return Math.min(Math.max(numeric, min), max);
}
