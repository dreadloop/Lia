# Data, imports, privacy, and permissions

Lia is local-first. It has no account system, cloud synchronization, analytics,
or tracking code. It does make user-directed network requests for website
titles and remote images.

## Where data lives

### Browser-local extension storage

`chrome.storage.local` contains:

| Key or prefix | Contents |
| --- | --- |
| `liaProfilesEnabled:v1` | Whether the profile switcher is shown |
| `liaControlBarPosition:v1` | Global control-bar edge (`top`, `right`, `bottom`, or `left`) |
| `liaAutoHideControlBar:v1` | Global control-bar auto-hide preference (`true` or `false`) |
| `liaProfileKeyboardShortcuts:v1` | Retired on/off switch for Option/Alt + 1–5 profile switching. Nothing reads it, and a load that finds it removes it |
| `liaConnectedFeaturesConsent:v1` | Installation-local `accepted` or `declined` choice; never exported or imported |
| `liaEmptyProfileHintDismissed:v1` | Installation-local empty-profile tip dismissal; only `true` dismisses it; never exported or imported |
| `liaOnboardingStatus:v1` | Installation-local `in-progress` or `completed` setup state; never exported or imported |
| `liaProfilesIndex:v3` | Ordered profile summaries and asset references |
| `liaProfile:v2:<profile-id>` | One profile's name, settings, and shortcuts |
| `liaActiveProfileId:v1` | Active profile ID |
| `liaHotProfileRecord:v1` | Mirror of the active profile's full record, kept in sync on active-profile saves and switches so a fresh tab builds the initial view from the same storage read that loads the index |
| `liaProfileAsset:v1:<asset-id>` | Durable uploaded icon/background bytes as a data URL |
| `liaProfileAssetCleanup:v1` | Installation-local list of uploaded-image IDs awaiting cleanup, capped at 512; never exported or imported |
| `liaIconCacheMetadata:v2` | Remote icon cache metadata, merged across tabs |
| `liaBackgroundCacheMetadata:v2` | Remote background cache metadata, merged across tabs |
| `liaBackgroundDerivativeMetadata:v1` | Disposable display-sized background-copy metadata, merged across tabs |
| `liaFailedIconUrls:v1` | Icons that failed for a lasting reason (HTTP 4xx except 408 and 429, or a rejected image), kept for 24 hours. Temporary failures stay in tab memory |
| `liaPendingAddRequests:v1` | Context-menu requests awaiting a new-tab page |
| `liaUnseenShortcuts:v1` | Installation-local IDs of shortcuts added but not yet seen, oldest first, capped at 625; only IDs, no titles or URLs; never exported or imported; a failed write is logged and a missing or unreadable value means none |
| `liaPendingNotice:v1` | Which pages **Add page to Lia** could not add because the grid was full: a message with one page's title or a count, and up to 100 request IDs. Every tab shows it until the user closes it, which removes it. Never exported or imported |
| `liaContextMenuState:v1` | Installation-local `{ profileId, full }` flag that the page rewrites when the active profile's grid gains or loses its last free cell. The service worker greys out the context-menu item while `full` is true for the active profile. Derived state, never exported or imported; a failed write is logged and a missing or unreadable value means enabled |
| `liaCorruptProfilesBackup:v1` | Bounded recovery copy when damaged data is repaired |

Lia stays compatible with the storage layout shipped in tag `v1.0.0`: the
`liaProfilesIndex:v3` index, independent `liaProfile:v2:<profile-id>` records,
the v1 preference keys (`liaProfilesEnabled:v1`, `liaControlBarPosition:v1`,
`liaAutoHideControlBar:v1`, `liaConnectedFeaturesConsent:v1`,
`liaOnboardingStatus:v1`, and `liaActiveProfileId:v1`), and durable
`liaProfileAsset:v1:<asset-id>` records. The v1 key
`liaProfileKeyboardShortcuts:v1` is retired: Option/Alt + 1–5 always works
while profiles are on, and a load removes the old value.
Keys added since that tag, such as `liaEmptyProfileHintDismissed:v1`,
`liaProfileAssetCleanup:v1`, `liaContextMenuState:v1`, and
`liaUnseenShortcuts:v1`, are optional, and a missing key takes its default.
Layouts older than `v1.0.0` are ignored rather than migrated or deleted.
Configuration export version 2 remains the supported backup and transfer
format, including valid files that omit newer optional fields.

