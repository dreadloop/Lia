# Changelog

## Unreleased

### Setup

- **Take the tour**, on the last setup screen, helps you add your first sites, arrange them, resize Search, and choose a background on your own page. You can start it later from **Help**.
- The **Keyboard shortcuts** window is now called **Help**. Press **?** or select **Settings → Help** to open it.
- The last setup screen shows how to select several shortcuts. If you turn on **Profiles**, its **More hidden actions** list shows the keys that switch between them.
- The **Online features** setup screen names who Lia contacts if you enable them, and what changes if you don't.
- In a short window, such as at 200% zoom, setup keeps its buttons in view while the rest scrolls.

### Shortcuts and icons

- Use the grid without a mouse: arrow keys go from shortcut to shortcut, and holding **Shift** with the arrows moves one, a selection, Search, Notes, or a profile. **Tab** now passes the grid in two stops instead of visiting every shortcut.
- Opening a shortcut in a background tab with **Cmd+Enter** (**Ctrl+Enter** on Windows and Linux) no longer loses your place in the grid, and neither does moving a shortcut or switching profiles.
- A monogram can show two characters, and lowercase letters stay lowercase. Type them in **Characters**, which was called **Character**.
- **Add multiple shortcuts** lists each address with its icon as you enter or paste it, and says why one can't be added. Correct an address in its row, or select **Change grid size** when there is no room.
- Clicking empty space while holding **Cmd+Option** (**Ctrl+Alt** on Windows and Linux) now clears the selection. Hold **Shift** too to keep it.
- On Windows and Linux, **Help** now says to let go of **Ctrl+Alt** before pressing **Delete** to delete selected shortcuts.

## 1.2.0 (2026-12-28)

### Before you update

- **Export your configuration first, then import it after updating.** Lia now keeps one extension ID wherever its folder is, so this update starts it empty once. After that, moving the folder keeps your data.
- The extensions page still lists the old copy of Lia, turned off. Remove it once your import looks right, because removing it deletes its data.

### Shortcuts and icons

- Select several shortcuts by holding **Cmd+Option** (**Ctrl+Alt** on Windows and Linux) and clicking them or drawing a box. You can then move, delete, copy, or open them together.
- Copy selected shortcuts with **Cmd+C** and paste them in any Lia tab or profile with **Cmd+V** (**Ctrl+C** and **Ctrl+V** on Windows and Linux). Pasting links copied from anywhere else adds them as shortcuts too.
- **Copy to**, in the shortcut editor and the selection bar, copies shortcuts into another profile and skips any it already has.
- A monogram can show any letter, number, symbol, or emoji you type in the new **Character** box. Turn off **Fill** to show it without the colored tile.
- New shortcuts show a small blue dot until you've seen them. Shortcuts that Lia moved to make room show an amber one.
- Duplicating a shortcut no longer loses your unsaved edits: **Duplicate** becomes **Save new**, which saves them as a new shortcut and leaves the original alone. The copy slides into the nearest empty cell.
- **Add multiple shortcuts** now uses page titles instead of hostnames when online features are on. Closing it returns to the Add shortcut dialog with the address you typed.
- Saving a shortcut no longer puts back its old name when its page title, or a rename in another tab, arrived while the editor was open.
- If another tab deletes the shortcut you're editing, **Add** brings it back with your edits. If another tab switches profiles, the editor closes instead of getting stuck.
- When the grid is full, the message has a **Change grid size** button. If a page added from the right-click menu doesn't fit, the message names it.
- Shortcut, image, and custom search or chatbot addresses can be up to 8,192 characters, up from 2,048.
- The address field in the Add shortcut dialog is called **Link**, as it is in the shortcut editor.
- Text with a space where the web address should be, such as "hello world", is no longer accepted as a link.
- On a grid larger than the window, a shortcut you add now scrolls into view.
- A site added with **Add page to Lia** while no Lia tab is open now has its icon when you next open one.
- Closing a new tab while it loads no longer deletes saved site icons or a background added by URL.
- Large shortcut labels no longer lose the bottom of letters such as g and y.
- Monogram letters are larger, and the mark shown after **Refresh icon** no longer flashes back to arrows.

