// The page around Lia: its tab strip, the guide, the dialogs, and reset.
import { createCoach } from "./coach.js";
import { TOUR, createTasks } from "./tasks.js";

const PAGE_STATE_KEY = "lia-demo:page";
const PREVIEW_WIDTH = 1120;
const PREVIEW_HEIGHT = 640;
const NOTE_MS = 6000;
// The sample's Install, Privacy, and Try shortcuts hold these addresses, so they
// also work after they are copied into an installed Lia. Here each one opens its
// dialog.
const PAGE_ADDRESS = "https://dreadloop.github.io/Lia/";
const SHEETS = { install: "Install Lia", privacy: "Privacy", try: "Things to try" };
const byId = (id) => document.getElementById(id);
const frame = byId("liaFrame");
const demoWindow = byId("demoWindow");
const windowBody = byId("windowBody");
const root = document.documentElement;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

// Which steps the visitor has done and where the tour was, so a reload
// continues. A browser that blocks storage just starts over.
const saved = { tried: [], tour: null };
try {
  const stored = JSON.parse(localStorage.getItem(PAGE_STATE_KEY));
  if (Array.isArray(stored?.tried)) saved.tried = stored.tried.filter((id) => typeof id === "string");
  if (Number.isInteger(stored?.tour) && stored.tour >= 0 && stored.tour < TOUR.length) saved.tour = stored.tour;
} catch {
  // Keep the defaults.
}
function save() {
  try {
    localStorage.setItem(PAGE_STATE_KEY, JSON.stringify(saved));
  } catch {
    // Nothing else depends on it.
  }
}

// --- Lia inside the frame --------------------------------------------------

const lia = {
  ready: false,
  // Set by the frame's events, for tasks that leave no trace in Lia's state.
  exported: false,
  copied: false,
  pasted: false,
  // True when the browser blocks storage.
  isTemporary: false,
  get win() { return frame.contentWindow; },
  get app() { return frame.contentWindow.LiaDemo; },
  get state() { return frame.contentWindow.LiaDemo.state; },
  find: (selector) => frame.contentDocument.querySelector(selector),
  // Behind an open dialog it would take the keyboard away from the dialog.
  focus() {
    if (!document.querySelector("dialog[open]")) frame.contentWindow.focus();
  },
  hasSample() {
    const { profiles, tiles } = lia.state;
    return profiles.length > 1 && profiles.some(({ id }) => id === "demo-home")
      && lia.state.profilesEnabled
      && !lia.find("#onboardingDialog").open
      && (lia.state.activeProfileId !== "demo-home" || tiles.length >= 8);
  },
  // True while a new step would interrupt the visitor.
  isBusy() {
    const { dragging, widgetResizing, selectionGesture } = lia.state;
    return Boolean(dragging || widgetResizing || selectionGesture || document.querySelector("dialog[open]")
      || lia.find("dialog[open]") || lia.find("#settingsMenu:not([hidden]), #profilesMenu:not([hidden]), #widgetsMenu:not([hidden])"));
  },
  closeMenus() {
    for (const name of ["settings", "profiles", "widgets"]) {
      if (!lia.find(`#${name}Menu`).hidden) lia.find(`#${name}Button`).click();
    }
    for (const dialog of frame.contentDocument.querySelectorAll("dialog[open]:not(#onboardingDialog)")) dialog.close();
    lia.app.clearSelection();
  }
};
let whenReady = Promise.withResolvers ? Promise.withResolvers() : withResolvers();

function withResolvers() {
  const result = {};
  result.promise = new Promise((resolve, reject) => Object.assign(result, { resolve, reject }));
  return result;
}

async function handleFrameLoad() {
  let page;
  try {
    page = frame.contentDocument;
  } catch {
    page = null;
  }
  // A site opened inside the frame after all. Bring Lia back.
  if (!page?.querySelector("#controlBar")) {
    if (page?.URL !== "about:blank") frame.src = "lia.html";
    return;
  }
  const deadline = Date.now() + 10_000;
  while (!lia.app?.isReady()) {
    if (Date.now() > deadline || frame.contentDocument !== page) {
      byId("windowError").hidden = frame.contentDocument !== page;
      return;
    }
    await new Promise((resolve) => { setTimeout(resolve, 30); });
  }
  lia.ready = true;
  byId("windowError").hidden = true;
  demoWindow.classList.add("is-ready");
  coach.watch(page);
  page.addEventListener("click", (event) => {
    if (event.target.closest("#exportConfigButton, #exportProfileButton")) lia.exported = true;
  }, true);
  // After Lia's own handlers, so a drag or a selection click never opens one.
  page.addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    const sheet = sheetAt(link?.href);
    if (!sheet || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openSheet(sheet, { from: event.detail === 0 ? link : null });
  });
  page.addEventListener("copy", () => { lia.copied = true; }, true);
  page.addEventListener("paste", () => { lia.pasted = true; }, true);
  lia.isTemporary = await lia.win.LiaDemoStorage.isTemporary();
  if (lia.isTemporary) showStorageNote();
  renderPhoneProfiles();
  whenReady.resolve();
}

