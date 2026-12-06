// Sample data for `npm run dev:fresh -- --seed`. Development only: it is not
// part of the release package and runs only against a disposable profile.

const HOME_SHORTCUTS = [
  ["Google", "https://www.google.com/", "#1967d2"],
  ["YouTube", "https://www.youtube.com/", "#e00000"],
  ["Wikipedia", "https://www.wikipedia.org/", "#ffffff"],
  ["GitHub", "https://github.com/", "#4a525c"],
  ["Reddit", "https://www.reddit.com/", "#d93a00"],
  ["Gmail", "https://mail.google.com/", "#c5221f"],
  ["Maps", "https://maps.google.com/", "#188038"],
  ["Docs", "https://docs.google.com/", "#1a73e8"],
  ["Hacker News", "https://news.ycombinator.com/", "#ff6600"],
  ["BBC", "https://www.bbc.co.uk/", "#111111"],
  ["Amazon", "https://www.amazon.com/", "#ff9900"],
  ["Netflix", "https://www.netflix.com/", "#b20710"],
  ["Spotify", "https://open.spotify.com/", "#1db954"],
  ["Figma", "https://www.figma.com/", "#a259ff"],
  ["Notion", "https://www.notion.so/", "#111111"],
  ["Weather", "https://weather.com/", "#005986"]
];

const WORK_SHORTCUTS = [
  ["Slack", "https://app.slack.com/", "#4a154b"],
  ["Linear", "https://linear.app/", "#5e6ad2"],
  ["Calendar", "https://calendar.google.com/", "#1a73e8"],
  ["Drive", "https://drive.google.com/", "#188038"]
];

async function waitForLia(page) {
  await page.locator("#controlBar:not(.is-loading)").waitFor();
}

// Accepts online features (so real icons load) and skips onboarding, then
// fills the Default profile with rows of five shortcuts under Search, leaving
// one empty cell for drops. Adds a Work profile and shows Notes left of the
// shortcuts, away from the control bar's default right edge, when it fits.
async function seedLia(page) {
  await waitForLia(page);
  await page.evaluate(() => new Promise((resolve, reject) => {
    chrome.storage.local.set({
      "liaConnectedFeaturesConsent:v1": "accepted",
      "liaOnboardingStatus:v1": "completed"
    }, () => (chrome.runtime.lastError ? reject(chrome.runtime.lastError) : resolve()));
  }));
  await page.reload();
  await waitForLia(page);

  return page.evaluate(async ({ home, work }) => {
    const search = defaultSearchPosition(state.settings);
    const toTiles = (list, emptySlot) => list.map(([title, url, monogramColor], index) => {
      const slot = emptySlot !== undefined && index >= emptySlot ? index + 1 : index;
      return {
        id: crypto.randomUUID(), title, url, monogramColor,
        image: faviconForUrl(new URL(url)),
        x: search.x + (slot % 5), y: search.y + 1 + Math.floor(slot / 5)
      };
    });
    const homeId = state.activeProfileId;
    await saveTiles(toTiles(home, 7));
    renderTiles();

    const notesX = search.x - state.notesWidget.width;
    if (notesX >= 0 && search.y + 1 + state.notesWidget.height <= state.settings.rows) {
      await persistWidgetLayout({ notesWidget: { ...state.notesWidget, enabled: true, x: notesX, y: search.y + 1 } });
      renderNotesWidget();
      renderTiles();
    }

    const workId = crypto.randomUUID();
    await switchProfile(workId, {
      persistProfiles: [{
        id: workId,
        name: "Work",
        tiles: toTiles(work),
        settings: createDefaultSettings(),
        searchWidget: createDefaultSearchWidget(DEFAULT_SETTINGS),
        notesWidget: createDefaultNotesWidget(DEFAULT_SETTINGS)
      }]
    });
    await switchProfile(homeId);

    return {
      profiles: state.profiles.map(({ name }) => name),
      shortcuts: state.tiles.length,
      notes: state.notesWidget.enabled
    };
  }, { home: HOME_SHORTCUTS, work: WORK_SHORTCUTS });
}

module.exports = { seedLia };
