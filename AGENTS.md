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
together. A tab that is hidden mid-switch must still commit the complete view,
and later saves must never wait on an animation frame that a hidden tab will
not run.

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
only shortcuts covered by that widget into cells it vacated. All grid, profile,
import, recovery, undo, and context-menu paths must reserve both visible
footprints at their stored sizes.

Notes presentation updates must preserve unsaved drafts regardless of focus.
Failed text saves retry once silently for transient storage errors, then retain
a visible retry state if unsuccessful; quota and size errors surface
immediately. Failed moves restore the committed position without resetting the
draft.

(Mechanism: [ARCHITECTURE.md, Notes widget](docs/ARCHITECTURE.md#notes-widget).)

### Widget sizes

Search and Notes sizes change from their settings dialogs, which preview the
draft and persist it only on Save, and by dragging a widget's edge, which
persists on release. An edge drag moves only the edges it holds and stops at
the grid edge and the minimum size. A resize may move the other widget but
never resizes it. An edge drag that reaches the other widget pushes it along,
against the held edge; once that would leave the grid, the other widget goes to
the nearest place that clears the drag instead, where each shortcut it would
cover counts as one more cell of distance. Its place depends only on the
current edges, so dragging back undoes a push or a move. Only when no place
fits it does the edge stop at it, in red. Release saves both widgets
in one record only if both still sit where the drag started, and Escape cancels
it. Edges draw nothing; only the resize cursor shows on them,
and not during another drag or a selection box. Resizing a widget and shrinking the grid
are the deliberate exceptions to moving covered shortcuts only into vacated
cells. Shortcuts a resized widget covers move to the nearest empty cells, the
board behind the dialog shows where, and its status line says how many move. Growth first
fills completely empty rows or columns beside the widget. A widget grows away
from the other one when it can. Only when every position the resize allows
overlaps the other widget does that widget slide, whole and in one straight
line, just far enough to clear it; it is never resized.
The board behind the dialog and the status line show the slide, and Save writes both widgets in one
record only if the slide still matches the preview. A size that needs more
empty cells than exist, or whose other widget has no such slide, is blocked,
with the reason shown. Shrinking the grid shrinks an oversized widget to fit,
never below its minimum, and saves that size; shortcuts that no longer fit, or
that a widget now covers, move to the nearest empty cells by the same rule as a
resize. Records and version 2 exports without a size keep 5×1 and 3×3, and
imports reject out-of-range sizes. Undo after a widget move or resize, or a
grid shrink that moved or shrank something, restores only positions, sizes, and
for a grid shrink the grid size, and only while the stored layout still matches
what that action left.

(Mechanism: [ARCHITECTURE.md, Widget sizes](docs/ARCHITECTURE.md#widget-sizes).)

### Shortcut selection

Holding the selection chord (Cmd+Option on macOS, Ctrl+Alt on Windows and
Linux) is the only way to start a selection; there is no mode, button, or menu
item. Chord clicks add or remove one shortcut, a chord box replaces the
selection, and Shift adds to it. Releasing the chord keeps the selection.
While something is selected, a plain click on a shortcut or empty board space
ends the selection and otherwise behaves as it always does, so a shortcut still
opens. With nothing selected and no chord held,
every click, modifier click, drag, pan, link drop, and keyboard shortcut must
behave exactly as before, with three approved exceptions: Cmd/Ctrl+V on the page
pastes links (see Copy and paste), Cmd/Ctrl+Z outside text fields presses
the Undo notification's Undo, also after the notification has faded while the
board is unchanged (see Shortcut deletion and Undo in docs/ARCHITECTURE.md),
and `?` opens the Keyboard shortcuts sheet (see below).

Open in the selection bar opens every selected HTTP(S) shortcut in a
background tab, at the address a click would use, in reading order, directly
after Lia's tab. Above 10 it asks first, and Cancel opens nothing. It stops
at the first tab that fails, keeps the ones that opened, and reports the
count. With Shift, it opens them in that order in one new window instead, all
or none. Like a click, it is ordinary navigation: no online-features check and
no Lia request. The selection and view stay.

A plain drag from a selected shortcut moves the whole group by one offset and
keeps its shape. Only shortcuts the group lands on move, into the cells it
vacated, in reading order; a member off the grid or on Search or Notes makes
the whole drop invalid. Group moves and deletes follow the persist-before-commit
and cross-tab rules: the move is prepared again inside the save queue against
the committed record, a failed save restores every member, Undo appears only
when the group displaced other shortcuts, and one Undo
restores a group delete with all its uploaded icon bytes in one storage batch.
A selection never survives a change it did not make: when anything else
removes or moves a selected shortcut, the whole selection ends. Widgets are
never selected. Typing in a field must never show selection feedback on
Windows and Linux, where AltGr reports Ctrl+Alt.

(Mechanism: [ARCHITECTURE.md, Shortcut selection](docs/ARCHITECTURE.md#shortcut-selection).)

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
until it is seen. Add shortcut, Add multiple shortcuts, Duplicate, link drops,
Add page to Lia (including requests drained after no Lia tab was open), Paste,
and Copy to (in the destination profile) mark what they add, and only after the
add commits, so a failed add never shows a dot. Configuration imports, profile
duplication, Undo restores, moves, drags, grid shrinks, widget reflow, and
recovery never mark a shortcut new.

The unseen IDs live in the installation-local `liaUnseenShortcuts:v1` key,
capped at 625 with the oldest dropped first, never in profile records, so
marking never triggers a cross-tab profile refresh. The key is never exported
or imported. The mark is cosmetic: its writes never delay an add, and a failed
write is logged, never reported through `reportStorageError` or the storage
alert. A seen shortcut leaves storage but keeps its dot in that page until the
page unloads; dragging, opening, editing, chord-selecting, or right-clicking
one clears it at once. Every Lia tab shows dots for IDs any tab adds, and keeps
a dot it has drawn after another tab removes that ID, even while a profile
switch has taken the tile off the page.

A shortcut that Lia moves to make room shows an amber dot (`--moved-mark`) in
the same place, in that page only. A smaller grid, a widget resize or drop
that moves shortcuts, turning Search or Notes on in Settings or the setup
step, and a group drop (the shortcuts it displaces, never the group) mark what
moved. A swap of two shortcuts, whether or not the dragged one is selected,
imports, profile switches, load repairs, and Undo never mark. Nothing is
stored, so a reload or another tab shows no amber dot. The acts that clear a
new dot clear it; a later move adds marks rather than replacing them, and Undo
takes back only the marks of the action it undoes. A shortcut that is both new
and moved shows only the blue dot.

(Mechanism: [ARCHITECTURE.md, New shortcut marks](docs/ARCHITECTURE.md#new-shortcut-marks).)

### Move previews

A pending drop, widget size draft, or grid slider scrub shows its result
before it commits: each shortcut it would move sits in its new cell with the
amber dot, and the slider previews the whole board at the new size. The grid
preview's empty-cell slots show on the slider and on every drag. A size too
small dims the board behind a soft red tray of the requested size, and a held
item dims outside the grid. Releasing
leaves everything where the preview showed it; a cancel, a move off the
target, or a failed save slides it back. Nothing is saved or marked until the
commit.

(Mechanism: [ARCHITECTURE.md, Move previews](docs/ARCHITECTURE.md#move-previews).)

### Keyboard shortcuts sheet

The Keyboard shortcuts sheet (`?`, or Settings → Keyboard shortcuts) must list
every page-level key and every pointer gesture that has no visible control, and
nothing that no longer works. A change that adds, removes, or rebinds such a
key or gesture, or changes what it does or when it is available, updates
`keyboard-help-policy.js` and the Keyboard shortcuts section of
`docs/USER_GUIDE.md` in the same change. `tests/keyboard-help.test.cjs` fails
when those two disagree, but it cannot see the handlers, so check the rows
against `app.js` yourself. Keys inside a single field or dialog (Enter to save,
Escape to close) stay out of the sheet. Rows for optional features hide while
the feature is off, and `?` stays blocked wherever the selection keys are. The
setup step's tips and More hidden actions list come from the same module, so
they change with it; keep their copy in `SETUP_TIPS`, not in `newtab.html`.

(Mechanism: [ARCHITECTURE.md, Keyboard shortcuts sheet](docs/ARCHITECTURE.md#keyboard-shortcuts-sheet).)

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

(Mechanism: [ARCHITECTURE.md, Startup choices and empty profiles](docs/ARCHITECTURE.md#startup-choices-and-empty-profiles).)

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
through the single-shot storage alert, so a recoverable cache miss can never
mask a real profile-data save failure. Do not re-route these failures to
`reportStorageError` without a product decision.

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
| `search-policy.js` | Search providers, widget sanitation and width, rectangular occupancy and relocation |
| `widget-layout-policy.js` | Shared rectangular widget placement and resizing, layout Undo snapshots, Notes sanitation and relocation |
| `label-color-policy.js` | Label-color sanitation and background contrast selection |
| `theme-policy.js` | Theme sanitation and effective (Auto/Light/Dark) resolution |
| `gradient-policy.js` | Gradient background presets, preset ID sanitation, and per-theme colors |
| `gradient-renderer.js` | Dithered WebGL drawing of gradient backgrounds; CSS gradients remain the fallback |
| `glass-policy.js` | Glass-effect sanitation and the Glass/Opaque surface treatment |
| `fallback-icon-policy.js` | Fallback monogram letter, custom character and fill, and fixed hostname color |
| `image-policy.js` | Header-level raster dimension parsing and limits, and the static PNG, static WebP, and ICO format checks |
| `cache-policy.js` | Pure cache eviction/reference policies |
| `transfer-policy.js` | Base64 asset byte accounting |
| `connected-features-policy.js` | Installation-local consent and online-feature policy |
| `link-drop-policy.js` | Dropped-link URL extraction and empty-cell target evaluation |
| `tile-selection-policy.js` | Selection chord, box hit-testing, group drop with displacement, and Open order |
| `shortcut-copy-policy.js` | Copy to and paste placement: first free cells, duplicate skips, and the room check; the pasted-links check |
| `new-shortcut-policy.js` | The unseen-shortcut list: sanitation, the 625-ID cap, and ordered merging of marks and clears |
| `keyboard-help-policy.js` | The Keyboard shortcuts sheet's rows and per-platform key names |
| `state-transaction.js` | Persist-then-commit transaction helper |
| `tests/*.test.cjs` | Node tests for extracted policies and source-level regressions |
| `tests/e2e/*.spec.cjs` | Playwright tests against a disposable installed extension |
| `playwright.config.cjs` | Real-browser test configuration |
| `scripts/*.cjs` | Syntax check, release packaging and verification, fresh-browser dev harness |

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
   updates the Keyboard shortcuts sheet (see the invariant above).
8. For a user-visible behavior change, add one line under `## Unreleased` in
   `CHANGELOG.md`.
9. If a change alters anything shown in a README image (`docs/images/`),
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

## Regression checklist by area

| If changing… | Verify… |
| --- | --- |
| Startup or rendering | One atomic initial grid render; cached and uploaded images present; empty-profile tip reflects shortcut count, widget overlap, and installation-local dismissal |
| Profile switching | Rapid switches cannot commit stale work; destination commits atomically; re-selecting the visible profile cancels a pending switch, including after its storage write |
| Storage writes | Failed writes do not mutate committed live state; the hot record follows the stored-active profile; identical keys are skipped, not rewritten; cache metadata saves merge with other tabs' entries |
| Shortcut drag | Invalid drops revert; occupied cells swap; persistence failure reverts; on a board larger than the window, every drag kind scrolls the board near an edge (not an edge whose zone held the start until the pointer heads for it) and stops at the grid's edge, on leaving the zone, release, Escape, pointer cancel, window blur, a hidden tab, and a keyboard click such as opening Settings; the held item, target, and previews follow any scroll during a drag; a shortcut sliding to a new cell (swap, release home, preview, Undo) passes over Search and Notes and returns under them once it lands, and a sliding widget passes over the other one |
| Shortcut delete and Undo | The removal persists before it commits; Undo restores the uploaded bytes under the same asset ID with the shortcut in one storage batch, for one shortcut or a whole selection; Cmd+Z on macOS and Ctrl+Z elsewhere press Undo, never in a text field (Notes and Search keep native undo), an open dialog, the Copy to or search engine menu, a drag, a selection box, a held slider, or on key repeat, and work with Settings open; after the notification times out the key still undoes while the board is unchanged and confirms in a notice, while a later layout change (even one reversed before the key is pressed), a new Undo offer, the close button, a configuration import, or a profile switch ends it; the close button, an import, or a profile switch cancels a layout or deletion Undo still waiting to save; a press during the exit animation never starts a second Undo; focus stays put unless it was on the notification |
| Shortcut selection | Chord clicks, boxes, and Shift boxes select; a box held near an edge of a larger board scrolls it like a drag and keeps growing to the pointer, and a wheel scroll grows it too, even right before release; a second pointer starts no drag or pan during a box, an auto-hiding bar stays hidden, and a keyboard click ends a box before or after it moves; letting go of the chord before the mouse keeps the box and its scroll going until release; release keeps the selection; plain clicks end it and still open shortcuts; Open opens background tabs in reading order right after Lia, asks only above 10, stops and reports the count at a failed tab, opens one new window with Shift, and keeps the selection; group drags keep shape, move only landed-on shortcuts into vacated cells, preview every target, and snap back when invalid; a failed save restores every member; Delete and Undo cover the group; another tab's move or removal of a selected shortcut, Escape, and profile switches end it; no feedback while typing in a field on Windows and Linux; on a window 520px wide or less, the count sits above the buttons, every control stays on screen, and toasts stay 10px above the bar at any width or text size; an open Copy to menu follows a resize; nothing changes with nothing selected and no chord, except that Cmd/Ctrl+V on the page pastes |
| Copy to another profile | Hidden with profiles off or one profile; menu lists other profiles in order, unreadable ones disabled; Escape returns focus without closing the editor or ending the selection; copies land in the destination's first free cells outside widgets; duplicates skip, too little room copies nothing; uploaded icons survive deleting the original; another tab's change to the destination is kept; the source, view, and selection stay unchanged |
| Copy and paste | Cmd/Ctrl+C with a selection writes URLs in reading order and the session copy, and the notification reports it, or that only links will paste when the session copy failed; with nothing selected it is unchanged; Cmd/Ctrl+V pastes Lia's copy with titles and icons in another profile, tab, or window; plain-text links paste only when every line is a link; first free cells outside widgets, nothing moves; duplicates skip with the count; too little room pastes nothing; a cleaned-up uploaded icon falls back to the favicon; fields, dialogs, and menus keep native copy and paste, and highlighted page text copies as text; an older failed copy never erases a newer one; a paste after a switch lands in the newly open profile; version numbers such as 1.2.3 are not links; more than 625 lines shows the too-many message, and a line over 8,192 characters is not a link; the selection never changes |
| New shortcut marks | Every user add path marks what it adds, after it commits; imports, profile duplicates, Undo, and moves mark nothing; a second at least half on screen in a visible tab clears storage but keeps the dot until reload, also across profile switches; drag, editor, chord-select, open, and the right-click or menu-key context menu clear it at once, without animation; a clear during the mark's own write still removes the stored ID; a failed mark write retries once; a long label truncates after the dot; with labels hidden the dot sits below the icon; screen readers hear "New"; other tabs show new dots, including marks made while they started, and keep ones they drew, also across a profile switch; the 625-ID cap drops the oldest; failed mark writes stay silent |
| Move previews | Search, Notes, and group drops, widget size drafts, and grid slider scrubs show moved shortcuts in their new cells with the amber dot and the slider shows Search and Notes too; a swap shows none; release never slides them home and back; Escape, a move off the target, Cancel, a slider or window blur, and a failed save put them back; with reduced motion they appear in place; the grid preview's slots show on the slider and every drag, the dragged item's cell shows a slot, a shortcut's target is an icon-shaped glowing slot and a widget's a glowing card, too small dims the board behind a red tray, the held item dims outside, and the size pill shows only on the slider |
| Moved shortcut marks | Grid shrink, widget resize and drop, Search or Notes turned on (also in the setup step), and group drop mark the shortcuts they moved in amber; the dragged group, a swap (also of one selected shortcut), imports, profile switches, and Undo mark nothing; marks are page-only and gone after reload; a second move adds marks; Undo removes only its own action's marks; the same acts that clear a new dot clear it; new outranks moved; screen readers hear "Moved" |
| Keyboard shortcuts sheet | `?` opens it, and Settings → Keyboard shortcuts too; `?` does nothing in a text field, a dialog, an open menu, a drag, or a selection box; macOS shows ⌘⌥⇧ symbols with spoken names, other platforms Ctrl and Alt; Search rows hide while Search is hidden, the Search and Notes gestures while both are hidden (the setup step's resize tip always shows), and the profile row while profiles are off; Escape, ×, and the backdrop close it, and a keyboard open from Settings returns focus to the Settings button; every row matches the guide and still works |
| Link drop | Only HTTP(S) links add to empty cells; text fields keep native drops; preview clears on exit and drop |
| Search widget | One-row occupancy at its stored width; drops move covered shortcuts into vacated cells; hidden and custom config persists; custom templates stay inert and sanitized |
| Notes widget | Occupancy at its stored size; defaults off; local text autosaves; theme/custom color, size, position, and text persist; never overlaps Search; Restore defaults drafts Auto, Default text, and 3×3 until Save, keeps the custom color, and slides Search or keeps the size with a reason |
| Widget sizes | Steppers block edge, full-grid, and immovable-widget sizes with a visible reason; a resize slides the other widget only when nothing else fits, and Cancel puts it back; an edge drag pushes the other widget along, then moves it to the nearest place that fits with shortcuts counted as distance, dragging back undoes either, it stops red only when no place fits, and Escape puts it back; covered shortcuts move to the nearest empty cells; Cancel restores widget and shortcuts; a smaller grid shrinks widgets to fit and moves displaced shortcuts to the nearest empty cells; missing sizes load as 5×1 and 3×3; Undo appears only when other things moved and reports a changed layout instead of overwriting it; a grid shrink that moved or shrank something offers Undo of the grid size too, and consecutive slider steps merge into one Undo |
| Icons | Concurrency, cancellation, timeout-through-body-read, validation, object URL cleanup; a tab that unloads mid-decode keeps cached icons and the atlas; atlas fallback, invalidation, profile-switch guards, and shared cache budget; lasting failures block for 24 hours, temporary ones back off five minutes in memory and clear on `online` |
| Monograms | The explicit Monogram mode makes no icon request; the chosen color, custom character, and fill persist across icon-source changes, import, and duplication; an empty character stays automatic |
| Backgrounds | Cached offline load, error status, limits, eviction, object URL cleanup; a tab that unloads mid-decode keeps the cached original and derivative; gradient presets follow the effective theme, keep their own pattern, and survive reload, profile switch, and failed saves; the WebGL drawing stays dithered, stacks overlapping clouds like the CSS fallback (first layer on top), falls back to CSS without WebGL, and recovers a lost context when the tab becomes visible; orphan deletion checks stored metadata |
| Image fields | Paste, drop, and Choose validate before use; a rejected image keeps the current one; the local-image chip shows a thumbnail and the stored dimensions, the same after a reload; typing cannot change a local image; × also forgets the remembered background URL; file drops that miss the field never replace Lia |
| Label colors | Automatic solid/image contrast; White, Black, and retained Custom values |
| Theme | Auto follows the OS scheme; per-profile Light/Dark override persists before commit and survives import and profile switch; label colors track the effective theme |
| Glass effect | Glass/Opaque persists per profile before commit; both themes honor the setting; survives import and profile switch; light Glass dialogs keep 4.5:1 for secondary text, and Delete keeps the shared red |
| Control bar auto-hide | Global on/off toggle (formerly per-profile); persists before commit, survives import and profile switch, and applies from cross-tab storage changes |
| Imports/exports | v2 shape, shared-asset deduplication, limits, destructive confirmation |
| Profiles | Maximum five; cannot delete the last; inactive records stay lazily loaded; unreadable records are reported by export and switching, not dropped |
| Profiles menu | Dragging a row's handle keeps the menu open and persists the new order; rename ignores IME-composing and repeated keys, Escape cancels only the rename, and focus returns to the row's rename button; Option/Alt + number shortcuts are ignored (and not default-prevented) while profiles are off |
| Onboarding | Offered only without a prior profile index or while in progress; imports never carry onboarding state, the online-features decision, or tip dismissal; the ready step's tips show this platform's keys, More hidden actions starts closed, follows the saved Search choice, opens from the keyboard as a flyout that never changes the dialog's height, stays open on a press inside it, and closes on a press outside it, Escape (also with focus left on the page), or focus moving elsewhere in the dialog in either direction, and See all keyboard shortcuts returns focus to itself |
| Dialogs | Each dialog opens through `showModalDialog` and starts on itself, its text field, or a confirm's safe choice, never Close, also when opened from the keyboard; a new dialog gets a row in the focus table in `tests/e2e/dialog-focus.spec.cjs` |
| Control-bar menus | Tab enters an open flyout from its button and leaves to the next bar control; closing a keyboard-opened dialog returns focus to its opener or that flyout's button; pointer opens don't pin the auto-hidden bar; open menus survive window switches; a refocused button does not reveal an auto-hidden bar; drags close menus |
| Context menu | Only HTTP(S); a request queued while no Lia page was open joins the first render without waiting on the network or the worker; the worker's favicon prefetch respects online features and lasting failures, writes only the staging cache, and the page validates staged bytes before caching them; request is queued for the profile active at click time; the item is greyed out while that profile's grid is full; an open tab shows the full-grid notice once, when visible; the flag never surfaces through `reportStorageError` |
| Online features | Every title, favicon, image, chat, and Lia-built search path checks consent; turning them off aborts queued and active work; Monogram and local-only modes make no requests; Browser default search works with them off, in the current tab and in a background tab, and a pending switch to another engine asks for them |
| Permissions | `manifest.json`, README, and data/privacy documentation agree |

Never include real browsing data, exported user configuration, or uploaded user
assets in fixtures, logs, documentation, or commits.
