importScripts("url-policy.js");

const ACTIVE_PROFILE_KEY = "liaActiveProfileId:v1";
const PENDING_ADD_REQUESTS_KEY = "liaPendingAddRequests:v1";
const MAX_SHORTCUT_URL_LENGTH = 2048;
const MAX_SHORTCUT_TITLE_LENGTH = 48;
const MAX_PENDING_ADD_REQUESTS = 50;
const ADD_PAGE_MENU_ID = "add-page-to-lia";
const HTTP_URL_PATTERNS = ["http://*/*", "https://*/*"];
const {
  isSupportedShortcutUrl,
  normalizeShortcutUrl
} = globalThis.LiaUrlPolicy;
let pendingAddQueueOperation = Promise.resolve();

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    if (chrome.runtime.lastError) {
      console.error("Failed to reset Lia context menus", chrome.runtime.lastError);
      return;
    }
    chrome.contextMenus.create({
      id: ADD_PAGE_MENU_ID,
      title: "Add page to Lia",
      contexts: ["page"],
      documentUrlPatterns: HTTP_URL_PATTERNS
    }, () => {
      if (chrome.runtime.lastError) {
        console.error("Failed to create Lia context menu", chrome.runtime.lastError);
      }
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    const rawUrl = info.menuItemId === ADD_PAGE_MENU_ID ? (info.pageUrl || tab?.url) : "";
    const url = normalizeShortcutUrl(rawUrl);
    if (!isSupportedShortcutUrl(url, MAX_SHORTCUT_URL_LENGTH)) return;

    const data = await chrome.storage.local.get(ACTIVE_PROFILE_KEY);
    await enqueuePendingAddRequest({
      id: crypto.randomUUID(),
      title: [...(tab?.title || "New Shortcut")].slice(0, MAX_SHORTCUT_TITLE_LENGTH).join(""),
      url,
      profileId: typeof data[ACTIVE_PROFILE_KEY] === "string" ? data[ACTIVE_PROFILE_KEY] : null
    });
  } catch (error) {
    console.error("Failed to queue a shortcut from the context menu", error);
  }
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
