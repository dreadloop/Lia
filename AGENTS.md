# Agent guide for Lia

This file contains repository-level constraints for coding agents. Read it
before changing Lia. Human-oriented setup and workflows live in
[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md); implementation detail lives in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Establish the source of truth

Do not infer current behavior from product ideas or old prose. Before changing a
feature, trace its implementation and relevant tests.

Use this precedence when sources disagree:

1. User-visible behavior enforced by current code and browser APIs.
2. Automated tests and explicit invariants in this file.
3. `manifest.json` for extension capabilities and permissions.
4. Documentation under `docs/` and the README.

If code and documentation disagree, determine whether the code is intentional.
Fix the stale side in the same change. Never silently rewrite an invariant.

## Non-negotiable product and correctness invariants

The user-facing name is Online features. `connectedFeatures*` and
`liaConnectedFeaturesConsent:v1` are internal identifiers; never show
"connected features" in UI copy.

Each rule below states what must stay true. The linked section explains the
mechanism; read it before changing that area. A shorter rule here is not a
weaker one.

### Atomic initial render is intentional

Lia deliberately waits for the active profile's icons and background to be
restored before its first grid render. The complete grid should appear at once
instead of tiles or icons popping in individually. Uploaded icons and fallback
monograms paint in the same frame as the rest of the grid.

While that restore is in progress, the otherwise-empty page shows only a
startup backdrop color chosen from the active profile and the effective theme.
This color is only a backdrop; it must not make tiles, controls, or a partially
restored image visible early.

Do not report this startup barrier as a performance problem or recommend
progressive or per-icon initial rendering based only on general best practices.
Revisit it only when profiling (for example `npm run test:perf`) or
user-visible measurements demonstrate a real startup regression. A change
that deliberately alters this behavior must include that evidence and update
this guide.

Profile switches follow the same product principle: the destination profile is
loaded and preloaded off-screen, then its settings, background, and tiles appear
together. A configuration import does the same once it is stored. A tab that is
hidden mid-switch must still commit the complete view, and later saves must
never wait on an animation frame that a hidden tab will not run.

