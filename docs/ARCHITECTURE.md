# Lia architecture

Lia is a build-free Manifest V3 extension with two runtime contexts:

```mermaid
flowchart LR
    User["Browser user"] --> NewTab["newtab.html + app.js"]
    User --> Menu["Chromium context menu"]
    Menu --> Worker["background.js service worker"]
    Worker --> Storage["chrome.storage.local"]
    Storage <--> NewTab
    NewTab <--> Cache["Cache Storage"]
    Worker --> Cache
    NewTab --> Web["HTTP(S) pages and image hosts"]
    Worker --> Web
```

The new-tab page owns the UI and almost all application logic. The service
worker exists to accept context-menu commands when no Lia page is active, and
downloads the favicon for such a command ahead of time.

## Runtime files

| File | Role |
| --- | --- |
| `manifest.json` | Declares the new-tab override, service worker, permissions, and host access |
| `newtab.html` | Static semantic structure, dialogs, template, and script order |
| `styles.css` | Responsive layout, surfaces, backgrounds, drag, and modal states |
| `app.js` | Application state and orchestration |
| `background.js` | Context menus, the pending-add queue, and favicon prefetch |
| `remote-fetch.js` | The credential-free `fetchRemote` and the bounded image body reader, shared with the worker |
| `url-policy.js` | Pure URL normalization and validation, the shared URL length limit, and the default favicon address |
| `title-policy.js` | The shortcut title length limit, truncation, and copy names, and bounded page-title reading from a response: encoding detection and title parsing |
| `search-policy.js` | Pure search-provider, rectangular occupancy, and relocation rules |
| `widget-layout-policy.js` | Shared rectangular widget placement, Notes sanitation, capacity, and relocation rules |
| `connected-features-policy.js` | Pure installation-local consent sanitation and enablement rule |
| `label-color-policy.js` | Pure label-color sanitation and contrast selection |
| `theme-policy.js` | Pure theme sanitation and effective-theme resolution |
| `glass-policy.js` | Pure glass-effect (Glass/Opaque) surface-treatment sanitation |
| `gradient-policy.js` | Pure gradient preset catalog, preset ID sanitation, and per-theme colors |
| `gradient-renderer.js` | WebGL drawing of dithered gradient backgrounds and their cloud geometry |
| `fallback-icon-policy.js` | Pure fallback-monogram letter, custom text and Fill sanitation, text size and centering, emoji detection, and hostname color selection |
| `image-policy.js` | Pure header-level dimension parsing for PNG/JPEG/WebP/ICO, the decode limits, Base64 image decoding, and the static format checks for icon and background bytes and data URLs |
| `cache-policy.js` | Pure asset-reference and icon-eviction selection |
| `transfer-policy.js` | Pure decoded-size accounting for Base64 data URLs |
| `link-drop-policy.js` | Pure dropped-link URL extraction and empty-cell target evaluation |
| `tile-selection-policy.js` | Pure selection-chord test, box hit-testing, group drop with displacement, and Open order and result messages |
| `grid-keyboard-policy.js` | Pure arrow-key reading, the next shortcut in a direction, the next place a held item may land, and the spoken messages |
| `shortcut-copy-policy.js` | Pure Copy to and paste placement plan (first free cells, duplicate skips, room check), the pasted-links check, and their result messages |
| `new-shortcut-policy.js` | Pure unseen-shortcut list sanitation, the 625-ID cap, and ordered merging of marks and clears |
| `keyboard-help-policy.js` | The Help sheet's rows, per-platform key names, and which rows hide while a feature is off |
| `tour-policy.js` | Pure tour step order, availability, instructions, and completion checks, cell choice for added sites, and address checks |
| `bulk-add-policy.js` | Pure Add multiple shortcuts list: splitting entered text, each address's status and reason, and the status and button text |
| `state-transaction.js` | Pure persist-before-commit helper |

The policy files use a small UMD-style wrapper: Node tests consume
`module.exports`, while the extension exposes frozen globals. They must load
before `app.js`.

## Startup choices and empty profiles

These installation-local choices load with the startup storage batch. None of
them belongs to a profile, and configuration imports never carry or bypass
them. An import may replace profiles and setup data, but it keeps this
installation's online-features decision, onboarding status, and empty-profile
tip dismissal.

### Online-features consent

Lia checks consent for online features before every remote request and before
every chat or search submission that opens a URL Lia builds. Opening a saved
shortcut is an ordinary user navigation and does not require this consent.
Neither does a Browser default search, which hands the submitted text to the
browser's own search engine through `chrome.search`, as the address bar would. Revocation invalidates queued work and aborts
active icon, background, and title requests. Late results must revalidate
consent before committing UI or cache state. The key is outside profile and
import/export schemas.

### Onboarding

A fresh installation is identified before the default profile is created, by
the absence of both a stored profile index and a completed onboarding state.
Onboarding is offered only then, or when the stored state is explicitly
`in-progress`, which resumes the flow after reload. Existing installations
therefore do not receive an upgrade-time interruption merely because they lack
the onboarding key.

Quick setup keeps the search engine in its profile draft alongside widget
visibility. Its selector uses the built-in engine catalog and retains an
existing custom engine when resuming setup. Hiding Search retains the selection.
Continue persists the engine with the other setup choices before committing
live state, following the same persist-before-commit rule as the settings it
configures. Choosing a provider does not contact it or grant consent for
online features.

### Tour

**Take the tour** on the ready step completes onboarding exactly as **Start
using Lia** does, then `startTour` shows a bar with one instruction at a time.
**Take the tour** in the Help sheet calls `startTour` at any later time, and
hides during setup and while a tour is under way. The tour is a page-local
object with no storage key, so a reload ends it. `tour-policy.js` holds the
steps in order: add sites, swap two shortcuts, select and move several, resize
a widget, and choose a background. Steps that the page cannot do are left out:
the shortcut steps need two shortcuts, and the resize step uses Search, or
Notes when Search is off. A page with three or more shortcuts, such as a
restored backup, starts at the swap.

`syncTour` runs after the renders and commits a step can depend on. It compares
committed state with where the step started, so a preview, a failed save, or a
move to an empty cell never finishes a step. A profile switch starts the
comparison over. A finished step shows a check for 900ms before the next one,
and the next step ignores **Skip step** for its first 500ms, because that press
may have been meant for the finished step. Adding sites and choosing a
background have no single result, so they wait for **Next**. Choosing the Image
type counts only once there is an image. The outline is the `is-tour-target` class on the real control, and
the step before it always removes its own.

The first step's field adds through `saveTiles` like bulk add, including the new
marks, title lookups, and online-features checks. Sites fill the rows under
Search, inside its width, before any other free cell. A lone word such as
`youtube` is refused with a suggestion, as in Add multiple shortcuts, although
the Add dialog and the editor accept it as a host name. Addresses that cannot be added stay in the field with the
reason.

While the tour shows, `body.has-tour` raises `--notice-bottom` by the bar's
measured height, so the selection bar and notifications stack above it, and
`positionControlFlyout` keeps open flyouts above it. A grid taller than the
window gets bottom padding to scroll its last row clear of the bar, and each
outlined control scrolls into view. A grid that fits does not move. The empty-profile tip
hides, and an auto-hidden control bar stays revealed while the tour points at
**Settings**. Escape keeps its usual meaning and does not end the tour.

### Empty-profile tip

The first profile starts with no shortcuts; existing profile records stay
unchanged. The empty-profile tip uses the installation-local
`liaEmptyProfileHintDismissed:v1` key. Only literal `true` counts as dismissed.
Startup reads it in the profile preference batch before the first render.
Dismissal disables its button while saving, then hides the tip only after the
write succeeds. Storage failures retain the tip and use the existing storage
error message. Other tabs apply the key's changes through the storage listener.
Profiles and configuration transfers never include this key.

The tip is an overlay, not a grid occupant. It spans the grid's central
five columns, or a narrower grid's width, and is centered in row `defaultSearchPosition(settings).y + 1`, regardless of Search's
current position. It appears only with zero shortcuts and no dismissal. A
visible Search or Notes footprint crossing that row's central five columns hides
it. Tile and widget rendering re-evaluate it in the same task, including the
atomic initial render and profile-switch commit. It reserves no cells and never
moves widgets or shortcuts. Dragging widgets use their snapped drop target for
the same overlap check, so the tip follows the preview and keeps the committed
position while the drop is invalid. Only its visual plus chip and the dismiss button
receive pointer events, and board panning and selection presses skip its
dismiss button; the plus chip has no action or keyboard focus. Hovering it
highlights Add shortcut and holds an auto-hidden control bar open without
changing the bar's hover state.

## Startup sequence

`app.js:init()` coordinates these startup stages:

1. Begin opening the remote-image Cache Storage buckets, then issue one batched
   browser-local read for global preferences, the profile index, active ID,
   hot active-profile mirror, pending context-menu additions, the unseen-shortcut
   list, and remote-cache metadata. Cache opening overlaps
   the profile read. When the mirror matches the active ID and its summary
   (name, size, and uploaded-asset references) agrees with the index entry, a
   fresh tab does not wait on a second browser-local read for the active
   profile. A mirror with another ID or a disagreeing summary is stale. Startup
   then reads the canonical record, never rewrites the index from the mirror,
   and rewrites the mirror with the active write.
2. Conservatively recover damaged current profile storage, or
   create the default profile when no valid profile exists.
