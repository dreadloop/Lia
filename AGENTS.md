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

### Atomic initial render is intentional

Lia deliberately waits for the active profile's icons and background to be
restored before its first grid render. The complete grid should appear at once
instead of tiles or icons popping in individually.

While that restore is in progress, the otherwise-empty page uses the active
profile's solid background color or a sanitized representative color stored
when its image background was validated. Gradient backgrounds use their
preset's base color for the effective theme. Image backgrounds without a usable
hint use the effective theme's neutral color instead. This startup color is only a backdrop; it must not make tiles,
controls, or a partially restored image visible early. During the preload
barrier, uploaded icon references are decode-warmed alongside cached remote
icons so uploaded icons paint in the same frame as the rest of the grid. The
fallback monogram is a CSS fill and letter, so it needs no decode and paints
with the grid.

Do not report this startup barrier as a performance problem or recommend
progressive or per-icon initial rendering based only on general best practices.
Revisit it only when profiling (for example `npm run test:perf`) or
user-visible measurements demonstrate a real startup regression. A change
that deliberately alters this behavior must include that evidence and update
this guide.

Profile switches follow the same product principle: the destination profile is
loaded and preloaded off-screen, then its settings, background, and tiles are
committed together in one animation frame while visible. A hidden document
commits the complete prepared view in one task so suspended frame callbacks do
not stall its save queue; becoming hidden releases a pending frame the same way.

### Search is a rectangular grid occupant

The profile search bar is a separate, fixed 5×1 widget, not a shortcut with a
special URL. It defaults on in web-search mode, while its mode, search engine,
chatbot service, and last position remain stored when hidden. Ordinary
submissions replace the current new-tab page; Cmd+Enter on macOS and Ctrl+Enter on
Windows/Linux open a background tab while retaining Lia and its draft.
Both paths share destination validation, online-features checks, and
cancellation on a failed in-flight provider or mode save. Built-in providers
use allowlisted HTTPS prompt-passthrough URLs. Each profile may also retain one
custom search template and one custom chatbot template; both must be bounded
HTTPS URLs containing exactly one `%s` query placeholder and no embedded credentials.
Provider support does not use APIs, API keys, automatic template checks, or
background availability checks.

The widget's three-dot settings control is also its only pointer drag handle.
The search/chat segmented control switches the persisted mode without clearing
the draft, submitting it, or starting a drag. Mode changes follow the same
persist-before-commit rule as other profile settings.
When a valid search drop covers shortcuts, move only those shortcuts into cells
vacated by the search widget. Never silently shuffle unrelated shortcuts.
Shortcut creation, undo, context-menu adds, grid resizing, recovery, and
imports must all respect the same rectangular occupancy.

Do not add remote suggestions or transmit query or prompt text before explicit
submission without a separate privacy decision and documentation update.

### Notes is a local rectangular grid occupant

The profile Notes widget is a separate fixed 3×3 plain-text occupant. It defaults
off, retains text, color configuration, and position while hidden, and never
participates in online features. Search and Notes are hard peer boundaries:
neither may overlap or relocate the other. A widget drop may move only shortcuts
covered by that widget into cells it vacated. All grid, profile, import, recovery,
undo, and context-menu paths must reserve both visible footprints. Notes
presentation updates must preserve unsaved drafts regardless of focus. Failed
text saves retry once silently for transient storage errors, then retain a
visible retry state if unsuccessful; quota and size errors surface immediately.
Failed moves restore the committed position without resetting the draft.

### Persistence precedes live-state commit

