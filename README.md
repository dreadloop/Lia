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

Uploaded icons are capped at 750 KB and support static PNG, JPEG, WebP, and ICO formats. Animated PNG and WebP icons are rejected; GIF, AVIF, and SVG icons are not supported. Combined uploaded backgrounds and icons are capped at 24 MB; imported JSON files and the complete saved profile collection are each capped at 40 MB so malformed imports or accumulated embedded images cannot exhaust browser storage.

Uploaded image backgrounds support static PNG, JPEG, and WebP files up to 3.5 MB. Animated PNG and WebP uploads are rejected; GIF and AVIF uploads are not supported.

## Permissions and privacy

Lia stores shortcuts, profiles, settings, uploaded images, and its favicon cache in browser-local extension storage. It does not include analytics or tracking code.

The extension requests `storage` to save this data, `contextMenus` to provide **Add to Lia** on pages and links, and `tabs` so that command can use the current tab's title when needed. `unlimitedStorage` allows locally uploaded background images and icons to be retained.

Lia also requests HTTP/S host access because it retrieves favicons and, when adding a shortcut through the two-step flow, may request the supplied site's page to suggest its title. Default favicons are retrieved through Google's favicon service (`google.com/s2/favicons`). Custom icon URLs and image-background URLs are requested directly from the URL entered by the user. These requests reveal the requested URL to the relevant site or image host; they are not used for tracking.
