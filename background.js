importScripts("url-policy.js");

const ACTIVE_PROFILE_KEY = "liaActiveProfileId:v1";
const PENDING_ADD_REQUESTS_KEY = "liaPendingAddRequests:v1";
const MAX_SHORTCUT_URL_LENGTH = 2048;
const MAX_SHORTCUT_TITLE_LENGTH = 48;
const ADD_PAGE_MENU_ID = "add-page-to-lia";
const ADD_LINK_MENU_ID = "add-link-to-lia";
const HTTP_URL_PATTERNS = ["http://*/*", "https://*/*"];
const {
  isSupportedShortcutUrl,
  normalizeShortcutUrl
} = globalThis.LiaUrlPolicy;
let pendingAddQueueOperation = Promise.resolve();

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: ADD_PAGE_MENU_ID,
      title: "Add page to Lia",
      contexts: ["page"],
      documentUrlPatterns: HTTP_URL_PATTERNS
    });
    chrome.contextMenus.create({
      id: ADD_LINK_MENU_ID,
      title: "Add link to Lia",
      contexts: ["link"],
      targetUrlPatterns: HTTP_URL_PATTERNS
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const rawUrl = info.menuItemId === ADD_LINK_MENU_ID
    ? info.linkUrl
    : (info.menuItemId === ADD_PAGE_MENU_ID ? (info.pageUrl || tab?.url) : "");
  const url = normalizeShortcutUrl(rawUrl);
  if (!isSupportedShortcutUrl(url, MAX_SHORTCUT_URL_LENGTH)) return;

  const data = await chrome.storage.local.get(ACTIVE_PROFILE_KEY);
  await enqueuePendingAddRequest({
    id: crypto.randomUUID(),
    title: (tab?.title || "New Shortcut").slice(0, MAX_SHORTCUT_TITLE_LENGTH),
    url,
    profileId: typeof data[ACTIVE_PROFILE_KEY] === "string" ? data[ACTIVE_PROFILE_KEY] : null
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

function enqueuePendingAddRequest(request) {
  return updatePendingAddRequests((requests) => [...requests, request]);
}

function acknowledgePendingAddRequests(ids) {
  const acknowledged = new Set(ids.filter((id) => typeof id === "string"));
  return updatePendingAddRequests((requests) => requests.filter((request) => !acknowledged.has(request.id)));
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
