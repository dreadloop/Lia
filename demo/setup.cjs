// The setup every visitor starts with, as the records Lia itself stores (see
// "Profile and shortcut shape" in docs/DATA_AND_PRIVACY.md). The build writes
// it to setup.json. Everything here is invented sample data.

const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");

const MEDIA = resolve(__dirname, "media");

// Sites the demo knows: [page title, address, icon in demo/media]. Any of
// them gets a name and an icon when a visitor adds it, as every site does in the
// extension. The last three are the ones the tour and Things to try add.
const SITES = {
  maps: ["Maps", "https://www.openstreetmap.org/"],
  weather: ["Weather", "https://www.yr.no/"],
  encyclopedia: ["Wikipedia", "https://www.wikipedia.org/"],
  news: ["News", "https://apnews.com/"],
  books: ["Books", "https://www.gutenberg.org/"],
  music: ["Music", "https://bandcamp.com/"],
  films: ["Films", "https://letterboxd.com/"],
  photos: ["Photos", "https://www.flickr.com/"],
  recipes: ["Recipes", "https://www.seriouseats.com/"],
  sky: ["Night sky", "https://stellarium-web.org/"],
  radio: ["Radio", "https://radio.garden/"],
  archive: ["Archive", "https://archive.org/"],
  birds: ["Birds", "https://www.allaboutbirds.org/"],
  chess: ["Chess", "https://lichess.org/"],
  plants: ["Plants", "https://www.inaturalist.org/"],
  trains: ["Trains", "https://www.seat61.com/"],
  rides: ["Rides", "https://cycle.travel/"],
  words: ["Dictionary", "https://www.wiktionary.org/"],
  parks: ["Parks", "https://www.nps.gov/"],
  poems: ["Poetry", "https://www.poetryfoundation.org/"],
  library: ["Library", "https://openlibrary.org/"]
};

// The page's own shortcuts, in the same form. demo.js opens the first three as
// dialogs.
const PAGE_LINKS = {
  install: ["Install", "https://dreadloop.github.io/Lia/#install"],
  privacy: ["Privacy", "https://dreadloop.github.io/Lia/#privacy"],
  try: ["Try", "https://dreadloop.github.io/Lia/#try"],
  source: ["Source", "https://github.com/dreadloop/Lia"]
};

const DEFAULTS = {
  showLabels: true, columns: 9, rows: 5, bgType: "default", bgVal: "", bgColorHint: "",
  bgTexture: "none", defaultBgTexture: "none", iconSize: 70, labelSize: 14, theme: "auto",
  glassMode: "opaque", labelColorMode: "auto", labelCustomColor: "", labelCustomColorSet: false,
  lastSolidColor: "", lastBgUrl: "", lastGradient: ""
};
const SEARCH = {
  enabled: true, mode: "search", engine: "browser", chatbot: "chatgpt", customSearchName: "",
  customSearchUrl: "", customChatbotName: "", customChatbotUrl: "", x: 2, y: 0, width: 5
};
const NOTES = {
  enabled: false, text: "", colorMode: "default", customColor: "#f2e4b8", textSize: "default",
  x: 0, y: 1, width: 3, height: 3
};