Onboarding is offered only when no profile index exists, or resumed when its
installation-local state is explicitly `in-progress`; adding the onboarding key
does not interrupt existing installations.

When `chrome.storage.local` is unavailable in a direct source-file preview,
configuration helpers fall back to the page's `localStorage`. That preview is
not equivalent to the installed extension.

### Session storage

`chrome.storage.session` holds one key, `liaShortcutClipboard:v1`: Lia's full
copy of the shortcuts the last Cmd/Ctrl+C copied from a selection, with every
shortcut field except `pendingAddRequestId`, including an uploaded icon's asset
ID but never its bytes, and the exact text Lia put on the clipboard. Every Lia
tab and window can read it, and the browser clears it when it quits. It holds
at most 625 shortcuts (one 25 × 25 grid), is never exported or imported, and
is read only when a paste's text matches. The `storage` permission covers it.
An uploaded icon referenced only here is not protected from cleanup; a paste
after cleanup uses the site's favicon instead.

### Cache Storage

Cache Storage keeps binary response copies in four named caches:

- `lia-profile-assets-v1`: read-through copies of uploaded assets;
- `lia-icons-v2`: disposable validated remote-icon responses;
- `lia-icon-prefetch-v1`: favicons downloaded for **Add page to Lia** while no
  Lia page was open. The next tab validates and moves them into
  `lia-icons-v2`; ones it does not use are kept, at most 50;
- `lia-backgrounds-v2`: disposable validated remote-background responses and
  display-sized background derivatives.

Uploaded assets also have durable browser-local records. Remote cache entries
do not: clearing those caches can cause remote content to be downloaded again,
but does not remove shortcuts, profiles, or settings.

Uploaded-image cache read failures use the durable copy. Disposable background
derivative failures use the original image. Profile writes coordinate across
extension tabs and reject stale snapshots before replacing stored records;
conflicts refresh the view and require retrying the change. This uses no new
storage keys or permissions.

### In-memory data

Decoded images use temporary object URLs. Lia releases them when views,
previews, or cached entries are no longer active. No in-memory state survives
the page lifecycle.

## Profile and shortcut shape

A current profile record is conceptually:

```json
{
  "id": "opaque-profile-id",
  "name": "Default",
  "tiles": [
    {
      "id": "opaque-shortcut-id",
      "title": "Example",
      "url": "https://example.com/",
      "image": "remote URL, empty string, or opaque asset reference",
      "x": 0,
      "y": 0
    }
  ],
  "settings": {
    "showLabels": true,
    "columns": 11,
    "rows": 7,
    "bgType": "default",
    "bgVal": "",
    "bgColorHint": "",
    "bgTexture": "none",
    "defaultBgTexture": "none",
    "iconSize": 70,
    "labelSize": 14,
    "theme": "auto",
    "glassMode": "opaque",
    "labelColorMode": "auto",
    "labelCustomColor": "",
    "labelCustomColorSet": false,
    "lastSolidColor": "",
    "lastBgUrl": "",
    "lastGradient": ""
  },
  "searchWidget": {
    "enabled": true,
    "mode": "search",
    "engine": "browser",
    "chatbot": "chatgpt",
    "customSearchName": "",
    "customSearchUrl": "",
    "customChatbotName": "",
    "customChatbotUrl": "",
    "x": 3,
    "y": 2,
    "width": 5
  },
  "notesWidget": {
    "enabled": false,
    "text": "",
    "colorMode": "default",
    "customColor": "#f2e4b8",
    "textSize": "default",
    "x": 0,
    "y": 2,
    "width": 3,
    "height": 3
  }
}
```

This is explanatory, not a public API. All stored records are sanitized on read.
Opaque uploaded-asset references encode an asset ID and byte count; their
internal string format is implementation-defined.

A profile the user has not named yet also stores `unnamed: true`, in its record
and its index entry. Lia then shows "Profile" and its place in the list instead
of `name`, which stays a non-empty string for older versions. Naming the profile
removes the field. It survives version 2 exports, which write the shown name as
`name`, and imports. Records and exports without it count as named. No storage
migration is needed.

