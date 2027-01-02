// What the guide can teach. The tour is the tasks in TOUR, in that order. The
// "Things to try" list is every task, so a visitor can reach each feature in
// docs/USER_GUIDE.md. When Lia gains a feature, add a task here.
//
// A task has one or more parts. Each part has:
//   text   what to do. {Alt+1} draws keys for this computer, {dots} an icon.
//   begin  optional: remembers the starting point, passed to `done`
//   done   true once the visitor has done it
//   ring   optional: elements to outline
//   path   optional: [from, to] points for the moving pointer
//   action optional: a button in the guide, { label, run }
//   lost   optional: true when the visitor must redo the part before this one
// `prepare` runs first and sets up what the task needs. `sample` marks tasks
// that need the sample setup.

export const TOUR = ["switch", "swap", "stretch", "group", "drop", "look", "ask"];

const PASTE_LINKS = ["https://www.nps.gov/", "https://www.poetryfoundation.org/", "https://openlibrary.org/"];

export function createTasks(lia, shell) {
  const state = () => lia.state;
  const find = (selector) => lia.find(selector);
  const tiles = () => state().tiles;
  const count = () => tiles().length;
  const json = JSON.stringify;
  const positions = () => json(tiles().map(({ id, x, y }) => [id, x, y]).sort());
  const layout = () => json([positions(), notes().x, notes().y, notes().width, notes().height, search().x, search().y, search().width]);
  const search = () => state().searchWidget;
  const notes = () => state().notesWidget;
  const settings = (...names) => json(names.map((name) => state().settings[name]));
  const isOpen = (selector) => Boolean(find(selector)?.open);
  const isShown = (selector) => find(selector)?.hidden === false;
  const profileName = (index) => state().profiles[index]?.name || `Profile ${index + 1}`;
  // The visitor may reorder profiles, so the sample's Home is found by its ID.
  const homeIndex = () => state().profiles.findIndex(({ id }) => id === "demo-home");
  const otherIndex = () => (homeIndex() === 0 ? 1 : 0);
  const hasShortcuts = () => count() > 0;
  const readingOrder = () => [...tiles()].sort((a, b) => a.y - b.y || a.x - b.x);
  const icon = (tile) => (tile ? find(`.tile[data-id="${CSS.escape(tile.id)}"] .icon-art`) : null);
  const center = (element) => {
    const box = element?.getBoundingClientRect();
    return box ? [box.left + box.width / 2, box.top + box.height / 2] : null;
  };
  const stride = () => state().layout.cell + state().layout.gap;
  const below = (point) => (point ? [point[0], point[1] + stride()] : null);
  const changed = (read) => ({ begin: read, done: (before) => read() !== before });
  const grew = (read) => ({ begin: read, done: (before) => read() > before });
  // A dialog in front of a control hides it, so its outline goes too.
  const ring = (...selectors) => () => (find("dialog[open]") ? [] : selectors.map(find));

  async function goHome() {
    lia.closeMenus();
    if (homeIndex() >= 0 && state().activeProfileId !== "demo-home") await lia.app.switchProfile("demo-home");
  }

  async function showWidget(widget, toggle) {
    await goHome();
    if (widget().enabled) return;
    find(toggle).click();
    for (let tries = 0; tries < 20 && !widget().enabled; tries += 1) {
      await new Promise((resolve) => { setTimeout(resolve, 50); });
    }
  }
  const showNotes = () => showWidget(notes, "#showNotesWidgetToggle");
  const showSearch = () => showWidget(search, "#showSearchWidgetToggle");

  // An empty cell near the middle of the lowest free row, closest to the guide.
  const emptyCell = () => {
    const [known] = tiles();
    const origin = center(icon(known));
    if (!origin) return null;
    const { columns, rows } = state().settings;
    const isTaken = (x, y) => tiles().some((tile) => tile.x === x && tile.y === y)
      || [search(), notes()].some((widget) => widget.enabled && x >= widget.x && x < widget.x + widget.width
        && y >= widget.y && y < widget.y + (widget.height || 1));
    const byMiddle = Array.from({ length: columns }, (_, x) => x)
      .sort((a, b) => Math.abs(a - columns / 2) - Math.abs(b - columns / 2));
    for (let y = rows - 1; y >= 0; y -= 1) {
      const x = byMiddle.find((column) => !isTaken(column, y));
      if (x !== undefined) return [origin[0] + (x - known.x) * stride(), origin[1] + (y - known.y) * stride()];
    }
    return null;
  };
  // The link sits in the guide, outside the frame that points are measured in.
  const guideLink = () => {
    const frame = document.getElementById("liaFrame").getBoundingClientRect();
    const [x, y] = center(document.getElementById("coachLink"));
    return [x - frame.left, y - frame.top];
  };
  const newLinks = () => {
    const present = new Set(tiles().map((tile) => tile.url));
    return PASTE_LINKS.filter((url) => !present.has(url));
  };
  // The page's own Copy button, so a visitor needs nothing on the clipboard.
  // `copied` is per task run: begin resets it.
  let copied = false;
  const copyButton = (label, text) => ({
    label,
    async run() {
      await navigator.clipboard.writeText(typeof text === "function" ? text() : text);
      copied = true;
    }
  });
  const swapPair = () => {
    const ordered = readingOrder();
    return [ordered[0], ordered[Math.min(6, ordered.length - 1)]];
  };

  // Points at the first three shortcuts of a row, counted from the bottom.
  const select = (rowFromBottom) => ({
    text: "Hold {Mod+Alt} and drag a box around some shortcuts.",
    done: () => state().selection.size > 1 && !state().selectionGesture,
    path: () => {
      const rows = [...new Set(tiles().map(({ y }) => y))].sort((a, b) => b - a)
        .map((row) => readingOrder().filter(({ y }) => y === row)).filter((row) => row.length >= 3);
      const row = rows[rowFromBottom] || rows[0];
      if (!row) return null;
      const [from, to] = [icon(row[0]), icon(row[2])].map((element) => element?.getBoundingClientRect());
      return from && to ? [[from.left - 12, from.top - 8], [to.right + 8, to.bottom + 8]] : null;
    }
  });

  return [
    // Arrange
    {
      id: "swap", group: "Arrange", title: "Swap two shortcuts", sample: true, prepare: goHome,
      parts: [{
        text: () => {
          const [from, to] = swapPair();
          return `Drag ${from.title} onto ${to.title} to swap them.`;
        },
        begin: () => ({ positions: positions(), pair: swapPair() }),
        done: (before) => positions() !== before.positions,
        ring: (before) => [icon(before.pair[1])],
        path: (before) => [center(icon(before.pair[0])), center(icon(before.pair[1]))]
      }]
    },
    {
      id: "keyboard", group: "Arrange", title: "Move a shortcut with the keyboard", sample: true, prepare: goHome,
      parts: [{
        text: "Press an arrow key to go to a shortcut. Hold {Shift} and press arrow keys to move it, then let go.",
        begin: positions,
        done: (before) => positions() !== before && !state().dragging
      }]
    },
    {
      id: "group", group: "Arrange", title: "Move several shortcuts", sample: true, prepare: goHome,
      // The row below the last one is free, so nothing is in the way.
      parts: [select(0), {
        text: "Release the keys, then drag any selected shortcut to move them all.",
        begin: positions,
        done: (before) => positions() !== before && !state().dragging,
        lost: () => state().selection.size === 0,
        path: () => {
          const from = center(icon(readingOrder().find((tile) => state().selection.has(tile.id))));
          return [from, below(from)];
        }
      }]
    },
    {
      id: "stretch", group: "Arrange", title: "Resize Notes", sample: true, prepare: showNotes,
      parts: [{
        text: "Drag the right edge of the note. Shortcuts in the way move aside and get an amber dot.",
        // Only a resize that moves shortcuts has something to undo.
        begin: positions,
        done: (before) => positions() !== before && !state().widgetResizing,
        path: () => {
          const box = find("#notesWidget").getBoundingClientRect();
          return [[box.right, box.top + box.height / 2], [box.right + stride(), box.top + box.height / 2]];
        }
      }, {
        text: "Press {Mod+Z} to undo the resize.",
        begin: layout,
        done: (before) => layout() !== before
      }]
    },
    {
      id: "move-widget", group: "Arrange", title: "Move Search or Notes", prepare: showSearch,
      parts: [{
        text: "Drag the {dots} on Search or Notes.",
        ...changed(() => json([search().x, search().y, notes().x, notes().y])),
        ring: ring("#searchConfigButton", "#notesConfigButton")
      }]
    },
    {
      id: "grid", group: "Arrange", title: "Change the grid size",
      parts: [{
        text: "Open Settings and drag Columns or Rows.",
        ...changed(() => settings("columns", "rows")),
        ring: () => (isShown("#settingsMenu") ? [] : [find("#settingsButton")])
      }]
    },
    {
      id: "pan", group: "Arrange", title: "Pan a large grid",
      parts: [{
        text: "In Settings, set Icon size to the maximum. Then drag an empty area to pan.",
        begin: () => json([find(".board-wrap").scrollLeft, find(".board-wrap").scrollTop]),
        done: (before) => state().settings.iconSize > 120
          && json([find(".board-wrap").scrollLeft, find(".board-wrap").scrollTop]) !== before,
        ring: () => (isShown("#settingsMenu") ? [] : [find("#settingsButton")])
      }]
    },

    // Shortcuts
    {
      id: "add", group: "Shortcuts", title: "Add a shortcut",
      parts: [{
        text: "Select {plus}, enter openlibrary.org, then select Next and Add.",
        ...grew(count), ring: ring("#addTileButton")
      }]
    },
    {
      id: "paste", group: "Shortcuts", title: "Paste links", sample: true, prepare: goHome,
      available: () => newLinks().length > 0,
      parts: [{
        text: "Copied links become shortcuts when you paste them. Copy these three to try it.",
        begin: () => { copied = false; },
        done: () => copied,
        action: { ...copyButton("Copy links", () => newLinks().join("\n")), main: true }
      }, {
        text: "Links copied. Press {Mod+V} to paste them.",
        ...grew(count),
        action: copyButton("Copy again", () => newLinks().join("\n"))
      }]
    },
    {
      id: "bulk", group: "Shortcuts", title: "Add several links at once",
      parts: [{
        text: "Copy the list. Select {plus}, then the list button next to Cancel. Paste the list and add the shortcuts.",
        begin: () => count(),
        done: (before) => count() > before + 1,
        ring: ring("#addTileButton"),
        action: { ...copyButton("Copy list", "https://www.metmuseum.org/\nhttps://www.nhm.ac.uk/\nhttps://www.exploratorium.edu/"), main: true }
      }]
    },
    {
      id: "drop", group: "Shortcuts", title: "Drag in a link", sample: true, prepare: goHome,
      available: () => !tiles().some(({ url }) => url === "https://openlibrary.org/"),
      parts: [{
        text: "Drag this link to an empty cell. You can also drag links from other pages, or paste them.",
        link: true, ...grew(count),
        path: () => [guideLink(), emptyCell()]
      }]
    },
    {
      id: "edit", group: "Shortcuts", title: "Edit a shortcut", available: hasShortcuts,
      parts: [{
        text: "Point to a shortcut and select {dots}. Change its name or link, then select Save.",
        ...changed(() => json(tiles().map(({ id, title, url }) => [id, title, url]).sort()))
      }]
    },
    {
      id: "monogram", group: "Shortcuts", title: "Use letters or an emoji as an icon", available: hasShortcuts,
      parts: [{
        text: "Point to a shortcut and select {dots}, then Monogram. Enter one or two characters, choose a color, and save.",
        ...changed(() => json(tiles().map((tile) => [tile.id, tile.iconMode, tile.monogramColor, tile.monogramText, tile.monogramFill]).sort()))
      }]
    },
    {
      id: "image", group: "Shortcuts", title: "Use an image as an icon", available: hasShortcuts,
      parts: [{
        text: "Point to a shortcut and select {dots}, then Image. Paste, drop, or choose an image, and save.",
        ...changed(() => json(tiles().map(({ id, image }) => [id, image]).sort()))
      }]
    },
    {
      id: "duplicate", group: "Shortcuts", title: "Duplicate a shortcut", available: hasShortcuts,
      parts: [{ text: "Point to a shortcut and select {dots}, then Duplicate.", ...grew(count) }]
    },
    {
      id: "delete", group: "Shortcuts", title: "Delete and undo", available: hasShortcuts,
      parts: [{
        text: "Point to a shortcut and select {dots}, then Delete.",
        begin: count, done: (before) => count() < before
      }, { text: "Press {Mod+Z} or select Undo to restore it.", ...grew(count) }]
    },
    {
      id: "open-several", group: "Shortcuts", title: "Open several shortcuts", sample: true, prepare: goHome,
      parts: [select(1), {
        text: "Select Open. In the demo, the new tabs appear above Lia.",
        ...grew(() => shell.tabCount()),
        lost: () => state().selection.size === 0,
        ring: ring("#openSelectionButton")
      }]
    },

    // Search and Notes
    {
      id: "ask", group: "Search and Notes", title: "Search the web or a chatbot", sample: true, prepare: showSearch,
      parts: [{
        text: "Press {/} and type a search. Don't press {Enter} yet.",
        done: () => find("#searchInput").value.trim().length > 1,
        ring: ring("#searchForm")
      }, {
        text: () => (search().mode === "chat"
          ? "Select {search} to search the web instead. Your text is kept."
          : "Select {chat} to ask a chatbot instead. Your text is kept."),
        ...changed(() => search().mode),
        ring: () => [find(search().mode === "chat" ? "#searchModeButton" : "#chatModeButton")]
      }]
    },
    {
      id: "engine", group: "Search and Notes", title: "Choose a search engine or chatbot", prepare: showSearch,
      parts: [{
        text: "Select the highlighted icon, then choose one from the menu.",
        ...changed(() => json([search().engine, search().chatbot])),
        ring: () => [find(search().mode === "chat" ? "#chatModeButton" : "#searchModeButton")]
      }]
    },
    {
      id: "custom-engine", group: "Search and Notes", title: "Add a custom search engine", prepare: showSearch,
      parts: [{
        text: "Copy the Wikipedia search address. Select {dots} in the search bar, choose Custom search engine…, and paste it.",
        ...changed(() => json([search().customSearchUrl, search().customChatbotUrl])),
        ring: ring("#searchConfigButton"),
        action: { ...copyButton("Copy address", "https://en.wikipedia.org/w/index.php?search=%s"), main: true }
      }]
    },
    {
      id: "background-search", group: "Search and Notes", title: "Search in a background tab", prepare: showSearch,
      parts: [{
        text: "Type a search and press {Mod+Enter}. The results open in a background tab.",
        ...grew(() => shell.tabCount()), ring: ring("#searchForm")
      }]
    },
    {
      id: "write", group: "Search and Notes", title: "Write a note", prepare: showNotes,
      parts: [{ text: "Type in the note. It saves automatically.", ...changed(() => notes().text), ring: ring("#notesWidget") }]
    },
    {
      id: "note-look", group: "Search and Notes", title: "Change the note color and text size", prepare: showNotes,
      parts: [{
        text: "Select {dots} on the note, choose a background or text size, and save.",
        ...changed(() => json([notes().colorMode, notes().customColor, notes().textSize])),
        ring: ring("#notesConfigButton")
      }]
    },
    {
      id: "widgets", group: "Search and Notes", title: "Hide Search or Notes",
      parts: [{
        text: "Open Widgets and turn one off. Its contents and position are kept.",
        ...changed(() => json([search().enabled, notes().enabled])),
        ring: () => (isShown("#widgetsMenu") ? [] : [find("#widgetsButton")])
      }]
    },

    // Look
    {
      id: "look", group: "Look", title: "Change the look", prepare: goHome,
      parts: [{
        text: "Open Settings.",
        done: () => isShown("#settingsMenu"),
        ring: ring("#settingsButton")
      }, {
        text: (isTour) => `Change the theme, style, or colors.${isTour ? " Select Next when you're done." : ""}`,
        ...changed(() => settings("theme", "glassMode", "bgType", "bgVal")),
        lost: () => !isShown("#settingsMenu"),
        linger: true
      }]
    },
    {
      id: "pattern", group: "Look", title: "Add a pattern",
      parts: [{
        text: "In Settings, choose a Pattern.",
        ...changed(() => settings("bgTexture", "defaultBgTexture")),
        ring: () => (isShown("#settingsMenu") ? [] : [find("#settingsButton")])
      }]
    },
    {
      id: "wallpaper", group: "Look", title: "Use an image as the background",
      parts: [{
        text: "In Settings, set Background type to Image, then paste, drop, or choose an image.",
        begin: () => settings("bgVal"),
        done: (before) => settings("bgVal") !== before && ["url", "upload"].includes(state().settings.bgType)
          && Boolean(state().settings.bgVal),
        ring: () => (isShown("#settingsMenu") ? [] : [find("#settingsButton")])
      }]
    },
    {
      id: "labels", group: "Look", title: "Resize icons and labels",
      parts: [{
        text: "In Settings, change Icon size or Label size, or turn labels off.",
        ...changed(() => settings("iconSize", "labelSize", "showLabels", "labelColorMode", "labelCustomColor")),
        ring: () => (isShown("#settingsMenu") ? [] : [find("#settingsButton")])
      }]
    },
    {
      id: "control-bar", group: "Look", title: "Move or hide the control bar",
      parts: [{
        text: "Near the end of Settings, choose another edge or turn on Auto-hide control bar.",
        ...changed(() => json([state().controlBarPosition, state().autoHideControlBar])),
        ring: () => (isShown("#settingsMenu") ? [] : [find("#settingsButton")])
      }]
    },

    // Profiles
    {
      id: "switch", group: "Profiles", title: "Switch profiles", sample: true, prepare: goHome,
      parts: [{
        text: () => `Press {Alt+${otherIndex() + 1}}, or open Profiles and choose ${profileName(otherIndex())}.`,
        ...changed(() => state().activeProfileId),
        ring: () => (isShown("#profilesMenu") ? [] : [find("#profilesButton")])
      }, {
        text: () => `Each profile has its own shortcuts, widgets, and background. Press {Alt+${homeIndex() + 1}} to go back to ${profileName(homeIndex())}.`,
        done: () => state().activeProfileId === "demo-home"
      }]
    },
    {
      id: "profiles", group: "Profiles", title: "Add, rename, or reorder profiles", available: () => state().profilesEnabled,
      parts: [{
        text: "Open Profiles. Add, rename, or duplicate one, or drag its handle to reorder.",
        ...changed(() => json(state().profiles.map(({ id, name }) => [id, name]))),
        ring: () => (isShown("#profilesMenu") ? [] : [find("#profilesButton")])
      }]
    },
    {
      id: "copy-to", group: "Profiles", title: "Copy to another profile",
      available: () => hasShortcuts() && state().profilesEnabled && state().profiles.length > 1,
      parts: [{
        text: "Point to a shortcut and select {dots}, then Copy to. Choose a profile.",
        // The profile that receives the copy grows while another one is open.
        begin: () => ({ open: null, sizes: null }),
        done(seen) {
          const { activeProfileId: open, profiles } = state();
          if (seen.open === open) return profiles.some(({ id, metadataBytes }) => id !== open && metadataBytes > seen.sizes[id]);
          Object.assign(seen, { open, sizes: Object.fromEntries(profiles.map(({ id, metadataBytes }) => [id, metadataBytes])) });
          return false;
        }
      }]
    },
    {
      id: "copy-paste", group: "Profiles", title: "Copy and paste shortcuts", sample: true, prepare: goHome,
      parts: [select(1), {
        text: () => `Press {Mod+C}, then {Alt+${otherIndex() + 1}} to switch profiles.`,
        begin() {
          lia.copied = false;
          return state().activeProfileId;
        },
        done: (before) => lia.copied && state().activeProfileId !== before,
        lost: (before) => !lia.copied && state().activeProfileId === before && state().selection.size === 0
      }, {
        text: "Press {Mod+V}. Names and icons are copied too, and duplicates are skipped.",
        begin: () => { lia.pasted = false; },
        done: () => lia.pasted
      }]
    },

    // Your data
    {
      id: "export", group: "Your data", title: "Export a backup",
      parts: [{
        text: "In Settings, select Import or export…, then Export beside Everything.",
        begin: () => { lia.exported = false; },
        done: () => lia.exported,
        ring: () => (isShown("#settingsMenu") || isOpen("#dataDialog") ? [] : [find("#settingsButton")])
      }]
    },
    {
      id: "import", group: "Your data", title: "Import a backup",
      parts: [{
        text: () => `${state().profiles.length >= 5 ? "Lia allows 5 profiles, so delete one first. " : ""}In Import or export…, select Export beside One profile. Open it again, select Import, and choose that file.`,
        begin: () => new Set(state().profiles.map(({ id }) => id)),
        done: (before) => state().profiles.some(({ id }) => !before.has(id)),
        ring: () => (isShown("#settingsMenu") || find("dialog[open]") ? [] : [find("#settingsButton")])
      }]
    },
    {
      id: "offline", group: "Your data", title: "Turn online features off",
      parts: [{
        text: "In Settings, turn off Online features. Shortcuts and notes keep working.",
        ...changed(() => state().connectedFeaturesConsent),
        ring: () => (isShown("#settingsMenu") ? [] : [find("#settingsButton")])
      }]
    },
    {
      id: "keys", group: "Your data", title: "Open Help",
      parts: [{ text: "Press {?}.", done: () => isOpen("#keyboardHelpDialog") }]
    },
    {
      id: "first-run", group: "Your data", title: "View first-time setup", setup: true,
      parts: [{ text: "", done: () => true }]
    }
  ];
}
