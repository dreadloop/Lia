importScripts(
  "url-policy.js",
  "remote-fetch.js",
  "cache-policy.js",
  "connected-features-policy.js"
);

const ACTIVE_PROFILE_KEY = "liaActiveProfileId:v1";
const PENDING_ADD_REQUESTS_KEY = "liaPendingAddRequests:v1";
const CONTEXT_MENU_STATE_KEY = "liaContextMenuState:v1";
const MAX_SHORTCUT_URL_LENGTH = 2048;
const MAX_SHORTCUT_TITLE_LENGTH = 48;
const MAX_PENDING_ADD_REQUESTS = 50;
const ADD_PAGE_MENU_ID = "add-page-to-lia";
const ADD_PAGE_MENU_TITLE = "Add page to Lia";
const ADD_PAGE_MENU_FULL_TITLE = "Add page to Lia (grid is full)";
const HTTP_URL_PATTERNS = ["http://*/*", "https://*/*"];
// These match app.js, which owns the icon cache and its validation.
const CONNECTED_FEATURES_CONSENT_KEY = "liaConnectedFeaturesConsent:v1";
const ICON_CACHE_KEY = "liaIconCacheMetadata:v2";
const FAILED_ICON_URLS_KEY = "liaFailedIconUrls:v1";
const FAILED_ICON_URLS_TTL = 24 * 60 * 60 * 1000;
const ICON_FETCH_TIMEOUT_MS = 10_000;
const MAX_PREFETCHED_ICON_BYTES = 512_000;
const SUPPORTED_ICON_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/x-icon",
  "image/vnd.microsoft.icon"
]);
const {
  canonicalShortcutUrl,
  faviconForUrl,
  isSupportedShortcutUrl,
  normalizeShortcutUrl
} = globalThis.LiaUrlPolicy;
const { fetchRemote, readLimitedImageBlob } = globalThis.LiaRemoteFetch;
const { ICON_PREFETCHED_AT_HEADER, ICON_PREFETCH_CACHE_NAME } = globalThis.LiaCachePolicy;
const { connectedFeaturesAreEnabled } = globalThis.LiaConnectedFeaturesPolicy;
let pendingAddQueueOperation = Promise.resolve();
let menuStateOperation = Promise.resolve();

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    if (chrome.runtime.lastError) {
      console.error("Failed to reset Lia context menus", chrome.runtime.lastError);
      return;
    }
    chrome.contextMenus.create({
      id: ADD_PAGE_MENU_ID,
      title: ADD_PAGE_MENU_TITLE,
      contexts: ["page"],
      documentUrlPatterns: HTTP_URL_PATTERNS
    }, () => {
      if (chrome.runtime.lastError) {
        console.error("Failed to create Lia context menu", chrome.runtime.lastError);
        return;
      }
      updateAddPageMenu();
    });
  });
});

chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === "local" && (changes[CONTEXT_MENU_STATE_KEY] || changes[ACTIVE_PROFILE_KEY])) {
    updateAddPageMenu();
  }
});

// The worker restarts on demand and the menu outlives it, so restore the saved
// state on every start. On a fresh install this finds no menu yet; onInstalled
// creates it and applies the state again.
updateAddPageMenu({ ignoreMissingMenu: true });

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const rawUrl = info.menuItemId === ADD_PAGE_MENU_ID ? (info.pageUrl || tab?.url) : "";
  const url = normalizeShortcutUrl(rawUrl);
  if (!isSupportedShortcutUrl(url, MAX_SHORTCUT_URL_LENGTH)) return;
  try {
    const data = await chrome.storage.local.get(ACTIVE_PROFILE_KEY);
    await enqueuePendingAddRequest({
      id: crypto.randomUUID(),
      title: [...(tab?.title || "New shortcut")].slice(0, MAX_SHORTCUT_TITLE_LENGTH).join(""),
      url,
      profileId: typeof data[ACTIVE_PROFILE_KEY] === "string" ? data[ACTIVE_PROFILE_KEY] : null
    });
  } catch (error) {
    console.error("Failed to queue a shortcut from the context menu", error);
    return;
  }
  await prefetchShortcutIcon(url).catch((error) => {
    // The page downloads the icon itself when the shortcut appears.
    console.warn("Unable to prefetch a shortcut icon", error);
  });
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "lia:ackPendingAddRequests" || !Array.isArray(message.ids)) return;

  acknowledgePendingAddRequests(message.ids)
    .then(() => sendResponse({ ok: true }))
    .catch((error) => {
      console.error("Failed to acknowledge Lia shortcut requests", error);
      sendResponse({ ok: false });
    });
  return true;
});