(Mechanism: [ARCHITECTURE.md, Startup sequence](docs/ARCHITECTURE.md#startup-sequence),
[Startup backdrop](docs/ARCHITECTURE.md#startup-backdrop), and
[Profile switching](docs/ARCHITECTURE.md#profile-switching).)

### Search is a rectangular grid occupant

The profile search bar is a separate one-row widget, not a shortcut with a
special URL. It is 5 cells wide by default and resizable from 4 cells up to the
grid's width. It defaults on in web-search mode, while its mode, search engine,
chatbot service, width, and last position remain stored when hidden. Ordinary
submissions replace the current new-tab page; Cmd+Enter on macOS and Ctrl+Enter
on Windows/Linux open a background tab while retaining Lia and its draft. Both
paths share destination validation, online-features checks, and cancellation
on a failed in-flight provider or mode save.

The default engine, Browser default, hands the submitted text to
`chrome.search`, so it searches with the browser's own engine; the Chrome Web
Store requires a new-tab page's search to default to that. It is the only
search that works with online features off, because Lia builds no URL and sends
nothing itself. Saved engines stay as they are. Every other built-in provider
uses an allowlisted HTTPS prompt-passthrough URL. Each profile
may also retain one custom search template and one custom chatbot template;
both must be bounded HTTPS URLs containing exactly one `%s` query placeholder
and no embedded credentials. Apart from `chrome.search`, provider support does
not use APIs, API keys, automatic template checks, or background availability
checks.

Only the three-dot settings button starts a pointer drag. Switching between
search and chat persists the mode before commit and never clears the draft,
submits it, or starts a drag. A valid search drop moves only the shortcuts it
covers, into cells the widget vacated; never silently shuffle unrelated
shortcuts. Shortcut creation, undo, context-menu adds, grid resizing,
recovery, and imports must all respect the same rectangular occupancy.

Do not add remote suggestions or transmit query or prompt text before explicit
submission without a separate privacy decision and documentation update.

(Mechanism: [ARCHITECTURE.md, Search widget](docs/ARCHITECTURE.md#search-widget)
and [Grid rendering](docs/ARCHITECTURE.md#grid-rendering).)

### Notes is a local rectangular grid occupant

The profile Notes widget is a separate plain-text occupant, 3×3 by default and
resizable from 2×2 up to the grid's size. It defaults off, retains text, color
configuration, text size, size, and position while hidden, and never participates in online
features. Search and Notes are hard peer boundaries: neither may overlap the
other, and neither may relocate or push the other, except that a resize may
move the other widget, never resizing it, as described under Widget sizes. A widget drop may move
only shortcuts covered by that widget into cells it vacated, so they keep their
arrangement; Search drops do the same. All grid, profile, import, recovery,
undo, and context-menu paths must reserve both visible footprints at their
stored sizes.

Notes presentation updates must preserve unsaved drafts regardless of focus.
Failed text saves retry once silently for transient storage errors, then retain
a visible retry state if unsuccessful; quota and size errors surface
immediately. Failed moves restore the committed position without resetting the
draft.

(Mechanism: [ARCHITECTURE.md, Notes widget](docs/ARCHITECTURE.md#notes-widget).)

### Widget sizes

Search and Notes sizes change from their settings dialogs, which preview the
draft and persist it only on Save, and by dragging a widget's edge, which
persists on release. A resize may move the other widget, whole, but never
resizes it. A widget never leaves the grid or goes below its minimum size. When
no allowed layout fits, block the size or stop the edge, and show why.

Turning a widget on, resizing one, and shrinking the grid vacate no matching
spot, so they are the deliberate exceptions to moving covered shortcuts only
into vacated cells: shortcuts that a widget covers, or that no longer fit, move
to the nearest empty cells. Shrinking the grid also shrinks an oversized widget
to fit, and saves that size.

A resize preview shows every move before it commits. Save or release writes both
widgets and the shortcuts in one record, and only if both stored widgets still
match where the resize started and the new size still fits. An edge drag also
saves only the moves its last preview showed.

Records and version 2 exports without a size keep 5×1 and 3×3, and imports
reject out-of-range sizes. Undo after a widget move or resize, or a grid shrink
that moved or shrank something, restores only positions, sizes, and for a grid
shrink the grid size, and only while the stored layout still matches what that
action left.

Read the linked section before changing which way a widget grows, where the
other widget goes, or what an edge drag shows.

(Mechanism: [ARCHITECTURE.md, Widget sizes](docs/ARCHITECTURE.md#widget-sizes).)

### Shortcut selection

Holding the selection chord (Cmd+Option on macOS, Ctrl+Alt on Windows and
Linux) is the only way to start a selection; there is no mode, button, or menu
item. Chord clicks add or remove one shortcut, a chord box replaces the
selection, and Shift adds to it. A chord click on empty board space ends the
selection; with Shift, or on Search or Notes, the selection stays. Releasing the
chord keeps the selection. While something is selected, a plain click on a
shortcut or empty board space ends the selection and otherwise behaves as it
always does, so a shortcut still opens. With nothing selected and no chord held,
every click, modifier click, drag, pan, link drop, and keyboard shortcut must
behave exactly as before, with five approved exceptions: the grid's arrow
keys, two Tab stops, and kept focus (see Keyboard on the grid), Cmd/Ctrl+V on the page
pastes links (see Copy and paste), Cmd/Ctrl+Z outside text fields presses
the Undo notification's Undo, also after the notification has faded while the
board is unchanged (see Shortcut deletion and Undo in docs/ARCHITECTURE.md),
`?` opens the Help sheet (see below), and Escape outside text
fields closes one notification (see Messages).

Open in the selection bar opens every selected HTTP(S) shortcut in a
background tab, at the address a click would use, in reading order, directly
after Lia's tab. Above 10 it asks first, and Cancel opens nothing. It stops
at the first tab that fails, keeps the ones that opened, and reports the
count. With Shift, it opens them in that order in one new window instead, all
or none. Like a click, it is ordinary navigation: no online-features check and
no Lia request. The selection and view stay.

A plain drag from a selected shortcut moves the whole group by one offset and
keeps its shape. Only shortcuts the group lands on move, into the cells it
vacated, by the same swap as a widget drop; a member off the grid or on Search
or Notes makes the whole drop invalid. Group moves and deletes follow the persist-before-commit
and cross-tab rules: the move is prepared again inside the save queue against
the committed record, a failed save restores every member, Undo appears only
when the group displaced other shortcuts, and one Undo
restores a group delete with all its uploaded icon bytes in one storage batch.
A selection never survives a change it did not make: when anything else
removes or moves a selected shortcut, the whole selection ends. Widgets are
never selected. Typing in a field must never show selection feedback on
Windows and Linux, where AltGr reports Ctrl+Alt.

(Mechanism: [ARCHITECTURE.md, Shortcut selection](docs/ARCHITECTURE.md#shortcut-selection).)

### Keyboard on the grid

The grid is one Tab stop, the shortcut last focused, followed by that
shortcut's details button. Arrow keys go to the other shortcuts, and every
shortcut must stay reachable with them. Shift with an arrow holds the focused
shortcut, the selection it belongs to, Search or Notes (from its three-dot
button), or a profile (from its handle); releasing Shift drops it.

A held item is an ordinary drag marked `keyboard` and uses the pointer's
preparation, preview, save, Undo, and cancel code, so a keyboard move and a drag
to the same cells must store the same record. Only a drag adds moved marks. It saves once, on the drop, never
per step. Text fields, sliders, menus, and dialogs keep their arrow keys, except
that Up and Down leave an empty search box; with text in it, every key stays the
box's. Arrows with Cmd, Ctrl, Alt, or AltGr stay the browser's and the system's.

(Mechanism: [ARCHITECTURE.md, Keyboard on the grid](docs/ARCHITECTURE.md#keyboard-on-the-grid).)

### Copy to another profile

Copy to appears in the shortcut editor and the selection bar only while
profiles are on and at least two exist. It writes only the destination record
and the index; the open profile, its view, and the selection never change.
Copies get new IDs and keep every other field except `pendingAddRequestId`,
including an uploaded icon's asset ID. They fill the destination's first free
cells in reading order, in the source's reading order, outside both visible
widget footprints, and never move anything already there. A shortcut whose
canonical URL the destination already has is skipped and counted. When the
rest does not fit, nothing is copied. The write follows the cross-tab rules for
the destination and the exact source record, retries once on a conflict, then
reports it. Copy makes no network request and has no Undo.

(Mechanism: [ARCHITECTURE.md, Copy to another profile](docs/ARCHITECTURE.md#copy-to-another-profile).)

### Copy and paste

Cmd/Ctrl+C copies only a selection; with nothing selected it stays the
browser's own. Cmd/Ctrl+V on the page pastes with or without a selection.
Both act only where selection keys do, so every field, dialog, menu, and drag
keeps native copy and paste, and text highlighted on the page after a
selection started is copied as text. Copy writes the selected URLs as plain text, one
per line in reading order, and keeps Lia's full copy in
`chrome.storage.session` tied to that exact text. That copy is bounded,
session-only, and never exported or imported.

Paste writes only the open profile, through the active-profile save path. It
pastes Lia's full copy only when the clipboard text matches it; otherwise
every non-empty line must be an HTTP(S) link or nothing is pasted. Placement,
duplicate skips, and the all-or-nothing room check follow Copy to, and new IDs
and the dropped `pendingAddRequestId` do too. An uploaded icon keeps its asset
ID only if the asset still exists inside the write lock; otherwise the copy
uses the favicon. A paste superseded by a profile switch pressed before it
goes to the newly open profile. Paste never selects, never changes the selection, makes no
request beyond an ordinary add's online-features-gated title and favicon work,
and has no Undo.

(Mechanism: [ARCHITECTURE.md, Copy and paste](docs/ARCHITECTURE.md#copy-and-paste).)

### New shortcut marks

A shortcut the user adds shows a small blue dot (`--new-mark`) before its label
until it is seen. Every way of adding a shortcut, including Copy to and requests
drained after no Lia tab was open, marks what it adds, and only after the add
commits. Configuration imports, profile duplication, Undo restores, moves, and
recovery never mark a shortcut new.

A shortcut that Lia moves to make room shows an amber dot (`--moved-mark`) in
the same place, in that page only. A swap of two shortcuts, a keyboard move
(each step is seen as it happens), imports, profile
switches, load repairs, and Undo never add one, and a group drop marks only the
shortcuts it displaces. Undo takes back only the marks of the action it undoes.
A shortcut that is both new and moved shows only the blue dot.

The unseen IDs live in the installation-local `liaUnseenShortcuts:v1` key,
capped at 625 with the oldest dropped first, never in profile records, so
marking never triggers a cross-tab profile refresh. The key is never exported
or imported, and amber marks are never stored. Marks are cosmetic: their writes
never delay an add, and a failed write is logged, never reported through
`reportStorageError` or its message.

A seen shortcut keeps its dot in that page until a profile switch completes or
the page unloads. Dragging, opening, editing, chord-selecting, or right-clicking
a shortcut clears either dot at once. A completed switch also clears every amber
dot and keeps dots not seen yet. A failed or cancelled switch, or a refresh of
the open profile, clears nothing.

Read the linked section before changing what counts as seen or how tabs share
marks.

(Mechanism: [ARCHITECTURE.md, New shortcut marks](docs/ARCHITECTURE.md#new-shortcut-marks).)

### Move previews

A pending drop, widget size draft, or grid slider scrub shows its result
before it commits: each shortcut it would move sits in its new cell with the
amber dot (without it while held from the keyboard), and the slider previews the whole board at the new size. The grid
preview's empty-cell slots show on the slider and on every drag. A size too
small dims the board behind a soft red tray of the requested size, and a held
item dims outside the grid. Releasing
leaves everything where the preview showed it; a cancel, a move off the
target, or a failed save slides it back. Nothing is saved or marked until the
commit.

(Mechanism: [ARCHITECTURE.md, Move previews](docs/ARCHITECTURE.md#move-previews).)

### Messages

Lia never uses browser `alert`, `confirm`, `prompt`, or form bubbles. Show a
problem under its field, in the open dialog or menu, or as a notification. When
the user must answer before continuing, use a Lia dialog.

Escape closes the focused notification, or else the newest, one per press
(never on key repeat), and only when no dialog, menu, drag, or selection uses
the key. It does exactly what the close button does. Closing the Undo
notification keeps its Undo for Cmd/Ctrl+Z while the board is unchanged, as a
fade does. Closing while that Undo is saving cancels it.

(Mechanism: [ARCHITECTURE.md, Messages and notifications](docs/ARCHITECTURE.md#messages-and-notifications).)

### Help sheet

The Help sheet (`?`, or Settings → Help) must list
every page-level key and every pointer gesture that has no visible control, and
nothing that no longer works. A change that adds, removes, or rebinds such a
key or gesture, or changes what it does or when it is available, updates
`keyboard-help-policy.js` and the Help and keyboard shortcuts section of
`docs/USER_GUIDE.md` in the same change. `tests/keyboard-help.test.cjs` fails
when those two disagree, but it cannot see the handlers, so check the rows
against `app.js` yourself. Keys inside a single field or dialog (Enter to save,
Escape to close, Up and Down to leave an empty search box) stay out of the sheet,
as do second ways to end a held move (Enter, Space, Tab). Rows for optional features hide while
the feature is off, and `?` stays blocked wherever the selection keys are. The
setup step's tips and More hidden actions list come from the same module, so
they change with it; keep their copy in `SETUP_TIPS`, not in `newtab.html`.
Selecting several shortcuts stays in those tips, visible without opening the
list.

(Mechanism: [ARCHITECTURE.md, Help sheet](docs/ARCHITECTURE.md#help-sheet).)

### Single-tab persistence

User changes must never remain committed in memory when their browser-storage
write failed. Each path prepares a candidate, persists it, and only then updates
the authoritative committed record (such as the active profile's settings),
live state, and the UI. Active-profile saves and profile switches stay
serialized.

Two groups of controls preview before the write completes, and both must
recover from a failed write:

- Control-bar auto-hide previews its effect optimistically with the control
  disabled and rolls back to the last committed value.
- Appearance controls, including Theme, stay enabled and retain their live
  previews in `state.settings`, while `state.activeProfile.settings` remains
  the committed record. A failed write or size-limit check restores the
  current failed preview without replacing newer edits.

A control disabled during a save returns keyboard focus to itself afterward.
Uploaded backgrounds finish preparation and persist before replacing the
visible image, so stale processing cannot preview into another profile. Exports
and active-profile duplication include the latest Notes draft and every queued
save.

(Mechanism: [ARCHITECTURE.md, Single-tab persistence](docs/ARCHITECTURE.md#single-tab-persistence)
and [Upload ownership](docs/ARCHITECTURE.md#upload-ownership).)

### Cross-tab writes

One Lia tab must never silently replace profile data that another tab changed.

- Installed-extension profile initialization, writes, and deferred record
  deletion share a Web Lock across tabs.
- Before writing, compare the observed stored index and affected profile
  records with their committed baselines. Reject conflicts visibly and refresh
  rather than replacing another tab's changes.
- Baselines record what is actually stored. Keep the stored index baseline
  separate from summaries repaired for display, and never let sanitizers or
  speculative reads change a baseline.
- Changes from other tabs commit through the same local save queue as local
  edits. Queued shortcut edits apply only their changed fields to the current
  committed tiles and recheck both widget footprints.
- A tab ignores storage notifications caused by its own writes but still
  applies changes from other Lia tabs.
- Configuration replacement captures all original records before preparation,
  including unopened profiles and records it will remove, and rechecks them
  inside the write lock.

(Mechanism: [ARCHITECTURE.md, Cross-tab writes](docs/ARCHITECTURE.md#cross-tab-writes).)

### Onboarding is installation-local

Offer onboarding only when no profile index existed before Lia created the
default profile, or when the installation-local onboarding state is explicitly
in progress. Do not interrupt existing installations merely because they lack
the newer onboarding key. Configuration imports may replace the setup data but
must not import or bypass the online-features decision, onboarding state, or
installation-local empty-profile tip dismissal. The first profile starts without
shortcuts. Its tip is an overlay that reserves no cells, yields to visible widgets
on its fixed central row, and joins atomic grid commits.
Quick-setup choices follow the same persist-before-commit rule as the settings
they configure.

The ready step and the Help sheet offer a tour that is always optional and
never starts by itself. It lives only in the page that started it and stores
nothing. It never adds, moves, or changes anything by itself: each step is the
user's own action through its ordinary path, is kept, and counts only once
committed.

(Mechanism: [ARCHITECTURE.md, Startup choices and empty profiles](docs/ARCHITECTURE.md#startup-choices-and-empty-profiles)
and [Tour](docs/ARCHITECTURE.md#tour).)

### Stored and imported data is untrusted

Continue to sanitize stored records, recover valid data conservatively, bound
all relevant sizes, and preserve a recovery backup when it is safe to do so.
Imports must validate their format, version, IDs, URLs, positions, assets, and
aggregate limits before application. A configuration import is destructive and
must remain explicitly confirmed.

(Mechanism: [ARCHITECTURE.md, Recovery and compatibility](docs/ARCHITECTURE.md#recovery-and-compatibility);
format and limits: [DATA_AND_PRIVACY.md, Import and export format](docs/DATA_AND_PRIVACY.md#import-and-export-format).)

### URL and image boundaries are deliberate

- Shortcut destinations allow only HTTP and HTTPS.
- Bare hosts normalize to HTTPS, but unsupported explicit schemes remain
  recognizable so validation can reject them.
- Every add path stores the canonical URL from `canonicalShortcutUrl` and
  applies the length limit to that stored string. A host typed in Unicode
  stays readable. Shortcut URLs may include a username and password, but no
  Lia request may send them.
- Remote URLs are fetched only after validation and with existing byte, time,
  format, and dimension limits.
- Remote fetches omit credentials (no cookies or HTTP auth) so they cannot be
  tied to the user's accounts. Route every remote fetch through `fetchRemote`
  in `remote-fetch.js`, and never assign a remote URL directly to an `<img>` or CSS
  `url()`.
- Animated PNG and WebP images are rejected. GIF, AVIF, and SVG are unsupported.
- Inspect image headers before decoding new or untrusted image inputs. Do not
  weaken pre-decode dimension limits as a convenience. Only bytes that Lia
  validated when it stored them may skip a header rescan on the startup path;
  icon maintenance still revalidates cached bytes independently.

(Mechanism: [ARCHITECTURE.md, Uploaded-asset pipeline](docs/ARCHITECTURE.md#uploaded-asset-pipeline),
[Remote-icon pipeline](docs/ARCHITECTURE.md#remote-icon-pipeline), and
[Startup sequence](docs/ARCHITECTURE.md#startup-sequence); limits:
[DATA_AND_PRIVACY.md, Enforced limits](docs/DATA_AND_PRIVACY.md#enforced-limits).)

### Uploaded assets are durable; remote caches are disposable

Uploaded icons and backgrounds are referenced by opaque asset IDs and must have
a durable browser-local record. Cache Storage may hold a read-through copy, but
must never be the only intended durable location.
Uploaded-asset cleanup uses the profile writers' cross-tab storage lock. Shortcut
Undo retains bounded, validated icon bytes and restores the existing asset ID
with the shortcut in the same storage batch, because another tab cannot see a
page's pending Undo. Cancellation before that write must leave both untouched.
Cleanup candidates also persist in the installation-local
`liaProfileAssetCleanup:v1` list, which later loads process. No code may sweep
unreferenced asset keys blindly, because another tab can hold an uploaded asset
that no profile references yet.

Remote icon and background bytes are caches. Keep them bounded and recoverable.
Remote icons use stale-while-revalidate behavior: retain the last valid icon
until a validated replacement succeeds. Cache eviction must prefer
unreferenced, then inactive-profile, then protected active or staged data.
Cache metadata is shared across tabs. Saves merge with the stored copy instead
of replacing it, and a tab deletes an orphaned response only after checking the
freshly stored metadata. A failed cache metadata write must never surface
through `reportStorageError`, so a recoverable cache miss never claims that a
change was not saved. Do not re-route these failures without a product
decision.

(Mechanism: [ARCHITECTURE.md, Uploaded-asset pipeline](docs/ARCHITECTURE.md#uploaded-asset-pipeline),
[Shortcut deletion and Undo](docs/ARCHITECTURE.md#shortcut-deletion-and-undo),
[Remote-icon pipeline](docs/ARCHITECTURE.md#remote-icon-pipeline), and
[Background pipeline](docs/ARCHITECTURE.md#background-pipeline).)

### Avoid unnecessary full-grid work

Ordinary shortcut updates reconcile by tile ID. Existing nodes and decoded
images should survive when only fields or positions change. Do not replace this
with unconditional DOM rebuilds without evidence and regression coverage.

(Mechanism: [ARCHITECTURE.md, Shortcut reconciliation and drag](docs/ARCHITECTURE.md#shortcut-reconciliation-and-drag).)

## Repository map

| Path | Responsibility |
| --- | --- |
| `manifest.json` | Manifest V3 entry point, permissions, new-tab override |
| `newtab.html` | Accessible page structure, dialogs, script loading order |
| `styles.css` | All extension styling and responsive layout |
| `app.js` | UI orchestration, profiles, persistence, imports/exports, image pipelines |
| `background.js` | Context-menu registration, durable pending-add queue, and favicon prefetch |
| `remote-fetch.js` | Credential-free `fetchRemote` and bounded image reads for the page and worker |
| `url-policy.js` | URL normalization, allowed shortcut protocols, the shared URL length limit, and the default favicon address |
| `title-policy.js` | The shortcut title length limit, truncation, and copy names, and reading a page title from a response: the streamed head, encoding detection, and title parsing |
| `search-policy.js` | Search providers, widget sanitation and width, rectangular occupancy and relocation |
| `widget-layout-policy.js` | Shared rectangular widget placement and resizing, layout Undo snapshots, Notes sanitation and relocation |
| `label-color-policy.js` | Label-color sanitation and background contrast selection |
| `theme-policy.js` | Theme sanitation and effective (Auto/Light/Dark) resolution |
| `gradient-policy.js` | Gradient background presets, preset ID sanitation, and per-theme colors |
| `gradient-renderer.js` | Dithered WebGL drawing of gradient backgrounds; CSS gradients remain the fallback |
| `glass-policy.js` | Glass-effect sanitation and the Glass/Opaque surface treatment |
| `fallback-icon-policy.js` | Fallback monogram letter, custom text and fill, text size and centering, and fixed hostname color |
| `image-policy.js` | Header-level raster dimension parsing and limits, Base64 image decoding, and the static format checks for icon and background bytes and data URLs |
| `cache-policy.js` | Pure cache eviction/reference policies |
| `transfer-policy.js` | Base64 asset byte accounting |
| `connected-features-policy.js` | Installation-local consent and online-feature policy |
| `link-drop-policy.js` | Dropped-link URL extraction and empty-cell target evaluation |
| `tile-selection-policy.js` | Selection chord, box hit-testing, group drop with displacement, and Open order |
| `grid-keyboard-policy.js` | Arrow keys on the grid: which shortcut a key goes to, where a held item may land, and the spoken messages |
| `shortcut-copy-policy.js` | Copy to and paste placement: first free cells, duplicate skips, and the room check; the pasted-links check |
| `new-shortcut-policy.js` | The unseen-shortcut list: sanitation, the 625-ID cap, and ordered merging of marks and clears |
| `keyboard-help-policy.js` | The Help sheet's rows and per-platform key names |
| `tour-policy.js` | The tour after setup: step order and availability, instructions, when a step is done, and where added sites go |
| `bulk-add-policy.js` | The Add multiple shortcuts list: splitting entered text, what adding would do with each address, and its messages |
| `state-transaction.js` | Persist-then-commit transaction helper |
| `tests/*.test.cjs` | Node tests for extracted policies and source-level regressions |
| `tests/e2e/*.spec.cjs` | Playwright tests against a disposable installed extension |
| `playwright.config.cjs` | Real-browser test configuration |
| `scripts/*.cjs` | Syntax check, release packaging and verification, fresh-browser dev harness, web demo build |
| `demo/` | The web demo: Lia's own files in an ordinary page, with a `chrome.*` stand-in, sample data, and a tour ([demo/README.md](demo/README.md)); never in the release package |

`app.js` is intentionally dependency-free but large. Prefer extracting a
browser-neutral policy into a small UMD-style module when it can be tested
without duplicating production logic. Keep `newtab.html` script order aligned
with the globals consumed by `app.js`.

## Required workflow for changes

1. Inspect the implementation, tests, manifest, and relevant docs.
2. Identify affected invariants and storage compatibility.
3. Make the smallest coherent change. Preserve compatibility with the storage
   layout shipped in tag `v1.0.0` (`liaProfilesIndex:v3`, `liaProfile:v2:*`,
   the v1 preference keys, and durable `liaProfileAsset:v1:*` records) and with
   configuration export version 2, unless removal is an explicit goal. Older
   layouts are unsupported.
4. Add or update regression coverage for policy changes and failure paths.
   Read the rows for each area you touch in
   [docs/REGRESSION_CHECKLIST.md](docs/REGRESSION_CHECKLIST.md), verify them,
   and update a row when its expected behavior changes.
5. While iterating, run only the affected tests (for example,
   `node --test tests/icon-pipeline.test.cjs`) together with
   `npm run test:syntax`. Run the full `npm run test:all` before
   treating the change as done.
6. Check the change in a disposable browser (`npm run dev:fresh`, or a
   Playwright script based on `tests/e2e/fixtures.cjs`), never a personal
   profile. Perform the relevant manual checks from `docs/DEVELOPMENT.md`,
   record the Chromium version, and list any manual checks you could not
   perform.
7. Update user, architecture, data, or agent documentation when its
   claims changed. A new, removed, or changed key or hidden gesture also
   updates the Help sheet (see the invariant above).
8. If a change adds a feature or a `chrome.*` call, or changes a control that
   the web demo's tasks use, update `demo/tasks.js` or
   `demo/extension-shim.js`.
9. For a user-visible behavior change, add an entry of at most two short
   sentences under the matching feature heading in `## Unreleased` in
   `CHANGELOG.md`, with the most noticeable changes first. If it changes
   something unreleased, update that entry instead of adding another.
10. If a change alters anything shown in a README image (`docs/images/`),
    recapture that image in the same change following
    [docs/images/CAPTURE.md](docs/images/CAPTURE.md), or say in the handoff
    which image is now stale.

In managed environments, run installed-extension browser tests with
browser-launch permission on the first attempt; Chromium is known to abort in
the default sandbox. Keep any reusable approval scoped to the browser-test
command.

Do not add a build system, dependency, permission, host access, new external
service, or storage-key migration incidentally. Each expands the product or
privacy surface and requires explicit justification and documentation.
`@playwright/test` is an intentional development-only dependency for disposable
real-extension testing; it is not loaded by Lia and does not alter the shipped
extension.

One-off audit and cross-agent review reports are local handoff artifacts. They
are git-ignored and must never be committed or added to the documentation index.
Lasting rules belong in this guide, the architecture docs, and tests.

## Interface copy

- These rules cover the extension, the web demo, and the store listing.
- Use the exact label of each control, and one name per thing: shortcut,
  widget, profile, Search, Notes, Online features.
- Give one action per sentence and start with the verb: "Drag", "Select",
  "Press", "Open".
- Do not reassure, sell, joke, or describe the interface itself. "Type in the
  note. It saves automatically." is right; "This is a real note. Type in it."
  is not.
- Mention saving or privacy only where it affects a choice, and say exactly
  what is stored or sent.
- Read new copy in the rendered interface, beside its neighbors, before
  handing it over.

## Writing tests

- Prefer behavioral tests; add a source-text assertion only for a negative
  invariant such as a forbidden API.
- Name test files by feature, not by the review that found the bug.

## Commit messages

- Use a concise imperative subject describing the concrete change.
  Follow the repository's existing plain-language style.
- Add a body for nontrivial behavior changes, race conditions,
  persistence changes, performance work, or changes spanning several
  concerns. Explain the problem, resulting behavior, and important
  rationale or constraints.
- A subject alone is sufficient when it fully explains a simple change.
  Scale detail to the reasoning required, not the number of files.
- Summarize meaningful secondary changes without listing every file or
  restating the diff. Use short paragraphs or bullets as appropriate.
- Explicitly call out changes to storage keys, the export format, permissions,
  host access, network requests, or the online-features decision.

## Test and example data

Never include real browsing data, exported user configuration, or uploaded user
assets in fixtures, logs, documentation, or commits.
