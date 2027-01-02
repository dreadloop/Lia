# Developing Lia

Lia is intentionally a build-free browser extension. Edit the source files,
reload the unpacked extension, and open a fresh tab.

## Requirements

- A desktop Chromium-based browser, such as Chrome, Edge, or Brave, based on
  Chromium 111 or newer. Lia's core styling uses
  `color-mix()`, which establishes this compatibility floor; the JavaScript
  features used by Lia are available in that version or earlier.
- Node.js 22 or newer with npm.
- No build command or runtime dependency installation.
- Playwright's development-only Chromium download for browser automation.
- The standard `zip` and `unzip` command-line tools for release-package tests
  (included in `npm test`) and Chrome Web Store packaging. They are included
  with macOS and common Linux environments.

## Run locally

For a completely fresh disposable Chromium instance with Lia already loaded,
run:

```sh
npm run dev:fresh
```

This uses Playwright's development-only Chromium download and a new temporary
browser profile on every run. Close Chromium or press Ctrl+C to remove that
profile. It does not open or modify Chrome, Edge, Brave, or any personal browser
profile. If Chromium has not been downloaded yet, run
`npx playwright install chromium` once.

To start with sample data instead, run:

```sh
npm run dev:fresh -- --seed
```

This skips onboarding and turns on online features, so real icons load. The
Default profile gets 16 shortcuts in rows of five under Search, with one empty
cell, and Notes to their left when the window is wide enough. A second Work
profile has four shortcuts. The sample data lives in `scripts/dev-seed.cjs`.

1. Open the browser's extensions page.
2. Enable Developer mode.
3. Load this repository root as an unpacked extension.
4. Open a new tab.
5. After edits, reload Lia on the extensions page and use a fresh tab.

Opening `newtab.html` directly is a limited layout/debug convenience. It uses a
`localStorage` fallback but cannot accurately exercise the service worker,
context menus, extension storage synchronization, or manifest permissions.

For changes to online features, begin with a disposable profile whose
`liaConnectedFeaturesConsent:v1` key is absent. Confirm the first render makes
no HTTP(S) requests, both disclosure choices persist before UI commit,
local-only mode blocks every remote path, and revocation cancels active and
queued work. Repeat acceptance and revocation across two Lia tabs and inspect
the network panel for stale requests or commits.

## Icon source

`assets/lia-icon.svg` is the editable source for Lia's Flow mark. After changing
it, run `npm run icons:generate` with the development-only Playwright Chromium
installed. The command regenerates the checked-in `icon16.png`, `icon32.png`,
`icon48.png`, and `icon128.png` used by the manifest and onboarding welcome
screen. The SVG and generator are not included in the release package.

## Starfield pattern

The Starfield background pattern's star layers are data URLs in `styles.css`,
between the `starfield:start` and `starfield:end` markers: one set for light
themes and one for dark, both drawing the same stars.
`scripts/generate-starfield.cjs` writes them from a fixed seed, so edit the
layer settings there and run `npm run starfield:generate` rather than editing
the CSS. The script is not included in the release package.

## Glass grain

The dither tile that keeps Glass blurs from banding is a PNG data URL in
`styles.css`, between the `glass-grain:start` and `glass-grain:end` markers.
`scripts/generate-glass-grain.cjs` writes it from a fixed seed, so edit its
settings and run `npm run grain:generate` rather than editing the CSS. The
script is not included in the release package.

## Web demo

`npm run demo` builds Lia as an ordinary web page and opens it at
`http://localhost:4173/`. The page uses the extension's own files, with a
stand-in for the browser's extension APIs. A new feature needs a task in
`demo/tasks.js`, and a new `chrome.*` call needs an entry in
`demo/extension-shim.js`. See [demo/README.md](../demo/README.md). The demo is
not included in the release package.

The Web demo workflow (`.github/workflows/demo.yml`) builds the demo and publishes
it to GitHub Pages when `main` changes. The repository's Pages source must be set
to GitHub Actions.

## Automated tests

The fast suite uses Node's standard-library test runner and requires no browser:

```sh
npm test
```

`npm run test:unit` runs the same suite. Run `npm run test:syntax` for runtime
and release-script syntax checks, or `npm run test:release` for the packaging
tests alone.

Run coverage for the directly imported policy modules:

```sh
npm run test:coverage
```

Set up the disposable-browser suite once:

```sh
npm ci
npx playwright install chromium
```

Then run the real-extension tests or every automated check:

```sh
npm run test:e2e
npm run test:all
```

Run the non-gating installed-extension startup benchmark separately:

```sh
npm run test:perf
```

The benchmark creates one disposable Chromium profile and synthesizes default
and dense grids, cached and uploaded icons, oversized icons, Full HD and 4K PNG
backgrounds, and two fixed-seed textured 4K JPEG backgrounds. The `realistic`
scenario combines the visible Search and Notes widgets, 63 cached icons (a full
11 by 7 grid minus both widget footprints), an uploaded 4K background, Glass,
and five profiles. It fails if any of those did not render. Synthetic uploaded
icons use Lia's durable storage API and its read-through cache. Setup marks
onboarding complete and declines online features. External HTTP(S) requests are
blocked. Each scenario's setup page closes before its sample loop so another Lia
renderer cannot compete with the measured page or generate its missing caches.
One idle `about:blank` page stays open for the whole run. Without it, navigation
to the first Lia script mark takes about 150 ms instead of about 60 ms, which
inflates the readiness number. The temporary profile is removed afterward.

An in-page performance observer records the atomic view commit and the following
animation-frame opportunity. These timestamps exclude Playwright polling delay.
A frame callback does not prove a paint occurred. The report lists browser
first-paint and first-contentful-paint entries separately; they may be absent in
headless extension pages. It also reports startup stages, atlas use and eligibility
under the production density limits, the background copy selected at readiness,
resource sizes, and long tasks during a bounded poststartup window. Setting the
window to zero can leave paint and long-task entries incomplete. Each
scenario reports its warmup runs under `warmupSamples` and keeps them out of
every statistic. Warmup runs follow a setup page that already loaded Lia, so
they are not a guaranteed cold-compile sample. Missing required startup marks
fail the benchmark rather than silently producing invalid stage timings.