Shortcuts may also store `iconMode` (`"monogram"` or an empty string) and
`monogramColor` (a six-digit hex color or an empty string), `monogramText` (up
to two characters or one emoji, or an empty string for the automatic letter),
and `monogramFill` (`false` draws the monogram without its colored tile).
Missing fields keep the existing image behavior, automatic letter, hostname
color, and fill. Explicit Monogram mode stores an empty image and makes no icon
request. A chosen color remains stored when another icon source is selected. A
shortcut saved on Favicon or Monogram may also store `lastImageUrl`, the
HTTP(S) URL left in its Image field (at most 8,192 characters), so choosing
Image again restores it. Lia never requests it while another source is
selected. Clearing the Image field or adding a local image removes it, and a
shortcut showing that URL omits the field. These fields survive profile copies
and version 2 exports and imports; no new storage keys are needed.

The widget `width` and `height` fields are sizes in grid cells. Records and
version 2 exports without them keep 5×1 Search and 3×3 Notes, so profiles
stored in the v1.0.0 layout load unchanged. An import whose size is not an
integer within the widget's limits is rejected; a stored record's size is
clamped to those limits instead.

The Gradient background type is stored as `bgType: "default"`, the value used
before gradient presets existed. Its `bgVal` is a preset ID (`berry`, `ocean`,
`ember`, `forest`, `sorbet`, or `slate`), or an empty string for the
original Default artwork. Unknown IDs sanitize to the empty string, so older
records keep their appearance, and an older Lia version shows Default for an
imported preset. `lastGradient` remembers the preset to restore after another
background type was selected. No storage migration is needed.

Gradient and Solid color retain separate pattern selections per profile.
`defaultBgTexture` belongs to Gradient; `bgTexture` belongs to Solid color.
Older records without `defaultBgTexture` inherit their existing `bgTexture`
for Gradient once during sanitation, preserving their appearance. Both fields
remain in configuration export version 2. Removed Plaid selections sanitize to
None for either background type.

The Image background type in Settings covers two stored types: `url` for an
HTTP(S) image and `upload` for a local image asset. An empty Image field is
stored as `url` with an empty `bgVal`. `lastBgUrl` remembers the URL to restore
after another background type was selected. Clearing the field empties both
`bgVal` and `lastBgUrl`, and a local image that replaces a URL also empties
`lastBgUrl`. These are the existing fields, so no storage migration is needed.

For URL and uploaded image backgrounds, `bgColorHint` may contain a six-digit
representative color derived locally from a 32x32 image sample. Lia uses it for
the [startup backdrop](ARCHITECTURE.md#startup-backdrop) and to choose the
higher-contrast near-white or near-black label color in Automatic mode. It
contains no image bytes, is sanitized on read and import, and is exported as
part of the profile's settings. Once chosen, `labelCustomColor` is also a
sanitized six-digit color and remains stored when its mode is not active;
`labelCustomColorSet` distinguishes it from the unset initial value.

## Import and export format

Current exports have:

```json
{
  "format": "lia-export",
  "version": 2,
  "type": "config or profile",
  "exportedAt": "ISO-8601 timestamp",
  "assets": []
}
```

A configuration export also contains `profilesEnabled`, `controlBarPosition`,
`autoHideControlBar`, `activeProfileId`, and `profiles`. Older exports may
also carry `profileKeyboardShortcutsEnabled`, which imports ignore. A profile
export contains `profile`. Theme travels inside each profile's
`settings.theme`, not at the configuration root. Uploaded images
appear as Base64 data URLs in the top-level `assets` table and profile fields
refer to table IDs, preventing duplicate embedding. Remote-image cache bodies
are never exported.

Import validation rejects wrong formats or versions, malformed and unused
assets, duplicate IDs, unsupported URLs or images, overlapping or out-of-range
positions, overfilled grids, and any applicable aggregate limit. Single-profile
imports receive new profile and shortcut IDs; full-configuration
imports preserve their validated IDs. Older exports that carried a
single top-level `theme` field are accepted: the value is applied to every
imported profile that did not set its own theme. Older exports that carried
`autoHideControlBar` on each profile's settings are accepted too: the active (or
first) profile's value is promoted to the configuration root during import.
Configuration import replaces
the full existing configuration only after a confirmation that compares what is
stored now with what the file holds and offers to export the current
configuration first.

Exports are sensitive backup files. They can expose browsing destinations,
profile names, preferences, custom provider templates, and uploaded images.
Custom templates should not contain API keys, access tokens, or other secrets.

## Network requests

