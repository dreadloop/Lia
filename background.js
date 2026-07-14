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
  if (info.menuItemId === "add-to-lia") {
    const url = info.linkUrl || info.pageUrl || tab?.url;
    if (!url) return;
    
    const title = tab?.title || "New Shortcut";
    
    let image = "";
    try {
      const hostname = new URL(url).hostname;
      image = `https://www.google.com/s2/favicons?domain=${hostname}&sz=128`;
    } catch (e) {
      // URL parsing failed
    }

    const data = await chrome.storage.local.get([
      "liaProfilesEnabled:v1",
      "liaProfilesList:v1",
      "liaActiveProfileId:v1",
      "lia:v1",
      "leanGridNewTab:v1"
    ]);

    const profilesEnabled = data["liaProfilesEnabled:v1"] === true;
    let profiles = data["liaProfilesList:v1"];
    const activeProfileId = data["liaActiveProfileId:v1"];

    if (profilesEnabled && Array.isArray(profiles) && profiles.length > 0) {
      let activeProfile = profiles.find(p => p.id === activeProfileId);
      if (!activeProfile) {
        activeProfile = profiles[0];
      }

      let tiles = activeProfile.tiles;
      if (!Array.isArray(tiles)) tiles = [];

      const occupied = new Set();
      for (const t of tiles) {
        if (typeof t.x === "number" && typeof t.y === "number") {
          occupied.add(`${t.x}:${t.y}`);
        }
      }

      let nextX = 0;
      let nextY = 0;
      let maxCol = 0, maxRow = 0;
      for (const key of occupied) {
        const [x, y] = key.split(":").map(Number);
        if (x > maxCol) maxCol = x;
        if (y > maxRow) maxRow = y;
      }
      
      let found = false;
      for (let y = 0; y <= maxRow + 1; y += 1) {
        for (let x = 0; x <= maxCol + 1; x += 1) {
          if (!occupied.has(`${x}:${y}`)) {
            nextX = x;
            nextY = y;
            found = true;
            break;
          }
        }
        if (found) break;
      }

      tiles.push({
        id: crypto.randomUUID(),
        title: title,
        url: url,
        image: image,
        x: nextX,
        y: nextY
      });

      activeProfile.tiles = tiles;
      await chrome.storage.local.set({ "liaProfilesList:v1": profiles });
    } else {
      let tiles = data["lia:v1"];
      if (!tiles) tiles = data["leanGridNewTab:v1"];
      if (!Array.isArray(tiles)) tiles = [];

      const occupied = new Set();
      for (const t of tiles) {
        if (typeof t.x === "number" && typeof t.y === "number") {
          occupied.add(`${t.x}:${t.y}`);
        }
      }

      let nextX = 0;
      let nextY = 0;
      let maxCol = 0, maxRow = 0;
      for (const key of occupied) {
        const [x, y] = key.split(":").map(Number);
        if (x > maxCol) maxCol = x;
        if (y > maxRow) maxRow = y;
      }
      
      let found = false;
      for (let y = 0; y <= maxRow + 1; y += 1) {
        for (let x = 0; x <= maxCol + 1; x += 1) {
          if (!occupied.has(`${x}:${y}`)) {
            nextX = x;
            nextY = y;
            found = true;
            break;
          }
        }
        if (found) break;
      }

      tiles.push({
        id: crypto.randomUUID(),
        title: title,
        url: url,
        image: image,
        x: nextX,
        y: nextY
      });

      await chrome.storage.local.set({ "lia:v1": tiles });
    }
  }
});
