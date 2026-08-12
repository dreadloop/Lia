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
| `liaProfileKeyboardShortcuts:v1` | Whether Option/Alt + 1–5 profile switching is enabled |
| `liaProfilesIndex:v3` | Ordered profile summaries and asset references |
| `liaProfile:v2:<profile-id>` | One profile's name, settings, and shortcuts |
| `liaActiveProfileId:v1` | Active profile ID |
| `liaHotProfileRecord:v1` | Mirror of the active profile's full record, kept in sync on active-profile saves and switches so a fresh tab builds the initial view from the same storage read that loads the index |
| `liaProfileAsset:v1:<asset-id>` | Durable uploaded icon/background bytes as a data URL |
| `liaProfileAssetDurability:v1` | Uploaded-asset durability migration state |
| `liaIconCacheMetadata:v2` | Remote icon cache metadata |
| `liaBackgroundCacheMetadata:v2` | Remote background cache metadata |
| `liaBackgroundDerivativeMetadata:v1` | Disposable display-sized background-copy metadata |
| `liaFailedIconUrls:v1` | Temporary failed-icon history |
| `liaPendingAddRequests:v1` | Context-menu requests awaiting a new-tab page |
| `liaPendingNotice:v1` | Deferred user notice |
| `liaCorruptProfilesBackup:v1` | Bounded recovery copy when damaged data is repaired |

Older profile and cache keys may be read temporarily for migration. The
previously-global `liaTheme:v1` key is read once and then removed after its
value is folded into every existing profile's `settings.theme`. The
formerly-per-profile `autoHideControlBar` setting is read once from the active
profile to seed the new `liaAutoHideControlBar:v1` key, and then stops appearing
in profile records as they are rewritten. These preferences are captured before
legacy records are sanitized, and legacy markers are removed only after the
replacement records and preference write succeed so a failed migration remains
retryable.

When `chrome.storage.local` is unavailable in a direct source-file preview,
configuration helpers fall back to the page's `localStorage`. That preview is
not equivalent to the installed extension.

### Cache Storage

Cache Storage keeps binary response copies in three named caches:

- `lia-profile-assets-v1`: read-through copies of uploaded assets;
- `lia-icons-v2`: disposable validated remote-icon responses;
- `lia-backgrounds-v2`: disposable validated remote-background responses and
  display-sized background derivatives.

Uploaded assets also have durable browser-local records. Remote cache entries
do not: clearing those caches can cause remote content to be downloaded again,
but does not remove shortcuts, profiles, or settings.

An idle compatibility audit repairs older uploaded assets that exist only in
Cache Storage. Its completion marker is written only after every referenced
asset has a valid durable copy; missing or failed assets keep the audit
retryable.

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
    "iconSize": 100,
    "labelSize": 14,
    "theme": "auto",
    "glassMode": "glass",
    "labelColorMode": "auto",
    "labelCustomColor": "",
    "labelCustomColorSet": false,
    "lastSolidColor": "",
    "lastBgUrl": ""
  },
  "searchWidget": {
    "enabled": true,
    "mode": "search",
    "engine": "duckduckgo",
    "chatbot": "chatgpt",
    "customSearchName": "",
    "customSearchUrl": "",
    "customChatbotName": "",
    "customChatbotUrl": "",
    "x": 3,
    "y": 2
  }
}
```

This is explanatory, not a public API. All stored records are sanitized on read.
Opaque uploaded-asset references encode an asset ID and byte count; their
internal string format can change through migration.

For URL and uploaded image backgrounds, `bgColorHint` may contain a six-digit
representative color derived locally from a 32x32 image sample. Lia uses it to
color the otherwise-empty startup canvas while restoring the complete profile
(default backgrounds and images without a hint use the effective theme's
neutral color) and to choose the higher-contrast near-white or near-black label
color in Automatic mode. It contains no image bytes, is sanitized on read and
import, and is exported as part of the profile's settings. Once chosen,
`labelCustomColor` is also a sanitized six-digit color and remains stored when
its mode is not active; `labelCustomColorSet` distinguishes it from the unset
initial value.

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
`autoHideControlBar`, `profileKeyboardShortcutsEnabled`, `activeProfileId`, and
`profiles`. A profile export contains `profile`. Theme travels inside each
profile's `settings.theme`, not at the configuration root. Uploaded images
appear as Base64 data URLs in the top-level `assets` table and profile fields
refer to table IDs, preventing duplicate embedding. Remote-image cache bodies
are never exported.

Import validation rejects wrong formats or versions, malformed and unused
assets, duplicate IDs, unsupported URLs or images, overlapping or out-of-range
positions, overfilled grids, and any applicable aggregate limit. Imported
profiles receive new profile and shortcut IDs. Older exports that carried a
single top-level `theme` field are accepted: the value is applied to every
imported profile that did not set its own theme. Older exports that carried
`autoHideControlBar` on each profile's settings are accepted too: the active (or
first) profile's value is promoted to the configuration root during import.
Configuration import replaces
the full existing configuration only after confirmation.

Exports are sensitive backup files. They can expose browsing destinations,
profile names, preferences, custom provider templates, and uploaded images.
Custom templates should not contain API keys, access tokens, or other secrets.

## Network requests

Lia can contact:

- the selected search provider after the user submits a query: DuckDuckGo,
  Google, Brave Search, Bing, Startpage, Kagi, Yandex, or the profile's custom
  HTTPS search URL;
- the selected chatbot provider after the user submits a prompt: ChatGPT,
  Claude, Grok, Perplexity, or the profile's custom HTTPS chatbot URL;
- `https://www.google.com/s2/favicons` for default shortcut favicons;
- a shortcut URL to suggest its page title after the user starts adding it;
- an HTTP(S) custom icon URL supplied by the user;
- an HTTP(S) background URL supplied by the user;
- the destination site when the user opens a shortcut.