3. Sanitize the active profile's settings and shortcuts, then paint the empty
   page with the [startup backdrop](#startup-backdrop) color.
4. After profile recovery completes, sanitize the cache metadata
   and begin cache maintenance with the complete profile state available. The
   tab records the stored metadata as its sync baseline before any trimming.
5. Add any [context-menu shortcuts](#context-menu-queue) queued while no Lia
   page was open, then restore the active profile's icon and background assets.
6. Apply settings and perform the first grid render. Tile and widget
   transform transitions stay off until that render paints, so Search and
   Notes appear in their final positions instead of easing there.
7. Attach UI, storage-synchronization, context-queue, and idle-maintenance work.

The preload barrier in step 5 is intentional. Initial tiles, icons, and
background appear as one complete view instead of popping in individually.
Inactive profile records and assets are not loaded during normal startup.
Within the preload barrier, uploaded icon references are decode-warmed
alongside cached remote icons so uploaded icons paint in the same frame as the
rest of the grid.

The startup read path trusts validation performed when bytes were stored.
Cached static icons and self-generated background derivatives are checked for
stored size, type, and decode success without rescanning their headers.
Previously validated original background bytes are also reused when producing a
larger derivative. Icon maintenance independently revalidates cached bytes.
New remote and uploaded image inputs are always header-checked before decoding.

A shortcut without a usable icon shows a monogram: the first letter or number
of its title (or else its hostname) in white on one of twelve fixed colors
chosen by hashing the hostname. Shortcuts can also select Monogram explicitly,
with no icon download. An optional per-shortcut color overrides the automatic
fill in both modes and remains stored while an image is active. Custom fills
choose black or white lettering for contrast. Optional custom text, up to two
graphemes from `Intl.Segmenter` as typed or a single emoji, replaces the
automatic letter and no longer follows renames; an empty value means automatic.
Text whose first grapheme draws nothing of its own, such as a lone combining
mark or a zero-width character, or is longer than 32 UTF-16 code units, is
stored as empty, and such a second grapheme is dropped. Only a short prefix of
the input is segmented, so a huge value costs no more than a short one. Version
1.2.0 shows only the first character of newer text, as a capital, and drops the
rest when it next saves the profile.

A single capital, digit, or symbol draws at 0.6 of the tile on the stylesheet's
own baseline. Two characters, or a lowercase letter that has a capital, go
through `measuredMonogramLayout`, which measures the text once per page on a
canvas in the page's font. Two characters draw at 0.46, and text wider than
0.78 of the tile shrinks to that width. Text that is all lowercase centers the
part above the baseline and lets a descender hang, scripts without case center
all their ink, and anything else keeps a capital's baseline. Emoji, detected by
emoji presentation, the emoji variation selector, a skin-tone modifier, or a
full keycap, draw at half the tile instead of 0.6 of it. With Fill off the tile
is transparent, emoji grow to 0.78 of the tile, and letters keep 0.6 in the
label color and shadow so they read on the wallpaper. The editor's Characters
row appears only in Monogram mode. It reads the box's value and selection just
before each edit, so when an edit doesn't fit, one typed character replaces the
second character (or the first, with the caret at the start), and a longer
paste, drop, or composed word, or an emoji, replaces everything. The caret
stays after what was typed. Typing after an emoji replaces it. Clicking into
the box selects its text, as Tab does. The preview's color button hides while
Fill is off, and a favicon fallback uses the same text and fill. A button on
the editor preview's corner opens the native color picker when the preview
shows an explicit monogram or favicon fallback; a visible remote image retains
the refresh action. When a favicon fetch has failed behind its fallback, a
second corner button retries it; it stays hidden while the favicon is still
loading or when online features are off. The preview itself is not interactive.
Color, text, and Fill edits are drafts until Save succeeds, and Cancel discards
them. The monogram is a CSS fill and text, so it needs no decode and paints
with the rest of the grid. A filled monogram looks the same in every theme
because shortcut icons do not follow the theme. A letter without its fill takes
the label color, so it follows the theme when label colors are automatic.

Uploaded-icon object URLs follow the same active/staged-view principle as
remote icons: the destination profile protects its references while it is
prepared off-screen, superseded loads are revoked once no live consumer needs
them, and a teardown generation prevents a late storage read from repopulating
the URL map after `pagehide` cleanup.

### Startup backdrop

Before the profile read resolves, CSS paints the effective system-theme neutral
so a delayed storage read cannot expose the browser's white canvas. Once the
active profile is sanitized, `applyStartupBackgroundColor` sets one color
inline on `body`:

- a solid background uses its own color;
- a URL or uploaded image uses its sanitized representative color
  (`bgColorHint`);
- a gradient uses its preset's base color for the effective theme;
- an image without a usable hint uses the effective theme's neutral color.

The neutral colors in `app.js` match each theme's `--bg` canvas color in
`styles.css`, so this hand-off causes no color flash.

This color is only a backdrop while the preload barrier restores the profile.
It must not make tiles, controls, or a partially restored image visible early.

The representative color is derived from a bounded 32x32 center-crop sample
when an image is already being validated, then stored with the profile so
startup does not reanalyze that image on every tab. Automatic label color
compares Lia's near-white and near-black colors against the exact solid
background or this representative image color. Gradient backgrounds and images
without a usable hint follow the effective theme.

## State and persistence

`state` in `app.js` contains the active profile view, lightweight profile
summaries, rendering state, decoded object URLs, cache metadata, and in-flight
work. `chrome.storage.local` is authoritative; direct-page preview falls back
to `localStorage`. The preview ignores malformed JSON per record so remaining
valid records can recover. Preview write errors retain their original cause,
including quota errors that must surface without a silent Notes retry.

### Single-tab persistence

A user change must never stay committed in memory after its storage write
failed. State-changing paths prepare a candidate, persist it, and only then
update the authoritative committed record (such as the active profile's
settings), live state, and the UI. `state-transaction.js` holds the shared
helper.

Two groups of controls preview their effect before the write completes:

- Control-bar auto-hide previews its effect optimistically with the control
  disabled, and rolls back to the last committed value when the write fails.
  `withControlsDisabled` returns keyboard focus to a control that lost it while
  disabled.
- Appearance controls, including Theme, stay enabled and preview through
  `state.settings`. Their committed record remains
  `state.activeProfile.settings`. A failed write or size-limit check restores
  only the still-current failed preview, so it never replaces newer edits.
  Settings sanitation returns a fresh value because these preview inputs are
  mutable.

Every other path stays persist-first. Uploaded backgrounds finish preparation
and persist before replacing the visible image, so stale processing cannot
preview into another profile (see [Upload ownership](#upload-ownership)).

Active-profile saves and switches are serialized through one save queue.
Profile creation and duplication derive their index placement inside the save
queue after preloading. Inactive deletion also derives its remaining summaries
inside that queue. Configuration replacement holds the same boundary through
asset preparation, persistence, preloading, and live commit; a successful
replacement invalidates queued mutations from the previous store, including reused IDs.
Profile imports use the index-mutation queue. A refresh blocked by a failed
Notes save retains a fresh-storage-read request and resumes after a successful
Notes retry, without replaying older global preference values.
Exports and active-profile duplication flush Notes drafts and wait for queued
saves before capturing records (see
[Recovery and compatibility](#recovery-and-compatibility)).

### Cross-tab writes

Expected storage-change events from the same page are matched by their canonical
serialized values and ignored within a bounded expiry window, while changes
from other Lia tabs still apply. Chrome emits no event for an unchanged value,
so profile writes omit index, selection, record, and mirror keys whose stored
value already equals the new one. An identical write registers no expectation
that could swallow a later external change back to that value, and a save with
nothing to change skips the storage call but still advances the index baseline.
Same-page notification fingerprints ignore object key order.

External changes from another new tab reload and atomically commit the
affected profile view. A refresh captures the committed profile, summaries,
settings, and Notes draft before loading; its animation-frame guard rejects
stale candidates and rereads storage when a local edit wins during the wait.
Pending context-menu additions are processed independently of refresh failures.
Routing and writes use the stored profile index and active
selection so stale visible summaries cannot redirect an addition or replace the
index. Requests are acknowledged only after persistence, and the redraw
preserves unsaved Notes drafts.

Installed-extension initialization, profile writes, and deferred record
deletion acquire the `lia-profile-store` Web Lock across extension tabs. Writes
compare the observed stored index and affected canonical records with committed
baselines before persisting. A conflict aborts the write, reports it, and
schedules a refresh so the user can retry; it never replaces another tab's
changes. Sanitized comparisons retain compatibility with records missing
optional fields. Stored index baselines remain separate from summaries repaired
for display. External refresh holds this lock across its index,
active-selection, and canonical-record reads to capture a coherent snapshot
without loading inactive profiles. External view commits also enter the local
save queue, preventing refreshes from replacing state during a write. How a
hidden document commits without holding that queue is described in
[Profile switching](#profile-switching). Direct-page previews retain their
storage fallback without this extension lock.

Sanitizers and speculative reads never advance write baselines. Ordinary writes
use explicit source records or the committed active record. Configuration imports
capture every original raw record before asset preparation, including unopened,
missing, and soon-to-be-removed records, then compare those snapshots under the
write lock. Prepared imported assets and their profile references are stored in
the same guarded batch, so rejected replacement writes leave no new durable
asset batch. Object property order and the index's asset-reference set order do
not create conflicts; profile and shortcut array order remains significant.
Committed-record comparison sanitizes both sides with the same profile-index
context as loading. Widget writes sanitize their fields and reject overlapping
or invalid positions before storage, preserving the committed Notes text and
unsaved draft. Conflict errors retain their user-facing messages and carry
distinct codes for external storage changes, queued layout collisions, and
superseded onboarding.

The active-profile selection is deliberately last-write-wins: an explicit switch
or confirmed configuration import sets its requested selection, even if another
tab changed only that selection in the meantime. Record and index changes still
conflict; ordinary profile saves preserve the newer selection and hot mirror.
A pending external current profile always takes the record-writing switch path,
which forwards its observed index baseline.

Queued shortcut changes apply only fields changed from the caller's snapshot
to current committed tiles, then recheck grid bounds and both widget
footprints. Context-menu drains read canonical records even if refreshing the
visible view failed and retry one conflicting write with fresh routing before
acknowledging requests. Deferred record deletion rechecks a complete current
index inside the lock, preserving IDs reused by a later import.

### Profile record layout

Profile records are independently writable. The profile index contains only
order and summaries: ID, name, the optional `unnamed` marker, metadata byte
size, and referenced uploaded assets. Every place that shows a profile's name
goes through `profileDisplayName()`, because an unnamed profile shows its place
in the list instead of its stored name. This keeps startup proportional to the active profile instead of every
profile. A hot-record mirror is rewritten alongside active-profile saves and
active-ID switches so startup can build the initial view from one batch read.
A switch writes the already-loaded destination to the mirror without
unnecessarily rewriting its canonical record; both contain the same profile
data. The mirror follows the stored-active profile rather than the profile this
tab shows: inside the lock, a write that carries the stored-active profile's
record also writes it as the mirror, so renaming that profile from a tab whose
refresh is deferred cannot leave an older copy behind.

See [data and privacy](DATA_AND_PRIVACY.md) for exact keys and record shapes.

## Grid rendering

Shortcut positions are integer cells. The optional search widget is a separate
profile record that reserves a rectangle one row tall (5×1 by default); it is
not represented as a shortcut. When a record loads, `normalizeTilePositions`
repairs invalid or overlapping stored positions in two passes. Every in-bounds
shortcut keeps its cell, and the first of two shortcuts on one cell wins. Only
overflow and duplicate shortcuts then move, in stored order, each to its
clamped cell or else the first free cell.

A grid shrink places things differently, in `prepareGridDimensionCandidate`.
Both widgets settle first, from the shortcuts that still fit: each keeps its
position, clamped inside the new grid, and Notes moves only when that position
overlaps Search. It then takes the position covering the fewest of those
shortcuts, with reading order breaking ties; shortcuts the shrink cuts off do
not count against any position. Then every shortcut outside the new grid or
under a widget moves to the nearest free cell with `relocateTilesToNearest`,
the rule widget resizes use (see [Widget sizes](#widget-sizes)): straight-line
distance from where it was, in reading order, with reading order also breaking
ties. A shrink therefore moves just the shortcuts that no longer fit or that a
widget now covers, and keeps them near where they were. Shrinking a grid is
allowed only when its cells can hold every shortcut plus both visible widget
footprints. A widget larger than the new grid shrinks to fit it, never below
its minimum size, and the preview says so; the smaller size is saved with the
grid. Below a widget's minimum the shrink is refused. When Notes cannot fit
because Search sits on a row that leaves no area of Notes' size, the refusal
names Search and says to move it; moving widgets automatically is deliberately
not done.

Duplicate places the copy with `nearestFreeCell()` in
`widget-layout-policy.js`: the free cell nearest the original by straight-line
distance, outside both visible widget footprints, the same distance rule that
widget resizing and grid shrinks use for displaced shortcuts. Equal distances
prefer the original's row, then closer rows, then rows below, then the right
side, so the copy lands beside the original and after it in reading order when
it can. Resizing and grid shrinks keep reading order as their own tie-break.
After the save commits,
`revealTileElement()` scrolls the board just enough to show the copy when it
lands past the visible edge of a panned grid. The Add dialog and bulk add
reveal their new shortcut the same way; bulk add reveals the first one, where
its run of reading-order cells starts. The copy then slides out of the original into its cell in
320 ms, above other shortcuts and widgets so it never passes behind a
neighbor. The Web Animation uses the individual `translate` property, which
composes with each tile's positioning `transform`. It runs only for the
user's own Duplicate, never for renders, profile switches, or other tabs'
changes, and is skipped with reduced motion, which the global stylesheet rule
does not cover for Web Animations. A full grid shows the "Grid is full"
message and saves nothing.

While the editor form differs from the shortcut it opened with, Duplicate reads
Save new and Copy to reads Save to. `editorFormState()` serializes the fields
as Save would store them, so a link that canonicalizes to the saved one is no
edit, and `openEditor` keeps that snapshot, and `syncEditorEdited()` sets
`#tileForm[data-edited]` on every input, change, and composition end, and when an
icon is uploaded or cleared, so undoing an edit restores the old labels. Each
button stacks both labels in one inline-grid cell and crossfades between them
in 150 ms with `opacity` and `visibility`, so it keeps the longer label's width and the action row never
shifts while typing; the hidden label is left out of the accessible name.
Save new and Save to validate the form like Save and read it through
`readEditorDraft()` and `editorDraftTile()`, which Save shares, so a new upload
is stored once as an asset. Save new keeps the typed name without " copy";
Save to passes the edits to `copyShortcuts()`, whose result says the shortcut
here is unchanged; when the destination stores nothing, it says why in the
editor, which stays open with the edits. Neither writes to the original,
and Save new still adds its shortcut if another tab deletes the original while
an upload is stored. All three wait, disabled, while a chosen icon is read.

`renderTiles()` ends with `syncEditorWithBoard()`. When another tab deletes the
shortcut open in the editor, it clears `#tileId`, keeps the old ID in
`#tileForm[data-restoring-id]`, and turns Save into Add with Delete, Duplicate
and Copy to hidden; `#tileDeletedNotice` takes their place in the footer, so
nothing above it moves. Add then stores a new shortcut,
which `persistEditorTile` places in the old cell when it is still free. If the
shortcut comes back, as after Undo in that tab, the editor edits it again. A stored upload is handed to
`scheduleProfileAssetCleanup`, which keeps it while any profile references it.

A shrink that moved shortcuts or a visible widget, or shrank one, offers the
layout Undo with kind `"grid"`, which restores the grid size as well (see
[Widget sizes](#widget-sizes)). Its message lists moves before shrinks, in the
order the slider's preview line uses ("Moved 2 shortcuts and shrank Notes").
Changes to a hidden widget's stored rectangle don't count. Each slider key
press saves on its own, so a grid change made while a grid Undo is pending,
from the layout that Undo would replace, merges into it: Undo returns to the
size and positions before the first step, even when a later step grew the grid.
A slider that had focus keeps it across each save through
`withControlsDisabled`.
Using a notification is not a click outside an open flyout
(`handleDocumentClick`), and neither is closing a failure, so a grid Undo leaves the settings menu open with the
sliders at the restored size, and focus returns to the slider whose dimension
changed. If the menu was closed first, focus returns to the Settings button.

Search and Notes inset their visible horizontal edges by the same margin as
shortcut icons. Vertically they follow the icons too: `--tile-padding-top` is
where an icon starts in its cell, 4px with labels showing, and
`body.hide-labels` sets it to `(--cell - --icon) / 2`, where a centered icon
starts. Notes' top and bottom edges line up with the tops of the icons in its
first row and the bottoms of those in its last. The Search bar
(`--search-bar-height`) stays centered on its row's cells, so with labels
showing it sits between the rows rather than on the icon line, because an icon
and its label read as one block. The tile edit button, the selection check, grid preview slots
and drop targets read the same variable, so none of them needs its own
hidden-labels rule. Their reserved cell rectangles and drag destinations stay
unchanged.

Row and column slider input prepares a detached candidate with the same
placement used by the final commit. While the slider moves, the board shows
that candidate: the grid preview's edge outlines the new size, centered as
the committed grid will be, with a slot in each empty cell, and every shortcut, Search, and Notes
sit at their candidate cells offset by the re-centering (see
[Move previews](#move-previews)). `gridDimensionPreviewOrigin` computes that
offset per axis the way the board will lay out: `.board-wrap` centers the grid
with auto margins, which drop to zero once the grid outgrows the wrap, and the
wrap's scroll position clamps to the new scroll range. A plain half-difference
of the two sizes would misplace items on any board that overflows or is
scrolled. Only shortcuts whose saved cell changes get
the moved dot. The commit places items without their transform transitions,
because the grid re-centers at once and easing would start each item from the
old origin. Invalid candidates outline the size in red, leave the board as it
is, and revert on release; valid candidates are persisted before the prepared
settings, tiles, and widgets become live state. Profile identity and
interaction-generation guards prevent stale previews from committing.

Search and Notes are rectangular occupants, not shortcuts. Every path that
places shortcuts must reserve both visible widget footprints. That includes
shortcut creation, Undo, context-menu additions, grid resizing, profile loading
and copying, recovery, and imports. Only shortcuts that a widget now
covers move, never unrelated ones. A dropped widget or group leaves a spot
behind, so it swaps with the shortcuts it covers (see
[Search widget](#search-widget)). Turning a widget on, resizing one, shrinking
the grid, and repairing an overlapping layout on load or import leave no such
spot, so `relocateTilesToNearest` moves the shortcuts to the nearest empty cells
(see [Widget sizes](#widget-sizes)). Load repair clears Search first and Notes
second, so a shortcut in a damaged record can move twice.

### Widget sizes

Each widget record stores its size in cells: `width` for Search (height is
always one row) and `width` and `height` for Notes. Records and version-2
exports without a size keep the original 5×1 and 3×3. Search is at least 4
cells wide, the narrowest bar whose controls all fit at the smallest icon size;
Notes is at least 2×2. Neither may exceed the grid. Sanitation clamps a stored
size to those bounds, so a smaller grid shrinks an oversized widget. The
widget elements take their size from `--search-span`, `--notes-columns`, and
`--notes-rows`, which CSS multiplies by the live cell and gap.

The Size field in each widget's settings dialog has Width (and for Notes,
Height) steppers in one row, then the status line. Dragging a widget's edge is
the main way to resize, so the steppers stay quiet: each value sits in a
capsule on the segmented controls' track, with bare glyph buttons that fill
like a selected segment on hover. Edge resize is pointer-only, so the steppers
are the keyboard and screen reader path. The dialog has no grid map: the board
behind it previews each step. `prepareWidgetResize` in
`widget-layout-policy.js` computes every draft from the committed widget, so
stepping back returns the widget and its shortcuts to where they were:

- The resized rectangle always contains the old one when growing, or lies
  inside it when shrinking. Notes keeps its top-left corner and grows right and
  down. Search splits growth across both sides, alternating, so it stays
  centered.
- Growth first fills completely empty lanes (rows or columns spanning the
  widget, with no shortcut or other widget) directly beside it, so it moves no
  shortcut it can avoid. Notes uses the empty lanes after it, then those
  before it, then grows right or down as usual; Search splits evenly within
  the empty lanes on both sides, then splits the rest. A lane with even one
  shortcut is not empty, because weighing partly filled lanes would let the
  choice flip between steps. Each extra cell only extends the widget, so the
  edge already moved never moves back. This is the only way shortcut
  positions affect the growth direction.
- When the preferred side meets the grid edge or the other widget, the next
  nearest position is used, so growth turns toward the open side.
- Only when every position overlaps the peer does the peer move. For each
  position in order, the peer tries four straight slides (right, left, down,
  up), each just far enough to clear the resized widget and staying on the
  grid. Slides along the axis that grew come first, so repeated steps keep
  pushing the peer the same way, one cell further each time, until the grid
  edge stops it; only then does it try the other axis. Shorter slides break
  ties, and decide alone when both or neither axis grew. The first position
  with a valid slide wins. The peer keeps its size, and nothing moves
  diagonally. If no position has a slide, the size is blocked.
- Shortcuts that either widget's new rectangle covers move, in reading order,
  to the nearest empty cell by straight-line distance. Apart from the empty
  lanes above, shortcut positions do not decide the growth direction or the
  slide. Free space is the grid minus
  both widgets minus all shortcuts at every placement, so the policy checks it
  once, before placing anything, and blocks the size if it is short.

A blocked step marks its button `aria-disabled` rather than `disabled`, so
focus stays on it: a held or repeated key stops at the limit instead of moving
to the partner button and stepping back. The status line says why
(the other widget can't move, too few empty cells, or the grid edge), how far
the other widget slides, and how many shortcuts the draft moves. An empty status
line takes no space, so the dialog has no blank band above its buttons. When a
message appears the dialog grows, so `pinWidgetSizeDialog` keeps the top it
opened at (`is-top-pinned`) and the dialog grows downward without shifting the
steppers under the pointer. Closing unpins it, and a window resize centers and
pins it again. Each increase button uses the status line as its description, and
pressing a blocked one announces the reason again. If only shortcuts or the
grid changed under an edited draft, the reset notice says "The grid changed"
without blaming another tab, because a context-menu add in this tab can do it.

The value outputs are not live regions. Each step instead updates one hidden status
region with the new value, the slide, the shortcut count, and any block reason,
so opening the dialog announces nothing. Both widgets preview the draft behind
the dialog, and rendering either widget reapplies the open preview. The
shortcuts the draft would move sit in their new cells with the moved dot, as in
a drag ([Move previews](#move-previews)).
Closing the dialog without saving restores both widgets and the shortcuts.

The dialog records both widgets' committed rectangles and visibility when it
opens. If another tab moves, resizes, or hides either widget, or changes the
grid so that the draft no longer fits, an untouched draft rebases silently and
an edited one resets with a notice naming what changed. Save recomputes the
resize against the profile in the save queue. It rejects the save as a
conflict unless both stored widgets still match what the draft started from
and the new size still fits, so a slide is never based on a layout the dialog no
longer shows. Both widgets and the shortcuts are written in one profile record
through the shared layout writer.

A widget drop or size Save that also moved shortcuts or the other widget
offers Undo in the shortcut Undo notification, which names only those side
effects ("Moved Search and 2 shortcuts"); Undo still reverts the widget
itself. Plain moves into empty cells offer nothing. The snapshot, comparison,
and restore functions live in `widget-layout-policy.js`. The notification
keeps one pending record, so a new deletion or layout change replaces it,
except that a consecutive grid change merges into a pending grid Undo (see
[Grid rendering](#grid-rendering)). Switching profiles ends it: the switch
dismisses it when it starts and again when the destination view commits,
because a save already queued when the switch began can offer Undo while the
destination preloads. Undo snapshots positions and sizes only (each
shortcut's cell, both widgets' rectangles and visibility, and the grid
dimensions) from the profile inside the save queue, before and after the
write. Only a grid-resize Undo writes the grid dimensions back, through the
same layout writer. It restores the earlier snapshot through the layout writer
only if the stored layout still equals the later one, so it never reverts
titles, Notes text, or provider settings, and any other later move, add, grid
change, or another tab's edit makes Undo report that the layout changed
instead of overwriting it.

#### Edge resize

Dragging an edge or corner of Notes, or either end of Search, resizes the
widget directly. Each widget holds a `.widget-resize` layer of invisible hit
bands (`.widget-resize-zone`) whose only sign is the resize cursor, as on a
window edge; nothing is drawn on hover. Notes has a 12px band straddling each
side and a square at each corner. Search has one SVG per round end whose band
is a transparent 15px stroke on an arc concentric with the end, so the band
follows the curve. Bands take no pointer while the grid shows a drop preview
or a selection box, or the widget is being moved, so the cursor stays put
then. Notes does not clip its overflow, so its bands can reach past the
outline; the textarea clips itself to the card's radius instead. The settings
buttons sit above the bands, so a corner band never takes a click on them.

`handleWidgetResizePointerDown` captures the pointer on the band and records the
pointer's offset from the edges it holds, in grid lines (line n is the middle
of the gap before column or row n), so a press slightly off the outline does
not jump a cell. Past a 3px threshold each move rounds the pointer to the
nearest lines and, when they change, calls `prepareWidgetEdgeResize` in
`widget-layout-policy.js` against the committed layout:

- Only the held edges move. Each is clamped to the grid and the minimum size
  (`widgetSizeLimits`); the opposite edges never move.
- If the result overlaps the visible other widget, that widget moves, whole
  and never resized (`push` in the result):
  - First it slides along each held edge that crossed onto its side, just far
    enough to sit against the new edge (`push: "along"`). A corner tries both
    axes; the shorter slide that stays on the grid wins.
  - When no slide stays on the grid, it goes to the place on the grid that
    clears the result with the lowest straight-line distance from its own
    place plus one for each shortcut it would cover, so a slightly farther
    place beats moving a row of shortcuts but an empty corner across the board
    does not. Ties go to the nearer place, then reading order
    (`nearestPeerPlace`, `push: "relocate"`).
  - When no place fits, the held edge on each axis where the other widget lies
    wholly beyond the original stops at its near side, and the stopped
    rectangle with the largest area wins, so a corner drag that meets it keeps
    following the pointer on the free axis. The result reports `stop: "peer"`
    and the other widget stays.
  Each step starts from the committed layout, so the other widget's place
  depends only on the current edges: dragging back slides it back, and once
  the result no longer overlaps its own place, it is home.
- Shortcuts either widget covers move to the nearest empty cells by the
  rule widget resizes share. A size that needs more empty cells than exist
  returns `blocked: "space"`, and the drag keeps the last size that fit.

The preview uses the drag machinery: `previewWidgetPlacements` draws both
widgets, the other one where the step put it or at its own place,
`previewShortcutMoves` slides covered shortcuts with the amber dot, and
`dropPreviewKey` "resize" shows the empty-cell slots, which read both widgets
through `resizingWidgetPreview`. A moved widget carries `is-pushed`, which
brightens its outline like the resizing widget's, and slides on its own
transform transition, passing over shortcuts as `is-sliding`. The resizing
widget carries `is-resize-raised`, which puts it above both, so shortcuts slip
out from under its edge as they do under a dragged widget. `lowerResizedWidget`
removes the class after a release or cancel once every shortcut and widget
still sliding has landed, so none jumps on top partway. Size steps in the
settings dialog do not raise the widget. A pill (`#widgetResizeSize`, styled
like the grid size label) straddles the middle of the widget's top outline,
the Notes card's top edge or the top of the Search bar: "4 × 3" for Notes,
"Width 6" for Search, then what moves ("Moves Search and 2", "Moves 3"), or
in red why the edge stopped ("No room for Search", "Not enough empty cells"). A stopped edge also
turns the outline red (`is-resize-stopped`). Auto-scroll,
`replayDragPointer`, and `rebaseDragToLayout` treat the resize like a drag, so
it follows a scrolling board and a window resize.

Release saves through `persistUndoableWidgetLayout`, which offers Undo when
shortcuts or the other widget moved. The save recomputes the resize against
the profile in the save queue and writes both widgets and the shortcuts in one
record. It is dropped, restoring both widgets, unless both widgets still match
where the drag started and the recomputed widget, other widget and shortcut
moves match the last preview (`sameWidgetResizeResult`), so a shortcut or grid
change from another tab that this tab has not heard of yet never lands a
layout the user didn't see. Escape, a window blur, a keyboard click, and a
profile view change cancel it through `cancelGridDrags`. While the resize runs,
the root carries `data-resize-cursor` so the band's cursor holds wherever the
pointer goes.

When "Search with …" does not fit a narrow bar, the placeholder shows only the
provider name. If the name still does not fit, `updateSearchPlaceholder` marks
the input with `data-placeholder-clipped`, and CSS gives the placeholder the
typed-text end fade, held fixed because a placeholder has no scroll timeline. The input's accessible name always keeps the full text.

### Search widget

The search widget is a one-row occupant, 5 cells wide by default, that defaults
on in web-search mode. Its mode, search engine, chatbot service, custom
definitions, width, and last position remain stored while it is hidden.

`search-policy.js` owns the browser-neutral search-engine and chatbot catalogs,
custom-template validation and hostname-derived names, encoded destination
builders, default and sanitized widget shape, rectangular occupancy, and
relocation policy. The default engine, Browser default (`browser`), builds no
URL: `searchWidgetSubmission` returns the trimmed text, and the page passes it
to `chrome.search.query`, which searches with whatever engine the browser's own
settings name. The Chrome Web Store requires a new-tab page's search to default
to those settings through that API. The browser does not tell an extension
which engine it uses, so the bar reads "Search the web" for Browser default
instead of naming a provider. A profile that saved another engine keeps it; only
a missing or invalid engine falls back to Browser default. Every other built-in
provider ID is allowlisted and builds a fixed HTTPS prompt-passthrough URL. A profile may also retain one custom search and one
custom chatbot template. Custom templates are bounded, require HTTPS with
exactly one `%s` placeholder, reject embedded credentials, and remain inert
until explicit submission. Provider support uses no provider APIs, API keys,
automatic template checks, or background availability checks, and no query or
prompt text leaves the page before submission. Moving the search widget swaps it
with the shortcuts its destination covers: each takes the matching cell in the
widget's previous rectangle, so they keep their arrangement and moving the
widget straight back restores them. `swapCells` in `widget-layout-policy.js`
pairs all newly covered cells, empty ones included, with the vacated cells in
reading order, so when the two rectangles overlap the shortcuts still keep their
order. Notes and group drops use the same rule. Moves, search/chat
mode changes, and quick-provider changes are prepared as candidate profile updates
and committed only after storage succeeds.

Search submission waits for an in-flight mode or provider save and cancels if
that save fails. Only then does it check online features, because the save
decides whether the engine is Browser default; with no save pending, it checks
at once. It checks once more after building the submission, in case consent
was revoked meanwhile. Ordinary form submission replaces the
current Lia tab; for Browser default, `chrome.search.query` runs in Lia's own
tab. Cmd+Enter on macOS and Ctrl+Enter on Windows/Linux instead create a
background tab through `chrome.tabs.create`, with the same destination
validation and consent checks for online features. `backgroundTabPlacement`
puts it right after Lia's tab, behind the search tabs that page already opened
there, the way the browser places links opened in the background. It looks up
only those tabs, by the IDs it kept, never the user's other tabs. `chrome.search` has no
background disposition, so a Browser default search first opens an inactive
`about:blank` tab, waits for it to finish loading, and then searches in it by
`tabId`. Brave can accept that search without running it and without an
error, so Lia checks that the tab moved to an HTTP(S) address, tries once more
if it did not, and otherwise closes the tab and reports it, as it does when
the search fails outright. A blank tab the user closes first ends the search
quietly. The kept tab IDs last as long as the Lia page, so after a reload a new
search goes right after Lia again. A browser without `chrome.search` opens nothing and
says to choose another engine. The input handles the modifier before
implicit form submission, ignores the shortcut during composition or held-key
repeats, and retains the draft after background submission or tab-creation
failure. The arrow submit button, shown only while the input has text, is a
native submit control; Cmd/Ctrl-click and middle-click take the same
background-tab path, and the later clicks of a double click are ignored.
Browser default needs the `search` permission, which shows no install warning;
the rest needs no additional permission or stored preference.

The search input and search/chat mode buttons are never drag surfaces. The
three-dot settings button is the only pointer drag handle; ordinary activation
opens a self-contained modal. The search/chat segmented control switches the
persisted mode without clearing the draft, submitting it, or starting a drag.
Pointer activation of the inactive mode button returns focus to the search input
so typing can continue without another click. Activating the already-selected
mode opens its keyboard-navigable provider menu. The menu aligns with the left
edge of the whole mode switch, not the pressed button, so it opens in the same
place in both modes, 6px clear of the bar. Selecting a provider preserves the draft and returns focus
to the input. If the form is submitted while a mode or provider change is still
being persisted, submission waits and proceeds only after the candidate commits.
The mode, both selected providers, optional custom names and templates,
width, position, and visibility remain in the profile. Restore defaults in
Search settings also returns the width to 5, sliding Notes if needed, unless
Notes can't move out of the way. Selecting a built-in provider
does not erase a retained custom definition. Legacy stored records and version-2
exports without chatbot or custom-provider fields gain safe defaults during
sanitation.

### Notes widget

Notes is a plain-text occupant, 3×3 by default, that defaults off. Its text,
color configuration, text size, size, and position remain stored while it is hidden. It never
participates in online features.

`widget-layout-policy.js` supplies the shared rectangular primitives used by the
Search and Notes occupants, including resizing. The widgets are hard peers: neither
may overlap the other, and only a resize may slide the other (see
[Widget sizes](#widget-sizes)). When a widget has no placement,
`placementBlocker` classifies the cause with shortcuts ignored. It reports
`shortcuts` if the widget would fit beside the peer where it is now, `peer` if
both fit together only with the peer elsewhere, and `size` otherwise. The
visibility message and the grid-size refusal use it to name the peer instead of
blaming shortcuts. Notes is a profile-scoped, local-only record; its draft
autosaves through the serialized active-profile queue, while committed state
advances only after the profile write succeeds. Presentation-only renders never
replace an unsaved draft, whether or not the text area has focus. Explicit
profile adoption synchronizes text; layout and color saves retain the latest
committed text rather than an earlier snapshot. Notes background modes are Auto
(the shared Search surface in every style and theme), Yellow (a pale butter
yellow in light themes and a warmer sticky-note yellow in dark), and Custom (a retained solid
color). Yellow uses theme tokens for its background and placeholder and one ink
color in both themes;
Custom keeps its chosen color. Both stay solid across styles. Every background
uses the glass outline, and focus mixes 12% of the text color into it, the same
line as Search. Auto retains the
stored `default` value; former `glass` records normalize to it, including v2
imports. Normal rendering and onboarding preview share the same appearance
helper without touching the draft. Notes settings preview background choices and
custom color input without changing committed state. Save persists the choice;
dismissal or a failed save restores the committed appearance. Restore defaults
drafts Auto, the `default` text size, and 3×3 the same way, keeping the stored
custom color. Its size goes through `restoreDefaultWidgetSize`, which Search's
Restore defaults shares: the default becomes the draft like a stepper press,
sliding the other widget if needed, and when `prepareWidgetSizeChange` blocks
it the draft keeps its size and the status line says why.

`textSize` is `small`, `default`, `large`, or `extra-large` (11, 14, 17, and
20px). A record or export from before text sizes has none and means `default`:
sanitation fills it in, and stored-record and import matching accept the
missing value, so such records need no repair. Sanitation recovers any other
stored value to `default`, while an import with one is rejected like any other
invalid Notes field. `applyNotesAppearance` sets
`data-text-size` on the card, and CSS maps it to the font size, line height,
and edge padding; the right padding stays clear of the settings button at every
size. The settings dialog previews it with the background. Every other dialog's
backdrop dims and blurs the page, which would hide that preview, so Notes
settings keeps a transparent backdrop (still the click target for dismissal)
and draws the same dim and blur with `.page-shell::after` while the dialog is
open, with the card raised above it. Over a gradient, where
[content blurs instead of the backdrop](#visual-conventions), the overlay only
dims, and the card leaves the blur the page's other parts get.

While the dialog is open, `renderNotesWidget` keeps its preview instead of the
committed appearance, so another tab's text save leaves the preview alone.
When another tab saves a different background or text size, an untouched
dialog follows it; an edited one resets to it and says "Notes changed in
another tab, so its settings were reset." in the size status line, so Save never
writes choices made against an appearance the dialog no longer shows. A profile
switch from another tab closes Notes and Search settings, since their controls
belong to the departing profile and Save writes the active one.

The save-error row takes the bottom of the card. The text area ends 46px short
of the card's bottom while the row shows, so no text scrolls behind it, and when
the row appears while the caret is at the end of the text, the note scrolls to
its new end. A transient
text-save failure retries once after one second before exposing the local Retry
control and the storage message. Quota, size, and unexpected errors surface
immediately. Concurrent flushes share the result; profile transitions wait for
the latest draft, while the delay leaves the storage queue free. A failed text
save keeps the draft; a failed Notes drop restores the committed position.

A text selection dragged out of the text area captures the pointer on its first
movement with the button held. Without capture, Chromium maps the pointer
through the grid or Search under it, and the selection jumps to the end of the
note or collapses. Capturing on `pointerdown` instead would place a click's
caret at the start of the text.

### Shortcut reconciliation and drag

`renderTiles()` reconciles by shortcut ID:

- existing DOM nodes are patched only when their data changed;
- missing shortcuts are removed;
- new shortcuts receive cloned template nodes;
- position-only updates preserve decoded icons and focus state;
- shortcut nodes are kept in row-major `(y, x)` order so screen readers follow
  their visual reading order without changing stored order. Moving a node in the
  DOM drops its focus, so `reconcileTileDomOrder` gives it back.

`renderTiles` and `renderChangedTiles` reconcile that DOM order before writing
new positions, and read each moved node's current transform once. Moving a node
cancels its CSS transition, so settling the reorder first lets both shortcuts of
a swap slide to their new cells in either direction (a forward swap used to
snap the displaced shortcut). New shortcut nodes are inserted by the following
reconciliation pass.

Items on the board stack in these layers, top to bottom: menus, flyouts, and
dialogs; a dragged widget (z-index 6) and a dragged shortcut (5); drop targets
and a widget whose edge is being dragged (4); shortcuts sliding between cells
and widgets sliding (3); resting widgets (2); resting shortcuts (1); and the grid preview's slots and tray (0).
While a shortcut, Search, or Notes runs a transform transition, it carries
`is-sliding`, which lifts it to layer 3, so a shortcut never slides behind a
widget and a widget never slides behind the other one, except behind a widget
the pointer holds: whatever is held is on top. Sliding shortcuts and
widgets share that layer, and `#shortcutList` follows both widgets in `#grid`,
so a sliding shortcut stays above a sliding widget. `trackSlidingGridItem`
sets the class from the `transitionrun`, `transitionend`, and
`transitioncancel` events that bubble to `#grid`, so every path that moves an
item lifts it: swaps and drops, a release that slides home, move previews and
their cancels, Undo, grid and widget resizes, and changes from other tabs. A
transition replaced mid-slide reports its cancel beside the new one's start in
either order, so an end or cancel keeps the class while another transform
transition still runs. A duplicate sliding out of its original uses
`is-emerging` for the same layer, because it animates with the Web Animations
API instead of a transition.

Shortcut drags can start on the icon or its three-dot details button after a
small movement threshold. A click or keyboard activation of the details button
opens the editor; releasing a drag suppresses that click. A valid empty
destination moves the shortcut; an occupied destination swaps shortcuts; an
out-of-grid drop restores the original position. Persistence completes before
the final rendered state is accepted. Each drag retains its pointer ID and
ignores other pointers. Escape, window blur, or a profile view commit cancels
active drags and restores their committed positions. Cancellation suppresses the
pending release click until that pointer ends, and ordinary drag-click
suppression expires after release even when the click lands outside the grid.
The transient grid and landing-cell preview reuse the same target evaluation as
the final shortcut drop. Search dragging calls `prepareSearchDrop()` only when
its rounded target changes, previews its full footprint, and marks only
shortcuts that the prepared drop would relocate. Notes uses the same
target-change check and outside-grid boundary feedback for its footprint.
The grid preview (`#gridPreview`, below) shows its slots and edge during every
drag.

#### Drag auto-scroll

Shortcut, group, Search, and Notes drags record the board's scroll position
when they start, and `boardDragOffset` adds any scroll since then to the
pointer's travel. Every move, preview, and drop reads that offset, so a scroll
during a drag carries the held item with the board under the pointer. Each
`.board-wrap` scroll event calls `replayDragPointer`, which runs the active
drag's move handler again at the last pointer position, so the target, slots,
and move previews follow a wheel or trackpad scroll too. The drag threshold
still counts only pointer travel, so a scroll never turns a press into a drag.
When a press becomes a drag, `rebaseDragScroll` resets the recorded scroll, so
a scroll during the press does not make the item jump when the drag starts.
A window resize does the same through `rebaseDragToLayout`, the last step of
`handleResize`: the drag's origin is kept in pixels, so it moves the origin
to the new cell size and replays the pointer. The held item then sits the
same distance from its cell as before, and the target is worked out again at
the new size, so a release lands where the target shows.

Each move also calls `trackDragAutoScroll`. When the pointer is within
`DRAG_AUTO_SCROLL_ZONE` (56px, or a quarter of a small board) of the board's
visible edge, a `requestAnimationFrame` loop scrolls that way at a speed that
grows with the square of the depth, up to `DRAG_AUTO_SCROLL_MAX_SPEED` at or
past the edge. It measures each frame's time, caps a frame at 50ms so a stalled
page never jumps, and carries fractions of a pixel to later frames. After each
step it replays the pointer at once, because the scroll event comes a frame
later and the held item would otherwise lag the board by one frame. The loop
stops when the pointer leaves the zone or the board has no room left that way.
The far limit is the grid's own edge plus the board's padding, not
`scrollWidth`: a held item past the grid widens the scroll range, and scrolling
into it would carry the item on for as long as the drag lasts. The far room
never counts below zero, so a trackpad scroll into the range a hanging item
adds is left alone while the other axis scrolls. The loop measures the grid
only while the pointer is in an armed zone, and reads the board's padding once
per drag. An edge whose zone held the drag's start stays off until the pointer
leaves that zone or moves `DRAG_AUTO_SCROLL_ARM_DISTANCE` nearer the edge (half
the way, for a start closer than that), so picking up an item at the edge and
moving it sideways does not scroll. Each drag's stop function calls
`stopDragAutoScroll`. That covers release, Escape, a cancelled pointer, window
blur, a hidden tab (which may never hear the release), a click from the
keyboard during a drag (as when it opens Settings), and a profile view commit.
A selection box uses the same loop. Its start is a grid point, so it stays put
while the board scrolls; `replayDragPointer` reruns the box's move handler, and
`stopSelectionGesture` stops the loop. A release measures the box once more at
the pointer's last position, so a wheel scroll whose scroll event has not run yet
still counts. While a box is drawn, the tile, Search and Notes drags, the board
pan, and the auto-hiding control bar's reveal all stand aside, as they do for a
drag, and a keyboard click ends the box even before it moves. Letting go of the chord
keys does not end a box: the chord only starts one, and the box, with its
scroll, ends with the pointer. The scroll is direct feedback to the pointer, like a wheel
scroll, so reduced motion keeps it; the tiles that slide aside still appear in
place.

#### Move previews

A pending Search, Notes, or group drop, a widget size draft, and a grid slider
scrub show their result before it commits. `previewShortcutMoves` writes each
affected shortcut's destination into its `--tile-x` and `--tile-y`, so it
slides there on the tile's own transform transition (instantly with reduced
motion), and adds `will-move`, which draws the amber moved dot. It leaves the
committed state and `renderedTileStates` untouched. Shortcuts that leave the
preview get their committed position written back, which slides them home
after a cancel, a move off the target, or a failed save. A single swap shows no
preview, because the drop target already shows where the dragged shortcut
lands.

`state.shortcutMovePreview` holds the previewed moves, their origin offset
(a value, or a function the slider uses so the offset follows the current
board size), the IDs that get the dot, and a hold count. `drawShortcutMovePreview`
writes them to the page; `handleResize` calls it after `repositionTiles`,
because a window resize or a compact-breakpoint change rewrites every
committed position, including the previewed ones. A Search or Notes render
during a slider scrub calls `reapplyWidgetPreviews`, which puts that widget
back at its candidate rectangle, from `gridDimensionPreview` or, while a
released slider saves, `heldGridDimensionPreview`.

Releasing a drop or a slider keeps the preview until the save settles:
`holdShortcutMovePreview` wraps the release and counts on the preview object
that was showing when it started. `clearShortcutMovePreview` does nothing while
that object holds, and the hold clears only its own preview when it ends, so a
newer drag's preview survives an older save, and Escape still clears the newer
preview while the older save is pending. Clearing at release, before the save,
would slide the shortcuts home and then back. When the hold ends, writing the
committed positions back changes nothing after a commit and restores them
after a failure.

#### Grid preview

`#gridPreview` is an `aria-hidden` layer inside `#grid`. It shows while a grid
slider is held and during every drag (shortcut, group, Search, Notes, or a
link dragged in), and replaces the grid lines Lia drew before. It has three
parts that read one rectangle from `--grid-preview-x`, `-y`, `-width`, and
`-height`. The container sets no z-index, so each part stacks among the
board's own layers. It draws no edge around the grid:

- `.grid-preview-tray` shows only when a held slider's size is too small: a
  soft red fill with a faint inner rim and glow, 20px corners
  (`--radius-xl`), and no hard line. It sits at z-index 0, behind the
  shortcuts and widgets. While it shows, a `.grid:has(...)` rule dims every
  shortcut and widget to `--grid-preview-dimmed-opacity` (0.4), and the board
  stays where it is, since an invalid candidate moves nothing.
- `.grid-preview-slots` holds the slots, under shortcuts (z-index 1) and
  widgets (2), so an item sliding into a cell passes over its slot.
- `.grid-preview-size` is the "7 × 5" pill on the preview's top edge, shown
  only while a slider is held, with "Too small" when the size is invalid.
  `placeGridPreviewSize` shifts it sideways, through
  `--grid-preview-size-shift`, only as far as it takes to stay inside the
  board's visible area and clear of the open Settings menu, where the slider
  is.

Drop targets glow: a blue fill, a light hairline, and a soft outer glow from
`--drop-target-edge`, `-fill`, and `-shadow`, or their `-invalid-` red
versions on a blocked target. Each target takes the shape of what lands
there. `showDropPreview` takes `shape`: `"slot"` by default for a shortcut or
a link dropped in, `"search"` for Search and `"notes"` for Notes, and adds the
matching `has-slot-target`, `has-search-target` or `has-notes-target` to
`#grid`. A slot is `--icon` square, inset like the icon in its cell, with the
icon's corner radius. Search's is a `--search-bar-height` pill, inset like the
bar and centered on its row's cells. Notes' is the card, inset like
Notes. Slots and Notes follow `--tile-padding-top`, and Search, like its
bar, stays centered on its row's cells, so all three match with labels
hidden too. The class changes only with a new target, so a target that goes
away fades in its own shape. The end of a
shortcut, Search, or Notes drag is the exception: `clearDropPreview({ landed:
true })` adds `is-drop-landing`, which turns off the target's transition for
that one style change. The released item leaves its `.dragging` layer (z-index
5 or 6) for its sliding one (3) and then its resting one (1 or 2), below the
target's 4, so a target fading
out would show over the item that just landed, or over one starting back from
an invalid or cancelled drop. A link drag's target still fades, because the
board holds nothing under it. A group's `.group-drop-preview > span` members
are slots too, and go at once with their spans.

`gridPreviewLayout` returns what to draw. During a slider scrub it uses the
candidate's bounds, origin (from `gridDimensionPreviewOrigin`), shortcuts,
Search, and Notes; an invalid candidate draws no slots. During a drag it uses
the committed bounds with an origin of zero, places shortcuts at their
previewed moves, leaves out the dragged shortcut or group and the dragged
widget, and counts the drop target's footprint as covered. A slider preview
still held while its save runs places shortcuts on the candidate grid, so a
drag started meanwhile ignores it. A drop outside the grid is invalid: the
held item, `.dragging`, dims to `--drag-outside-opacity` (0.5), and the tray
shows only for a size too small. Slots fill the cells that `gridPreviewCoveredCells` leaves
free, so the dragged item's own cell shows one unless the drop target covers
it.

`renderGridPreview` runs from every place that changes those inputs:
`renderGridDimensionPreview`, `showDropPreview`, `updateGroupDropPreview`
(through `previewShortcutMoves`), `previewShortcutMoves`, `clearDropPreview`, the slider clear and take paths,
and `handleResize`. Slots are pooled by cell key in `gridPreviewSlots`, so
pointer movement adds or removes only the slots whose cells changed, and each
new slot fades in. The four variables transition over 140ms, the tiles' own
duration, so the preview grows with the board. A preview that appears
starts from the committed grid, where the hidden preview normally sits and where
the shortcuts start, so a slider's first step eases with them too. Only when
the hidden preview is somewhere else, during a cancelled scrub's fade, does
`is-placing` turn the transition off for one frame so the preview takes its
rectangle at once. `handleResize` does the same, because the shortcuts and
slots take a new cell size at once; it also rewrites the drop targets' pixel
geometry through `positionDropTargets`. A hidden preview must sit on the committed grid, because one left at a
larger candidate size keeps the board's scroll range open. When a slider
commit changes the grid size, `updateGridLayout` calls
`placeFadingGridPreview`, which snaps the fading preview there at once, or the
commit would land shifted. After any other hide, such as a cancelled scrub or
a drop, `settleGridPreview` runs once the 160ms fade ends: it moves the preview
the same way and removes the slots, since a cancelled scrub's slots sit in
cells past the committed grid. With reduced motion nothing fades, so it runs
at once. The 160ms in `GRID_PREVIEW_FADE_MS` must match the CSS fade-out; a
unit test checks that. A profile view commit calls `hideGridPreviewNow`, which
drops the departing view's preview in the same frame instead of fading it over
the new one. A window blur ends a slider preview as it ends a drag, because a
slider released outside the window never reports the release. `setGridPreviewRect`
skips writes that change nothing, so that call costs nothing on the many
`updateGridLayout` calls where the preview is already in place.

### Shortcut URL canonicalization

`canonicalShortcutUrl` in `url-policy.js` is the form every add path stores:
the editor, bulk add, link drops, and context-menu additions. It normalizes the
input, then returns the parser's `href`. When the typed host contains non-ASCII
characters, it puts the typed host, lowercased, back in place of the `xn--`
form, and keeps the result only if `new URL(...)` of it yields the same `href`.
Punycode that the user or a browser supplied stays as supplied. Input that
is not a valid HTTP(S) URL comes back normalized but unchanged, so the existing
validation still rejects it. The URL length limit applies to the canonical
string, which can be longer than the typed text. That limit, `MAX_URL_LENGTH`
in `url-policy.js`, is the only URL length limit: the page, the worker, and
`search-policy.js` all read it, for shortcut, icon, and background URLs,
custom search and chatbot templates, the fields' `maxLength`, and pasted
lines. A build from before 8,192 replaced 2,048 refuses to import an export
with a longer URL. Loading and importing run
`normalizeShortcutUrl` over stored values and do not rewrite them, so older
tiles keep the string they were saved with.

Chromium percent-encodes a space or another forbidden character in a host
instead of rejecting it, so "hello world" would parse as
`https://hello%20world/`. `isAddableShortcutUrl` refuses such a host when a
link is typed, edited, bulk-added, pasted, or dropped. Loading, importing, and
Lia's own copies skip that check, so a shortcut saved before it is kept.

Embedded credentials are allowed in shortcut URLs and stay in the stored value.
No Lia request carries them. `fetchPageTitle` skips such a URL, because `fetch`
would reject it and log the whole URL, password included, to the console. The
default icon request uses only the hostname.

### Add multiple shortcuts

`bulkAdd` in `app.js` holds the dialog's list. Each row keeps the text it was
entered with. `planEntries` in `bulk-add-policy.js` works out every row's status
again on each change, in list order: ready, invalid, duplicate (on the page, or
earlier in the list), or no room. Removing or correcting one row can therefore
change others. `renderTiles` also runs it, so an open list follows another
tab's changes, and the submit runs it once more before it saves. Nothing is
saved until the user submits.

The field is a one-row `textarea`, because an `input` drops line breaks before
the page can read them. A pasted list, or one pasted link, goes straight into the
list. So does any text that brings a line break, such as a drop. Other text waits
for Enter. A line splits at spaces, commas, and semicolons only when every
piece is a link by itself. The list holds at most 625 rows, as many as the
largest grid, and text it has no room for stays in the field.

Row icons go through `applyIconToElement`, as the editor's preview does, so the
same online-features check, queue, and cache apply. They load when a valid
address enters the list, before the user submits. Removing a row or closing the
dialog cancels its waiting download. Page titles load only after the save.

The submit adds every ready row in one `saveTiles` write. Duplicates leave the
list with them, and the dialog stays open while invalid or no-room rows remain.
A failed save keeps the list. `bulkAdd.session` changes when the dialog opens or
closes, so a save that finishes later never touches a newer list. The list and
the status share one fixed height, so the dialog never moves as rows are added.

**Change grid size** shows while rows have no room and the grid can grow. It
closes the dialog, opens Settings at Columns and Rows, and keeps the list and the
field's text in `bulkAdd`. Settings opens through the opener record's `next`,
because `hideControlBarAfterModal` closes every flyout first. Closing Settings
reopens the dialog, with or without a new size. If another menu or dialog opened
instead, the list waits in that page until **Add multiple shortcuts** opens
again. Closing the dialog itself drops it.

Leaving a row's field keeps the edit. When a press causes that, the field closes
only after the click, because an error line that disappears would move the rows
under the pointer. Only the hidden `#bulkAddAnnouncement` is a live region, so a
screen reader hears each result once.

### Link drops

Page-level link drops inspect `DataTransfer.types` during dragover and read data
only on drop. `link-drop-policy.js` takes the first non-comment `text/uri-list`
entry, then tries `text/plain`, normalizes through the shortcut URL policy, and
accepts only HTTP(S). Plain text must be a single token that is an explicit
HTTP(S) address or a dotted host name, so a dragged word is never treated as a
link. Anchor text comes from a parsed `text/html` document and is reduced to
trimmed text before use. The target evaluator checks grid bounds and the current
shortcut, Search, and Notes occupancy, and maps the pointer to the cell that
contains it. The preview clears when a drag leaves the window (`dragleave` with
no `relatedTarget`), on drop, drag end, and window blur, and while the pointer
is over a native text field. Drags that start in the control bar or one of its
flyouts, such as text selected in the background URL field, are never link
drops, so they cannot close their own flyout or add a shortcut.
The preview uses the shared grid classes; a valid target is persisted through
the active-profile save queue and rendered as one changed tile after the write
succeeds. With Online features on, a dropped shortcut then takes its page title
through `refineShortcutTitles`, which pasted links and Add multiple shortcuts
also use. Each lookup goes through the same `fetchPageTitle` the editor uses.
At most `TITLE_LOOKUP_CONCURRENCY` (4) lookups run at a time in a page, across
all adds, so a paste of hundreds of links never opens hundreds of requests at
once.

Every save rewrites the whole profile record and makes other Lia tabs refresh
it, so titles are collected and saved together: the first save of an add
waits `TITLE_FIRST_SAVE_DELAY_MS` (250 ms) after its first title, and later
ones at least `TITLE_SAVE_INTERVAL_MS` (1 s). Turning Online features off
aborts the lookups through a tracked controller set, so the reads stop instead
of only being ignored, and starts no more of them.

A title is saved only if its shortcut still has its provisional title and URL
when the save runs, so a rename, edit, or deletion in the meantime wins. When
such a change in this tab commits while a shared save waits, that save is
refused and the rest of its titles save again without the changed shortcut.
When another tab's change makes the save conflict, it waits for the refresh
the conflict queued and tries once more; a second conflict drops those titles
with a console warning instead of the message that asks the user to try again,
because the user asked for no save. Any other failed save stops the add's
remaining lookups and is reported once.

The shortcut editor remembers the title it opened with. A Save that leaves
the title unchanged keeps the shortcut's current title, so a page title or
another tab's rename that landed while the editor was open is not replaced by
the older one.

### Shortcut deletion and Undo

Shortcut deletion persists before the tile is removed. Lia keeps one
in-memory deletion snapshot while Undo is available, normally for five seconds
with the timer paused during hover or focus. A snapshot holds every shortcut
one delete removed (one from the editor, or a whole selection) with its index
in the committed list. Uploaded icons retain a validated copy of their bytes,
bounded by the accepted 750,000-byte icon limit and deduplicated by asset ID.
Undo merges the shortcuts into the latest committed grid, back at their old
cells when free and otherwise at the first free cells, and writes every
original under its asset ID in the same storage batch (`restoredAssets`). It
restores all of them or, when the grid has too little room, none. Switching
profiles ends the pending Undo.

#### The Undo key

Cmd+Z on macOS and Ctrl+Z elsewhere (`isUndoShortcut`, without Shift, Alt, or
AltGraph, not while composing, and by the Z key's position only on layouts
without Latin letters) run `runShortcutUndo`, the same function as the Undo
button, from `handleUndoShortcutKeydown` on the document. Text fields
(`isTextEntryTarget`: text inputs, textareas, and contenteditable) keep native
undo, but sliders, checkboxes, and buttons do not have one, so a focused
Columns slider still undoes its grid change. An open dialog, the Copy to or
search engine menu, a drag, a selection box, a held grid slider, and key
repeat leave the key alone; a flyout such as Settings does not, matching a
click on the notification. `runShortcutUndo` runs one Undo at a time
(`shortcutUndoRunning`), and a press during the notification's exit animation
finishes that animation first, so its timer cannot re-enable the button
mid-save. The
button's `title` and `aria-keyshortcuts` name the key. An Undo moves focus to
what it restored only when focus was on the notification or nowhere
(`shortcutUndoFocusMayMove`); otherwise the status region reports the result.

The pending record outlives the notification. When its timer runs out
(`fadeShortcutUndoNotification`) or the user closes it with its button or
Escape (`closeShortcutUndoNotification`), it hides with `keepUndo`, so neither
the record nor its uploaded icon snapshots are released, unless the board has
already moved past it. The key then applies only while
`fadedShortcutUndoCurrent` holds: same profile, and the committed layout
snapshot equals the record's `after` (a deletion stores the layout it left,
like a layout Undo). `endStaleFadedShortcutUndo` runs after every save through
`enqueueActiveProfileSave` and after every batch of changes from another tab,
and drops a faded record whose test fails, with its asset cleanup. So any later
layout change ends it, even one that is later reversed; edits outside the
layout, such as a title, icon, or Notes text, do not. A new Undo offer, a
configuration import, a profile switch, and a `pagehide` that unloads the page end it as before. A page kept in the
back/forward cache keeps it, because the page comes back unchanged and the
save's baseline check still catches another tab's write. Closing the
notification during the save, a new offer, an import, and a profile switch also cancel an Undo still waiting to
save: both handlers pass `retainIf` down to `persistProfileStorage`, which
checks it under the storage lock just before writing. A write that has started
finishes, and the view follows it. A faded Undo confirms through
`showProfileCopyNotification`, because nothing on screen named it, and a
failure that offers Try again brings the Undo notification back, with the
failure mark and no countdown (`offerShortcutUndoRetry`). An Undo that can no
longer work closes, and a failure notification says why. A grid step
merges into a pending grid Undo only while its notification shows. There is
no redo: the record is gone once Undo runs.

### Shortcut selection

The selection is `state.selection`, a map from shortcut ID to the cell the
shortcut held when it was selected or last moved as a group. Rendering adds
`.is-selected` and points the link's `aria-describedby` at a shared hidden
"Selected" label; `#selectionStatus` announces count changes.

`tile-selection-policy.js` decides whether an event carries the chord
(Cmd+Option on macOS, Ctrl+Alt elsewhere, with Shift allowed), which cells a
box overlaps, and how a group drop lands. `prepareGroupDrop` moves every member
by one cell offset, moves the non-members it covers into the cells the group
vacated by the swap rule widget drops use (`swapCells`), and returns invalid when any
member would leave the grid or land on a reserved widget cell.

A capture-phase `pointerdown` on the board runs before tile drags and panning.
With the chord it stops propagation, prevents focus and text selection, and
starts a click-or-box gesture; the matching capture `click` is canceled so a
link never opens and the details button never opens the editor. A chord click
on empty board space clears the selection, like a box around nothing; with
Shift, or on Search or Notes, it changes nothing. Without the chord, while
something is selected, it records the press: a release within the drag
threshold on a shortcut or empty board space clears the selection and
lets the click through, so a shortcut opens (or a modifier click opens its
background tab) exactly as it would with nothing selected, while a drag or pan
keeps the selection. A press on an unselected
shortcut clears the selection at once, so its drag moves only that shortcut.
Presses on Search, Notes, and the control bar leave the selection alone.

A tile drag that starts on a selected shortcut carries every member's element
and start pixels. The pressed shortcut's snapped target, evaluated like a
single drag, sets the offset; `#groupDropPreview` draws one target per member
inside the grid and marks displaced shortcuts. The drop calls
`persistWidgetLayout` with a preparer that runs `prepareGroupDrop` again on the
committed record inside the save queue, so a stale or changed layout writes
nothing. The preparer also notes the members' new cells
(`selectionGroupMoveTargets`), so a render that runs before the drop's
continuation keeps the selection; the group-move Undo does the same for the
cells it returns to. Success records the new
cells and, when the group displaced other shortcuts, offers the layout Undo
(kind `"shortcuts"`, which remembers the group so Undo can return focus to
it). Like widget moves, a move that touched nothing else offers no Undo,
because dragging back reverses it; any failure re-renders every member at
its committed cell. Delete waits for a group move that is still saving, so it
removes the moved shortcuts instead of finding them changed.

A chord press keeps focus where it was, so it first blurs a focused text field
outside the press; otherwise Delete and Escape would edit that field. When a
delete removes a focused shortcut, or starts from the bar's Delete button,
focus moves to the toast's Undo. A failed or canceled delete returns focus to
the bar's button. The bar and the toasts share one bottom offset,
`--notice-bottom`, so they rise clear of a control bar docked at the bottom,
with or without a selection, and line up on narrow windows. A toast shown
during a selection sits 10px above the bar: a `ResizeObserver` writes the
bar's measured height to `--selection-bar-height`, because the height depends
on the window width and text size. At 520px and below the bar spans the
window like a notification, with the count on its own row above the buttons.
One row (about 400px with Copy to) would only run past the window's edges
below about 434px; switching with the notifications leaves a margin. On the
narrowest windows or with large text, Delete wraps to a third row. A window
resize also repositions an open Copy to menu.

The bar's Open (`openSelectedShortcuts`) takes the selected shortcuts in
reading order (`selectedInReadingOrder`), with the same `normalizeUrl` address
the tile link uses, and keeps only HTTP(S) ones. Above
`OPEN_SELECTION_CONFIRM_LIMIT` (10) it first shows `#openSelectionDialog`;
Escape, the backdrop, and Cancel all close it without a value, so only Open
proceeds, and the dialog closes if the selection ends meanwhile. Each URL then
goes to `chrome.tabs.create` with `active: false`, one at a time, at
`index` Lia's tab index plus one plus the number opened so far, in Lia's window,
with Lia as `openerTabId`, so the tabs land in order right after Lia as
Cmd/Ctrl-click would place them. Neither call needs the `tabs` permission. If
`chrome.tabs.getCurrent()` fails, the tabs take Chrome's default placement. The
first rejected `create` stops the loop without a retry, so the opened tabs stay
and nothing opens out of order; that result shows as a failure, while
full success only updates `#selectionStatus`. Like a shortcut click, Open is
ordinary navigation: it checks no online-features consent and Lia requests
nothing. The selection and the view stay, and focus returns to Open.

With Shift held on the click (Shift+Enter carries it too), Open reads that
choice before any confirmation, whose dialog then says "in a new window", and
passes every URL to one `chrome.windows.create({ url, focused: true })` call.
The window opens with all its tabs in order or not at all, so a failure
reports that nothing opened. Like a Shift-clicked link, the new window comes
to the front. `chrome.windows` needs no permission either. While Shift is
down, the same key and pointer events that drive the chord feedback add
`.opens-window` to Open, which swaps only its glyph (an arrow leaving a box)
while it is hovered or keyboard-focused, so the bar keeps its width under the
pointer. Window blur clears it.

`syncSelectionWithTiles` runs after every grid render. If a selected shortcut
is gone or no longer at its recorded cell, the whole selection ends. Profile
switches clear it explicitly. Chord feedback (the `is-selection-armed` class:
crosshair cursor and empty circles) follows `keydown`, `keyup`, and pointer
movement, and turns off on window blur. On Windows and Linux it stays off while
a text field has focus, because AltGr reports Ctrl+Alt there; chord clicks
still select. Delete, Backspace, Escape, and chord+Enter act only outside
fields, dialogs, open flyouts, and drags.

### Keyboard on the grid

`syncGridTabStop` runs after every shortcut render and keeps one shortcut's link
and details button at `tabindex="0"`; the template gives every other one `-1`.
The stop is the shortcut last focused. If it is gone, the one nearest its cell
takes over, and without a remembered cell, the first in reading order. A profile
switch forgets the cell unless focus was in the grid, in which case focus moves
to the stop. Fallbacks that used to focus the first shortcut use the stop too.

`handleGridKeydown` reads a key with `gridKey`, which ignores every modifier but
Shift, and acts only from a shortcut, a widget's three-dot button, a profile
handle, an empty search box (Up and Down), or a page with nothing focused.
`nextShortcut` keeps Left and Right in the row and sends Up and Down to the
nearest row with a shortcut, closest to the column the vertical run started in
(`gridColumnGoal`). Nearest by distance would leave some shortcuts unreachable on
a sparse grid. `revealGridCells` scrolls a larger board from cell positions,
because a held item can still be sliding. It jumps, because a smooth scroll
restarted by every repeat of a held key falls behind. A held group or widget
larger than the board's visible area scrolls to the cell with keyboard focus
instead of its corner. Escape and a failed save scroll back to the item.

Shift with an arrow starts the same drag object a pointer press makes, with
`keyboard: true` and no `pointerId`. `tileDragOrigin` and `widgetDragOrigin` build
it, `liftTiles`, `liftSearch`, and `liftNotes` lift it, `moveHeldTiles`,
`moveHeldSearch`, and `moveHeldNotes` show it at an offset, and `dropHeldTiles`,
`dropSearchAt`, and `dropNotesAt` save it. The pointer handlers call the same
functions, so results cannot differ, and every guard that checks for a drag
covers a held item. Four things are its own:

- `nextPlace` steps over places where the drop would be invalid, so a held item
  always shows a result that letting go would save.
- A held shortcut covers the one it would swap with, so that one previews its
  new cell.
- The shortcuts it moves get no amber dot, in the preview or after the drop,
  because each step is seen as it happens. Undo and its message stay.
- `.is-keyboard-held` keeps the slide between cells that `.dragging` turns off.

Releasing Shift, Enter, or Space drops it. Escape, Tab, a window blur, a hidden
tab, a mouse press, and a profile view commit cancel it. A click that cancels
it activates nothing, and a press that goes on to drag starts an ordinary drag. While a drop saves, further keys wait in
`queuedGridKeys` and run against the committed board, so quick presses never act
on old positions. A failed save, Escape, and a mouse press drop the waiting keys.
Escape does not take back the save itself, as after a pointer's release.

Profile rows use the pointer's drag state too, started by `startProfileDrag`.
The held row keeps `is-returning`, whose transition lets it glide.

`#gridKeyStatus` announces each step, drop, cancel, and failed save; a drop that made others
move leaves that to the Undo notification's status.

The list keeps `role="list"` with real links instead of the ARIA grid pattern.
A grid needs row elements around the cells, and Lia positions shortcuts freely
in one flat list, where most cells are empty. Screen readers also switch a grid
out of the mode in which links are listed and read. The keys follow the
pattern: arrows, Home and End, one Tab stop, no wrapping.

### Copy to another profile

**Copy to** sits beside Duplicate in the shortcut editor and beside Delete in
the selection bar. `syncCopyToControls` shows both only while profiles are on
and at least two exist; it runs from `updateProfileSwitcher`, so every profile
list or Profiles toggle change updates them. The same function sets the settings
panel's first heading to the active profile's name while profiles are on, and
to Profile otherwise, with an accessible name such as "Personal settings". The editor's button copies the
saved shortcut while the form has no edits; with edits it reads Save to and
copies the edited shortcut instead, leaving the saved one unchanged (see
Duplicate above).

`#copyToMenu` follows the search-provider menu's pattern: `role="menu"`, arrow
keys, Home and End, Escape returns focus to the trigger without closing the
editor or ending the selection, and Tab closes it and continues from the
trigger. It also closes when a drag starts, when the selection ends, when the
editor closes, and when any profile switch commits, including one from another
tab. Opening it reads the other profiles' records once and marks each one
that does not sanitize `aria-disabled`, so the list keeps the Profiles menu
order. A modal dialog makes everything outside it inert, so the menu moves into
the editor when the editor opens it. Glass dialogs have a backdrop filter,
which makes the dialog the containing block of a fixed child, so
`positionCopyToMenu` measures that origin before placing the menu above its
trigger and inside the dialog. In the editor the menu's left edge lines up with
Copy to; from the selection bar it ends at the bar's right edge, so a long
profile name grows it to the left. The bar stacks above the menu so the menu's
shadow does not darken it.

`copyShortcutsToProfile` runs in the active-profile save queue and writes the
other profile the way the [context-menu queue](#context-menu-queue) does. Each
attempt resolves the shortcut IDs against the committed active record and
rereads the stored index, that record, and the destination record. If the
stored source no longer matches the committed one, another tab changed it, so
the copy stops with the conflict error and refreshes. `planShortcutCopy`
skips any shortcut whose canonical URL the destination already has (or that an
earlier copy in the batch brings), then places the rest, in the source's
reading order, into the destination's free cells in reading order, excluding
both visible widget footprints at their stored sizes. When the rest needs more
cells than exist, it places nothing and reports the room. Copies get new IDs
and keep every other field except `pendingAddRequestId`; an uploaded icon keeps
its asset ID.

`saveProfileRecords` writes only the destination record and the index, whose
summary `profileSummaryFromRecord` rebuilds with the shared asset refs, and
checks the storage limits first. Inside the write lock it compares the stored
index, the destination record, and, through `baselineRecords`, the exact
source record. Asset cleanup runs under the same lock and checks every
profile, so a deleted original cannot take a copy's icon with it. A conflict
retries once with fresh records; a second one reaches the user, nothing is
written, and the tab refreshes. The source record, the view, and the selection
never change. The result reuses the profile-duplicate notification
(`showProfileCopyNotification`), and an unreadable destination shows as a
failure; a copy from the editor closes it once the
result is known, so the notification is not hidden behind the modal; that
includes too little room and an unreadable destination. A thrown error, such as
a conflict or a failed write, leaves the editor open. There is no Undo.

### Copy and paste

`handleShortcutCopy` handles the document `copy` event and
`handleShortcutPaste` the `paste` event, so the Edit menu works as well as the
keys. Both ignore any event `selectionShortcutsBlocked` rejects, so Search,
Notes, every other field, open dialogs and menus, drags, and IME composition
keep the browser's own copy and paste. Copy acts only with a selection; paste
acts with or without one and never changes it. Among the selection keys,
paste is the only one that acts with nothing selected. Text highlighted on the
page is copied as text; a chord press clears any highlight that is not in a
field, so only a highlight made after the selection started wins.

Copy writes the selected URLs as plain text, one per line in reading order,
and stores the full shortcuts (every field except `pendingAddRequestId`) with
that exact text under `liaShortcutClipboard:v1` in `chrome.storage.session`,
which every Lia tab and window shares and the browser clears on quit. Copy
reports its result in the shared notification once that write settles:
"Copied 3 shortcuts.", or, when the write failed, that only the links will
paste. A failed write also tries to remove any older entry, so an earlier copy
with the same text cannot stand in for this one. Each copy takes a number
from `shortcutClipboardSequence`; only the latest copy removes the entry or
shows the notification, so a slow, failed older write cannot erase a newer
copy. `shortcutClipboardWrite` lets a paste in the same tab that follows at
once wait for the write; a paste in another tab within those milliseconds can
miss the full copy and paste the links.

Paste reads the stored copy only when `sameClipboardText` matches it to the
clipboard text (ignoring CRLF conversion), and sanitizes it with
`sanitizeStoredTiles` with no budget for inline image bytes. Otherwise
`linksFromText` must accept every non-empty line as a link, or nothing is
pasted. Before either check, `tooManyPastedLines` rejects more than 625
non-empty lines (`MAX_CLIPBOARD_SHORTCUTS`, the most a 25 × 25 grid holds),
and `linksFromText` rejects any line longer than `MAX_URL_LENGTH`, so
an accidental huge paste costs a few milliseconds. Bare hosts are checked with
plain string splits rather than a nested regex, which overflowed the regex
engine's stack on a line of millions of labels. Link candidates come from `createTileFromUrl`, as bulk add's do, so
they start with hostname titles and default favicons. After the paste commits,
they take their page titles through `refineShortcutTitles`, as bulk add's do;
Lia's own copy keeps its titles and looks nothing up.

`pasteIntoActiveProfile` runs in the active-profile save queue and plans with
`planShortcutCopy` against the committed record and both visible widget
footprints, so duplicates and room follow Copy to's rules and nothing already
on the grid moves. It saves through `saveProfileRecord` like any active-profile
edit, so a conflict with another tab is reported and refreshes the view. An
uploaded icon keeps its asset ID only if the durable asset record still
exists. `missingProfileAssetRefs` checks before the storage-limit check, which
counts an uploaded icon's bytes, so a gone asset falls back instead of failing
the paste. `persistProfileStorage` checks the `requiredAssetRefs` again inside
the write lock that asset cleanup also holds and throws `MissingAssetError`,
and the paste retries with the favicon fallback an export uses. A switch loads
and preloads its profile before it joins the save queue, so a paste first
waits for every pending switch (each entry in `pendingProfileSwitches` carries
a `settled` promise). A paste that another queued profile change, such as
deleting the open profile, supersedes runs once more against the profile now
open. The result reuses
`showProfileCopyNotification`; at the 25 × 25 maximum the no-room message
leaves out "Increase the grid size." Results last 3 seconds, while the
Undo notification, which asks for an action, lasts 5. A paste that is still saving
ignores another, so a held Cmd/Ctrl+V does not replace the result with
"already added". There is no Undo.

The copy and Undo notifications share the bottom-center spot, so they stack in
the order they appeared, the newest at the bottom (`showStackedNotification`).
An older one moves up by the newer one's height and slides back down when the
newer one closes; neither replaces the other.

### New shortcut marks

A shortcut the user adds gets the `is-new` class, which draws a blue dot
(`--new-mark`, the same in both themes) with a white ring as the label's
`::before`. Being inline in the label's line, the dot and text center together; an overflowing label is start-aligned, so its
ellipsis cuts the end of the text and never the dot. With labels hidden,
`.tile-link::after` draws the dot centered between the icon and the cell's
bottom edge. The dot scales with the label size, or with the icon size when
labels are hidden. The link's `aria-describedby` adds the shared hidden "New"
label (`syncTileDescription`), beside "Selected", so the accessible name stays
the shortcut's title.

`markNewShortcuts` runs after each add commits: in `persistEditorTile` for a
new shortcut, after the saves of Duplicate, bulk add, and link drops, in
`pasteIntoActiveProfile` and `copyShortcutsToProfileUnlocked` once their
writes succeed, and in the context-menu drain after `saveProfileRecords`,
including the startup drain, so queued adds join the first render with their
dots. Imports, profile duplication, Undo restores, and every move go through
none of these.

The page keeps four sets. `newShortcutIds` holds the IDs that show a dot. It
starts from the stored list, read in the startup batch, and unseen IDs stay in
it across profile switches. `storedUnseenShortcutIds` is the
stored list as this page last read, wrote, or heard of it; it can lag behind a
write in flight, so a clear always queues its removal. `seenNewShortcutIds` holds IDs that are seen but
still show their dot here, and
`clearedNewShortcutIds` holds IDs it cleared at once or saw deleted, which a
storage notification never marks again.

An `IntersectionObserver` with a 0.5 threshold watches marked tiles. A tile at
least half on screen while `document.visibilityState` is `visible` starts a
one-second timer; leaving view or hiding the tab cancels it, and the next
second starts over. When it fires, the ID leaves storage, but the dot stays.
Dragging a shortcut (every member of a group drag), opening its editor, and
opening it with a click, modifier click, middle click, the keyboard, or the
selection bar's Open call `clearNewShortcuts`, and so do chord-selecting it
(every member of a box) and opening the browser's context menu on it, by
right-click or the menu key: the ID leaves storage and the dot goes at once.
Lia cannot tell which menu item runs, and the menu's "Open link in new tab"
never reaches the click handlers, so `handleGridContextMenu` clears on the
menu itself, even when it is dismissed or used only to copy the link. The dot
never animates; a fade read as a stray glyph inside the selected label's accent
pill. A shortcut that leaves the grid while
the same profile stays open was deleted, here or in another tab, so
`renderTiles` and `removeRenderedTile` clear it, and Undo in that tab or one
that displayed the deletion brings no dot back. A configuration import keeps its
shortcuts' IDs, so it clears every stored ID.

Writes go to the installation-local `liaUnseenShortcuts:v1` key, never a
profile record, because a write to the active record makes every other tab
run a full `synchronizeExternalStorageChanges` refresh. Marks and clears queue
in order in `pendingUnseenShortcutChanges`, and `writeUnseenShortcutChanges`
rereads the stored list, applies them with `applyUnseenShortcutChanges`, and
writes only a changed list, so tabs merge rather than replace each other's
marks. The read-modify-write holds its own Web Lock, `lia-unseen-shortcuts`:
two visible windows can mark and clear at the same moment, and the lock keeps
one from erasing the other's change without ever waiting on a profile write.
Nothing awaits these writes. A failed write puts its batch back ahead of any
newer change and tries once more after a second; a second failure is logged
with `console.warn`. Neither reaches `reportStorageError`, because a lost dot
is cosmetic and its message would say that a change may not be saved.

The storage listener takes the key out of each notification before profile
synchronization sees it, and the key's writes record no expected change for
`filterExpectedLocalStorageChanges`. An ID that another tab added joins
`newShortcutIds` unless this page cleared it. An ID another tab removed
counts as seen. If its tile is on this page, the ID joins `seenNewShortcutIds`
and keeps its dot; otherwise it leaves `newShortcutIds` at once, so the
shortcut does not appear new here after a profile switch. A tab opened later reads
the list without it and shows no dot. The startup batch reads the list before
the listener exists, so `refreshUnseenShortcuts` reads it once more right
after the listener is attached and applies the difference the same way.

When a profile switch commits, `commitProfileView` calls
`clearSeenShortcutMarks` in the same frame, before it renders the destination.
It clears every ID in `seenNewShortcutIds` and every moved mark, which leaves
what a reload would show. The layout Undo that could take those marks back is
dismissed in the same commit. Failed and cancelled switches never reach that
code, and refreshes of the open profile skip it.

A shortcut Lia moved to make room gets the `is-moved` class, which draws the
same dot in amber (`--moved-mark`), with "Moved" in place of "New" for screen
readers. `syncMovedShortcutMark` runs from `syncNewShortcutMark`, so every
render applies it, and it leaves the class off while the ID is in
`newShortcutIds`, so a shortcut that is both shows only the blue dot. The amber
rule also excludes `.is-new`, so blue wins even if both classes were present. The marks live only in the page's `movedShortcutMarks` set,
which is never stored or shared and is emptied by a completed profile switch,
so other tabs and reloads show none.

`offerLayoutUndo` is the one place every committed grid resize, group drop,
and widget resize or drop passes through, so it diffs the before and after
snapshots with `movedShortcutIds` from `widget-layout-policy.js` and marks
each shortcut whose cell changed, leaving out the dragged group's IDs. It
keeps the IDs that call newly marked in the pending Undo, and merged grid
resizes keep the union, so `handleUndoWidgetLayout` clears only those and an
earlier action's marks survive. When merged steps leave every shortcut where
the first found it, no Undo is offered and their marks are cleared. A plain
shortcut swap never reaches `offerLayoutUndo`; dragging one selected shortcut
does, as a group of one, so `offerLayoutUndo` marks nothing for a group of one,
which can only swap. Turning Search or Notes on, in Settings or in the setup
step's `applyOnboardingSetup`, places the widget without an Undo, so
`markShortcutsMovedSince` diffs the layout around that save and marks only if
the same profile is still active. `clearNewShortcuts` clears
moved marks first, so every act that clears a new dot clears an amber one,
and `clearAllNewShortcuts` drops them on import.

## Control-bar menus and dialog focus

The Settings, Profiles, and Widgets flyouts are appended to the end of `<body>`
so their glass `backdrop-filter` blurs the page; inside the control bar, which
is itself a backdrop root, it would blur only the bar. The browser's Tab order
therefore reaches an open flyout only after every shortcut. `handleControlFlyoutTab`
splices the open flyout back in after its button. Focus never moves into a
flyout on open, because Settings starts on a Theme radio and an arrow key there
would change and save the theme. The handler computes tab stops at keypress
time (rendered, enabled, not `tabindex="-1"`, one stop per radio group):

- Tab from the button of an open flyout focuses its first stop.
- Tab from its last stop focuses the button without preventing the default, so
  the browser continues to the next bar control, or to the first shortcut after
  Settings, the last bar button.
- Shift+Tab from its first stop returns to the button, and Shift+Tab from the
  control that follows the button goes to the flyout's last stop.

An open flyout already holds an auto-hidden bar revealed, so focus in the
flyout does not hide it, and leaving by Tab closes nothing, as before.

`hideControlBarAfterModal` runs after every dialog closes. Dialogs opened from a
click record their opener with `rememberDialogOpener`, using `event.detail === 0`
to tell keyboard from pointer activation; `:focus-visible` is not used because
at close time it reflects the closing input. After a pointer open, the control-bar
opener is blurred (and the shortcut editor's edit button), so it does not pin the
auto-hidden bar or the hover-only edit control. After a keyboard open, focus
returns to the opener, or when the opener was hidden by the flyout closing (Import
or export, profile delete), to that flyout's bar button, or when the opener was
removed, to the first shortcut or the Add button. A keyboard-focused bar button
reveals an auto-hidden bar on purpose. Chained dialogs (Add, then Bulk add or the
shortcut editor; Import or export, then Import) keep the first opener through
`inheritDialogOpener`, and the restoration is skipped while another dialog is
still open. Dismissing Bulk add (Cancel, ×, or Escape, all through its `close`
event) reopens Add with its typed URL, restores Add's opener record, and focuses
the Bulk add button. Once it has added something, closing it does not reopen
Add, and neither does a grid that another tab filled meanwhile. The Online features switch in Settings listens for `click`, not
`change`, because only a click reports `detail`; it records the switch as the
opener, so a keyboard open returns focus to the Settings button after the
flyout closes. The online-features dialog opened by a search submit, startup, or
another tab's storage change, the onboarding dialog, and the data-transfer status
dialog record no opener and keep the pointer behavior; native dialog focus
restoration covers the search field.

Every dialog opens through `showModalDialog`. On its own, `showModal()` focuses
the first control in the dialog, which in most of Lia's dialogs is a ghost ×
Close button, and Chrome rings it after a keyboard open. The helper instead
focuses the control a dialog names, or the dialog itself by default:

- Dialogs that don't open for typing (Import or export, Import, Search and
  Notes settings, the Help sheet, the data-transfer status,
  onboarding's first step, and a pointer-opened shortcut editor) focus the
  dialog, which has `tabindex="-1"` and no outline. Tab then reaches the first
  control, if there is one, except in the shortcut editor, which sends it to
  Name. Arrow keys scroll a dialog that scrolls.
- Add, Bulk add, and a keyboard-opened shortcut editor focus their text field.
- Confirms focus their safe choice: Cancel for Delete profile and for opening
  more than 10 shortcuts, and **Keep Lia local** for Online features. Their
  ring shows what Enter will do.

An already open dialog keeps its focus. A new dialog needs a row in the focus
table in `tests/e2e/dialog-focus.spec.cjs`, which fails until it has one.

### Messages and notifications

Lia never calls `alert` or `confirm` and shows no browser form bubbles. The
end-to-end fixture fails a test that opens a browser dialog.

A message goes where the user is looking. A problem with one field sits under
that field (`setFieldError`), marks it `aria-invalid`, and clears when the user
types. `reportProblem` puts any other failure above the buttons of the open
dialog (`setDialogError`), because an open modal makes the page behind it
inert. With no dialog open, or one with no place for a message, it shows a
notification. A dialog that gains a message keeps its top edge and grows
downward (`growDialog`), so its fields stay under the pointer. It moves up only
as far as it must to keep its buttons in the window.

A failure notification (`showProblemNotification`) has a red mark and stays
until the user closes it. At most three show, the oldest leaving first, and a
failure that happens again moves to the front instead of adding a copy. The
stored notice about pages that were not added never leaves to make room. Setup
and the Online features dialog have their own place for a failed save and add
no notification. After a failed save, focus returns to the button that started
it (`focusKeeper`). A storage failure suggests reloading only as a notification,
because a reload would lose what the user typed in an open dialog. Results
and ordinary refusals, such as a full grid or a paste with no links, have no
mark and use `showProfileCopyNotification`, which can carry one button. All of
them share the stack described under [Copy and paste](#copy-and-paste).

Escape (`handleNotificationEscape`) clicks the close button of the notification
that has focus, or else of the newest one, so key and button always do the
same. One press closes one notification, and key repeat closes none, because a
failure must not go unread. The handler is registered after the other Escape
handlers and skips an event they used or any state in
`selectionShortcutsBlocked`: dialogs, menus, drags, and a selection come first,
and text fields keep the key. After Escape, focus that was inside the closed
notification moves to the newest one left, or to the first shortcut. On an empty
board it moves nowhere: focusing Add would slide an auto-hidden control bar out.
Enter or Space on a close button also moves focus to the newest notification
left (`handleNotificationCloseClick`), but after the last one it moves nowhere,
so a second Enter cannot open a shortcut. A pointer click moves no focus, and a
held Enter closes only one.

Two things happen before the user can act and must be read, so `showNotice`
puts them in a dialog that only Close or Escape dismisses: damaged data that
Lia repaired, shown after the first render, and an export that leaves
something out.

Importing a configuration opens `#importConfirmDialog` over the Import dialog,
which CSS hides meanwhile. It compares the profile and shortcut counts of the
stored data and the file, and can export the current configuration first. Only
**Replace everything** continues; Cancel, Escape, and a click outside return to
Import.

### Help sheet

`keyboard-help-policy.js` holds every row of the Help sheet:
page-level keys and pointer gestures that have no visible control. A row names
keys as tokens (`Mod`, `Alt`, `Shift`, `Enter`, `Escape`, `Backspace`,
`Delete`, or a literal character). `keyParts` turns them into run-together
symbols on macOS (⌘⌥⇧) and `Ctrl+Alt` style names elsewhere, and gives each
key cap a spoken name, because screen readers read the macOS symbols poorly.
A row's `otherNote` shows as a line under it everywhere but macOS.
`guideKeys` spells the same row the way the user guide's tables do, and
`tests/keyboard-help.test.cjs` compares every section and row with the guide's
Help and keyboard shortcuts section, so the sheet and the guide cannot drift apart. The
test cannot see the handlers in `app.js`; whoever changes a key keeps the row
true.

`renderKeyboardHelp` rebuilds the sheet on each open, so it hides Search rows
while Search is hidden, the Search and Notes gestures while both are hidden,
and the profile row while profiles are off. `handleKeyboardHelpShortcut` opens it on `?` under
the selection keys' `selectionShortcutsBlocked` rules (not in a text field, a
dialog, an open menu, a drag, or a selection box) and ignores Cmd and Ctrl
unless AltGr typed the `?`. The sheet stores nothing and makes no request.
Settings → **Help** opens it with the usual opener record, so a
keyboard open returns focus to the Settings button.

Setup uses the same module. `SETUP_TIPS` holds the second line of four hints on
the ready screen: pasting links, selecting several shortcuts, resizing and
moving widgets, and editing a shortcut. The tips always show, even for widgets
the user turned off, since they may turn them on later. A tip takes its key cap
from a sheet row (`setupTipParts`), so it cannot show a key the sheet does not.
A ⋮ in a tip shows the three-dot button's icon, and screen readers hear "the
three-dot button".

**More hidden actions** is a disclosure button (`aria-expanded`) that starts
closed whenever the ready step appears. It opens its list as a flyout above
the button, over the other hints, which fade, so opening it never changes the
dialog's height. A press elsewhere in the dialog, Escape, or focus reaching
any other part of the dialog (`focusin`) closes the flyout; a press on
**Back** or **Start using Lia** also does its job. A press inside focuses the
panel itself (`tabindex="-1"`), so reading the list keeps it open. Escape is
heard on the document, because Shift+Tab from the first control can leave
focus on the page outside the dialog, and it returns focus to the button.
Focus that moves to another dialog, such as the sheet, never enters this one,
so the flyout stays open. The
list is the rows marked `highlight`, filtered by the choices the setup step
just saved, so **Switch profiles** shows only while profiles are on.
**Open Help** opens the sheet over the onboarding dialog; native dialog focus
restoration returns to the button, because `hideControlBarAfterModal` skips its
own restoration while another dialog is open.

Each setup step has an `.onboarding-body` above its buttons. Short-window spacing
keeps the whole step in view down to about 550px of page height. Below that the
body scrolls and the buttons stay in view. Each step opens at its top. The online
features and ready steps focus the dialog, so a screen reader starts at their
title; quick setup focuses its first control.

## Profile switching

A switch request:

1. waits for active-profile saves;
2. loads only the destination record;
3. sanitizes its settings and positions;
4. marks its remote icons as staged;
5. preloads destination icons and background off-screen;
6. joins the active-save queue, re-reads the departing profile, and persists the
   active-profile selection;
7. commits settings, background, shortcuts, and widgets together in one visible
   animation frame, or one task while hidden, before releasing the save queue.

The destination's settings, background, and tiles never appear one at a time.
A configuration import ends in the same preload and commit, with the profile
switcher and control bar settings it carries applied in that frame. Its preload
runs after the write, because only then can uploaded images be read back, and
inside the save queue. A preload that fails, or takes over five seconds, never
stops the commit: the import is already stored, so the view follows it and the
missing images load afterward. Replaced profile records are removed, and
replaced uploads are listed for cleanup, before the preload, so closing the page
during it leaves nothing behind.
Visible commits, for switches and for external refreshes, use one animation
frame. A hidden document commits the complete prepared view in one task
instead, because browsers suspend frame callbacks for hidden pages and a
waiting commit would hold the save queue. If a document becomes hidden while a
commit frame is pending, it releases that frame the same way.
Search and Notes keep their elements across a switch, so the commit turns off
tile and widget transform transitions until it paints. Otherwise both widgets
would ease from the departing profile's positions. Nothing waits on those
frames, so a hidden tab's commit is not delayed.
A switch from another tab can commit under an open shortcut editor. The
commit closes it, because its shortcut belongs to the departing profile and can
no longer be saved, and a save or copy still in flight would otherwise leave
its controls disabled.

Request IDs prevent an older, slower switch from overwriting a newer choice.
Re-selecting the visible profile (menu row, Option/Alt + number, or any other
`switchProfile` caller) is a no-op unless a switch is pending. Pending switches are
tracked explicitly, including ones still flushing Notes. A re-select cancels
them: it bumps the request ID, releases the staged view, and joins the active-save
queue. A cancelled switch may already have written its destination as the stored
active profile and hot record, between its write and its commit frame. When the
stored active ID no longer names the visible profile, the queued re-select
writes the visible profile back as active and as the hot record through
`saveProfileRecords`, using the committed index baseline and the same
cross-tab conflict checks. If that write fails, the error is reported and
stored state keeps the cancelled destination.
Storage-triggered refreshes also capture one coherent profile, recheck the
authoritative stored active ID after preloading, then check the captured
request and local state again at the animation-frame boundary so stale cross-tab work cannot repaint a newer switch. The
refresh reads the index, active ID, and active record into a detached candidate;
committed identity and view state remain untouched during preload. When a user
switch overlaps a same-profile external refresh, the switch preserves the
pending external record as its current-profile snapshot rather than persisting
stale rendered fields. Identity, profile summaries, settings, background,
shortcuts, and search state commit together. Staged icon protection is released
when the request finishes.

Before staging, a cross-tab refresh diffs the prepared view against the live
committed `settings`/`tiles`/`searchWidget`/`notesWidget`. When the destination is
identical to what is already rendered, the refresh skips icon preload,
background preload, and the view commit. When the destination differs, only
the tiles whose image ref is new or changed are preloaded (by tile id), and
the background preload is skipped whenever `bgType` and `bgVal` are
unchanged. Position-only or title-only cross-tab changes therefore skip icon
re-decoding and background re-decoding entirely.

The profile-switching shortcut maps physical `Digit1` through `Digit5` keys to
the ordered profile summaries and delegates to the same switch path. It works
whenever profiles are on and has no setting of its own. It requires Option/Alt
without any other modifier and ignores AltGraph, repeats, composition, editable
controls, open dialogs, and drags. With two or more profiles,
`renderProfilesMenu` sets `aria-keyshortcuts` on each row's name button, so
screen readers announce its keys; the menu shows no key labels. Lia once stored an on/off switch in `liaProfileKeyboardShortcuts:v1`;
`loadProfilesState` reads it in its startup batch and removes it when present,
logging a failed removal so the next load tries again.

Profile rows reorder with pointer events, not the browser's native drag.
`handleProfilesListPointerDown` records where each row sits in the list, and
`profileDropIndex` picks the held row's place from those fixed positions:
another row gives way once the held row's leading edge passes its middle. Only
the rows' `translate` changes during the drag, so the DOM order and
`state.profiles` keep the saved order. The held row stays within the list,
returns to its own place while the pointer is more than
`PROFILE_DRAG_AWAY_DISTANCE` outside the menu, and scrolls a menu too tall for
the window. On release, `reorderProfiles` saves while the rows settle, and
`renderProfilesMenu` waits for both; a failed save slides the rows back. A row
that settles under the pointer keeps its hover fill through the re-render
(`is-hovered`), so its color does not flash, and the menu shows the handle's
cursor (`is-over-handle`) until then. Escape, window blur, a hidden tab, a
cancelled pointer, and a keyboard click, which does nothing else, slide the row
home. Shift with Up or Down on a handle moves its row from the keyboard (see
[Keyboard on the grid](#keyboard-on-the-grid)). A render from anything else during the hold, such as another tab renaming
a profile, ends the drag at once.

The fixed `/` shortcut focuses the visible search input only while the page is
idle. It is suppressed for editable targets, modifiers, composition, repeats,
open dialogs or menus, active shortcut/search drags, hidden search, and an
already-focused search input. The handler prevents the slash only when focus is
actually transferred, and it does not change search visibility or persistence.

## Uploaded-asset pipeline

Every new or untrusted image input has its header inspected before decoding.
The pre-decode dimension limits are deliberate and are not relaxed for
convenience. Uploaded icons are validated by MIME type and file signature,
checked for pre-decode dimensions, then resized or recompressed when needed. The header,
format, and data URL checks live in `image-policy.js`. An extended WebP must have a `VP8 ` or `VP8L`
frame chunk whose size equals its VP8X canvas, so the dimension limit applies
to the size the decoder allocates. ICO entries are read from their embedded PNG
or bitmap header (the bitmap's stored height covers the AND mask, so it is
halved), and the directory's one-byte sizes, where 0 means 256, apply only when
that header cannot be read. Uploaded
backgrounds are validated but not resized. A local background over the 10 MB
stored limit (up to a 100 MB source) is re-encoded at full resolution after its
header checks, because Chrome copies an image to the clipboard as a PNG that is
often several times larger than the original. An opaque image becomes a JPEG
at quality 0.92, falling back to 0.85 and then 0.75. An image with any
transparency becomes WebP, which keeps alpha but takes seconds to encode at
40 megapixels. A copy that still exceeds 10 MB is rejected. Binary data is stored under an
opaque asset reference in browser-local storage, with an optional Cache Storage
read-through copy and object URL for display.

Cleanup holds the profile writers' cross-tab storage lock while checking stored
references and deleting explicit candidates. It also protects the current
page's live, staged, and Undo references. Another tab's pending Undo is not
visible to these reads, so that tab retains its own icon bytes and restores the
original atomically with the shortcut if cleanup reclaimed it. A failed restore
keeps the snapshot available for retry. Dismissing a queued Undo cancels it
before the storage write and leaves both the shortcut and its asset untouched;
a write already issued can complete.

`scheduleProfileAssetCleanup` also records its candidates in the
installation-local `liaProfileAssetCleanup:v1` list (at most 512 refs, oldest
dropped first). The write starts immediately under the same storage lock, because
a new-tab page usually closes before its `requestIdleCallback` cleanup runs.
Recording is disposable maintenance: a failure is logged and never reaches
`reportStorageError` or the user's action. After the first frame, each page
schedules one idle pass over the persisted list. That pass and the in-memory
pass use the same reference check, and each removes the refs it handled
(deleted or found referenced) from the list inside the same locked section. If
the index or a profile record is incomplete, the check throws and the list is
kept. A ref held only by the page's pending Undo stays listed, so closing the
page before Undo still cleans up on the next startup. Configuration replacement
and import neither read nor wipe the list, and exports omit it.

A blind sweep of unreferenced `liaProfileAsset:v1:*` keys is unsafe. Another tab
can have stored an upload that no profile references yet, and asset values have
no timestamp that would allow a grace period, so only refs that a page discarded
are candidates. Asset IDs are random UUIDs rather than content hashes, so a
discarded ref cannot equal another tab's fresh upload of the same image. The
remaining exposure is a tab that closes between storing an upload and saving or
discarding it. That upload is never listed and stays until a future change
finds a safe way to claim it.

## Remote-icon pipeline

Every remote icon, background, and title request, including the worker's
[favicon prefetch](#favicon-prefetch), goes through `fetchRemote` in
`remote-fetch.js`, which always sets `credentials: "omit"`. Remote hosts receive no cookies or HTTP
authentication, so a request is not tied to the user's accounts and a
personalized page cannot be saved into a shortcut. No remote URL is assigned to
an `<img>` or CSS `url()`: only validated blob and data URLs are painted.

Title lookups read the response as a stream (`title-policy.js`) and stop at
`</title>`, `</head>`, or the 2 MB cap. The text encoding comes from the first
source that applies: a supported charset in the `Content-Type` header, a byte order mark, a
`<meta charset>` or `<meta http-equiv="Content-Type">` declaration in the first
1024 bytes, then UTF-8. Without a header charset, the reader holds back those
first bytes (they count toward the cap) before decoding. A `<meta>` label that
is unsupported falls back to UTF-8, a UTF-16 label there is read as UTF-8, and
`x-user-defined` is read as windows-1252.

Remote favicon and custom-icon requests are structurally parsed as HTTP(S),
bounded, and concurrency-limited. Each request has a timeout that remains
active while the body is read. Responses are signature-checked,
dimension-checked, decoded, and normalized before their binary responses and
metadata are cached.

The active icon view has a generation number. Profile switches, editor
previews, detached elements, and superseded requests use generation and
need-checks so late work cannot attach stale images or retain object URLs.
Valid stale cache content remains visible until a refresh succeeds. Failures
are classified by `classifyIconFailure` in `cache-policy.js`:

- HTTP 4xx other than 408 and 429, and images that fail validation, are lasting.
  They block the URL for 24 hours and persist in `liaFailedIconUrls:v1`, so
  every tab skips the URL.
- Network errors, timeouts, HTTP 5xx, 408 and 429, and Cache Storage write
  failures are temporary. They back off for five minutes in that tab's memory
  only. The window `online` event clears them and re-applies the affected tiles.

`queueIconRefresh` checks both blocks through `iconUrlIsBlocked`, which removes
expired entries, so a long-lived tab retries once a block ends. A
user-triggered editor refresh bypasses both blocks but still shares the bounded
request queue,
validation pipeline, cache commit boundary, and cancellation checks. Requests
for the same URL coalesce onto one completion result.

Cache maintenance reconciles metadata with Cache Storage and applies
priority-aware eviction:

1. unreferenced icons;
2. icons referenced only by inactive profiles;
3. active, staged, or auxiliary-preview icons when a hard limit requires it.

Reconciliation retains entries cached after its response-key snapshot and
rechecks derivative references after awaited deletions so fresh writes survive.

Icon, background, and background-derivative metadata is shared by every tab.
Each save reads the stored map under the `lia-cache-metadata` Web Lock and
merges it with the tab's map through `mergeCacheMetadata`. The newer `cachedAt`
wins. A removal this tab made is not undone. An entry another tab removed
leaves this tab too, unless this tab refreshed it since its last sync or still
uses it. Stored data is sanitized first. A `chrome.storage.onChanged` event for
these keys applies the same merge in memory without writing, after the usual
own-write filter. The profile lock is not used, so these disposable writes never
wait on profile saves, imports, or switches. Eviction stays with the
maintenance pass above, which a merge schedules when other tabs' entries push
the cache past its budget. Before deleting a background response as an orphan,
the tab also checks the freshly stored metadata, because another tab may have
cached it without this tab knowing yet.

Cache metadata writes are disposable too. A failed write is logged to the
console. It is not reported through
`reportStorageError`, whose message is reserved for real profile-data
failures.

A failed read or decode deletes a cached icon, icon atlas, background, or
background derivative as unreadable, except while the page is unloading.
Chromium rejects image decodes and blob reads that are still pending when a tab
closes or navigates, and that failure says nothing about the stored bytes. The
`pagehide` handler sets `state.pageUnloading`, and each of these cache-repair
paths checks it before deleting anything, so the next tab reads the same bytes.
The next tab repeats every check, so it still deletes bytes that are actually
invalid.

Views with at least sixteen distinct validated cached remote icons may also
use a disposable lossless PNG atlas. The atlas is keyed by a hash of the
ordered icon URLs, their validated cache metadata, the icon size, display
density, and atlas layout. It is stored under an internal URL in the existing
icon response cache; no atlas metadata enters profile storage or exports.
Individual icon responses remain authoritative for validation, refreshes,
and fallback. A missing or invalid atlas uses the ordinary
per-icon preload unchanged and schedules bounded idle generation after the
complete view paints. Warm startup and profile switches decode an exact atlas
once inside the existing atomic preload barrier. Atlas derivatives are evicted
before source icons and may only consume otherwise-unused space under the
existing icon-cache byte ceiling.

Editor previews reuse decoded individual, transient, or active-atlas icons
immediately. Atlas cells scale to the preview size, without decoding an
individual copy first. Uncached preview fetches are debounced so each keystroke
does not start a remote download. For uncached icons, the fallback display,
`remoteIconUrl` marker, and refresh state update synchronously;
`applyIconToElement` queues the fetch after the URL has been stable for a short
interval. Decoded icons retain their normal stale-while-revalidate behavior. The dialog `close` path cancels any pending preview timer.

## Background pipeline

Remote backgrounds are loaded from a persistent cache when available. A cache
miss fetches, bounds, validates, decodes, and caches the image. Unlike remote
icons, a cached background is not automatically refreshed. Uploaded backgrounds
are read through the durable asset layer.

Uploaded-asset cache read or response-body failures fall back to durable storage.
Background derivative read and cleanup failures fall back to the original;
cleanup from an older decode cannot remove a replacement metadata entry.

After the complete view commits, background preparation waits for two visible
animation-frame callbacks before requesting idle time. Hidden pages wait until visible;
profile switches still commit promptly when hidden. Preparation runs one
canvas job at a time and discards obsolete work. A disposable derivative
covers the current physical viewport. Validated JPEG originals produce JPEG
copies at quality 0.97; PNG and WebP originals produce WebP copies that retain
alpha. Only when a JPEG copy exceeds the 10 MB byte ceiling, Lia reduces its
encoding quality with at most four attempts and a floor of 0.25. Such copies
may lose more detail on large, high-DPI displays; the original stays unchanged.
A copy that still cannot fit is skipped with a console warning. This failure is
not persisted, so a later tab or resize can try again. Later tabs use
a sufficient derivative inside the same preload barrier, so the complete
interface still appears in one frame while avoiding an oversized image decode.
The original remains the durable source of truth.
Existing WebP copies remain usable. After the deferred frame and idle callbacks,
Lia checks the locally stored original, validates previously unknown MIME
provenance, and replaces a JPEG original's WebP copy without shrinking its
resolution. A format-only replacement updates the cache for later tabs and
leaves the current displayed image in place.
Failed replacements retain the prior copy. Original MIME provenance is optional
cache metadata; invalid provenance is removed without discarding usable copies.
Older records require no migration. Window or display changes debounce a
larger derivative when necessary. If a smaller derivative is currently
visible, Lia decodes the replacement before swapping it, and otherwise leaves
the original untouched until a future tab. Derivatives never upscale sources,
share the remote-background byte ceiling, and fall back atomically when
missing or invalid. Eviction prefers unreferenced sources, then inactive-
profile references, then active or staged sources; within each tier,
derivatives are removed before originals. Staged keys protect in-flight writes
from maintenance in the same tab. Another tab can evict these disposable bytes;
a missing copy falls back to the original.

Request IDs and abort controllers prevent an outdated background request from
applying. Only the current decoded background object URL remains retained.

Gradient backgrounds are a base color under four broad, soft color patches,
drawn locally. `gradient-policy.js` defines seven presets, each with a light and
a dark variant. The original lavender/blue/peach artwork is the Default preset.
For compatibility with existing profiles and exports, the Gradient type is
stored as `bgType: "default"`, and `bgVal` holds the preset ID (empty for
Default). The `bg-gradient` body class activates the artwork only when the
complete view commits.

`gradient-renderer.js` draws the artwork with a WebGL fragment shader on
`#gradientCanvas` inside the background layer. It computes each pixel in
floating point and adds about one level of triangular noise before the 8-bit
output, because CSS gradients band visibly in dark themes on GPUs that add
little dithering of their own. `renderBackground` draws synchronously, so the
canvas presents in the same frame as the rest of an atomic view commit. Theme
changes (including Auto changes from the OS), window resizes, and
device-pixel-ratio changes redraw it. Other background types shrink the canvas
to release its buffer. The canvas matches the viewport in device pixels, capped
by the GPU's maximum viewport size.

When WebGL is unavailable or its context is lost, the layer falls back to CSS
radial gradients in `styles.css` with the same cloud positions. Chromium keeps
at most 16 live WebGL contexts per renderer process. A 17th tab makes it drop
the oldest tab's context, and no restore event follows. When such a tab becomes
visible, `recoverGradientCanvas` replaces the canvas with a fresh one, creates a
new renderer, and redraws. It never runs while the tab is hidden, during a
pending profile switch, or without a gradient background, so the CSS fallback
stays until the new canvas has drawn. Each fades
through eased color stops rather than a `filter: blur()`, which would render
them into an undithered 8-bit texture. `renderBackground` sets both theme
variants as custom properties on the layer, and styles.css picks one with the
same selectors that resolve the theme. The settings swatches use the same
properties and stay CSS, since they are too small to band. The
[startup backdrop](#startup-backdrop) uses the preset's base color. Every
light variant suits dark labels and every dark variant suits light labels, so
Automatic label color follows the effective theme. No background bytes are
fetched, decoded, cached, or stored for this artwork.

The cover image paints on a dedicated `position: fixed; inset: 0; z-index: -2;
pointer-events: none` layer (`#backgroundImageLayer`) rather than as a
`background-attachment: fixed` image on `body`. This matches the visual
(background stays put while the grid pans) while keeping the image on a
compositor-friendly layer. Gradient backgrounds use this same layer. Solid
colors stay on `body` so the atomic-startup backdrop reads through, and the existing texture overlay (`body::before` at
`z-index: -1`) continues to paint above the image.

## Image fields

Shortcut icons and Image backgrounds share one field component
(`bindImageField`). Its text input holds an HTTP(S) URL. A local image appears
as a chip drawn over that input, so the input still receives a right-click:
Chrome offers **Paste** only on editable elements, and reading the clipboard
any other way would need the clipboard-read permission. While a chip is shown,
the input blocks typing; a pasted or dropped image replaces it, pasted HTTP(S)
text becomes the URL, and other text is rejected in the field's hint. File drops
outside the field but inside its dialog or the Settings menu are swallowed so
the browser does not open the file in place of Lia.

The chip shows a thumbnail, "Custom image", and the stored image's dimensions
(`setImageFieldLocal`). Lia does not keep file names, so a new image and a
saved one read the same, before and after a reload. The chip stays hidden until
its dimensions are known instead of filling in. The icon chip reads the stored
(normalized) icon. The background chip's thumbnail reuses the background
layer's object URL, so it decodes nothing, while its dimensions come from the
stored original, because the layer may show a smaller display copy. Lia reads
that original's dimensions only while Settings is open, from the image's load
event, which reports them without decoding pixels.

The editor validates and normalizes a local icon when it is added and keeps the
blob in `editorLocalIcon` until Save stores it. Saving on Favicon or Monogram
keeps the Image field's URL in the shortcut's `lastImageUrl`, which the editor
puts back in the field when it opens; a local icon is not kept that way, because
its asset is released when the shortcut stops using it. A background image runs through
`handleBackgroundUpload` immediately, flushing any pending URL edit first, and
saves the `upload` type, asset, and an emptied `lastBgUrl` in one write.

## Upload ownership

Background uploads retain the initiating profile, settings object, and selection
token across decoding and asset storage. Superseded results release their object
URLs and schedule unreferenced-asset cleanup. Cleanup rereads complete stored
profiles and protects the current page's live, staged, and Undo references;
incomplete data stops deletion. Skipped deferred profile-record deletions retain
their candidate keys
in the current page and retry when the stored index changes; each retry rechecks
which records are referenced. Closing the page discards those pending candidates.
A still-current upload persists its candidate before adopting the
prepared image into the view.

Shortcut Save becomes busy before uploaded-icon processing. Editor sessions
invalidate work on close, replacement, or profile switch; the queued transaction
rechecks the edited tile and available grid position before writing. A successful
write remains committed even if the dialog closes while storage is responding.

## Context-menu queue

The service worker registers a single HTTP(S)-restricted page action. A click
stores a bounded request with its URL, title, unique ID, and the active profile
ID at click time. Storage updates are serialized to prevent lost queue writes.
The durable queue retains the 50 newest requests; adding more before Lia drains
it discards the oldest pending requests.

The new-tab page drains this queue inside the active-profile save sequence,
marks inserted shortcuts with the request ID for retry idempotence, saves
affected profile records, and asks the worker to acknowledge completed IDs.
The drain captures no profile snapshot before entering the save sequence, so it
also runs in its serialized slot when an import supersedes its original store
generation. It rereads the durable queue and current profiles, using the current
active profile when the requested profile no longer exists or its record cannot
be read.
Each request builds on the accumulated candidate for its destination, including
the active profile. Queue and stored-shortcut title limits use Unicode code
points consistently.

A tab that finds queued requests in its startup read drains them before the
preload barrier, so the new shortcuts join the atomic first render. That drain
renders nothing itself and sends the acknowledgement without waiting for it,
because waking the worker can be slow. The drain after the first render
acknowledges any request that acknowledgement missed; it finds those shortcuts
already present and adds nothing. A failed startup drain does
not block the render. The later drain retries and reports a lasting error.

### Favicon prefetch

When no Lia page is open, the worker downloads the new shortcut's default
favicon right after queueing the request, so the next tab can paint it in its
first frame instead of a monogram. It skips the download when online features
are off, the icon is already cached, the URL has a lasting failure, or a Lia
page is open. An open page drains the queue at once and downloads the icon
through its own queue.

The download uses `fetchRemote`, the icon timeout, the allowed content types,
and the 512 KB stored-icon size limit. The worker first deletes any staged copy
of the URL, and checks again for an open Lia page before storing. It writes the
raw bytes and the download time to the `lia-icon-prefetch-v1` staging cache and
never touches `lia-icons-v2` or its metadata. Only the page validates icon bytes, so only the page records them as
trusted. After the startup drain, the page takes each new shortcut's staged
bytes and deletes them from the staging cache. It then runs the same
signature, dimension, normalization, and decode steps as a download and stores
the result in the icon cache, dated by the download time so it refreshes on the
usual schedule. Rejected or unusable bytes leave the monogram,
and the normal icon queue downloads the icon again. Staged entries the page
never uses, for example for a profile that is not active, stay until the worker
trims them; it keeps at most 50, matching the queue limit.

### Full-grid menu state

The page records whether the active profile's grid has no free cell in
`liaContextMenuState:v1` as `{ profileId, full }`. The `state.activeProfile`
setter schedules the write after every commit of the active profile record, so
shortcut adds, removals, Undo, grid resizes, widget visibility, moves, and sizes,
profile switches, imports, and cross-tab applies all update it. The first
sync waits until the first view has painted. The write computes fullness from
that committed record with the same `findOpenPositionForProfile` logic as the
drain, so the Search and Notes footprints count at their stored sizes. It skips the write when
the stored value already matches. A failed write goes to `console.warn`, never
to `reportStorageError`, so derived state cannot mask a profile-data save
failure.

The worker never repeats the capacity logic. On start, on install, and when
`liaContextMenuState:v1` or `liaActiveProfileId:v1` changes, it reads both keys
and sets the menu item to disabled with the title "Add page to Lia (grid is
full)" only when `full` is true and `profileId` equals the stored active
profile ID. A missing, malformed, or other-profile flag leaves the item
enabled. A service-worker listener on `chrome.storage.onChanged` wakes the
worker for every extension storage write, and the listener returns at once for
other keys.

The menu cannot prevent a click that lands between a grid filling and the flag
reaching the worker. In that case `storePendingNotice` writes
`liaPendingNotice:v1` before the drain acknowledges the request. The notice
names one page or counts several, by request ID, so a request that is retried
counts once. The user is on another page then, so the notice stays stored until
they close it: `syncPendingNotice` shows it as a failure in every open tab and
in each new one, and closing it in one tab removes the key, which closes it in
the others.

## Visual conventions

`styles.css` keeps a small set of shared values. `tests/visual-system.test.cjs`
fails when a rule leaves them.

Glass surfaces share theme-specific tint, blur, saturation, and edge tokens in
`styles.css`. Search, Auto Notes, and the control bar share a surface shadow;
menus and dialogs use separate elevation tokens. Glass and Opaque share border,
highlight, and shadow tokens. Glass fills are 76% opaque (80% for the control
bar, Search, and menus) with a 40px blur and a 1.5× saturation boost in both themes. The
blur removes wallpaper shapes, and the fill and boost let their color through.
Chromium renders that blur at 8 bits per channel without dithering, so the
wide, dark gradients it makes show rings. Glass surfaces therefore paint
`--glass-fill` or `--glass-fill-strong` instead of a background color: the tint
as a solid `linear-gradient` layer over `--glass-grain`, a 64-pixel tile of
mid-gray blue noise drawn at one tile pixel per device pixel at 1x, 2x, and 3x,
and close to that between them (`--glass-grain-size`). Under the tint, the noise varies the blurred backdrop
by up to about four levels before the tint scales it to about a quarter and
the browser rounds the result. That makes the rings fainter, not absent: the
[gradient shader](#background-pipeline) can add its noise before any rounding,
but the blur is already rounded when the tile draws. Stronger noise shows as
grain. Noise drawn over the tint was tried first: it came after that rounding, so it
only covered the rings with grain, and a blurred capture still showed them. A
Glass surface's computed `background-color` is therefore transparent; the tint
is in `background-image`. Opaque sets both fills to its plain surface colors.
`scripts/generate-glass-grain.cjs` writes the tile into `styles.css`.
`tests/glass-theme.test.cjs` checks every blurred surface and the Opaque fills. Light
mode's secondary text (`#505a66`) keeps 4.5:1 over that fill even above a
mid-gray wallpaper; a fill much below 75% would break that. Dialogs sit under
the 48% modal backdrop, so a black wallpaper behind light Glass dialogs would
leave that text near 3.2:1. Only light Glass dialogs (explicit Light, and Auto
under a light OS scheme) swap in `--glass-dialog-muted` (`#3a424a`), the
lightest value that keeps 4.5:1 over a black wallpaper on the worst case, an
unselected segment on its track. Delete keeps the shared `--danger` red so it
matches the other destructive controls. A darker red measured higher but read
as maroon, and it falls to about 3.3:1 only over very dark wallpapers; Opaque is
the choice for full contrast. `tests/dialog-contrast.test.cjs` checks the math
and the scoping, and `tests/e2e/dialog-contrast.spec.cjs` checks the computed
colors. Flyouts, Opaque, and dark keep the shared values. Opaque is solid with
no blur: `#eef1f4` in light and `#202020` in dark, each lighter than that
theme's wallpaper so surfaces read as raised. Buttons and selected segments sit
lighter again: `#fafbfc` in light Opaque and `#2c2c2c` in dark Opaque. Glass uses
translucent white for them instead: 60% in light and 6% in dark, chosen so
controls rise about as far above the Glass surface as they do in Opaque.
`tests/glass-theme.test.cjs` checks that match. Segmented tracks sit below the
surface (an ink veil in light, a black veil in dark). Selected segments use
their own `--selected-fill` and a shadow without an outline, because a segment
needs more lift off its track than a button needs off the bar: 75% white in
light Glass, 12% in dark Glass, `#353535` in dark Opaque, and the button fill in
light Opaque. Dark gets the larger lift because its shadow barely shows on
charcoal; the same test file checks those minimums and the Glass/Opaque match. Settings fields, mostly selects beside segmented
choices, share the recessed track fill and radius with a hairline edge in
`--ink` at 14%, because the fill alone barely shows in dark. Dialog fields stay
framed (a solid fill and a `--line` border) so a text field looks different
from the choice controls below it. A control-bar button whose flyout is open takes a 20%
accent tint over the solid control color, with its icon mixed 40% toward
`--ink` to keep 4.5:1. Hover alone cannot show that state, because the pointer
is still on the button when the flyout opens. Dark
mode uses neutral charcoal fills and gray text; the purple accent and semantic error colors remain separate from those neutrals.
The [startup backdrop](#startup-backdrop) uses the same canvas colors.

An open dialog dims and blurs the page. Over a solid color or an image, the
dialog's `::backdrop` does both. Over a gradient, that blur would average out
the gradient's dither, and the wide bands the dither hides would return.
`body.bg-gradient` therefore sets two custom properties while one dialog is
open: `--dialog-page-filter` blurs the page's parts (the pattern layer, control
bar, Search, Notes, shortcut list, empty-profile tip, menus, selection bar, and
notifications), and `--dialog-backdrop-filter` turns off the backdrop's blur, so
the gradient itself is only dimmed. A new element that can show behind a dialog
joins that rule. The page shell and grid never take the filter: it would make
them the containing block of the fixed control bar, which would jump sideways
in narrow windows. The shortcut list has no box to filter, so it takes the
grid's while the dialog is open, above both widgets. With two dialogs
open, the backdrops blur again so the upper one blurs the lower one. Chrome
before 122 doesn't pass custom properties to `::backdrop` and keeps its blur.

Every dialog shares `--glass-shadow-modal`, a small shadow that stays close to
the edge. A wide, soft shadow spreads its few brightness steps over a large
area, and over the dimmed page each step shows as a ring around the dialog.
Noise under the shadow doesn't hide them.

- **Type.** `body` declares the system font at 14px. Chrome's stylesheet for
  extension pages sets `body` to `system-ui` at 75%, so a family or size
  declared only on `:root` never applies. Text uses 12, 13, 14, 16, 18, and
  26px and weights 400, 500, and 600. Shortcut labels are the exception; their
  size comes from the profile's label-size setting.
- **Corners.** Rules use `--radius-sm` (6px), `--radius` (8px), `--radius-md`
  (10px), `--radius-lg` (16px), and `--radius-xl` (20px, the grid preview's
  edge), plus full pills and circles. Shortcut
  icons and the editor preview are the exception: their corner radius is
  16/90 (about 18%) of the icon's side, so the shape stays the same at every
  icon size.
- **Icons.** Controls use inline SVGs drawn on a 24px grid with a 2px round
  stroke. Text characters are not used as icons because their shape and
  baseline change with the operating system's fonts.
- **Choice groups.** Every radio group is a `.segmented` track. The radio stays
  in the accessibility tree and keyboard order; its `span` sibling draws the
  segment and the focus ring.
- **Buttons.** Hover changes the fill and border. Buttons do not move.
  `.text-button.danger` is the filled confirmation for a destructive action;
  adding `.ghost` makes the quiet variant used where delete sits beside
  routine actions. `.text-button.ghost.quiet` is the muted secondary action,
  Restore defaults in Search and Notes settings. In a dialog's footer the
  outer buttons' own edges meet the fields' edges, left and right, so a ghost
  button's hover fill stays inside them.
- **Settings flyout.** Controls share one column set by
  `--settings-control-width`. Options that depend on the choice above them stay
  indented beneath it.
- **Select menus.** Where the browser supports `appearance: base-select`, Lia
  styles each `<select>`'s own menu: it matches the field's width, and its names
  and check line up with the field's text and chevron. Older browsers keep the
  system menu. An in-page menu, unlike a system one, lets its Escape and outside
  press reach the page. `handleSelectMenuPress()` consumes that press and its
  click, and the flyout Escape handler checks `hasOpenSelectMenu()`, so closing
  a menu never closes what is behind it or uses the control under the pointer.
- **Field captions.** Clicking the caption of a text field, menu, or picker does
  nothing; `keepFieldCaptionInert()` cancels the browser's label activation. The
  `<label>` elements stay for accessible names. Switch, checkbox, and radio
  labels stay clickable.
- **Label shadow.** `applyTileLabelColor()` writes the label color and sets
  `data-label-tone` on the root element to `light` or `dark`. The stylesheet
  then gives labels a soft shadow in the opposite tone. The tone follows the
  label color, including White, Black, and Custom, not the page background.
- **Theme-specific data URLs.** A data URL cannot read custom properties, so
  the select chevron (`--select-chevron`) repeats the `--muted` color in each
  palette. The dark value appears in both dark blocks, which
  `tests/dark-theme.test.cjs` keeps identical.

## Recovery and compatibility

Storage reads sanitize every persisted value. The compatibility baseline is the
layout shipped in tag `v1.0.0`: the `liaProfilesIndex:v3` profile index with
independent `liaProfile:v2:*` records, the v1 preference keys, and durable
`liaProfileAsset:v1:*` records. Older layouts are not read or deleted. If
current indexed data is incomplete or damaged, Lia reconstructs valid records
conservatively, externalizes valid inline assets encountered during
repair, and preserves the original within a bounded backup when possible.

Configuration export version 2 is a separate, retained compatibility boundary:
all valid v2 exports remain importable even when newer optional fields are absent.
Storage changes after `v1.0.0` must keep reading the baseline layout and export
version 2, unless removing support is an explicit goal.

Exports flush Notes drafts and await queued profile writes before capturing
records. A failed Notes save cancels the export and retains the draft. A
configuration export still downloads when an inactive profile record is missing
or unreadable, since it may be the only backup, but it reports how many indexed
profiles are absent from the file. Selecting such a profile shows a message and
keeps the current one. Duplicating
the active profile follows the same flush rule. Imported uploaded assets are
validated by at most four concurrent workers; all validation completes before
durable writes and profile-reference replacement.
After a decode failure, workers finish already-started preparation but start no
remaining assets. Onboarding setup likewise derives its layout in the save queue,
preserving preceding edits, and reports cancellation if an import supersedes it.

## Architectural invariants

- Initial render and profile switches are atomic.
- Durable writes precede authoritative-state commits; optimistic settings
  previews roll back on failure.
- Uploaded assets have durable storage independent of Cache Storage.
- Remote caches and background derivatives can be deleted without losing
  configuration.
- Shortcut navigation is HTTP(S)-only.
- Stored and imported values are untrusted and bounded.
- Late asynchronous image or profile work cannot update a superseded view.
- Ordinary updates preserve unchanged tile nodes and decoded images.
- Cache and maintenance work stays bounded and moves off the startup path when
  it is not required for the active view.