function awaitLia() {
  lia.ready = false;
  whenReady = withResolvers();
  demoWindow.classList.remove("is-ready");
}

async function reloadLia({ empty }) {
  const { location, LiaDemoStorage } = frame.contentWindow;
  const address = empty && await LiaDemoStorage.isTemporary() ? "lia.html?empty" : "lia.html";
  awaitLia();
  location.replace(address);
  return whenReady.promise;
}

// --- Tabs Lia opens in the background --------------------------------------

const tabs = new Map();
let nextTabId = 2;
let noteTimer = 0;

function showNote(text) {
  const note = byId("windowNote");
  note.textContent = text;
  note.hidden = false;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => {
    if (lia.isTemporary) showStorageNote();
    else note.hidden = true;
  }, NOTE_MS);
}

// Stays, because the sample's note says that changes are saved.
function showStorageNote() {
  clearTimeout(noteTimer);
  byId("windowNote").textContent = "This browser blocks storage, so changes are lost when you reload.";
  byId("windowNote").hidden = false;
}

function tabLabel(url) {
  if (sheetAt(url)) return SHEETS[sheetAt(url)];
  try {
    return new URL(url).hostname.replace(/^www\./, "") || "New Tab";
  } catch {
    return "New Tab";
  }
}

const shell = {
  tabCount: () => nextTabId,
  tab: (id) => (tabs.has(id) ? { id, index: tabs.get(id).index, url: tabs.get(id).url } : null),
  openTab(url, index) {
    const id = nextTabId;
    nextTabId += 1;
    const element = document.createElement("span");
    element.className = "tab";
    const open = Object.assign(document.createElement("button"), { type: "button", className: "tab-open" });
    const close = Object.assign(document.createElement("button"), { type: "button", className: "tab-close" });
    close.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    open.addEventListener("click", () => {
      const { url: address } = tabs.get(id);
      if (sheetAt(address)) openSheet(sheetAt(address));
      else window.open(address, "_blank", "noopener");
      shell.closeTab(id);
    });
    close.addEventListener("click", () => shell.closeTab(id));
    element.append(open, close);
    tabs.set(id, { url, index, element, open, close });
    shell.updateTab(id, url);
    byId("tabs").append(element);
    byId("tabs").scrollLeft = byId("tabs").scrollWidth;
    showNote("Opened in the background. Select the tab to open it.");
    return id;
  },
  updateTab(id, url) {
    const tab = tabs.get(id);
    if (!tab) return;
    tab.url = url;
    const label = tabLabel(url);
    tab.open.textContent = label;
    tab.open.title = `Open ${label}`;
    tab.close.setAttribute("aria-label", `Close ${label}`);
  },
  closeTab(id) {
    tabs.get(id)?.element.remove();
    tabs.delete(id);
  },
  // Another tab reset the demo, and Lia is about to reload here.
  wasReset() {
    coach.stop();
    for (const id of [...tabs.keys()]) shell.closeTab(id);
    awaitLia();
  },
  openWindow(urls) {
    showNote(`A web page can't do this. The installed version opens these ${urls.length} in a new window.`);
  },
  note(kind) {
    if (kind === "search") {
      showNote("The demo uses DuckDuckGo. The installed version uses your browser's search engine.");
    }
  }
};
window.LiaDemoShell = shell;

// --- Guide -----------------------------------------------------------------

let taskList = null;
const tasks = () => (taskList ||= createTasks(lia, shell));

const coach = createCoach({
  lia,
  tasks,
  onChange(tourIndex) {
    saved.tour = tourIndex;
    save();
    for (const label of document.querySelectorAll("[data-tour-label]")) {
      label.textContent = tourIndex === null ? "Take the tour" : "Restart the tour";
    }
  },
  onTried(id) {
    if (!saved.tried.includes(id)) saved.tried.push(id);
    save();
    renderProgress();
  },
  onMore: () => openSheet("try"),
  onInstall: () => openSheet("install"),
  onNeedSample: (next) => openReset(next),
  onAddLink: (url) => pasteIntoLia(url)
});
async function startTour(index = 0, { fromKeyboard = false } = {}) {
  await whenReady.promise;
  lia.focus();
  if (fromKeyboard) coach.followKeyboard();
  coach.startTour(index);
}