function createSetup() {
  const assets = {};
  const asset = (name) => {
    const bytes = readFileSync(resolve(MEDIA, `${name}.webp`));
    const id = `demo-${name}`;
    assets[`liaProfileAsset:v1:${id}`] = `data:image/webp;base64,${bytes.toString("base64")}`;
    return `lia-asset:v1:${id}:${bytes.length}`;
  };
  const site = (profile, name, x, y) => {
    const [title, url] = SITES[name] || PAGE_LINKS[name];
    return { id: `${profile}-${name}`, title, url, image: asset(name), x, y };
  };
  const monogram = (profile, title, url, monogramColor, x, y, extra = {}) => ({
    id: `${profile}-${title.toLowerCase().replace(/\W+/g, "-")}`,
    title, url, image: "", iconMode: "monogram", monogramColor, ...extra, x, y
  });

  const home = [
    "maps", "weather", "news", "recipes", "photos",
    "books", "music", "plants", "films", "rides",
    "install", "privacy", "source", "try"
  ].map((name, index) => site("home", name, 4 + (index % 5), 1 + Math.floor(index / 5)));

  const evening = ["music", "films", "sky", "books", "chess", "radio", "photos", "recipes"]
    .map((name, index) => site("evening", name, 1 + (index % 4), Math.floor(index / 4)));

  const work = [
    ["MDN", "https://developer.mozilla.org/", "#1f2937", 0, 1],
    ["Can I use", "https://caniuse.com/", "#b45309", 1, 1],
    ["W3C", "https://www.w3.org/", "#1d4ed8", 2, 1],
    ["Git", "https://git-scm.com/", "#c2410c", 3, 1],
    ["Node", "https://nodejs.org/", "#3f7d3a", 0, 2],
    ["Python", "https://www.python.org/", "#2b5b84", 1, 2],
    ["SQLite", "https://www.sqlite.org/", "#0e7490", 2, 2],
    ["Rust", "https://www.rust-lang.org/", "#7c2d12", 3, 2],
    ["Regex", "https://regex101.com/", "#4338ca", 5, 1, { monogramText: "*" }],
    ["Colors", "https://oklch.com/", "#be185d", 6, 1, { monogramText: "◐" }],
    ["Unicode", "https://www.unicode.org/", "#0f766e", 5, 2, { monogramText: "Ü" }],
    ["Icons", "https://lucide.dev/", "#6d28d9", 6, 2, { monogramText: "✦" }],
    ["Status", "https://www.cloudflarestatus.com/", "#15803d", 0, 4, { monogramText: "✓" }],
    ["Clock", "https://time.is/", "#334155", 1, 4],
    ["Units", "https://www.unitconverters.net/", "#a16207", 2, 4, { monogramText: "±" }]
  ].map((row) => monogram("work", ...row));

  const focus = [
    ["Write", "https://hemingwayapp.com/", "✎"],
    ["Listen", "https://musicforprogramming.net/", "♫"],
    ["Read", "https://standardebooks.org/", "☰"],
    ["Breathe", "https://xhalr.com/", "○"],
    ["Moon", "https://science.nasa.gov/moon/", "☾"]
  ].map(([title, url, monogramText], index) => monogram("focus", title, url, "#c7d2fe", 1 + index, 2, {
    monogramText, monogramFill: false
  }));

  const profiles = [
    {
      id: "demo-home", name: "Home", tiles: home,
      settings: { ...DEFAULTS, bgVal: "sorbet", glassMode: "glass", lastGradient: "sorbet" },
      searchWidget: { ...SEARCH },
      notesWidget: {
        ...NOTES, enabled: true, textSize: "large", width: 4,
        text: "Lia is a new tab page with shortcuts, search, and notes.\n\nDrag a shortcut to move it. Drag an edge of this note to resize it. Your changes are saved in this browser.\n\nTo add Lia to your browser, select Install."
      }
    },
    {
      id: "demo-evening", name: "Evening", tiles: evening,
      settings: {
        ...DEFAULTS, columns: 6, rows: 3, bgType: "upload", bgVal: asset("wallpaper"), bgColorHint: "#8a5a7d",
        iconSize: 110, showLabels: false, theme: "dark", glassMode: "glass"
      },
      searchWidget: { ...SEARCH, x: 1, y: 2, width: 4 },
      notesWidget: { ...NOTES, y: 0 }
    },
    {
      id: "demo-work", name: "Work", tiles: work,
      settings: {
        ...DEFAULTS, columns: 11, rows: 5, bgType: "solid", bgVal: "#e7e1d6", bgTexture: "dots", iconSize: 60,
        labelSize: 13, theme: "light", lastSolidColor: "#e7e1d6"
      },
      searchWidget: { ...SEARCH, x: 0, y: 0, width: 7 },
      notesWidget: {
        ...NOTES, enabled: true, colorMode: "yellow", x: 8, y: 0, width: 3, height: 5,
        text: "Before Thursday\n1. trim the release notes\n2. reply to the font question\n3. book the train\n\nIdeas\n– smaller images\n– wider grid"
      }
    },
    {
      id: "demo-focus", name: "Focus", tiles: focus,
      settings: {
        ...DEFAULTS, columns: 7, rows: 4, bgType: "solid", bgVal: "#11131c", bgTexture: "starfield",
        iconSize: 80, theme: "dark", lastSolidColor: "#11131c"
      },
      searchWidget: { ...SEARCH, mode: "chat", chatbot: "claude", x: 1, y: 1, width: 5 },
      notesWidget: { ...NOTES, y: 0 }
    }
  ];

  const index = profiles.map((profile) => ({
    id: profile.id,
    name: profile.name,
    metadataBytes: Buffer.byteLength(JSON.stringify(profile)),
    assetRefs: [...new Set([profile.settings.bgVal, ...profile.tiles.map((tile) => tile.image)]
      .filter((value) => value.startsWith("lia-asset:")))]
  }));
  return {
    "liaProfilesEnabled:v1": true,
    "liaConnectedFeaturesConsent:v1": "accepted",
    "liaOnboardingStatus:v1": "completed",
    "liaProfilesIndex:v3": index,
    "liaActiveProfileId:v1": profiles[0].id,
    ...Object.fromEntries(profiles.map((profile) => [`liaProfile:v2:${profile.id}`, profile])),
    ...assets
  };
}

function createSites() {
  return Object.fromEntries(Object.entries(SITES).map(([icon, [title, url]]) => [new URL(url).hostname, { title, icon }]));
}

module.exports = { createSetup, createSites };