Lia can contact:

- the selected search provider after the user submits a query: DuckDuckGo,
  Google, Brave Search, Bing, Startpage, Kagi, Yandex, or the profile's custom
  HTTPS search URL. With Browser default, the default engine, Lia contacts no
  provider itself: it hands the submitted text to the browser through
  `chrome.search`, and the browser searches with its own engine, as from the
  address bar;
- the selected chatbot provider after the user submits a prompt: ChatGPT,
  Claude, Grok, Perplexity, or the profile's custom HTTPS chatbot URL;
- `https://www.google.com/s2/favicons` for default shortcut favicons, including
  for an address in the shortcut editor or the **Add multiple shortcuts** list
  that is not saved yet;
- a shortcut URL to suggest its page title after the user starts adding it,
  or to title a link the user just dropped onto the grid, pasted onto the
  page, or added with **Add multiple shortcuts**;
- an HTTP(S) custom icon URL supplied by the user;
- an HTTP(S) background URL supplied by the user;
- the destination site when the user opens a shortcut.

The title lookup fetches at most the bounded initial HTML response and reads
title metadata. The request reveals the requested URL to the relevant server,
and favicon requests reveal the site's hostname to Google. When **Add page to
Lia** is used while no Lia page is open, the extension's background worker makes
that favicon request right away instead of when the next tab opens. Lia does not
inspect the user's other open tabs.

Icon, background, and title requests go to remote hosts without cookies, HTTP
authentication, or other saved credentials, so a request cannot be tied to the
user's accounts on that site, including Google for favicons. Images that need a
sign-in do not load, and the title of a page that requires sign-in may be
generic. Chat and the other search providers are opened by navigation, and a
Browser default search runs as the browser's own search, not by these
requests, so both use the browser's normal sign-in state.

Lia does not send the shortcut collection, profiles, settings, or uploaded
images to a Lia-operated service. It does not fetch search suggestions, retain
queries or prompts, or contact a search or chatbot provider before submission.
Submitted text is subject to the selected provider's own data practices.

Before any remote title, favicon, or remote-image request, and before a chat
or search submission that opens a URL Lia builds, Lia requires this
installation-local choice to be `accepted`. A Browser default search does not
need it. Missing, malformed,
and `declined` values operate locally. Previously validated cached images may
still display without making a request. See the [privacy policy](PRIVACY.md)
for the complete disclosure and Limited Use statement.

Built-in chatbot support uses fixed HTTPS passthrough URLs. A profile may also
store one custom HTTPS search template and one custom HTTPS chatbot template.
The templates and their display names are included in profile and configuration
exports. Lia does not use provider APIs, API keys, background availability
checks, automatic template checks, or automated account access. Providers may
require sign-in or leave the prompt in a composer for the user to review and
send. Account requirements and URL behavior are controlled by those providers
and can change independently of Lia.

## Pasted images and shortcuts

Lia has no clipboard permission and never reads the clipboard on its own. An
image field receives clipboard contents only from a paste the user performs in
that field, with the keyboard or the browser's context menu. A pasted image is
validated and stored locally like a chosen file; pasted text is used only as an
HTTP(S) image URL.

Likewise, the page reads the clipboard's plain text only from a Cmd/Ctrl+V the
user presses outside a text field, and writes to it only from a Cmd/Ctrl+C with
shortcuts selected. A paste adds HTTP(S) shortcuts and nothing else; their
titles and favicons follow the same online-features choice as any other add.

## Manifest permissions

| Permission | Why Lia requests it |
| --- | --- |
| `storage` | Persist profiles, settings, queues, metadata, and durable uploads |
| `contextMenus` | Add the current-page command |
| `unlimitedStorage` | Retain bounded uploaded assets and validated caches locally |
| `search` | Run a Browser default search with the browser's own search engine; no install warning |
| `http://*/*`, `https://*/*` host access | Fetch user-selected pages, favicons, icons, and backgrounds |

Adding a permission, host pattern, remote service, or cloud feature is a privacy
change and must update this document and the manifest rationale.

Host access covers arbitrary user-selected page and image origins, including
multiple origins within one profile. Browser permission makes those requests
possible; Lia's separate choice about online features controls whether Lia
makes them. Disabling online features does not revoke the browser permission.