async function startTask(id, { fromKeyboard = false } = {}) {
  openedFrom = null;
  byId("tryDialog").close();
  await whenReady.promise;
  if (tasks().find((task) => task.id === id).setup) {
    openReset({ setup: true });
    return;
  }
  lia.focus();
  if (fromKeyboard) coach.followKeyboard();
  await coach.startTask(id);
}

function renderTryList() {
  const groups = Map.groupBy ? Map.groupBy(tasks(), (task) => task.group) : new Map();
  if (!groups.size) for (const task of tasks()) groups.set(task.group, [...(groups.get(task.group) || []), task]);
  byId("tryList").replaceChildren(...[...groups].map(([name, items]) => {
    const group = Object.assign(document.createElement("section"), { className: "try-group" });
    const items_ = document.createElement("ul");
    items_.append(...items.map((task) => {
      const button = Object.assign(document.createElement("button"), { type: "button", className: "try-item" });
      button.dataset.task = task.id;
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.500 4.500 4.500L19 7.500"/></svg><span></span><span class="visually-hidden"></span>';
      button.children[1].textContent = task.title;
      button.addEventListener("click", (event) => void startTask(task.id, { fromKeyboard: event.detail === 0 }));
      const item = document.createElement("li");
      item.append(button);
      return item;
    }));
    group.append(Object.assign(document.createElement("h3"), { textContent: name }), items_);
    return group;
  }));
  renderProgress();
}

function renderProgress() {
  for (const button of document.querySelectorAll("[data-task]")) {
    const done = saved.tried.includes(button.dataset.task);
    button.classList.toggle("is-done", done);
    button.children[2].textContent = done ? ", tried" : "";
  }
  const done = tasks().filter((task) => saved.tried.includes(task.id)).length;
  byId("tryProgress").textContent = done ? `${done} of ${tasks().length} tried` : "";
}

// --- Dialogs ---------------------------------------------------------------

function sheetAt(url) {
  const name = url?.startsWith(`${PAGE_ADDRESS}#`) ? url.slice(PAGE_ADDRESS.length + 1) : "";
  return Object.hasOwn(SHEETS, name) ? name : null;
}

// The shortcut that opened a dialog from the keyboard. Lia drops its focus on
// the way, so closing the dialog puts it back.
let openedFrom = null;

function returnFocusToLia({ target }) {
  const { activeElement } = document;
  const isLost = [document.body, frame].includes(activeElement) || target.contains(activeElement);
  if (!isLost || document.querySelector("dialog[open]")) return;
  lia.focus();
  openedFrom?.focus({ preventScroll: true });
}

function openSheet(name, { from = null } = {}) {
  // Moving from one dialog to another keeps the way back.
  if (!document.querySelector("dialog[open]")) openedFrom = from;
  for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
  const dialog = byId(`${name}Dialog`);
  dialog.showModal();
  dialog.scrollTop = 0;
}

// A link to this page can name a dialog, such as #install.
function openLinkedSheet() {
  const name = location.hash.slice(1);
  if (!Object.hasOwn(SHEETS, name)) return;
  history.replaceState(null, "", location.pathname + location.search);
  // Its tasks need a mouse and keyboard.
  if (name === "try" && root.classList.contains("is-preview")) return;
  openSheet(name);
}

// --- Reset -----------------------------------------------------------------

let afterReset = null;

const RESET_COPY = {
  reset: ["Reset the demo?", "Your changes will be erased. Start empty shows Lia as it is after installation."],
  sample: ["Restore the sample setup?", "This step uses the sample shortcuts. Your changes will be erased."],
  setup: ["View first-time setup?", "Your changes will be erased, and Lia starts empty. To get the sample back, select Reset at the top."]
};

// `next` is what to do afterward: { tour }, { task }, or { setup } for Lia's
// own first-time setup.
function openReset(next = null) {
  afterReset = next;
  const kind = next?.setup ? "setup" : next ? "sample" : "reset";
  [byId("resetTitle").textContent, byId("resetText").textContent] = RESET_COPY[kind];
  byId("resetError").textContent = "";
  byId("resetEmpty").hidden = kind === "sample";
  byId("resetEmpty").classList.toggle("primary", kind === "setup");
  byId("resetSample").hidden = kind === "setup";
  byId("resetSample").textContent = kind === "sample" ? "Restore" : "Reset";
  byId("resetDialog").showModal();
}