### Grid and dragging

- **Undo** now also covers moving or resizing Search or Notes when that moved something else, and shrinking the grid. If it fails, it stays on screen with **Try again**.
- **Cmd+Z** (**Ctrl+Z** on Windows and Linux) does the same as **Undo**, even after the notification has gone or you close it.
- Dragging Search, Notes, or several shortcuts now shows where everything will land before you let go. So does moving the **Columns** or **Rows** slider.
- Shortcuts that Search or Notes lands on now trade places with it and keep their arrangement, instead of packing together. Moving the widget straight back restores them.
- Empty cells show as soft slots and the drop target glows, instead of lines across the whole grid.
- When the grid is larger than the window, dragging near the window's edge scrolls it.
- A smaller grid moves each shortcut that no longer fits to the nearest empty cell, and shrinks Search or Notes if needed. It no longer warns about widgets that are hidden.
- Moving shortcuts slide over Search and Notes instead of behind them, except while you hold the widget by dragging it or its edge. Swapped shortcuts slide in both directions.
- Resizing the window during a drag keeps the item and its drop target under the pointer.
- The **Columns** and **Rows** sliders keep keyboard focus after each step. Leaving one before its change is saved puts the saved size back.

### Search, Notes, and widgets

- Resize Notes by dragging any edge or corner, and Search by dragging either end. Shortcuts and the other widget move out of the way, and each widget's settings have **Size** controls too.
- Search uses your browser's own search engine by default, even with online features off. Profiles that already chose an engine keep it, and Lia now asks for the browser's `search` permission, which shows no install warning.
- Notes has four text sizes. The note stays sharp while its settings are open, so you see a size or background before saving.
- Notes **Yellow** is a paler butter yellow in light themes and a warmer sticky-note yellow in dark themes. Every Notes background now has the same outline.
- Notes settings has **Restore defaults**, like Search settings. In Search settings, it no longer switches the bar from chat back to search.
- Notes and Search settings no longer save over changes made in another tab.
- Both settings dialogs fit in short windows with **Save** and **Cancel** in view. The **Not saved** row no longer covers text in Notes.
- A search opened in a background tab lands right after Lia's tab instead of at the end of the window.
- The search engine menu no longer overlaps the search bar. The bar's buttons and the sliders in Settings show the same highlight and purple focus ring as other controls.
- Notes text starts as far from the top of the note as from its left edge.
- Turning Search or Notes on moves the shortcuts it covers to the nearest empty cells, instead of the first ones from the top left.
- Notes keeps the same spacing to shortcuts as they keep with each other.
- Search and Notes no longer slide into place when a tab opens or you switch profiles, and Search no longer briefly shows the previous profile's mode.
- Search settings no longer mention signing in to a chatbot, and a long provider name fades out instead of being cut off.

### Profiles

- **⌥1** to **⌥5** (**Alt+1** to **Alt+5** on Windows and Linux) always switch profiles while profiles are on. The setting to turn them off is gone, so they're back on if you had used it.
- Dragging a profile by its handle picks the row up while the others slide to show the new order. It works on a touchscreen too.
- New profiles are named by their place in the list, such as "Profile 3", until you name them.
- Copies of profiles and shortcuts are numbered, such as "Work copy 2", and long names no longer lose "copy".
- The settings panel's first heading names the profile you're editing.
- **Add profile** has the same fill as other buttons.
- Deleting the open profile when the one next to it is damaged now opens the nearest working profile. If there is none, Lia says why it wasn't deleted.

### Backgrounds

- Gradient and Solid color backgrounds have five new patterns: **Diagonal stripes**, **Diamonds**, **Triangles**, **Rings**, and **Starfield**.
- Gradient backgrounds no longer show extra bands of color behind an open dialog, and patterns no longer make the page darker behind the shortcut editor and **Add multiple shortcuts**.

### Look and feel