Lia currently declares this access at installation rather than requesting each
origin during use. Optional host permissions would require explicit request
flows plus handling for denied requests, later revocation, and profiles whose
pages and images span multiple origins. That is a separate interaction and
privacy change, not a drop-in replacement for the choice about online features.

## Enforced limits

| Data | Limit |
| --- | --- |
| Profiles | 1–5 |
| Profile name | 32 characters |
| Grid | 1–25 columns and 1–25 rows |
| Search widget | One per profile, one row tall, 4 cells wide up to the grid's column count (5 by default) |
| Notes widget | One local plain-text note per profile, 2×2 cells up to the grid's size (3×3 by default) and bounded to 10,000 Unicode code points; `colorMode` is `default` (Auto, follows Style and theme), `yellow` (theme-aware sticky-note colors), or `custom` (solid color); former `glass` values become Auto, with the custom color retained; `textSize` is `small`, `default`, `large`, or `extra-large`; a missing value means `default`, a stored record recovers any other value to `default`, and an import with any other value is rejected |
| Shortcut title | 48 characters |
| Custom monogram text | Two graphemes or one emoji, at most 32 UTF-16 code units each |
| Shortcut, icon, or background URL, or custom search or chatbot template | 8,192 characters |
| Pasted text | 625 non-empty lines, each at most 8,192 characters |
| Uploaded/remote icon source | 5 MB |
| Newly stored normalized icon | 512 KB, 1,000 px per side, 1 megapixel |
| Pre-decode icon source | 4,096 px per side, 4 megapixels |
| Previously accepted uploaded icon | Up to 750,000 bytes remains readable |
| Uploaded/remote background | 10 MB, 16,384 px per side, 40 megapixels |
| Local background image before compression | 100 MB; Lia stores a lossy copy of one over 10 MB |
| Combined unique uploaded assets | 75 MB of decoded image bytes |
| Saved profile metadata | 40 MB |
| Import/export JSON file | 150 MB |
| Recovery backup | 8 MB |
| Remote icon cache | 750 entries and 100 MB |
| Remote background cache and display derivatives | 5 remote sources and 50 MB combined |
| Concurrent remote icon fetches | 4 |
| Icon/background request timeout | 10 seconds |
| Page-title request | 5 seconds and 2 MB of response body |

MB and KB denote 1,000,000 and 1,000 bytes respectively.

PNG, JPEG, and WebP are supported for icons and backgrounds; ICO is additionally
supported for icons. Animated PNG and WebP are rejected. GIF, AVIF, and SVG are
unsupported.

Some ceilings serve different purposes: source and dimension limits protect
decoding, normalized-icon limits protect durable storage, aggregate asset and
metadata limits bound a complete configuration, and cache limits cover
disposable remote copies.

## Deletion and recovery

Deleting a shortcut or profile schedules cleanup only for explicitly affected
uploaded-asset references, and cleanup rechecks references across all profiles.
Lia also saves those references to `liaProfileAssetCleanup:v1` right away, because
a new-tab page is often closed before idle-time cleanup runs. The next page that
loads removes every listed upload that no stored profile, and nothing in that
page's own view or pending Undo, still references, then clears the list. If a
profile record cannot be read in full, nothing is deleted and the list is kept
for a later load. Lia never deletes an upload merely because nothing references
it, since another tab may have saved it a moment before it can be referenced.
Cleanup and profile writes share a cross-tab storage lock. While shortcut Undo
is available, Lia retains its uploaded icon bytes in that page's memory. Undo
restores those bytes with the shortcut in one storage write, even if another
tab cleaned up the original. Lia releases the
retained copy when the Undo ends. Closing its notification does not end it while
the board is unchanged.
Deleting a remote cache entry does not delete the shortcut that refers to its
URL.

If an inactive profile's record is missing or damaged, a configuration export
still downloads and says how many profiles it left out. Lia does not repair or
delete that record on its own, and selecting the profile shows a message instead
of opening it. Deleting the open profile skips such records when it picks the
profile to open next, and deletes nothing if no other profile can open. Queued context-menu additions for it go to the active profile.

Deleting the extension or clearing its site/extension data can remove all local
Lia data. Export a configuration before doing either. Lia does not provide a
server-side recovery mechanism.

New remote and uploaded image inputs are header-checked before decoding.
Cached icons and generated background copies reuse the validation performed when
they were stored; see [Startup sequence](ARCHITECTURE.md#startup-sequence).
