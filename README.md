# Lia Tab

A small Manifest V3 new tab extension for Chromium-based browsers. It provides a draggable grid of shortcut icons with editable links, colors, and icon images.

## Load Locally

1. Open `chrome://extensions` or `edge://extensions`.
2. Enable developer mode.
3. Choose **Load unpacked**.
4. Select this folder: `.`.

## Current Features

- Draggable icon shortcuts on a fixed grid.
- Editable name, URL, accent color, and icon image.
- Optional shortcut names controlled from the settings menu.
- System-clock time in the top-left corner.
- Local image uploads stored in `chrome.storage.local`.
- No build step, external scripts, trackers, or remote dependencies.
- `localStorage` fallback when previewing `newtab.html` directly in a browser.

Uploaded icons are capped at 750 KB so the extension remains responsive and storage-friendly.