// The page records whether the active profile's grid is full. The flag counts
// only for the profile it names, and a missing or unreadable one leaves the
// menu enabled, so the worker never repeats the page's capacity logic.
function updateAddPageMenu({ ignoreMissingMenu = false } = {}) {
  menuStateOperation = menuStateOperation.then(async () => {
    const data = await chrome.storage.local.get([ACTIVE_PROFILE_KEY, CONTEXT_MENU_STATE_KEY]);
    const state = data[CONTEXT_MENU_STATE_KEY];
    const activeProfileId = data[ACTIVE_PROFILE_KEY];
    const full = typeof activeProfileId === "string"
      && state?.full === true
      && state.profileId === activeProfileId;
    await new Promise((resolve) => {
      chrome.contextMenus.update(ADD_PAGE_MENU_ID, {
        enabled: !full,
        title: full ? ADD_PAGE_MENU_FULL_TITLE : ADD_PAGE_MENU_TITLE
      }, () => {
        if (chrome.runtime.lastError && !ignoreMissingMenu) {
          console.error("Failed to update Lia context menu", chrome.runtime.lastError);
        }
        resolve();
      });
    });
  }).catch((error) => {
    console.error("Failed to read the Lia context-menu state", error);
  });
  return menuStateOperation;
}

/**
 * Downloads the favicon for a context-menu add while no Lia page is open, so
 * the next new tab can paint it in its first frame instead of showing the
 * monogram until a download finishes. The bytes go to a staging cache that
 * only the page reads; the page validates them before trusting them. An open
 * Lia page adds the shortcut right away and downloads the icon itself.
 */
async function prefetchShortcutIcon(shortcutUrl) {
  const iconUrl = faviconForUrl(new URL(canonicalShortcutUrl(shortcutUrl)));
  if (!iconUrl || !globalThis.caches) return;
  const stored = await chrome.storage.local.get([
    CONNECTED_FEATURES_CONSENT_KEY,
    ICON_CACHE_KEY,
    FAILED_ICON_URLS_KEY
  ]);
  if (!connectedFeaturesAreEnabled(stored[CONNECTED_FEATURES_CONSENT_KEY])) return;
  if (Object.hasOwn(stored[ICON_CACHE_KEY] || {}, iconUrl)) return;
  const failures = Array.isArray(stored[FAILED_ICON_URLS_KEY]) ? stored[FAILED_ICON_URLS_KEY] : [];
  if (failures.some((entry) => Array.isArray(entry) && entry[0] === iconUrl
      && Date.now() - entry[1] < FAILED_ICON_URLS_TTL)) return;
  if (await liaPageIsOpen()) return;
  // A copy left from an earlier add must not outlive a failed download.
  const prefetchCache = await caches.open(ICON_PREFETCH_CACHE_NAME);
  await prefetchCache.delete(iconUrl);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), ICON_FETCH_TIMEOUT_MS);
  let blob;
  try {
    const response = await fetchRemote(iconUrl, { cache: "no-cache", signal: controller.signal });
    if (!response.ok) return;
    const contentType = response.headers.get("content-type")?.split(";", 1)[0].toLowerCase();
    if (!SUPPORTED_ICON_TYPES.has(contentType)) return;
    blob = await readLimitedImageBlob(response, contentType, MAX_PREFETCHED_ICON_BYTES, "icon");
  } finally {
    clearTimeout(timeoutId);
  }

  // A tab opened during the download has already added the shortcut and
  // downloaded the icon itself.
  if (await liaPageIsOpen()) return;
  await prefetchCache.put(iconUrl, new Response(blob, {
    headers: { "content-type": blob.type, [ICON_PREFETCHED_AT_HEADER]: String(Date.now()) }
  }));
  // Requests the page never drained can strand entries. Keep the newest ones.
  const keys = await prefetchCache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_PENDING_ADD_REQUESTS))
    .map((request) => prefetchCache.delete(request)));
}

async function liaPageIsOpen() {
  const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  return pages.some((page) => new URL(page.url).pathname === "/newtab.html");
}

function enqueuePendingAddRequest(request) {
  return updatePendingAddRequests((requests) => (
    [...requests, request].slice(-MAX_PENDING_ADD_REQUESTS)
  ));
}

function acknowledgePendingAddRequests(ids) {
  const acknowledged = new Set(ids.filter((id) => typeof id === "string"));
  return updatePendingAddRequests((requests) => requests.filter((request) => !acknowledged.has(request?.id)));
}

function updatePendingAddRequests(update) {
  const operation = pendingAddQueueOperation.then(async () => {
    const data = await chrome.storage.local.get(PENDING_ADD_REQUESTS_KEY);
    const requests = Array.isArray(data[PENDING_ADD_REQUESTS_KEY]) ? data[PENDING_ADD_REQUESTS_KEY] : [];
    await chrome.storage.local.set({ [PENDING_ADD_REQUESTS_KEY]: update(requests) });
  });
  pendingAddQueueOperation = operation.catch((error) => {
    console.error("Failed to update Lia shortcut request queue", error);
  });
  return operation;
}