async function reset({ empty }) {
  const buttons = byId("resetDialog").querySelectorAll("button");
  for (const button of buttons) button.disabled = true;
  try {
    coach.stop();
    await lia.win.LiaDemoStorage.reset({ empty });
    saved.tried = empty ? [...new Set([...saved.tried, "first-run"])] : [];
    save();
    renderProgress();
    for (const id of [...tabs.keys()]) shell.closeTab(id);
    byId("resetDialog").close();
    await reloadLia({ empty });
    if (afterReset?.tour) await startTour();
    else if (afterReset?.task) await startTask(afterReset.task);
    else lia.focus();
  } catch (error) {
    console.error(error);
    byId("resetError").textContent = "The demo could not be reset. Reload this page and try again.";
  } finally {
    for (const button of buttons) button.disabled = false;
  }
}

// --- Keys pressed outside the frame ----------------------------------------

// Lia hears keys only while its frame has focus. After a click on the page or
// the guide, its own page-level keys still reach it.
function passKeyToLia(event) {
  if (!lia.ready || root.classList.contains("is-preview") || event.defaultPrevented || document.querySelector("dialog[open]")) return;
  const mod = lia.app.platform === "mac" ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
  // Elsewhere on the page, arrows scroll it.
  const fromGuide = plain && !event.shiftKey && /^Arrow/.test(event.key)
    && document.querySelector("#coach").contains(document.activeElement);
  const forLia = fromGuide || (plain && ["/", "?", "Escape"].includes(event.key))
    || (event.altKey && !event.metaKey && !event.ctrlKey && /^Digit[1-5]$/.test(event.code))
    || (mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "z");
  if (!forLia) return;
  event.preventDefault();
  lia.focus();
  const { key, code, metaKey, ctrlKey, altKey, shiftKey } = event;
  frame.contentDocument.body.dispatchEvent(new lia.win.KeyboardEvent("keydown", {
    key, code, metaKey, ctrlKey, altKey, shiftKey, bubbles: true, cancelable: true
  }));
}

function passPasteToLia(event) {
  const text = event.clipboardData?.getData("text/plain");
  if (!lia.ready || !coach.isActive() || !text || document.querySelector("dialog[open]")) return;
  event.preventDefault();
  pasteIntoLia(text);
}

function pasteIntoLia(text) {
  lia.focus();
  const clipboardData = new lia.win.DataTransfer();
  clipboardData.setData("text/plain", text);
  const event = new lia.win.ClipboardEvent("paste", { bubbles: true, cancelable: true });
  // Firefox ignores clipboardData passed to the constructor.
  Object.defineProperty(event, "clipboardData", { value: clipboardData });
  frame.contentDocument.body.dispatchEvent(event);
}

// --- Phones and touch-only tablets -----------------------------------------

const previewQuery = matchMedia("(hover: none) and (pointer: coarse) and (not (any-pointer: fine))");

function updatePreview() {
  const preview = previewQuery.matches;
  if (preview) {
    byId("tryDialog").close();
    if (lia.ready) coach.stop();
  }
  root.classList.toggle("is-preview", preview);
  frame.inert = preview;
  frame.tabIndex = preview ? -1 : 0;
  if (lia.ready) renderPhoneProfiles();
  sizePreview();
}

function sizePreview() {
  if (!root.classList.contains("is-preview")) {
    windowBody.style.height = "";
    frame.style.transform = "";
    return;
  }
  const scale = windowBody.clientWidth / PREVIEW_WIDTH;
  windowBody.style.height = `${PREVIEW_HEIGHT * scale}px`;
  frame.style.transform = `scale(${scale})`;
}

// The preview takes no touches, but its note says to select Install.
function openTappedSheet({ clientX, clientY }) {
  if (!root.classList.contains("is-preview") || !lia.ready) return;
  const box = frame.getBoundingClientRect();
  const scale = box.width / PREVIEW_WIDTH;
  const [x, y] = [(clientX - box.left) / scale, (clientY - box.top) / scale];
  const link = [...frame.contentDocument.querySelectorAll(".tile-link")].find((candidate) => {
    const { left, right, top, bottom } = candidate.getBoundingClientRect();
    return x >= left && x <= right && y >= top && y <= bottom;
  });
  const sheet = sheetAt(link?.href);
  if (sheet && sheet !== "try") openSheet(sheet);
}