Background scenarios normally prepare Lia's display-sized cached copy and measure
subsequent tab loads. Missing-copy mode deletes generated copies before every
sample while retaining the original image, so all samples measure that first-use
path. Ordinary application startup still decides when to generate the new copy.
The JPEG fixtures retain their source MIME type when preparing cached copies.

Timing varies by machine. Use paired before/after runs with identical options
instead of treating these numbers as CI thresholds. The default is seven
measured runs and one warmup. The report sets p95 to null below 20 measured
samples because a short run cannot describe tail latency reliably.

| Environment variable | Purpose and default |
| --- | --- |
| `LIA_PERF_RUNS`, `LIA_PERF_WARMUPS` | Measured samples (7) and warmups (1). |
| `LIA_PERF_SCENARIOS` | Comma-separated scenario IDs; default is every scenario. Unknown IDs fail. |
| `LIA_PERF_MISSING_DERIVATIVE=1` | Remove generated background copies before every navigation. |
| `LIA_PERF_COLD_ATLAS=1` | Remove generated icon atlases before every navigation. |
| `LIA_EXPECT_ATLAS=0` | Disable the warm-atlas expectation for experiments that omit atlas generation. |
| `LIA_PERF_HEADFUL=1` | Use visible Chromium. Default is headless. |
| `LIA_PERF_NEWTAB=1` | Navigate through `chrome://newtab` and its extension override. Default uses the extension URL. |
| `LIA_PERF_DPR` | Device scale factor, between 1 and 4; default is 1. Use 2 for Retina measurements. |
| `LIA_PERF_CPU_SLOWDOWN` | Chromium CPU slowdown, between 1 and 20; default is 1. |
| `LIA_PERF_WIDTH`, `LIA_PERF_HEIGHT` | Viewport dimensions; default is 1280 by 720. |
| `LIA_PERF_POST_STARTUP_MS` | Observation window after the next-frame opportunity; default is 500 ms. Zero skips the additional wait. |
| `LIA_PERF_OUTPUT` | Optional local JSON output path; default is standard output. |
| `LIA_EXTENSION_PATH` | Optional alternate extension checkout for paired comparisons. |

For example, compare both textured JPEGs at Retina resolution through actual
new-tab navigation, first with a prepared copy and then without one:

```sh
env LIA_PERF_SCENARIOS=four-k-textured-jpeg,four-k-textured-jpeg-ridges \
  LIA_PERF_DPR=2 LIA_PERF_HEADFUL=1 LIA_PERF_NEWTAB=1 \
  LIA_PERF_RUNS=25 npm run test:perf

env LIA_PERF_SCENARIOS=four-k-textured-jpeg,four-k-textured-jpeg-ridges \
  LIA_PERF_DPR=2 LIA_PERF_HEADFUL=1 LIA_PERF_NEWTAB=1 \
  LIA_PERF_RUNS=25 LIA_PERF_MISSING_DERIVATIVE=1 npm run test:perf
```

For atlas-sensitive changes, verify both a cold cache (ordinary individual
icons followed by idle atlas generation) and a warm reload. Confirm that the
warm view reports `iconAtlasActive: true`, every icon appears in the atomic
frame, refreshes remain authoritative, and a corrupt or missing atlas falls
back without deleting source icons.

Playwright loads the unpacked extension into a new temporary Chromium profile
for each test. External HTTP(S) requests are blocked, and the profile is removed
afterward, so tests never depend on or modify personal browsing data.

The fast suite discovers every `tests/*.test.cjs` file automatically, so new
files need no registration. Files are named after the feature or module they
cover: `tests/search-policy.test.cjs` covers `search-policy.js`, and
`tests/notes-persistence.test.cjs` covers Notes saves. To find coverage for an
area, search `tests/` for its feature name or for the `app.js` function it
exercises. These suites are good starting points:

| Test file | Primary contract |
| --- | --- |
| `state-transaction.test.cjs` | The shared persist-before-commit helper |
| `settings-persistence.test.cjs` | Settings persist before commit and roll back after a failed write |
| `storage-sync.test.cjs` | Same-page notification filtering while changes from other tabs still apply |
| `profile-storage.test.cjs` | Cross-tab write baselines, conflict rejection, and configuration-replacement snapshots |
| `profile-switch.test.cjs` | Failed, superseded, and re-selected switches, and the atomic view commit |
| `startup-orchestration.test.cjs` | Startup reads, ordering, failure isolation, and the stale hot-mirror fallback |
| `notes-persistence.test.cjs` | Notes drafts, silent retry, and failed-save recovery |
| `search-policy.test.cjs` | Search providers, sanitation, and rectangular occupancy and relocation |
| `duplicate-placement.test.cjs` | Nearest free cell for a duplicated shortcut: tie-breaking, widget footprints, and a full grid |
| `widget-resize.test.cjs` | Widget size bounds, growth direction, sliding the other widget, edge-drag resizes that push or move the other widget and stop only when nothing fits, and nearest-cell shortcut moves (shared with grid shrinks and turning a widget on) |
| `widget-layout-undo.test.cjs` | Layout snapshots for widget move, resize, and grid-shrink Undo: what counts as a change, side-effect counts, and restoring positions without other fields |
| `import-export.test.cjs` | Export version 2, asset deduplication, and transfer limits |
| `icon-pipeline.test.cjs` | Remote-icon limits and cache-maintenance protections |
| `docs-file-maps.test.cjs` | The runtime-file tables in `AGENTS.md` and `ARCHITECTURE.md` |