- Messages appear in Lia's own style instead of browser pop-ups that block the page. A problem with something you typed shows under its field, and your text stays.
- Dropdown menus line up with their fields and match Lia's theme, instead of using the system menu. Browsers older than about Chromium 135 keep the system menu.
- Glass surfaces show fainter rings of color, and dialogs have a smaller shadow without rings.
- When two notifications show at once, they stack instead of covering each other. They also stay clear of a control bar docked at the bottom.
- Sliders, arrows, and rows in Settings line up with the controls around them. A background image error takes the place of the hint under the field.
- Field names, hints, and key lists in dialogs and setup share the same weight, color, and spacing.
- In a narrow window, the page reaches both edges and the shortcut editor keeps a margin on each side.
- Every setup screen now fits without scrolling in windows down to about 550 pixels tall.
- The tip on an empty profile mentions dropping and pasting links and no longer runs under Notes. The last setup screen has no checkmark beside its title.
- Buttons, highlights, and focus outlines line up better in the Search and Notes settings and on the Notes card. Clicking into Search or Notes shows a softer outline.

### Keyboard and menus

- Press **?** or select **Settings → Keyboard shortcuts** to see every key and mouse gesture. Setup teaches a few of them too.
- **Escape** closes the newest notification, one per press.
- Clicking the name of a text box, dropdown menu, or color field no longer focuses or opens it. Switches and choices still respond to their labels.
- The highlighted row in the Profiles and search engine menus is easier to see in dark themes.
- Opening a dialog from the keyboard no longer puts a focus ring on its **×** button.

### Privacy and data

- Importing a configuration first compares what you have with what's in the file, and **Export first** saves your current setup.
- Imported shortcuts, icons, and backgrounds appear all at once.

## 1.1.1 (2026-11-03)

- Pressing Escape while a shortcut with an uploaded icon is saving now always cancels it. Before, on a slow computer, the shortcut could be added anyway.

## 1.1.0 (2026-10-31)

### Shortcuts and icons

- Shortcut icons and Image backgrounds share one **Image** field. Type or paste an image URL, or paste, drop, or choose an image from your device. Lia checks a local image as soon as you add it and keeps the previous image if it is rejected. The icon sources are now Favicon, Monogram, and Image, and the background types are Gradient, Solid color, and Image. Clearing an Image background also forgets its remembered URL.
- A local image in an Image field now shows a thumbnail, "Custom image", and its size in pixels, such as "5120 × 2880", instead of its file name. The field reads the same after a reload; before, the file name changed to "Local image". An empty Image field now says "Paste an image or URL" instead of showing an example address. For a background, the size is that of the saved image, so you can see that a compressed copy kept its full resolution.
- A shortcut you switch from an Image URL to Favicon or Monogram now remembers that URL. Choosing Image again, even after a reload, puts it back in the field. Clearing the field with **×** forgets it, as it does for backgrounds.
- Add a persistent Monogram icon choice. The color button on the icon preview chooses its color, including for favicon fallbacks; the saved color survives icon-source changes.
- Replace the grey globe on shortcuts without an icon with a colored monogram: the title's first letter on a fixed color picked from the hostname.
- Show the shortcut editor's color and refresh actions as visible corner buttons on the icon preview, with a second button to retry a failed favicon download.
- Show only the selected icon source's field in the shortcut editor.
- Disable icon refresh and favicon retry when online features are off.
- Open the shortcut editor without focusing Name when you click its edit button.
- Reopening a shortcut's details right after closing them no longer leaves the **Refresh icon** button disabled.
- The shortcut editor now saves addresses in the same canonical form as bulk add, link drops, and the context menu. `HTTP://EX.COM` becomes `http://ex.com/`, and `//ex.com` becomes `https://ex.com/`. A host typed with non-ASCII letters, such as `bücher.de`, stays readable when you edit the shortcut again.
- Add shortcuts by dropping a link from a page, the bookmarks bar, or the address bar onto an empty grid cell. With online features on, Lia then replaces the link text with the page's title.
- Bulk add now keeps the dialog open when it skips lines. It adds the URLs that fit, leaves only the skipped lines in the box, and says under the box how many were invalid and how many did not fit.
- Bulk add now skips a URL that repeats an earlier line or matches a shortcut already in the profile. Skipped duplicates leave the box, take no grid cell, and appear in the count under the box as "already added".
- The **Add page to Lia** context-menu item is now greyed out, and reads "(grid is full)", while the active profile's grid has no free cell. If the grid fills just after you open the menu, the "Grid is full" message now appears in the Lia tab you are viewing, once, instead of in a later new tab.
- Drag a shortcut by its three-dot control as well as its icon.
- Shrinking the grid now moves only the shortcuts that no longer fit. Shortcuts still inside the new grid stay put, and the "Releasing will move" count matches.
- Default new profiles to a 70px icon size so the default 11×7 grid fits a 1440×900 window. Existing profiles keep their saved size.
- Give shortcut labels a medium weight and a soft shadow in the opposite tone so they stay legible over images and patterns.
- Scale shortcut icon corners with the icon size.
- Icons that failed to download because of a network problem, a timeout, or a server error now retry after five minutes, or at once when you come back online. Only answers that will not change (such as 404, or an image Lia rejects) still stop retries for 24 hours.
- Read up to 2 MB of a page when looking up its title, so pages that place the title after long scripts, such as YouTube watch pages, no longer fall back to the hostname.
- Titles of pages that declare their text encoding only in the page (`<meta charset>`) now decode correctly instead of showing replacement characters.
- Start the first profile without shortcuts. Empty profiles show a tip about adding shortcuts with the **Add shortcut** button or by right-clicking a webpage, and **Dismiss tip** hides it on this installation.