The title lookup first checks exactly matching open tabs, then fetches at most
the bounded initial HTML response and reads title metadata. These requests
reveal the requested URL to the relevant server, and favicon requests reveal
the site's hostname to Google.

Lia does not send the shortcut collection, profiles, settings, or uploaded
images to a Lia-operated service. It does not fetch search suggestions, retain
queries or prompts, or contact a search or chatbot provider before submission.
Submitted text is subject to the selected provider's own data practices.

Built-in chatbot support uses fixed HTTPS passthrough URLs. A profile may also
store one custom HTTPS search template and one custom HTTPS chatbot template.
The templates and their display names are included in profile and configuration
exports. Lia does not use provider APIs, API keys, background availability
checks, automatic template checks, or automated account access. Claude and Grok
require the user to be signed in on their sites; Claude may place the prompt in
its composer for the user to review and send.

## Manifest permissions

| Permission | Why Lia requests it |
| --- | --- |
| `storage` | Persist profiles, settings, queues, metadata, and durable uploads |
| `contextMenus` | Add the current-page command |
| `activeTab` | Temporary fallback access to the clicked tab's URL and title when the page command runs; the handler reads them from the click event and the host patterns already cover HTTP(S) pages |
| `unlimitedStorage` | Retain bounded uploaded assets and validated caches locally |
| `http://*/*`, `https://*/*` host access | Fetch user-selected pages, favicons, icons, and backgrounds |

Adding a permission, host pattern, remote service, or cloud feature is a privacy
change and must update this document and the manifest rationale.

## Enforced limits

| Data | Limit |
| --- | --- |
| Profiles | 1–5 |
| Profile name | 32 characters |
| Grid | 1–25 columns and 1–25 rows |
| Search widget | One per profile, fixed at 5×1 cells |
| Shortcut title | 48 characters |
| Shortcut or image URL | 2,048 characters |
| Uploaded/remote icon source | 5 MB |
| Newly stored normalized icon | 512 KB, 1,000 px per side, 1 megapixel |
| Pre-decode icon source | 4,096 px per side, 4 megapixels |
| Previously accepted uploaded icon | Up to 750,000 bytes remains readable |
| Uploaded/remote background | 10 MB, 16,384 px per side, 40 megapixels |
| Combined unique uploaded assets | 75 MB of decoded image bytes |
| Saved profile metadata | 40 MB |
| Import/export JSON file | 150 MB |
| Recovery backup | 8 MB |
| Remote icon cache | 750 entries and 100 MB |
| Remote background cache and display derivatives | 5 remote sources and 50 MB combined |
| Concurrent remote icon fetches | 4 |
| Icon/background request timeout | 10 seconds |
| Page-title request | 5 seconds and 256 KB of response body |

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
Deleting a remote cache entry does not delete the shortcut that refers to its
URL.

Deleting the extension or clearing its site/extension data can remove all local
Lia data. Export a configuration before doing either. Lia does not provide a
server-side recovery mechanism.