Some tests execute pure modules. Others assert against production source to
protect orchestration that is not yet separated from the DOM. Follow the test
rules in [AGENTS.md](../AGENTS.md#writing-tests). When refactoring, never make
a test pass by duplicating production policy in the fixture.

`tests/e2e/background-derivative.spec.cjs` checks real JPEG, PNG, and WebP
uploads, transparency, durable originals, legacy cache replacement and retry,
rejected-file cleanup, cached remote provenance, oversized JPEG copies, and
profile switches during encoding.

`tests/e2e/empty-profile-hint.spec.cjs` checks empty startup, atomic hint rendering,
shortcut add/delete/Undo, widget overlap during moves and fixed positioning, installation-local
and cross-tab dismissal, failed-write retry, keyboard dismissal, and plus hover
with auto-hidden controls. Existing scenarios opt into explicit shortcut fixtures
when they need saved shortcuts.

`tests/e2e/grid-resize-undo.spec.cjs` checks Undo after a grid shrink: it restores
the grid size and positions but not other edits, merges consecutive slider key
presses (including a step back up), returns focus to the Settings button, offers
nothing when only empty cells go, and refuses once another tab changed the layout.

`tests/e2e/link-drop.spec.cjs` checks page-link title and URL handling, persistence,
invalid links, occupied and widget targets, text-field drops, drags that start in a
flyout, preview cleanup, and failed writes.

`tests/e2e/profiles-menu.spec.cjs` checks profile row drag-reorder (the preview,
stored and rendered order, Escape, a release away from the menu, a failed save, a
change from another tab, and scrolling a short menu) and keyboard rename: Escape cancels without closing
the menu, composing Enter is ignored, Enter saves, and focus returns to the rename
button. IME composition is simulated with synthetic key events.

`tests/e2e/profile-reselect.spec.cjs` checks that re-selecting the visible profile
(menu row or Option/Alt + number) cancels a pending switch, both during its preload
and after it wrote the stored selection but before its view commit. It asserts the
view, stored active ID, hot record, and the reloaded page all name the visible
profile, and that re-selecting with no pending switch writes nothing.

`tests/e2e/profile-storage-integrity.spec.cjs` checks that renaming the stored-active
profile from a tab with a deferred refresh survives a fresh load (index, record, and
hot mirror agree), that startup ignores a stale mirror, and that a damaged inactive
record is reported by configuration export and by selecting it.

`tests/e2e/control-bar-menus.spec.cjs` checks that Tab enters each open flyout (Settings,
Profiles with profiles on, Widgets) from its button and leaves to the next bar control
or the first shortcut, that Shift+Tab walks back, that opening never moves focus, and
that the auto-hidden bar stays revealed. It also checks that dialogs opened by keyboard
(shortcut details, Add and bulk add, Import or export and Import, profile delete,
Search and Notes settings) return focus to their opener or the flyout's bar button
after Escape, and that pointer-opened dialogs still blur it.

`tests/e2e/dialog-focus.spec.cjs` checks the online-features dialog: opened from the
Settings switch by keyboard, it returns focus to the Settings button after Escape and
after each of its buttons; opened by pointer, it releases focus; and opened by a
keyboard search submit, it returns focus to the search field. Its focus table
opens every dialog, by keyboard where one exists, and checks that it starts on
the dialog itself, its text field, or a confirm's safe choice, never Close; a
dialog missing from the table fails the test.

`tests/e2e/default-background.spec.cjs` checks the gradient presets across
Auto/Light/Dark, contrasting labels, preset choice by pointer and arrow keys,
independent Gradient/Solid color pattern selections (including reload and
failed-save rollback), solid/upload transitions, the startup canvas, and atomic
profile switches.

`tests/e2e/shortcut-duplicate.spec.cjs` checks that Duplicate saves the copy
in the free cell nearest the original rather than the first free cell, that
the copy slides out of the original above other shortcuts but not with reduced
motion, and that a full grid shows the grid-full message and saves nothing.
With unsaved edits it checks that Duplicate reads Save new without moving the
action row, that the new shortcut takes the edits and a newly uploaded icon,
that the original keeps its saved fields, and that an invalid URL keeps the
editor open. It also checks that clearing or pasting the icon URL updates the
labels, that input Save would store unchanged is no edit, and that Save new
survives the original's deletion during an upload.
`tests/e2e/shortcut-copy.spec.cjs` checks the same for Save to, and that a
Save to that stores nothing keeps the editor open with its edits.
`tests/e2e/shortcut-editor.spec.cjs` checks, with a second tab, that an editor
whose shortcut is deleted there becomes an Add that brings it back with the edits,
and edits it again if the shortcut comes back.

`tests/e2e/messages.spec.cjs` checks where Lia's messages appear (under a field,
in the open dialog or menu, or as a notification), that failures stay until
closed, stack to three, and never repeat, that Escape closes one notification
at a time after menus and selections, that Change grid size opens the
setting, and the import confirmation, including Export first and every way to
cancel. The shared fixture fails any browser test in which Lia opens a native
`alert` or `confirm`.

`tests/e2e/new-shortcut-reveal.spec.cjs` checks that on a grid larger than
the window, the Add dialog and bulk add scroll the board to show the shortcut
they add.

`tests/e2e/shortcut-undo-assets.spec.cjs` checks shared uploaded icons across
two tabs, durable Undo restoration after cache removal, failed-write retry,
cleanup once a closed Undo ends, both storage-lock orderings, and queued cancellation.

`tests/e2e/profile-asset-cleanup.spec.cjs` deletes shortcuts with uploaded icons,
closes the page before idle cleanup can run, and checks that the next startup
removes the unused upload and clears the cleanup list while referenced uploads
survive.

`tests/e2e/search-submit.spec.cjs` checks Cmd/Ctrl+Enter in both modes, the
submit button's visibility, name, plain click, Cmd-click, and middle-click, background
tab destinations and activity, focus and draft retention, ignored composition
and repeat events, and tab-creation failure recovery. Windows/Linux platform
values are simulated; these checks do not replace native OS or IME testing.

The other browser tests are split by feature, for example
`startup-and-consent.spec.cjs`, `search-widget.spec.cjs`,
`shortcut-drag.spec.cjs`, `profiles.spec.cjs`, and `import-export.spec.cjs`.
The `demo-*.spec.cjs` tests run the web demo as an ordinary page, set up in
`demo-fixtures.cjs`. Every other browser test shares the disposable-browser
setup in `fixtures.cjs`;
`page-helpers.cjs` holds common page actions such as revealing the control bar
and adding a shortcut. Playwright runs test files in parallel and the tests in
each file in order, so keep files to one feature: one very large file runs in
a single worker and sets the length of the whole run.
Keep this suite focused on high-value user journeys rather than duplicating
every fast policy test in a browser.

Browser tests run while other browsers compete for the CPU, so a test must not
rely on the page keeping pace with real time. Focus inside a notification
before working around it, because its own timer can close it mid-test. To
catch a short slide midway, stretch the element's `transition-duration` before
it starts, because a loaded page can finish a 140ms transition before its
`transitionrun` event arrives. Poll for state that settles on its own, such as
a new tab's address. Split a test that does many independent rounds, so each
round gets the full 30 seconds. To reproduce a suspected flake, run it with
`--repeat-each` while a full `npm run test:e2e` runs beside it; busy-loop CPU
load alone did not trigger the failures fixed this way.