### Backgrounds

- Replace the Default background type with Gradient, which offers seven color presets (Default, Berry, Ocean, Ember, Forest, Sorbet, and Slate). Each preset has a light and a dark version that follows the theme, and Automatic label color follows the theme too.
- Draw gradient backgrounds with dithered WebGL to remove visible banding in dark themes. Browsers without WebGL fall back to CSS gradients.
- Draw overlapping gradient clouds on the WebGL canvas in the same order as the CSS fallback, where the first cloud paints on top. Overlaps shift by up to about 4% of the color range, so they match the look the presets were tuned against.
- A gradient background that fell back to the plain CSS version after you opened many Lia tabs (Chromium keeps at most 16 WebGL contexts) now comes back when you return to that tab.
- Remove the Plaid pattern; profiles that used it now show no pattern. Gradient and Solid color each keep their own pattern choice.
- A background image over 10 MB that you paste, drop, or choose is now saved as a compressed copy instead of being rejected, with "Processing image…" shown while Lia compresses it. Copying a large wallpaper with Chrome's **Copy Image** often produces such a file, because Chrome puts the image on the clipboard as a PNG. The copy keeps the full resolution. Images up to 100 MB are accepted.
- When a site blocks a background download (HTTP 401 or 403), the error now suggests saving the image and adding it in the Image field. A rate limit (HTTP 429) suggests trying later or adding the saved image.

### Search, Notes, and widgets

- Show an arrow button in Search once you type. Click it to search in the current tab, or Cmd/Ctrl-click or middle-click it to open a background tab.
- Open a search in a background tab with Cmd+Enter on macOS or Ctrl+Enter on Windows and Linux, keeping Lia and your draft.
- Add a search engine choice to quick setup.
- Make the Notes **Auto** background match the profile's Style (Glass or Opaque) in every theme, add a **Yellow** background with separate light and dark palettes, and keep **Custom**. Notes appearance changes preview live and revert if you cancel or the save fails.
- Selecting text in Notes and dragging past the edge of the note now keeps extending the selection toward the pointer. Before, the highlight jumped to the end of the note or disappeared.
- Shortcuts covered by a moved or newly shown Search or Notes keep their on-screen order in the cells they move to.
- When Search or Notes cannot be shown or fit after a resize because the other widget is in the way, the message names that widget and says to move it. A grid that is simply too small now says to increase its size instead of suggesting removing shortcuts.

### Look and feel

