# Lia

A Manifest V3 new tab extension for Chromium-based browsers. Replaces the new tab page with a beautiful, customizable grid of draggable shortcut icons.

## Load Locally

1. Open `chrome://extensions` or `edge://extensions`.
2. Enable developer mode.
3. Choose **Load unpacked**.
4. Select the folder containing this project.

## Current Features

- Draggable icon shortcuts on a fully configurable grid (custom columns, rows, and icon size).
- Editable name, URL, and icon image per shortcut (default favicon, custom URL, or file upload).
- Bulk URL import to add many shortcuts at once.
- Optional shortcut labels toggled from the settings menu.
- Custom backgrounds: solid color with texture overlays, image URL, or local file upload.
- Profiles support for maintaining multiple independent grids.
- No build step, external scripts, or trackers.
- `localStorage` fallback when previewing `newtab.html` directly in a browser.

Shortcut destinations support HTTP and HTTPS. Other protocols are rejected unless Lia deliberately adds an appropriate navigation path for them in a future release.

Uploaded and remote icon sources up to 5 MB support static PNG, JPEG, WebP, and ICO formats. New icons are resized or recompressed to no more than 1000 × 1000 pixels, 1 megapixel, and 512 KB before storage; existing uploaded icons accepted under the previous 750 KB ceiling remain readable without being rewritten. Source images over 4 megapixels or 4096 pixels on either side are rejected before decoding. Animated PNG and WebP icons are rejected; GIF, AVIF, and SVG icons are not supported. Combined uploaded backgrounds and icons are capped at 75 MB of actual image bytes; imported and exported JSON files are capped at 150 MB, while the complete saved profile metadata is capped at 40 MB.

Uploaded and remote image backgrounds support static PNG, JPEG, and WebP files up to 10 MB, 40 megapixels, and 16,384 pixels on either side. Backgrounds are kept at their original resolution and are never resized. User-uploaded icons and backgrounds are durable extension data in browser-local storage; Cache Storage holds only a read-through display copy and is repaired from the durable copy when needed. Remote backgrounds and shortcut icons are persisted as binary responses in Cache Storage, while browser-local storage retains their lightweight cache metadata. Remote icons use stale-while-revalidate behavior: Lia keeps the last valid icon visible unless a validated replacement succeeds. Their disposable persistent cache is limited to 750 entries and 100 MB, evicting unreferenced and inactive-profile icons before active or staged profile icons; a currently displayed object URL remains visible even if its persistent entry must be evicted. On startup Lia reads the profile index and active profile record only, then restores just that profile's icon and background assets before a single initial grid render. Inactive profile records and image blobs are loaded only when an operation needs them; durability audits and cache reconciliation run during idle time. Profile changes are prepared off-screen and commit their layout, background, and tiles together in one animation frame. Shortcut updates preserve existing DOM nodes and decoded icons, patching only changed fields, positions, additions, or removals. Local changes update Lia's live state only after browser storage confirms the write, and their matching storage-change notifications are ignored; changes from other Lia tabs still synchronize normally. Cached backgrounds remain available offline without automatic refreshes. The background cache retains up to five entries and 50 MB. Image pixel dimensions are read from their headers and rejected before Chromium is asked to decode an absurdly large image. Animated PNG and WebP backgrounds are rejected; GIF and AVIF backgrounds are not supported. Background-loading failures are reported in Background settings instead of failing silently.

## Permissions and privacy

Lia stores shortcuts, profiles, settings, uploaded images, and its icon and background caches in browser-local extension storage. Profile ordering, names, size accounting, and asset references are kept in a lightweight index; each profile is stored as an independently writable record, and uploaded image bytes have durable records referenced by opaque asset IDs plus optional Cache Storage copies for fast display. Existing cache-only uploads are copied into durable storage during idle time. Configuration and profile exports use JSON format version 2 with a top-level asset table, so each referenced upload is embedded once even when several shortcuts share it. Remote-image caches are never embedded. Operations that exceed half a second show a loading indicator, with predictably large files showing it before parsing or serialization begins. Lia does not include analytics or tracking code.

The extension requests `storage` to save this data, `contextMenus` to provide **Add to Lia** on pages and links, and `activeTab` so that command can temporarily use the selected tab's title. `unlimitedStorage` allows locally uploaded images and validated remote-image caches to be retained.

Lia also requests HTTP/S host access because it retrieves favicons and, when adding a shortcut through the two-step flow, may request the supplied site's page to suggest its title. Default favicons are retrieved through Google's favicon service (`google.com/s2/favicons`). Custom icon URLs and image-background URLs are requested directly from the URL entered by the user. These requests reveal the requested URL to the relevant site or image host; they are not used for tracking.
