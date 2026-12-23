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

Route every HTTP(S) request to abort except the favicon service the page uses (`www.google.com` and its `t*.gstatic.com` redirects), so the shortcuts show their real icons and nothing else leaves the browser.

## State

1. Skip first-run prompts by setting `liaConnectedFeaturesConsent:v1` to `accepted` and `liaOnboardingStatus:v1` to `completed` in extension storage, then reload.
2. Turn on profiles in Settings before the stills, so the control bar shows the Profiles button, and rename the first profile to Home with `renameProfile`.
3. Give Home a 9×4 grid (set `columnsInput` and `rowsInput` and call `updateGridDimension`) and icon size 80. Put Search at column 2, row 0, and Notes (3×3) at column 0, row 1.
4. Seed the shortcuts with the page's own `faviconForUrl` and `saveTiles`, which starts the icon downloads (the layout writer does not). Use three rows of six popular sites in columns 3 to 8, rows 1 to 3, in order: Wikipedia, YouTube, Reddit, Spotify, Archive, Twitch, NASA, Khan, Duolingo, Strava, Bandcamp, Blender, Vimeo, Pinterest, Etsy, IMDb, Goodreads, Letterboxd. Wait until no `.icon-art[data-fallback-letter]` remains.
5. Give Notes this text:

   ```
   Saturday
   - farmers market
   - return library books
   - repot the basil

   Ride: river loop, 32 km
   ```

6. For the animation, add a second profile through the UI and rename it to Work with `renameProfile`. Give it a 9×3 grid, icon size 80, Search at column 2, row 0, Notes off, and two rows of seven shortcuts in columns 1 to 7: MDN, Figma, npm, Docker, GitLab, Notion, Trello, Slack, Swift, Codeberg, Linear, Vercel, Miro, Sentry. Switch back to Home.

## Stills

Take `page.screenshot` once with `page.emulateMedia({ colorScheme: 'light' })` and once with `dark`. Convert each with:

```sh
cwebp -quiet -q 92 -resize 1860 0 -metadata none shot.png -o new-tab-light.webp
```

## Animation

Draw the pointer in the page (an absolutely positioned SVG arrow) and move it in small steps, taking a screenshot per frame. Drag IMDb onto NASA, pause on the result, open the profiles menu, and choose Work. Build the GIF with:

```sh
gifski --fps 14 --width 960 --quality 90 --motion-quality 100 -o arrange-and-switch.gif frames/*.png
```

A lower motion quality leaves faint copies of the drag slots on the background.

## Before committing

- Look at every still and a contact sheet of each animation (ffmpeg `tile` filter) for names, home-folder paths, notifications, other windows, and the real pointer.
- Run `exiftool` on each image and confirm it carries no EXIF, XMP, or tool metadata. gifski writes a `gif.ski` comment; remove it with `exiftool -overwrite_original -Comment= arrange-and-switch.gif`.
- Keep each animation under about 5 MB, and update the README alt text if the content changed.