- Use a more saturated brand purple (#7f3bfe) for the extension icon and the light-theme accent. Filled buttons, switches, and slider thumbs use it in both themes. The dark-theme accent for focus rings and tints is #9d82fe. Filled-button hovers mix 10% toward the text color.
- Use the system font with one type scale (six sizes, three weights) and shared corner-radius tokens. The declared Inter family never loaded, and unsized text fell to the browser's 12px extension default.
- Replace text-character glyphs with one SVG icon set, including a sliders icon for Settings and a clearer bulk-add icon.
- Use one segmented control for every choice group, align Settings controls to one column with sliders on the label's line, and restyle selects, color wells, and file pickers to match.
- Make Opaque surfaces solid, with a neutral charcoal in dark themes, and frost Glass more heavily.
- Secondary text in light Glass dialogs is darker. Over a dark wallpaper it measured about 3.2:1, and it now keeps 4.5:1 over any wallpaper. Flyouts, Opaque, and dark dialogs are unchanged.
- Use the muted text color for placeholders in every dialog field. They were Chromium's default gray, about 3:1 against dark Glass.
- Group import and export by scope (everything or one profile), right-align dialog actions, and fill the destructive confirmation button.
- Use sentence case and a real ellipsis throughout the interface.
- A text field no longer fades the start or end of its text after a long value that scrolled is cleared or replaced with one that fits.

### Keyboard and menus

- Make Tab enter an open Settings, Profiles, or Widgets menu from its button and continue to the next bar control, and return keyboard focus to the opener, or the menu's button, when a dialog closes. Pointer-opened dialogs still release focus.
- Turning on Online features from the keyboard (Space on the Settings switch) now returns focus to the Settings button when you close the dialog. Focus was lost before.
- Keep control-bar menus open when you switch windows with auto-hide on. Returning to Lia no longer reveals the hidden bar unless the pointer reaches its edge or keyboard focus does.
- Stop the auto-hidden control bar from appearing while you drag a shortcut or widget, and close open menus when a drag starts.
- Keep Settings flyouts open when a text selection ends outside them, and keep dialogs open when you click their padding.
- Ignore Option/Alt + number profile shortcuts while profiles are off. Renaming a profile no longer saves on the Enter that confirms an IME conversion, and Escape cancels only the rename.

### Privacy and data

- Send remote icon, background, and page-title requests without cookies or saved credentials. Images that need a sign-in no longer load, and titles of sign-in-only pages may be generic.
- Abort an in-flight dropped-link title lookup when online features are disabled.
- Reject extended WebP images whose declared canvas size differs from the size inside the image data, and those with no image data, as icons and backgrounds.
- Use decimal MB and KB for every size limit. Limits shrink by 2.3 to 4.6 percent, so data within that margin of a limit may now be rejected or trimmed.
- Open Lia tabs now share their cached icon and background lists. A tab no longer erases another tab's entries when it saves, no longer deletes a background another tab just cached, and uses an icon another tab downloaded instead of downloading it again.
- Renaming or editing a profile from a tab that has not yet followed another tab's profile switch no longer reverts after the next new tab opens.
- A configuration export now says when a profile could not be read and is missing from the file. Selecting a damaged profile shows a message and stays on the current one, and shortcuts added from the context menu go to the active profile.
- Re-selecting the visible profile while another profile is loading cancels the pending switch.
- Remove uploaded icons and backgrounds that nothing uses even when the page was closed before cleanup ran. Lia now saves a local list of images to clean up and finishes the job on the next new tab.

## 1.0.0 (2026-10-11)

First GitHub release. The extension ZIP includes the runtime files and
MIT license; installation and updates use the browser's **Load unpacked** flow.

- Retain uploaded icon bytes while shortcut Undo is available, restore originals atomically with shortcuts, and serialize cleanup with cross-tab profile writes.
- Pin CI actions to verified revisions, avoid retained checkout credentials, and reject ZIP comments and extra metadata in release archives.
- Clarify source-backup and publication workflows, include Notes in privacy documentation, and remove premature release and provider-behavior claims.

- Use JPEG copies for JPEG backgrounds, retain transparency in PNG/WebP copies, and defer disposable image preparation until two visible frame callbacks and idle time after the complete view commits. Preserve existing copies through failed or obsolete replacements.
- Reduce JPEG copy quality only when needed to fit the cache byte limit, with bounded encoding attempts and unchanged originals.
- Measure startup with in-page timestamps, textured JPEG fixtures, durable uploads, and explicit warm or missing-cache scenarios.

- Cancel active drags when the view changes or Escape is pressed, preserve pointer ownership, and prevent release clicks from opening shortcuts or widget settings.
- Keep cancelled configuration imports open without reporting success, and protect widget settings while they save.
- Wait for queued profile renames before loading or copying records; keep provider and Widgets menus aligned while panning or changing control-bar position.
- Recover malformed preview storage records, retain fresh cache entries during cleanup, and read external profile snapshots under the shared storage lock.
- Validate PNG header lengths and optional atlas limits, check background-script dependencies during packaging, and include the MIT license in the ZIP.
- Add behavioral timeout and interaction regressions and retain CI failure artifacts for 14 days.
- Keep flyout menus above the control bar in zoomed and short windows.
- Keep shortcut edit controls readable on light backgrounds and name the shortcut in their accessible labels.

- Preserve queued shortcut edits and reject conflicting profile writes across tabs before data can be overwritten.
- Include pending saves and Notes drafts in exports and active-profile copies.
- Fall back to durable uploaded images and original backgrounds when disposable cache reads or cleanup fail.
- Bound imported-image validation to four workers and recheck profile references before deferred deletion.
- Restore configuration replacement with unopened profiles, keep baseline reads explicit, and retry context-menu conflicts without losing queued requests.
- Preserve queued edits through onboarding setup and stop preparing remaining import images after a decode failure.
- Canonicalize widget saves and storage comparisons, release hidden-tab save queues, and store imported assets with the guarded profile write.
- Explain cancelled profile copies and retry deferred record cleanup after index repair.

- Kept committed settings separate from previews and serialized profile view commits with saves.
- Rebased widget changes and grid resizing on current state, preserving unrelated edits.
- Fixed stale icon-decode cleanup, duplicate object-URL ownership, deletion atlas handoff, and background cache eviction priority.
- Preserved malformed-index recovery backups and corrected Notes hiding, drag-click suppression, and Unicode length handling.
- Corrected import, theme, keyboard navigation, consent, and cache-validation documentation.
- Clear transient search drafts on profile switches, show profile-copy feedback, and retain bulk-add drafts and padded JPEG uploads through save failures.

- Fixed lost queued shortcuts, including Unicode titles surviving reload.
- Preserved unsaved Notes through repaints and failed moves, with one silent retry for transient save failures and a manual retry control.
- Prevented stale external refreshes and image uploads from replacing newer edits.
- Prevented repeated uploaded-shortcut submissions and rechecked placement before saving.
- Restored conservative cleanup of abandoned uploaded assets.

- Added first-run onboarding and installation-local connected-feature choices.
- Improved icon caching with a reusable atlas and display-sized background derivatives.
- Added the local Notes widget and shared Search/Notes layout safeguards.
- Hardened profile concurrency, release verification, accessibility, and input boundaries.
- Restored the Glass/Opaque surface treatment across all Lia surfaces, including flyout menus, dialogs, notices, and toasts.
- Made Opaque the default surface treatment for fresh installs and new profiles, listed it before Glass, and added the choice to onboarding quick setup.

### Initial capabilities

Lia provides a local-first Chromium new-tab page with:

- draggable shortcuts, configurable grids, and durable uploaded images;
- up to five independent profiles with import and export;
- optional Search and local Notes widgets;
- light, dark, glass, background, and label customization;
- explicit consent for connected title, favicon, image, search, and chat
  features;
- guarded persistence, conservative recovery, and cross-tab synchronization.

Lia supports Chromium 111 and newer. Configuration exports use format version
2; that transfer format is independent from Lia's application version.