The Tests workflow (`.github/workflows/test.yml`) runs every check in the release
gate (`npm run release:check`) on GitHub Actions. It runs for each pull request
and each `v*` tag. The Nightly workflow runs it for `main` once a night if the
latest commit has not been tested. Pushes to `main` do not start it. To test
`main` sooner, start it from the repository's Actions tab (`gh workflow run
Tests`). It does not replace running `npm run test:all` locally before a change
is done.

One job runs everything except the browser tests, which are split across three
more. On CI, Playwright uses two workers, because six timed out on a two-core
runner, and retries a failed browser test once. A test that passes only on the
retry is reported as flaky; check the run's flaky list before publishing a
release, and fix any test that keeps appearing there. Local runs never retry.
The workflow retains Playwright screenshots and traces for 14 days when a
browser test fails.

Coverage percentages currently describe only directly imported policy modules.
Functions evaluated from `app.js` and real-browser execution are not included,
so do not present the aggregate percentage as whole-application coverage.

## Manual smoke test

Automation covers the most common paths, but it does not replace visual,
accessibility, real-network, service-worker lifecycle, or installed-browser
checks. Run the relevant subset after every change and the whole list before
release. Use a disposable browser (`npm run dev:fresh`, or a Playwright script
based on `tests/e2e/fixtures.cjs`), never a personal profile. Record the
Chromium version and list any checks you could not perform:

- Fresh install creates one **Default** profile without shortcuts. The empty-profile
  tip appears with the initial grid. Add and delete a shortcut, then Undo; the tip
  follows whether the profile is empty. Move Search off its default row and confirm
  the tip stays fixed. Move Search or Notes over its central cells to hide it.
  Hover the inline plus to highlight Add shortcut and reveal auto-hidden controls.
  Dismiss the tip with the pointer and keyboard, then check reload, another profile,
  and another tab. A failed dismissal write must keep the tip and allow retry.
  Check light/dark themes, Glass/Opaque, wallpapers, and narrow grids.
- In quick setup, choose a search engine, toggle Search off and on, and go Back
  and forward. Confirm the choice survives, saves on Continue, and remains after
  reload. Check both themes and keyboard access. Local-only setup must retain
  the engine without enabling searches; importing must keep the saved provider.
- On the last setup screen, select Take the tour and do each step. Repeat with
  Search off, with Notes on and Search off, and after adding one site only, and
  confirm the count matches the steps shown. Check a narrow window, a control bar
  at the bottom, and Auto-hide control bar.
- Existing data loads with shortcuts, labels, icons, and background appearing
  together on the first grid render.
- Add a bare hostname and confirm it becomes HTTPS.
- Save `HTTP://EX.COM`, `//ex.com`, and `bücher.de` in the editor and reopen
  each: the editor shows `http://ex.com/`, `https://ex.com/`, and
  `https://bücher.de/`. Save an address with a username and password and
  confirm no title suggestion or icon request carries them.
- Add, edit, duplicate, delete, undo a deletion, move, and swap shortcuts.
  Move and swap using both the icon and three-dot button. Confirm a click or
  keyboard activation still opens shortcut details, and Escape cancels a drag
  without opening details on release. Swap two shortcuts on opposite sides of
  Search and of Notes, and drop one on Notes so it slides home; each sliding
  shortcut stays in view over the widget and lands under nothing.
- With a grid larger than the window, hold a shortcut, a selected group,
  Search, and Notes near each window edge. Confirm the board scrolls that way,
  faster nearer the edge, that the held item stays under the pointer while its
  glowing target and any amber previews follow the board, and that scrolling
  stops at the grid's edge, on moving away, on release, and on Escape. Pick up
  a shortcut next to an edge and move it along that edge: nothing scrolls
  until you move toward the edge. Switch to another tab mid-drag, release there, and
  come back: the drag has ended and the board holds still. Hold the selection
  chord and drag a box to the bottom edge: the board scrolls and the box keeps
  growing until you release.
- Hold Cmd+Option (Ctrl+Alt) and select shortcuts by clicking, by a box, and by
  a Shift box. Release the keys and confirm only selected shortcuts keep a
  check. With the keys held, click empty space and confirm the selection ends,
  then repeat with Shift and confirm it stays. Drag the group onto
  other shortcuts, off the grid, and onto Search;
  delete it with Delete and the bar, then Undo. Confirm a plain click ends the
  selection and still opens the site, and that with nothing selected every
  click, Cmd/Shift/Option-click, drag, and pan works as before. On Windows or
  Linux, type AltGr characters into Search and Notes and confirm no circles
  appear. Check all four theme and Glass combinations over a busy wallpaper.
- From a new tab, use only the keyboard: Tab into the page, reach the grid, open a
  shortcut's details, and move a shortcut onto another one, a selected group,
  Search, Notes, and a profile. Press the arrows quickly and hold one down. Check
  the ring and the held item in all four theme and Glass combinations, with
  reduced motion, and on a grid larger than the window. Repeat with VoiceOver or
  NVDA (in focus mode) and confirm each step is spoken.
- Select a few shortcuts and select Open, by pointer and by keyboard. Confirm
  the tabs open in reading order right after Lia, in the background, and that
  the selection and focus stay. Select 11 and confirm Cancel opens nothing.
  Shift-click Open and confirm one new window opens with the tabs in order.
- With two or more profiles, copy one shortcut from the editor and a selected
  group from the bar into another profile, using both pointer and keyboard.
  Include a duplicate URL, a destination with too little room, and an uploaded
  icon; delete the original and confirm the copy's icon survives in the other
  profile. Escape in the menu must keep the editor open and the selection.
- Select shortcuts, including one with an uploaded icon, and press Cmd+C
  (Ctrl+C). Paste the clipboard into a text editor and confirm one URL per
  line. Press Cmd+V (Ctrl+V) on the page in another profile and in a second
  window, and confirm names and icons. Paste links copied from another app,
  text that is not all links, duplicates, and more links than empty cells.
  Confirm Search, Notes, and the editor fields still copy and paste text, and
  the Edit menu's Copy and Paste behave like the keys.