function renderPhoneProfiles() {
  const group = byId("phoneProfiles");
  group.replaceChildren(...lia.state.profiles.map((profile, index) => {
    const button = Object.assign(document.createElement("button"), { type: "button", textContent: profile.name || `Profile ${index + 1}` });
    button.setAttribute("aria-pressed", String(profile.id === lia.state.activeProfileId));
    button.addEventListener("click", async () => {
      await lia.app.switchProfile(profile.id);
      for (const other of group.children) other.setAttribute("aria-pressed", String(other === button));
    });
    return button;
  }));
}

async function shareDemo() {
  const url = location.href.split("#")[0];
  try {
    if (navigator.share) {
      await navigator.share({ title: "Lia", url });
    } else {
      await navigator.clipboard.writeText(url);
      byId("shareStatus").textContent = "Link copied. Send it to your computer.";
    }
  } catch (error) {
    if (error.name !== "AbortError") byId("shareStatus").textContent = `Open this address on your computer: ${url}`;
  }
}

// --- Installation ----------------------------------------------------------

function describeBrowser() {
  const agent = navigator.userAgent;
  const isPhone = /Android|iPhone|iPad|Mobile/.test(agent);
  const isChromium = Boolean(window.navigator.userAgentData) || (/Chrome\//.test(agent) && !isPhone);
  if (isChromium && /Edg\//.test(agent)) byId("extensionsAddress").textContent = "edge://extensions";
  if (isChromium && navigator.brave) byId("extensionsAddress").textContent = "brave://extensions";
  if (!isChromium && !isPhone) {
    const name = /Firefox\//.test(agent) ? "Firefox" : "Safari";
    byId("installSupport").textContent = `Lia does not run in ${name}. It requires Chrome, Edge, Brave, or another Chromium browser on a computer.`;
  }
}

// --- Start -----------------------------------------------------------------

for (const button of document.querySelectorAll("[data-start-tour]")) {
  button.addEventListener("click", (event) => void startTour(0, { fromKeyboard: event.detail === 0 }));
}
for (const button of document.querySelectorAll("[data-open]")) {
  button.addEventListener("click", () => openSheet(button.dataset.open));
}
byId("openReset").addEventListener("click", () => openReset());
byId("resetSample").addEventListener("click", () => void reset({ empty: false }));
byId("resetEmpty").addEventListener("click", () => void reset({ empty: true }));
byId("retryDemo").addEventListener("click", () => { frame.src = "lia.html"; });
windowBody.addEventListener("click", openTappedSheet);
byId("shareButton").addEventListener("click", () => void shareDemo());
for (const dialog of document.querySelectorAll("dialog")) {
  dialog.addEventListener("close", returnFocusToLia);
  dialog.addEventListener("click", (event) => {
    // The dialog's own padding reports the dialog too, so check the position.
    const box = dialog.getBoundingClientRect();
    const isOutside = event.target === dialog && (event.clientX < box.left || event.clientX > box.right
      || event.clientY < box.top || event.clientY > box.bottom);
    if (isOutside || event.target.closest("[data-close]")) dialog.close();
  });
}
document.addEventListener("keydown", passKeyToLia);
document.addEventListener("paste", passPasteToLia);
coach.watch(document);

const scenes = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) {
    if (!isIntersecting) continue;
    scenes.unobserve(target);
    playScene(target);
  }
}, { threshold: 0.7 });
function playScene(scene) {
  if (reducedMotion.matches) return;
  scene.classList.remove("is-playing");
  void scene.offsetWidth;
  scene.classList.add("is-playing");
}
for (const scene of document.querySelectorAll("[data-scene]")) {
  scenes.observe(scene);
  scene.querySelector("[data-replay]").addEventListener("click", () => playScene(scene));
}
scenes.takeRecords();

describeBrowser();
updatePreview();
previewQuery.addEventListener("change", updatePreview);
new ResizeObserver(sizePreview).observe(demoWindow);
renderTryList();
frame.addEventListener("load", () => void handleFrameLoad());
if (frame.contentDocument?.readyState === "complete" && frame.contentDocument.URL !== "about:blank") void handleFrameLoad();
// A reload in the middle of the tour picks up at the same step.
if (saved.tour !== null && !root.classList.contains("is-preview")) void startTour(saved.tour);
openLinkedSheet();
addEventListener("hashchange", openLinkedSheet);
