<p align="center">
  <img src="assets/lia-icon.svg" width="122" alt="">
</p>

<h1 align="center">Lia</h1>

<p align="center">A new tab page that's actually yours.</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/new-tab-dark.webp">
  <img src="docs/images/new-tab-light.webp" width="900" alt="A Lia new tab with a search bar, a Notes widget, and three rows of website shortcuts">
</picture>

**[Try Lia in your browser](https://dreadloop.github.io/Lia/)** without installing it.

Lia replaces the new tab page in Chrome, Brave, Edge, and other Chromium-based
browsers with one you arrange yourself. Choose the shortcuts, search bar, notes,
and background, and keep separate profiles for things like home and work. Your
setup is stored on your computer.

Lia is plain HTML, CSS, and JavaScript packaged as a Manifest V3 extension. It
has no build step, runtime dependencies, analytics, or tracking code.

The current version is **1.2.0**. Download the extension ZIP from
[GitHub Releases](https://github.com/dreadloop/Lia/releases/latest). This is a
personal project; see [Contributing](CONTRIBUTING.md) before you open an issue or
a pull request.

## What Lia does

- Adds, edits, duplicates, deletes, and drag-reorders website shortcuts, one at
  a time or as a selected group.
- Accepts one URL at a time, a pasted list you can check first, a dropped link, or
  the browser context menu.
- Uses a site's favicon by default and supports monograms and custom images,
  either from a URL or pasted, dropped, or chosen from your device. Click a
  monogram in the shortcut editor to change its color, or give it your own
  letters, symbols, or emoji, with or without its colored tile.
- Adjusts grid dimensions, icon size, label size, label color, and label
  visibility.
- Provides a profile-specific search bar that uses your browser's own search
  engine by default and switches between seven built-in search engines, four
  built-in chatbots, one custom HTTPS search engine, and one custom HTTPS
  chatbot.
- Provides an optional local Notes widget with automatic saving.
- Lets you resize Search and Notes by dragging an edge or from their settings.
- Uses one of seven theme-matched soft gradients or a solid color with optional
  patterns, or an image from a URL or your device.
- Maintains up to five independent profiles that can be renamed, reordered,
  duplicated, exported, imported, and selected with Option/Alt + 1–5. Shortcuts can be copied from one profile to another.
- Stores configuration and uploaded assets locally and keeps bounded,
  disposable caches for remote images.

Shortcut destinations are intentionally limited to valid HTTP and HTTPS URLs.

## Install locally

Lia targets desktop Chromium-based browsers, including Chrome, Edge, and Brave,
with Chromium 111 or newer.

1. Download and extract `lia-1.2.0.zip` from GitHub Releases. You can also
   download and extract this repository, or clone it.
2. Open your browser's extensions page: `chrome://extensions` in Chrome or
   Chromium, `edge://extensions` in Edge, or `brave://extensions` in Brave.
3. Enable **Developer mode**.
4. Select **Load unpacked** and choose the folder containing `manifest.json`.
5. Open a new tab.

Keep the extracted folder while Lia is installed. To update, replace the files
in that folder with the new version, reload Lia on the extensions page, and
open a new tab. Lia keeps the same extension ID wherever its folder is, so
moving the folder or loading a newer copy from another folder keeps your data.
Removing Lia from the extensions page deletes its data, so export your
configuration first.

Lia 1.1.1 and earlier took the ID from the folder instead, so updating from one
of them starts Lia with no data, once:

1. In the older version, open **Settings → Import or export…** and export
   everything.
2. Replace the files, reload Lia, and open a new tab.
3. Select **Import configuration** and choose the exported file.
4. The extensions page still lists the older copy, turned off. Remove it once
   your import looks right, because removing it deletes its data.

If you updated before exporting, put the older version's files back in the same
folder and select **Load unpacked** again. Your data is still there unless you
removed the older copy.

## Use Lia

- Select **+** to add a shortcut. Entering a bare hostname such as
  `example.com` defaults to HTTPS.
- Open a shortcut's three-dot button ⋮ to edit, duplicate, or delete it.
- Drag a shortcut onto an empty cell to move it, or onto another shortcut to
  swap them.
- Hold Cmd+Option (Ctrl+Alt on Windows and Linux) and click or box-select
  shortcuts, then drag them together, open them all in background tabs, copy
  them to another profile, or press Delete. Cmd+C (Ctrl+C) copies them, and
  Cmd+V (Ctrl+V) on the page pastes them, or links copied from anywhere, into
  the open profile.
- Search directly from the grid widget. Select its three-dot button ⋮ to
  configure or resize it, or drag that button to move it.
- Open **Widgets** to show or hide Search and the local plain-text Notes
  widget. Notes follows the profile style or uses a custom solid color, in one
  of four text sizes.
- Open **Settings** to customize the active profile, enable profiles, position
  the control bar, or back up and restore your data.
- Right-click an HTTP(S) page and choose **Add page to Lia**. Lia adds it to the
  profile that was active when the command was used.

![Dragging a shortcut onto another to swap them, then switching from the Home profile to the Work profile](docs/images/arrange-and-switch.gif)

See the [user guide](docs/USER_GUIDE.md) for complete workflows, constraints,
and backup behavior.

## Develop

Lia still has no build step or runtime dependencies. Its fast Node tests can
run without installing packages:

```sh
npm test
```

To run the disposable Chromium tests as well, install the development tools
once and run the full suite:

```sh
npm ci
npx playwright install chromium
npm run test:all
```

The browser suite loads Lia as a real extension in a temporary profile; it does
not use personal browser data. Automated checks cover critical policy,
persistence, profile, storage-synchronization, and UI flows, but releases still
need the short manual browser checklist in the development guide.

Start with the [development guide](docs/DEVELOPMENT.md). The
[architecture guide](docs/ARCHITECTURE.md) explains the runtime and its
invariants, and [data and privacy](docs/DATA_AND_PRIVACY.md) documents storage,
network access, imports, exports, and enforced limits.

## Prepare a release package

Maintainers can run the complete local release gate and create the extension ZIP:

```sh
npm run release:check
```

The versioned archive is written to `dist/` from an explicit runtime-file
allowlist. It excludes source documentation, tests, development dependencies,
and Git metadata. Review its contents for private data before sharing it.
See the [development guide](docs/DEVELOPMENT.md#release-checklist) for the
checks that still require a real browser or store account.

Before pushing, follow [GitHub preparation](docs/DEVELOPMENT.md#github-preparation).

## Documentation

- [Privacy policy](docs/PRIVACY.md)
- [Chrome Web Store submission guide](docs/CHROME_WEB_STORE.md)
- [Contributing](CONTRIBUTING.md)
- [Support](SUPPORT.md)
- [Security policy](SECURITY.md)
- [Changelog](CHANGELOG.md)

| Audience | Start here |
| --- | --- |
| Lia users | [User guide](docs/USER_GUIDE.md) |
| Contributors | [Contributing](CONTRIBUTING.md) and the [development guide](docs/DEVELOPMENT.md) |
| Maintainers | [Architecture](docs/ARCHITECTURE.md) and [data model](docs/DATA_AND_PRIVACY.md) |
| Coding agents | [AGENTS.md](AGENTS.md) |

The [documentation index](docs/README.md) explains which source is authoritative
when documentation and code disagree.

## AI use

This project was written entirely by AI. I made most of the product and design
calls, but I haven't read or written a single line in this repo... except this one.

## License

Lia is available under the [MIT License](LICENSE).