- Paste several links next to a selected shortcut, then add one shortcut with
  each other add path. Each new shortcut shows a dot before its label, in both
  themes, Glass and Opaque, on light and dark wallpapers, with a long title,
  and with labels hidden; the selected shortcut shows none. Wait a second, open
  a second tab (no dots), then reload the first (no dots). Drag, edit,
  chord-select, open, and right-click a new shortcut, and open the menu on one
  with the menu key; each dot disappears at once. Copy to another profile,
  switch there, and confirm the copies' dots. Wait a second, switch away and
  back, and confirm they are gone.
- Shrink the grid, resize Notes and Search into shortcuts, drop a widget and a
  selected group onto shortcuts, and turn Search and Notes on over shortcuts.
  Each shortcut Lia moved shows an amber dot where the blue one sits, in both
  themes, with a long title, and with labels hidden; the dragged group and a
  plain swap show none. Undo removes only that action's dots. Touch a marked
  shortcut the ways that clear a blue dot; its dot goes. A second tab, a
  reload, and a switch to another profile and back show no amber dots.
- Duplicate a shortcut with an uploaded icon and open the profile in two tabs.
  Delete one copy in each tab, keep the second Undo focused, and dismiss the
  first Undo. Restore the second shortcut and reload; its icon must survive.
- Refresh favicon and image URL icons with the button on the editor preview's
  corner. Confirm the preview has no hover overlay, the spinner, success
  checkmark, retained icon and blocked glyph on failure, immediate retry, and
  no button for local images.
- In the shortcut editor's Image field and the Image background field, add an
  image by Cmd/Ctrl+V, by right-click **Paste**, by dropping a file, and with
  **Choose…**. Copy images from a screenshot, a web page, and a file manager.
  Confirm typing cannot change a local image, pasted URL text replaces it,
  other text and unsupported files show an error under the field without
  changing the image, the chip shows a thumbnail and the same dimensions
  before and after a reload, the × clears it, and a cleared background URL does not
  return after switching background types. Drop a file just outside the field;
  Lia must stay open.
- Select Monogram in the shortcut editor. Confirm the preview's corner button
  shows the palette glyph; clicking it or pressing Enter opens the native color
  picker, and pressing it again closes the picker. The Settings background and
  label colors and the Notes custom color close the same way on a second press.
  Repeat with Favicon selected while its fallback is visible, including offline
  mode. After a failed favicon download, a refresh button appears on the left
  corner; a successful retry replaces the letter and leaves one refresh button. No extra color row should appear. Save a custom color, reload, change
  icon sources, and return to Monogram; the color must persist. Cancel and failed
  saves must leave the committed icon unchanged. Check pale and dark fills in
  both themes, and confirm a visible favicon still offers refresh.
- In Monogram mode, type two letters in **Characters**, then a third; it
  replaces the second, and case stays as typed. An emoji replaces both, and the
  empty box shows the automatic letter in gray. Compare GH, WW, il, gp, and a
  lone g with a single capital on the grid at the smallest and largest icon
  sizes. Turn **Fill** off and check that the color button hides, emoji grow,
  and letters take the label color and shadow on light, dark, and photo
  backgrounds. Switch to Favicon offline and confirm the fallback uses the same
  text and fill.
- Try an unsupported scheme and a drop outside the grid; both are rejected
  without corrupting the current state.
- Drag a page link, bookmark, and address-bar site icon onto empty, occupied,
  Search, Notes, and outside-grid targets. Only an empty cell accepts the link.
- In Add multiple shortcuts, paste a list with valid, invalid, and repeated
  addresses and more than the grid can hold. Check each row's reason, correct one,
  remove one, and add the rest. Check the same by keyboard only.
- Change every appearance and layout control, reload, and confirm persistence.
  For labels, verify Automatic against light and dark solid backgrounds, then
  verify White, Black, and retained Custom colors.
- Exercise gradient, solid/pattern, remote, and uploaded backgrounds. Check each
  gradient preset's soft color patches for visible banding and its swatch in
  Light, Dark, and Auto, including OS scheme changes, texture overlays, grid
  panning, window resizing, moving between displays, arrow-key swatch
  selection, and switching back from an image. Confirm the loading canvas shows
  only the preset's base color until the complete view appears.
- Enable profiles; add, rename, reorder, duplicate, rapidly switch, and delete.
  The settings panel's first heading should name the active profile after each
  rename and switch, shorten a long name with an ellipsis, and read Profile with
  profiles off.
- Edit the same profile in two tabs concurrently; a stale save must report a
  conflict and refresh without discarding the other tab's change. Retry the edit.
- Type Notes and immediately export or duplicate the active profile; the result
  must include the draft. A failed Notes save must prevent the export.
- Confirm the fifth profile is the maximum and the final profile cannot be
  deleted.
- With profiles on, verify Option/Alt + 1–5 selects profiles in menu order,
  and the keys do nothing while typing, while a dialog is open, and while
  profiles are turned off.
- Add a page through the context menu, including while another profile was
  active.
- Fill the grid and confirm the context-menu item is greyed out and reads
  "Add page to Lia (grid is full)". Free a cell, switch profiles, or resize the
  grid and confirm it returns to "Add page to Lia".
- Open each active mode's quick-provider menu by selecting its icon again;
  verify keyboard navigation and dismissal, draft retention, configured custom
  entries, persisted selection, and submissions replacing the current tab.
- In both search and chatbot modes, press Cmd+Enter on macOS or Ctrl+Enter on
  Windows/Linux. Verify exactly one background tab opens, Lia keeps focus and
  the draft, and ordinary Enter still replaces Lia. Repeat with Browser default,
  with online features on and off, and confirm the browser's own engine runs
  the search in Chrome and in Brave. Check held-key repeats,
  composition Enter, failed provider saves, and failed tab creation.
- Type in the search bar and verify the arrow button appears, is named for the
  active mode and provider, and is hidden again when the input is cleared.
  Click it, Cmd/Ctrl-click it, and middle-click it; only the plain click
  replaces Lia.
- Press `/` from the idle page and verify it focuses visible search without
  entering a character. Verify it remains ordinary text while typing and does
  nothing with a menu/dialog open, during either drag type, or while search is
  hidden.
- Configure custom search and chatbot URLs. Verify `%s` replacement, automatic
  hostname-based names, editable names, HTTPS/credential/placeholder rejection,
  retention while a built-in is selected, reload persistence, and import/export.
