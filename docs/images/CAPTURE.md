# README image capture

How the README images were made, so they can be recaptured when the new tab page changes.

| File | Size | Shows |
| --- | --- | --- |
| `new-tab-light.webp` | 1860x930 | The Home profile in the light theme: search bar, Notes widget, three rows of shortcuts |
| `new-tab-dark.webp` | 1860x930 | The same page in the dark theme |
| `arrange-and-switch.gif` | 960x480, 14 fps | Dragging IMDb onto NASA to swap them, then switching from Home to Work in the profiles menu |

## Ground rules

- Use a new temporary browser profile and only the content below. Never capture a personal profile, history, or account.
- Use the page screenshot from the browser automation, not a screen capture, so nothing outside the page appears.

## Browser

Use Playwright's `chromium.launchPersistentContext` with a new temporary profile folder, headless, `channel: 'chromium'`, and these arguments:

```
--disable-extensions-except=<repo>
--load-extension=<repo>
```

Use a 1240x620 viewport with `deviceScaleFactor: 2`. Find the extension ID from its service worker and open `chrome-extension://<id>/newtab.html`.

## State

1. Skip first-run prompts by setting `liaConnectedFeaturesConsent:v1` to `accepted` and `liaOnboardingStatus:v1` to `completed` in extension storage, then reload.
2. Seed the Home profile in `page.evaluate` with the page's own `faviconForUrl`, `sanitizeProfileRecord`, `saveTiles`, and `renderTiles`. Use three rows of six popular sites, in order: Wikipedia, YouTube, Reddit, Spotify, Archive, Twitch, NASA, Khan, Duolingo, Strava, Bandcamp, Blender, Vimeo, Pinterest, Etsy, IMDb, Goodreads, Letterboxd.
3. Turn on the Notes widget with this text:

   ```
   Saturday
   - farmers market
   - return library books
   - repot the basil

   Ride: river loop, 32 km
   ```

4. For the animation, turn on profiles in Settings, add a second profile through the UI, and rename it to Work with `renameProfile`. Give it a different set of shortcuts so the switch is visible.

## Stills

Take `page.screenshot` once with `page.emulateMedia({ colorScheme: 'light' })` and once with `dark`. Convert each with:

```sh
cwebp -quiet -q 92 -resize 1860 0 -metadata none shot.png -o new-tab-light.webp
```

## Animation

Draw the pointer in the page (an absolutely positioned SVG arrow) and move it in small steps, taking a screenshot per frame. Drag IMDb onto NASA, pause on the result, open the profiles menu, and choose Work. Build the GIF with:

```sh
gifski --fps 14 --width 960 --quality 90 -o arrange-and-switch.gif frames/*.png
```

## Before committing

- Look at every still and a contact sheet of each animation (ffmpeg `tile` filter) for names, home-folder paths, notifications, other windows, and the real pointer.
- Run `exiftool` on each image and confirm it carries no EXIF, XMP, or tool metadata.
- Keep each animation under about 5 MB, and update the README alt text if the content changed.
