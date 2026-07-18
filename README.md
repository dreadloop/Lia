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
- System-clock time displayed in the top-left corner.
- No build step, external scripts, trackers, or remote dependencies.
- `localStorage` fallback when previewing `newtab.html` directly in a browser.

Uploaded icons are capped at 750 KB so the extension remains responsive and storage-friendly.