- Switch to chatbot mode without losing a draft, confirm a pointer activation
  immediately returns focus to the input, then submit through ChatGPT, Claude,
  Grok, and Perplexity. Verify current-tab replacement, test Claude and Grok
  while signed in, and confirm Claude leaves its prompt ready to review and
  send.
- Configure, reset, hide, restore, and drag search. Cover empty, overlapping,
  shortcut-occupied, and out-of-grid drops, plus grids below five columns.
  While dragging Search, Notes, or a selected group over shortcuts, they slide
  into the cells the dragged item leaves, with the amber dot, and slide back
  when you move off or press Escape. Releasing must not slide them home and
  back. With reduced motion they jump instead of sliding.
- Drag the sliders in both directions. Confirm the board shows the new size
  while you hold it, with no edge, the size pill at its top, a slot in
  each empty cell, shortcuts and widgets in the cells they will take, and the
  amber dot only on shortcuts that change cells. A size too small leaves the
  board in place and dims it, shows a soft red tray of the requested size
  behind it with no hard line, and the pill reads **Too small**. Drag a
  shortcut, a group, Search, and Notes: slots show for each, the dragged
  item's own cell shows a slot, a shortcut or group member lands on a glowing
  slot where its icon will sit (also with labels hidden), Search on a glowing
  bar and Notes on a glowing card exactly where each will land, with labels
  showing and hidden, and dragging outside the grid dims the held item. Widen past the window with Settings open:
  the size pill stays in view, clear of the menu. Switch away from the window
  while holding a slider: the preview ends and the slider goes back.
  Releasing must not move anything; leaving the slider at its old value or
  moving focus away puts the board back. The status line matches what moves,
  invalid sizes show the red tray and revert, and valid sizes persist on
  release. Shrink so shortcuts move; each lands on the nearest empty cell,
  including any a widget covers as it slides inward. Then select **Undo**; the
  old size and positions return. Press an arrow key several times on a focused
  slider, each press within five seconds of the last; focus stays on it, and
  one **Undo** reverts every step.
- With Notes enabled, verify one transient save failure retries silently after
  one second, including typing and a profile switch during the delay. Two
  failures show the error; quota and size failures show it immediately.
  Verify a failed save retains the draft through theme
  changes and resizing, shows **Not saved**, and succeeds through **Retry**.
  Check that a failed widget move restores its committed position.
- In Search and Notes settings, step the size up and down with the mouse and
  the keyboard. The widgets behind the dialog preview each step, and moved
  shortcuts sit in their new cells with the amber dot. Verify a size blocked by the grid edge,
  a full grid, or an other widget that can't slide disables its button and
  says why. Verify that growing into the other widget with no open side slides
  it, shows the slide behind the dialog and in the status line, and Cancel puts it back.
  Verify that a widget beside completely empty rows or columns grows into them
  before moving shortcuts. Verify that holding Enter on a stepper stops at its
  limit. Cancel restores the widget and its shortcuts; Save persists the size
  and survives a reload. The steppers sit in one row of capsules, and a
  button at its limit dims its glyph but keeps a full focus ring. With no
  message there is no blank band above the buttons, and a message grows the
  dialog downward without moving the steppers. Check the Search placeholder at width 4 with
  the smallest icon size: "Search the web" for Browser default, and the
  shortened provider name for a long custom provider.
- In Notes settings, switch between Auto, Yellow, and Custom. Verify the
  appearance previews immediately, including custom color input. Verify the
  custom color survives switching, Cancel and Escape restore the saved appearance, and text
  survives every appearance change. Check Auto in Light, Dark, and Auto themes over
  bright, dark, and detailed backgrounds, with both Style choices. Verify
  Yellow is pale butter in light and a warmer sticky-note yellow in dark while Custom keeps its chosen
  color, and every background has the same outline. Clicking into Notes or Search
  shows the same soft focus line. Both stay solid in either style, and a failed
  Style save restores Notes too. Auto Notes must match Search in every combination.
  Verify Glass and Opaque have matching outlines and shadows on the control
  bar, Search, Auto Notes, menus, and dialogs. Control-bar buttons should stand
  out from the bar by about the same amount in either Style, and the button for
  an open flyout should keep its accent tint after the pointer leaves it.
  Check placeholder, settings handle, focus, and **Not saved** / **Retry** contrast.
- In a disposable profile, pause image processing and verify repeated shortcut
  Save submissions produce one shortcut; closing the editor cancels pending
  processing. Background uploads must not apply after a profile switch or
  overwrite a more recent file selection.
- Queue several context-menu additions before opening Lia. Verify every
  addition survives reload, including titles containing emoji.
- Queue a profile refresh or switch, hide the tab before its frame commits,
  and verify subsequent saves finish; restore the tab and check its complete view.
  Automated regressions suspend frame callbacks and control visibility explicitly.
- Export and re-import one profile.
- Export a full configuration, change data, and import it. Check the
  counts, select **Export first**, then **Replace everything**, and compare the
  restored state.
- Save an invalid link in the shortcut editor, add to a full grid, and import
  a file that is not a Lia export. Each message appears in Lia's own style beside
  what caused it, in both themes, with every button in view in a short window.
- Open two Lia tabs, change data in one, and confirm the other synchronizes.
- Test remote images online, then open a new tab offline and confirm cached
  content behaves as documented.
- Inspect the browser console for uncaught errors and check keyboard focus,
  Escape dismissal, labels, and status messages in dialogs.
- At the browser's minimum window width, use 125% and 150% page zoom. Check
  Settings, Widgets, and Profiles with each control-bar position. Menus must
  remain within the viewport, leave their bar buttons clickable, and scroll
  to their final controls. Resize with a menu open and check its layout again.
- Enable control-bar auto-hide at each edge. Reveal it with the pointer, then
  switch windows without moving the pointer. The bar must hide. Open a
  control-bar menu and switch windows or macOS Spaces; the menu and bar must
  stay visible and the menu must close normally on return. Return to Lia and
  check pointer reveal and keyboard access.
  Check that the reveal zone covers the full revealed bar with a 16 px
  margin and extends to the screen edge. Check both ends and the inner edge,
  with Profiles on and off and in a narrow window. Hovering the revealed bar
  must keep it open outside that zone.
  Focus the browser address bar, then move the pointer to the selected edge
  without clicking the page. The bar must reveal while the address bar retains
  focus. Repeat with auto-hide off; the bar and open menu must remain visible.
  Click a control-bar button, close its menu, move away, then switch windows
  or macOS Spaces and return with the cursor away from the edge. The bar must
  stay hidden. Switch back to Lia and move straight into the reveal zone; the
  bar must reveal. Drag a shortcut, Search, and Notes across and past the
  selected edge; the bar must stay hidden until the next move after the drop.
  Open each control-bar menu and the search provider menu, then start a drag;
  the menu must close once the pointer moves.