User changes must never remain committed in memory when their browser-storage
write failed. The authoritative committed record (such as the active profile's
settings) is updated only after its storage write succeeds. Control-bar
auto-hide deliberately previews its effect optimistically with the control
disabled and rolls back to the last committed value when the write fails;
appearance controls, including Theme, stay enabled and retain their live
previews in `state.settings`, while `state.activeProfile.settings` remains the
committed record. A control disabled during a save returns keyboard focus to
itself afterward. Uploaded
backgrounds finish preparation and persist before replacing the visible image,
so stale processing cannot preview into another profile. A failed write or
size-limit check restores the current failed preview without replacing newer
edits. Other settings paths prepare a candidate, persist it, and only then
update live state and the UI. Preserve serialization around active-profile
saves and profile switches. Keep matching same-page `chrome.storage.onChanged`
notifications filtered while still applying changes from other Lia tabs.

Installed-extension profile initialization, writes, and deferred record deletion
share a Web Lock across tabs. Before writing, compare the observed stored index
and affected profile records with their committed baselines; reject conflicts
visibly and refresh rather than replacing another tab's changes. Keep the stored
index baseline separate from summaries repaired for display. External view
commits use the same local save queue. Queued shortcut edits rebase their changed
fields onto current committed tiles and recheck both widget footprints. Exports
and active-profile duplication flush Notes drafts and wait for queued saves.
Sanitizers and speculative reads must not mutate write baselines. Configuration
replacement captures all original records before preparation, including unopened
profiles and records it will remove, and rechecks them inside the write lock.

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

### Stored and imported data is untrusted

Continue to sanitize stored records, recover valid data conservatively, bound
all relevant sizes, and preserve a recovery backup when it is safe to do so.
Imports must validate their format, version, IDs, URLs, positions, assets, and
aggregate limits before application. A configuration import is destructive and
must remain explicitly confirmed.

### URL and image boundaries are deliberate

- Shortcut destinations allow only HTTP and HTTPS.
- Bare hosts normalize to HTTPS, but unsupported explicit schemes remain
  recognizable so validation can reject them.
- Remote URLs are fetched only after validation and with existing byte, time,
  format, and dimension limits.
- Remote fetches omit credentials (no cookies or HTTP auth) so they cannot be
  tied to the user's accounts. Route every remote fetch through `fetchRemote`
  in `app.js`, and never assign a remote URL directly to an `<img>` or CSS
  `url()`.
- Animated PNG and WebP images are rejected. GIF, AVIF, and SVG are unsupported.
- Inspect image headers before decoding new or untrusted image inputs. Do not
  weaken pre-decode dimension limits as a convenience. The existing startup
  fast path trusts static-icon metadata and self-generated background derivatives
  validated at creation; it checks stored size/type and decode success without
  rescanning headers. Previously validated background sources are also reused
  when producing larger derivatives. Icon maintenance independently revalidates
  cached bytes.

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
Cache metadata writes are disposable too: a failed write is logged to the
console, not surfaced through the single-shot storage alert, so a recoverable
cache miss can never mask a real profile-data save failure. Do not re-route
these failures to `reportStorageError` without a product decision.

### Avoid unnecessary full-grid work

Ordinary shortcut updates reconcile by tile ID. Existing nodes and decoded
images should survive when only fields or positions change. Do not replace this
with unconditional DOM rebuilds without evidence and regression coverage.

## Repository map

| Path | Responsibility |
| --- | --- |
| `manifest.json` | Manifest V3 entry point, permissions, new-tab override |
| `newtab.html` | Accessible page structure, dialogs, script loading order |
| `styles.css` | All extension styling and responsive layout |
| `app.js` | UI orchestration, profiles, persistence, imports/exports, image pipelines |
| `background.js` | Context-menu registration and durable pending-add queue |
| `url-policy.js` | URL normalization and allowed shortcut protocols |
| `search-policy.js` | Search providers, widget sanitation, rectangular occupancy and relocation |
| `widget-layout-policy.js` | Shared rectangular widget placement, Notes sanitation and relocation |
| `label-color-policy.js` | Label-color sanitation and background contrast selection |
| `theme-policy.js` | Theme sanitation and effective (Auto/Light/Dark) resolution |
| `gradient-policy.js` | Gradient background presets, preset ID sanitation, and per-theme colors |
| `gradient-renderer.js` | Dithered WebGL drawing of gradient backgrounds; CSS gradients remain the fallback |
| `glass-policy.js` | Glass-effect sanitation and the Glass/Opaque surface treatment |
| `fallback-icon-policy.js` | Fallback monogram letter and fixed hostname color |
| `image-policy.js` | Header-level raster dimension parsing and limits, and the static PNG, static WebP, and ICO format checks |
| `cache-policy.js` | Pure cache eviction/reference policies |
| `transfer-policy.js` | Base64 asset byte accounting |
| `connected-features-policy.js` | Installation-local consent and online-feature policy |
| `link-drop-policy.js` | Dropped-link URL extraction and empty-cell target evaluation |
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
   claims changed.
