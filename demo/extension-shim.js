// Stands in for the browser-extension features Lia uses, so the unmodified
// app runs as an ordinary web page. Loads after Lia's policy files and before
// app.js. Storage lives in this browser's IndexedDB; nothing is uploaded.
(() => {
  "use strict";

  const DATABASE = "lia-demo";
  const STORE = "items";
  const SEEDED_KEY = "demo:seeded";
  const SESSION_PREFIX = "session:";
  const LIA_TAB_ID = 1;
  const shell = () => (parent === window ? null : parent.LiaDemoShell);
  const changeListeners = new Set();
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("lia-demo") : null;
  // Set while the demo resets, so a save still in flight cannot write old data
  // back into the fresh setup.
  let closed = false;
  let lastError;

  // --- Storage -------------------------------------------------------------

  function request(target) {
    return new Promise((resolve, reject) => {
      target.onsuccess = () => resolve(target.result);
      target.onerror = () => reject(target.error);
    });
  }

  function finished(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error || new Error("The browser stopped the save."));
      transaction.onerror = () => reject(transaction.error);
    });
  }

  function openDatabase() {
    const opening = indexedDB.open(DATABASE, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    return request(opening);
  }

  async function starterItems() {
    const response = await fetch("setup.json");
    if (!response.ok) throw new Error("The demo's sample setup did not load.");
    return response.json();
  }

  // Values are kept as JSON text, which is what chrome.storage does to them.
  const backend = (async () => {
    try {
      const database = await openDatabase();
      const seeded = await request(database.transaction(STORE).objectStore(STORE).get(SEEDED_KEY));
      if (!seeded) {
        const items = await starterItems();
        const transaction = database.transaction(STORE, "readwrite");
        const store = transaction.objectStore(STORE);
        // Another demo tab may have seeded while the setup downloaded.
        if (!await request(store.get(SEEDED_KEY))) {
          for (const [key, value] of Object.entries(items)) store.put(JSON.stringify(value), key);
          store.put("true", SEEDED_KEY);
        }
        await finished(transaction);
      }
      return { database };
    } catch (error) {
      // Some private windows have no IndexedDB. The demo still works there, but
      // forgets everything on reload.
      console.warn("The demo cannot save in this browser, so changes last until you reload.", error);
      // "Start empty" reaches the next load through the address, since nothing
      // can be saved.
      const items = location.search === "?empty" ? {} : await starterItems().catch(() => ({}));
      return { memory: new Map(Object.entries(items).map(([key, value]) => [key, JSON.stringify(value)])) };
    }
  })();

  async function readText(keys) {
    const { database, memory } = await backend;
    if (memory) return keys.map((key) => memory.get(key));
    const store = database.transaction(STORE).objectStore(STORE);
    return Promise.all(keys.map((key) => request(store.get(key))));
  }

  async function writeText(entries) {
    if (closed) return;
    const { database, memory } = await backend;
    const previous = new Map();
    if (memory) {
      for (const [key, text] of entries) {
        previous.set(key, memory.get(key));
        if (text === undefined) memory.delete(key);
        else memory.set(key, text);
      }
    } else {
      const transaction = database.transaction(STORE, "readwrite");
      const done = finished(transaction);
      const store = transaction.objectStore(STORE);
      for (const [key, text] of entries) {
        const reading = store.get(key);
        reading.onsuccess = () => {
          previous.set(key, reading.result);
          if (text === undefined) store.delete(key);
          else store.put(text, key);
        };
      }
      await done;
    }
    const changes = {};
    for (const [key, text] of entries) {
      const before = previous.get(key);
      if (before === text || key.startsWith(SESSION_PREFIX)) continue;
      changes[key] = {
        ...(before === undefined ? {} : { oldValue: JSON.parse(before) }),
        ...(text === undefined ? {} : { newValue: JSON.parse(text) })
      };
    }
    if (!Object.keys(changes).length) return;
    setTimeout(() => announce(changes));
    channel?.postMessage({ changes });
  }

  function announce(changes) {
    for (const listener of changeListeners) listener(structuredClone(changes), "local");
  }

  if (channel) {
    channel.onmessage = ({ data }) => {
      if (data.changes) announce(data.changes);
      // Another tab reset the demo, so this one starts over with it.
      if (data.reset) {
        closed = true;
        shell()?.wasReset();
        location.reload();
      }
    };
  }

  // Extension APIs report through a callback and runtime.lastError, or through
  // a promise when no callback is given. Lia uses both.
  function answer(promise, callback) {
    if (typeof callback !== "function") return promise;
    promise.then((value) => callback(value), (error) => {
      lastError = { message: error?.message || String(error) };
      try {
        callback();
      } finally {
        lastError = undefined;
      }
    });
    return undefined;
  }

  const asList = (keys) => (Array.isArray(keys) ? keys : [keys]);
  const local = {
    get: (keys, callback) => answer((async () => {
      const list = asList(keys);
      const texts = await readText(list);
      return Object.fromEntries(list.flatMap((key, index) => (
        texts[index] === undefined ? [] : [[key, JSON.parse(texts[index])]]
      )));
    })(), callback),
    set: (items, callback) => answer(writeText(
      Object.entries(items).filter(([, value]) => value !== undefined).map(([key, value]) => [key, JSON.stringify(value)])
    ), callback),
    remove: (keys, callback) => answer(writeText(asList(keys).map((key) => [key, undefined])), callback),
    getBytesInUse: (keys, callback) => answer((async () => (
      (await readText(asList(keys))).reduce((total, text) => total + (text?.length || 0), 0)
    ))(), callback)
  };
  // Shared by every demo tab, like the real one, so copied shortcuts paste in
  // another tab with their names and icons.
  const session = {
    async get(key) {
      const [text] = await readText([SESSION_PREFIX + key]);
      return text === undefined ? {} : { [key]: JSON.parse(text) };
    },
    set: (items) => writeText(Object.entries(items).map(([key, value]) => [SESSION_PREFIX + key, JSON.stringify(value)])),
    remove: (key) => writeText([[SESSION_PREFIX + key, undefined]])
  };

  // --- Tabs and search -----------------------------------------------------

  // A page may open one real tab per click. Links and searches use it. Tabs
  // Lia would open in the background appear in the demo's own tab strip.
  function openForReal(url) {
    window.open(url, "_blank", "noopener");
  }

  // A page cannot reach the browser's own search engine, so the demo searches
  // with one that does not profile the visitor, and says so.
  function browserSearchUrl(text) {
    return `https://duckduckgo.com/?q=${encodeURIComponent(text)}`;
  }

  const tabs = {
    getCurrent: async () => ({ id: LIA_TAB_ID, index: 0, windowId: 1 }),
    async create({ url, index }) {
      if (!shell()) {
        openForReal(url);
        return { id: LIA_TAB_ID + 1, index, windowId: 1 };
      }
      return { id: shell().openTab(url, index), index, windowId: 1 };
    },
    async get(id) {
      if (id === LIA_TAB_ID) return { id, index: 0, windowId: 1, status: "complete", url: location.href };
      const tab = shell()?.tab(id);
      if (!tab) throw new Error(`No tab with id: ${id}`);
      return { ...tab, windowId: 1, status: "complete" };
    },
    async remove(id) {
      shell()?.closeTab(id);
    }
  };

  const search = {
    async query({ text, tabId }) {
      const url = browserSearchUrl(text);
      shell()?.note("search");
      if (tabId === undefined || tabId === LIA_TAB_ID) openForReal(url);
      else shell()?.updateTab(tabId, url);
    }
  };

  // Lia replaces its own page with a chosen search engine or chatbot. Here
  // that would load the site inside the demo, so it opens beside it instead.
  window.navigation?.addEventListener("navigate", (event) => {
    const url = new URL(event.destination.url);
    if (url.origin === location.origin || !/^https?:$/.test(url.protocol) || !event.cancelable) return;
    event.preventDefault();
    openForReal(url.href);
  });

  // Chrome already has its own `chrome` here, and it can be replaced but not
  // made configurable, so asking for that would throw.
  Object.defineProperty(globalThis, "chrome", {
    writable: true,
    value: {
      runtime: {
        get lastError() { return lastError; },
        // The service worker's one message: drop saved "Add page to Lia"
        // requests. The demo never has any.
        sendMessage: async () => ({ ok: true })
      },
      storage: {
        local,
        session,
        onChanged: { addListener: (listener) => changeListeners.add(listener) }
      },
      tabs,
      search,
      windows: {
        async create({ url }) {
          shell()?.openWindow(asList(url));
        }
      }
    }
  });

  // --- Names and icons from other sites ------------------------------------

  // An ordinary page may not read other sites, so names and icons for the
  // sites in this demo are built in and no request leaves. Every other site
  // keeps its address as the name and shows a monogram. An image address the
  // visitor enters is fetched, and works if its host allows any page to read it.
  const { fetchRemote } = globalThis.LiaRemoteFetch;
  let sites = null;

  async function demoFetchRemote(address, options = {}) {
    const url = new URL(address);
    const isFavicon = url.hostname === "www.google.com" && url.pathname === "/s2/favicons";
    const isTitle = Boolean(options.headers?.Accept?.includes("text/html"));
    if (!isFavicon && !isTitle) return fetchRemote(address, options);
    sites ||= fetch("sites.json").then((response) => response.json());
    const site = (await sites)[isFavicon ? url.searchParams.get("domain") : url.hostname];
    options.signal?.throwIfAborted();
    if (!site) return new Response("", { status: 404 });
    if (isFavicon) return fetch(`media/${site.icon}.webp`, { signal: options.signal });
    return new Response(`<title>${site.title}</title>`, { headers: { "content-type": "text/html; charset=utf-8" } });
  }

  globalThis.LiaRemoteFetch = Object.freeze({ ...globalThis.LiaRemoteFetch, fetchRemote: demoFetchRemote });

  // --- Reset ---------------------------------------------------------------

  globalThis.LiaDemoStorage = {
    isTemporary: async () => Boolean((await backend).memory),
    // Clears what the demo saved in this browser. The next load brings back the
    // sample setup, or an empty Lia with its first-run steps.
    async reset({ empty = false } = {}) {
      closed = true;
      const { database } = await backend;
      if (database) {
        const transaction = database.transaction(STORE, "readwrite");
        transaction.objectStore(STORE).clear();
        // Marked as seeded with nothing in it, Lia starts as a new install. The
        // welcome is marked too, because every open demo tab reloads at once
        // and only the first would find no profiles.
        if (empty) {
          transaction.objectStore(STORE).put("true", SEEDED_KEY);
          transaction.objectStore(STORE).put(JSON.stringify("in-progress"), "liaOnboardingStatus:v1");
        }
        await finished(transaction);
      }
      if (globalThis.caches) {
        const names = await caches.keys().catch(() => []);
        await Promise.all(names.filter((name) => name.startsWith("lia-")).map((name) => caches.delete(name)));
      }
      channel?.postMessage({ reset: true });
    }
  };
})();