Use disposable browser-profile data for destructive import and recovery tests.

## Change-impact guide

| Area | Main implementation | Also inspect |
| --- | --- | --- |
| Manifest or permissions | `manifest.json` | `background.js`, data/privacy docs |
| Page structure or accessibility | `newtab.html` | `styles.css`, DOM queries in `app.js` |
| Shortcut CRUD and drag | `app.js` | URL/state tests, storage limits |
| Profiles and recovery | `app.js` | import/export, storage sync, `AGENTS.md` |
| Context-menu add | `background.js`, `app.js` | manifest and context-menu tests |
| URL rules | `url-policy.js` | all entry points and URL tests |
| Page titles | `title-policy.js`, `app.js` | online-features check and `fetchRemote` in `fetchPageTitle`, editor autofill and link drops, `tests/title-reader.test.cjs` |
| Search widget | `search-policy.js`, `app.js` | profile storage, rectangular occupancy, imports, accessibility |
| Notes widget | `widget-layout-policy.js`, `app.js` | Search occupancy, draft and retry saves, appearance previews, imports, `tests/notes-persistence.test.cjs` |
| Shortcut selection | `tile-selection-policy.js`, `app.js`, `newtab.html`, `styles.css` | tile drag, delete and Undo, layout Undo, cross-tab sync, `tests/e2e/shortcut-selection.spec.cjs`, `tests/e2e/shortcut-open.spec.cjs` |
| Keyboard on the grid | `grid-keyboard-policy.js`, `app.js`, `newtab.html`, `styles.css` | every drag, move previews, Undo, profile reorder, the Help sheet, the web demo's task, `tests/grid-keyboard-policy.test.cjs`, `tests/e2e/grid-keyboard.spec.cjs` |
| Copy to another profile | `shortcut-copy-policy.js`, `app.js`, `newtab.html`, `styles.css` | context-menu writes to inactive profiles, asset cleanup, cross-tab conflicts, `tests/e2e/shortcut-copy.spec.cjs` |
| Copy and paste | `shortcut-copy-policy.js`, `app.js` | selection keys, bulk add, active-profile saves, asset cleanup, `tests/e2e/shortcut-paste.spec.cjs` |
| Add multiple shortcuts | `bulk-add-policy.js`, `app.js`, `newtab.html`, `styles.css` | address checks shared with the tour and the editor, the icon queue, cross-tab refreshes, the Add dialog's return and focus, the web demo's task, `tests/bulk-add.test.cjs`, `tests/e2e/bulk-add.spec.cjs` |
| New shortcut marks | `new-shortcut-policy.js`, `app.js`, `styles.css`, `newtab.html` | every add path, Undo, imports, tile drag and selection, cross-tab sync, `tests/e2e/new-shortcut-mark.spec.cjs` |
| Messages and notifications | `app.js`, `newtab.html`, `styles.css` | every dialog and menu that reports a problem, the notification stack, `tests/e2e/messages.spec.cjs` |
| Move previews | `app.js`, `styles.css` | Search, Notes, and group drags, widget size drafts, grid slider scrub and release, cancel and failed saves, `tests/e2e/move-preview.spec.cjs` |
| Widget edge resize | `widget-layout-policy.js`, `app.js`, `styles.css`, `newtab.html` | the resize cursor, and no edge cursor during other drags and selection, pushing and moving the other widget (corner pushes, moves over shortcuts, dragging back), Undo and Cmd+Z, Escape and blur cancels, a release after another tab changed the layout, auto-scroll, the settings Size controls, the settings buttons' click areas, `tests/e2e/widget-edge-resize.spec.cjs` |
| Moved shortcut marks | `widget-layout-policy.js`, `app.js`, `styles.css`, `newtab.html` | grid resize, widget resize and drop, Search and Notes toggles, group drop, Undo, `tests/moved-shortcut-marks.test.cjs`, `tests/e2e/moved-shortcut-mark.spec.cjs` |
| Keys and hidden gestures | `app.js`, `keyboard-help-policy.js` | the Help and keyboard shortcuts section of `docs/USER_GUIDE.md`, `tests/keyboard-help.test.cjs`, `tests/e2e/keyboard-help.spec.cjs` |
| Tour | `tour-policy.js`, `app.js`, `newtab.html`, `styles.css` | onboarding, tile and group drags, widget resize, the selection bar and notification stack, control flyouts, control bar auto-hide, `tests/tour-policy.test.cjs`, `tests/e2e/tour.spec.cjs` |
| Link drop | `link-drop-policy.js`, `app.js` | text-field and control-bar exclusions, drop preview, title lookup consent, `tests/e2e/link-drop.spec.cjs` |
| Label colors | `label-color-policy.js`, `app.js` | profile settings, backgrounds, imports, appearance changes |
| Theme | `theme-policy.js`, `app.js`, `styles.css` | per-profile settings persistence, label colors, imports, cross-tab sync |
| Glass effect | `glass-policy.js`, `app.js`, `styles.css` | both themes, Notes Auto background, imports, profile switching, `tests/glass-theme.test.cjs`, `tests/dialog-contrast.test.cjs` |
| Icons | `app.js`, `image-policy.js`, `cache-policy.js` | the icon/image tests under `tests/` |
| Monograms | `fallback-icon-policy.js`, `app.js` | icon-source choices in the shortcut editor, stored color, custom text and Fill, imports, duplication, `tests/e2e/monogram.spec.cjs` |
| Backgrounds | `app.js`, `image-policy.js` | cache/storage limits and manual offline test |
| Gradient backgrounds | `gradient-policy.js`, `gradient-renderer.js`, `app.js`, `styles.css` | CSS fallback without WebGL, startup backdrop color, label contrast in both themes, `tests/e2e/default-background.spec.cjs` |
| Imports/exports | `app.js`, `transfer-policy.js` | format docs and import/export tests |
| Online features | `connected-features-policy.js`, `search-policy.js`, `app.js` | every title, icon, background, chat, and Lia-built search request path; Browser default search staying outside them; cancellation on decline; data/privacy docs |
| Styling/layout | `styles.css`, `newtab.html` | responsive grid, panning, focus, dialogs |