8. For a user-visible behavior change, add one line under `## Unreleased` in
   `CHANGELOG.md`.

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
| Storage writes | Failed writes do not mutate committed live state; the hot record follows the stored-active profile; identical keys are skipped, not rewritten |
| Shortcut drag | Invalid drops revert; occupied cells swap; persistence failure reverts |
| Shortcut delete and Undo | The removal persists before it commits; Undo restores the uploaded bytes under the same asset ID with the shortcut in one storage batch |
| Link drop | Only HTTP(S) links add to empty cells; text fields keep native drops; preview clears on exit and drop |
| Search widget | Fixed 5×1 occupancy; covered shortcuts move into vacated cells; hidden and custom config persists; custom templates stay inert and sanitized |
| Notes widget | Fixed 3×3 occupancy; defaults off; local text autosaves; theme/custom color, position, and text persist; never overlaps Search |
| Icons | Concurrency, cancellation, timeout-through-body-read, validation, object URL cleanup; atlas fallback, invalidation, profile-switch guards, and shared cache budget |
| Monograms | The explicit Monogram mode makes no icon request; the chosen color persists across icon-source changes, import, and duplication |
| Backgrounds | Cached offline load, error status, limits, eviction, object URL cleanup; gradient presets follow the effective theme, keep their own pattern, and survive reload, profile switch, and failed saves; the WebGL drawing stays dithered, stacks overlapping clouds like the CSS fallback (first layer on top), and falls back to CSS without WebGL |
| Label colors | Automatic solid/image contrast; White, Black, and retained Custom values |
| Theme | Auto follows the OS scheme; per-profile Light/Dark override persists before commit and survives import and profile switch; label colors track the effective theme |
| Glass effect | Glass/Opaque persists per profile before commit; both themes honor the setting; survives import and profile switch |
| Control bar auto-hide | Global on/off toggle (formerly per-profile); persists before commit, survives import and profile switch, and applies from cross-tab storage changes |
| Imports/exports | v2 shape, shared-asset deduplication, limits, destructive confirmation |
| Profiles | Maximum five; cannot delete the last; inactive records stay lazily loaded; unreadable records are reported by export and switching, not dropped |
| Profiles menu | Dragging a row's handle keeps the menu open and persists the new order; rename ignores IME-composing and repeated keys, Escape cancels only the rename, and focus returns to the row's rename button; Option/Alt + number shortcuts are ignored (and not default-prevented) while profiles are off |
| Onboarding | Offered only without a prior profile index or while in progress; imports never carry onboarding state, the online-features decision, or tip dismissal |
| Control-bar menus | Tab enters an open flyout from its button and leaves to the next bar control; closing a keyboard-opened dialog returns focus to its opener or that flyout's button; pointer opens don't pin the auto-hidden bar; open menus survive window switches; a refocused button does not reveal an auto-hidden bar; drags close menus |
| Context menu | Only HTTP(S); request is queued for the profile active at click time |
| Online features | Every title, favicon, image, search, and chat path checks consent; turning them off aborts queued and active work; Monogram and local-only modes make no requests |
| Permissions | `manifest.json`, README, and data/privacy documentation agree |

Never include real browsing data, exported user configuration, or uploaded user
assets in fixtures, logs, documentation, or commits.