## Implementation conventions

- Keep runtime code compatible with direct browser script loading; there is no
  module bundler.
- Keep pure policy modules usable from both Node and the extension.
- Use browser APIs through the existing compatibility boundaries.
- Treat storage, imported JSON, response headers, and remote bytes as untrusted.
- Bound network reads before decoding and clean up abort controllers, readers,
  timers, image bitmaps, and object URLs.
- Persist before committing live state; see
  [Single-tab persistence](ARCHITECTURE.md#single-tab-persistence) for the
  preview exceptions.
- Preserve active-profile lazy loading and atomic view commits; see
  [Startup sequence](ARCHITECTURE.md#startup-sequence) and
  [Profile switching](ARCHITECTURE.md#profile-switching).
- Update existing tile DOM nodes instead of rebuilding the grid for ordinary
  edits; see
  [Shortcut reconciliation and drag](ARCHITECTURE.md#shortcut-reconciliation-and-drag).
- Preserve unrelated user data during cleanup and recovery.

Read [AGENTS.md](../AGENTS.md) for the complete invariant list and the change
workflow, including the changelog rule.

## Adding or changing stored data

Before changing a storage key or record:

1. Define the new versioned key or shape.
2. Keep reading the
   [`v1.0.0` storage baseline](ARCHITECTURE.md#recovery-and-compatibility) and
   configuration export version 2 through a bounded, sanitizing read path,
   unless removing support is an explicit goal.
3. Write current data only after validation/externalization succeeds.
4. Do not remove baseline data until the new representation is durable.
5. Add failure, corruption, oversize, and retry coverage.
6. Update [data and privacy](DATA_AND_PRIVACY.md) and export compatibility when
   applicable.

Import/export versioning is separate from internal storage versioning. Bump the
export version only with an explicit compatibility decision; current imports
accept version 2 only.

## Release checklist

This checklist is for distributing an extension archive. For an ordinary push,
use [GitHub preparation](#github-preparation). Store-only steps are identified
below.

- Run the complete local gate:

  ```sh
  npm run release:check
  ```

  It runs the syntax check, the unit tests under coverage (including
  release-specific tests), the browser tests, package generation, and
  inspection of `dist/lia-<manifest-version>.zip`. Archive
  verification checks the exact runtime file list and source bytes, and rejects
  ZIP comments and extra metadata fields.
- Run `npm audit` separately while online and record the result.
- Review any retained Playwright screenshots or traces.
- Compare the README images with the release build and recapture any that no
  longer match, following [the capture notes](images/CAPTURE.md).
- Complete the manual smoke test in a supported Chromium-based browser, such
  as Chrome, Edge, or Brave. Record which browser and version you checked.
- Test upgrade behavior using a browser profile with existing Lia data.
- Verify `manifest.json` version, permissions, icons, and file paths.
- Verify a clean install and an unpacked-extension reload.
- Export a configuration and validate profile/config round trips.
- Review console output, focus behavior, error messages, offline cache behavior,
  and storage failures.
- Update README, user, architecture, data/privacy, and agent documents
  only where behavior changed.
- Update `CHANGELOG.md`: move the `Unreleased` entries into the new version
  section, and combine related ones. Open the release notes with a short list
  of highlights.
- Review the diff for generated exports, browsing data, uploaded assets,
  temporary files, and unrelated changes.
- Extract the exact ZIP into a temporary directory, load that directory as an
  unpacked extension, and repeat the focused startup, shortcut, profile,
  Search/Notes, persistence, context-menu, and console smoke checks.
- For a store submission, confirm the hosted privacy policy while signed out
  and complete the live store dashboard, screenshot, and promotional-asset
  checklist before upload.

## GitHub releases

A GitHub release pairs a version tag with the runtime ZIP and `SHA256SUMS`.
GitHub's automatic source archives include development files; use the attached
`lia-<version>.zip` for installation.

- Commit the release documentation and changelog, then run the release gate and
  build from that exact commit. Review the outgoing history, tag identity,
  release notes, archive contents, and metadata for privacy.
- Create an annotated version tag pointing to the reviewed commit, and push the
  commit and tag. The tag starts GitHub CI; verify that it passes before
  creating the release.
- Create a draft with the verified ZIP and `SHA256SUMS`. Include the minimum
  Chromium version, extraction and **Load unpacked** steps, and manual update
  instructions that match the README, including the export step for updates from
  1.1.1 or earlier.
- Download the draft assets into a new directory. Verify their checksums, exact
  bytes, archive contents, and an extracted-extension smoke test before
  publishing the authorized release.

On macOS, verify a downloaded ZIP alongside its checksum file with:

```sh
shasum -a 256 -c SHA256SUMS
```

## GitHub preparation

The repository does not back up browser-local profiles, Notes, or uploaded
images. Keep Lia configuration exports separately and privately when those need
a backup.

Assume that anything pushed is public and permanent. Before pushing:

- Inspect the exact refs and all reachable history that will be transferred,
  including old file contents, commit messages, author and committer identities,
  and tag metadata. A clean current diff cannot establish that history is safe.
- Inspect current tracked files and anything newly added for secrets, private
  data, identifying paths, and generated or embedded metadata. Use synthetic
  examples and fixtures. Keep exports, personal images, local audit reports,
  browser profiles, dependencies, test output, and release ZIPs out of Git.
- Verify that the destination and commit identity use the intended public or
  pseudonymous identity. An existing login is not evidence that its identity is
  appropriate for this repository.
- Run `npm run test:all`, review the intended diff, and inspect the source-file
  inventory. Include runtime files, tests, development scripts, the lockfile,
  license, maintained documentation, and the CI workflow.
- Inspect the remote configuration, push only the intended branch or tags, and
  confirm the uploaded commit. A push to `main` does not start the Tests
  workflow; start it manually when you need a result before the nightly run.
  Clone into a fresh temporary directory and verify that the documented
  installation and test commands work from that clone.

Keep private vulnerability reporting turned on, because
[SECURITY.md](../SECURITY.md) relies on it. After each release, check the README,
the release download, and the support links while signed out.
