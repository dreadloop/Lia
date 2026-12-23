# Changelog

## Unreleased

- Clicking the name above or beside a text box, dropdown menu, or color field no longer focuses the field or opens its menu or picker. Click the field itself instead. Switches and choices still respond to their labels.
- Dragging a profile by its handle in the Profiles menu now picks the row up. It follows the pointer while the other rows slide to show the new order, and it settles into place when you let go. Before, only an outline marked the row under the pointer. **Esc**, or letting go well away from the menu, puts the row back and keeps the menu open. It now works on a touchscreen too.
- Lia's messages now appear in Lia's own style instead of browser pop-ups that block the page. A bad link, name, or icon is explained under its field, and what you typed stays. A problem in an open dialog or menu shows inside it. Other failures show as a notification with a small red mark that stays until you close it, with at most three at once and never the same one twice. If the browser's storage keeps failing, every failed change is now reported, not only the first.
- Importing a configuration now asks in a Lia dialog that compares what you have now with what the file holds, counted in profiles and shortcuts. **Export first** saves your current configuration before you decide.
- When the grid is full, the message has a **Change grid size** button that opens the setting. If a page you add from the right-click menu doesn't fit, Lia names it and keeps the message until you close it.
- A failed **Undo** now stays on screen with **Try again** instead of timing out.
- Dropdown menus in Settings, Search settings, and setup now line up with their field and match Lia's theme and style, instead of using the system menu, which macOS drew off to the left. They open below the field, or above it when there's no room. The field shows a purple ring while its menu is open, and no longer keeps it after you choose an option with the mouse. The ring still shows when you use the keyboard. Browsers older than about Chromium 135 keep the system menu.
- Text with a space where the web address should be, such as "hello world", is no longer accepted as a link. Before, it became a shortcut that could never open. Shortcuts you already have are unchanged.
- Importing a configuration now shows its shortcuts, icons, and background all at once, like switching profiles, instead of shortcuts first and images a moment later.
- New profiles stay unnamed until you name them, and show their place in the list, such as "Profile 3", everywhere a profile name appears. Adding, deleting, or reordering profiles updates the number, so two new profiles never share a name. **Rename** on one opens an empty field with that name in grey. A name you save stays exactly as you typed it, and one left empty keeps the profile unnamed. Profiles you already have keep their names.
- Duplicating a profile or shortcut now numbers the copies: "Work copy", then "Work copy 2", even when you duplicate a copy. A long name is shortened before "copy", so the suffix always stays. Before, two copies could share a name, and a long profile name lost part or all of "copy" after a reload.
- Deleting the open profile when the profile next to it is damaged now opens the nearest profile that still works. If none does, Lia says why the profile wasn't deleted and how to delete it, instead of closing the dialog as if it had been.
- The blur behind Glass dialogs, menus, the control bar, Search, and Notes shows fainter rings of color, which were most visible in dark themes. Opaque is unchanged.
- Gradient backgrounds no longer show extra bands of color while a dialog is open. The page behind the dialog still dims and blurs as before.
- Dialogs have a smaller, closer shadow in both themes. The old wide one showed as faint rings around the dialog.
- With a background pattern on, the shortcut editor and **Add multiple shortcuts** no longer dim the page twice, so it stays as bright as behind every other dialog.
- After **Refresh icon** in the shortcut editor shows its checkmark or failure mark, the mark now fades out with the overlay instead of the refresh arrows flashing up as it disappears.
- Gradient and Solid color backgrounds have five new patterns: **Diagonal stripes**, **Diamonds**, **Triangles**, **Rings**, which circle the middle of the window, and **Starfield**, scattered stars of a few sizes with a soft glow on the brightest. The line patterns use the same thin, faint lines as Grid, and all five follow the light or dark theme. In light themes Starfield's stars are brighter white glints, so they read as light on the page.
- **⌥1** to **⌥5** (**Alt+1** to **Alt+5** on Windows and Linux) now always switch profiles while profiles are on, and Settings no longer has a switch to turn them off. If you had turned the keys off, they're back on.
- The last setup screen no longer scrolls or cuts off its buttons when you open **More hidden actions**. The list now opens as a panel above the button, over the other tips, which fade behind it, and the screen keeps its size. A click anywhere else, **Esc**, or tabbing away in either direction closes it, a click inside it keeps it open, and **Start using Lia** and **Back** work in one click while it's open. The list now shows how to select several shortcuts in place of swapping two, and the **Organize your page** tip no longer repeats it. On short windows, such as a 1280×720 window at 125% zoom, setup uses tighter spacing so every setup screen fits down to about 550 pixels of page height, including **Customize Lia**, which used to scroll there.
- **Restore defaults** in the Search and Notes settings now lines up with the fields above it the way **Delete** does in the shortcut editor: the button's edge meets the fields' edge, so its hover highlight no longer sticks out past them on the left. It keeps its muted text.
- The tip on an empty profile now ends with "You can also drop or paste links here.", so it names every way to add shortcuts.
- Opening Import or export, Import, Search settings, or Notes settings from the keyboard no longer puts a focus ring on the dialog's **×** button. Press **Tab** to reach it.
- The search bar now uses your browser's own search engine by default, under the new **Browser default** choice at the top of the engine list, and reads "Search the web" because the browser doesn't tell Lia which engine that is. Searching this way works with online features off, in the current tab and with **Cmd+Enter** (**Ctrl+Enter**) in a background tab, since Lia hands your text to the browser as its address bar would. Chat and every other engine still need online features. A profile that already chose an engine keeps it, and **Restore defaults** in the search settings now picks Browser default. After setup with online features off, the last screen now names everything that stays off, including page titles. Lia asks for the browser's `search` permission, which shows no install warning. A search opened in a background tab, with any engine, now lands right after Lia's tab instead of at the end of the window.
- Notes settings now has **Restore defaults**, like Search settings. It selects **Auto**, the Default text size, and a 3×3 size, and applies them when you select **Save**. Your custom color stays saved for the next time you pick **Custom**. If Search is in the way, it slides aside; if it can't, or the grid has no room, the size stays and the dialog says why.
- Search settings no longer show a sign-in line, such as "Sign in to Grok to use it.", under **Chatbot service** when Claude or Grok is selected, and the custom chatbot hint no longer says the site may require sign-in.
- Notes settings has a new **Text** row with four sizes, Small, Default, Large, and Extra large, each shown as an **Aa** drawn at that size. Small fits more on a small note, and the larger sizes fill a big one. While Notes settings is open, the note now stays sharp above the dimmed board instead of blurring with it, so a background or text size shows on the note before you save. **Cancel** or **Esc** puts back the saved choice, and each profile's Notes keeps its own size. Notes from before this change keep today's size.
- Notes and Search settings no longer save over changes made in another tab. If another tab changes the note's background or text size while Notes settings is open, the dialog follows it, and if you had already picked something else, it resets and says so. If another tab switches profiles, open Notes and Search settings close instead of saving into the new profile. In a short window, such as 200% zoom on a laptop, both dialogs now fit with **Save** and **Cancel** in view. When Notes can't save, the **Not saved** row no longer covers the line you're typing.
- Switching profiles no longer briefly shows the Search bar's search and chat switch in the previous profile's mode before it changes.
- Lia now keeps one extension ID wherever its folder is, so moving the folder or loading Lia from another folder keeps your data. Updating from an earlier version starts Lia empty once: export your configuration from the old version first, then import it.
- Press **?** on the page (outside text fields, dialogs, and menus), or select **Settings → Keyboard shortcuts**, to see every key and mouse gesture Lia offers, including ones with no button, such as selecting several shortcuts, pasting links, and resizing Search and Notes. Keys show for your platform, and rows for Search, Search and Notes, or profile switching hide while those are off. The last setup screen now teaches a few of these alongside its tips and lists more under **More hidden actions**.
- The **Size** controls in the Search and Notes settings are quieter now that dragging an edge resizes a widget. Each value sits in a small capsule, like the dialog's other controls, with plain **−** and **+** that light up on hover, and the grid map beside them is gone. Each press still shows the new size on the board behind the dialog, with moved shortcuts in their new cells and the amber dot, and the line under the buttons says what will move or why a size is blocked. The buttons still work from the keyboard and with a screen reader, and a button at its limit keeps its focus ring.
- You can now resize Notes by dragging any of its edges or corners, and Search by dragging either round end. The pointer turns into a resize arrow on an edge, including along the curve of Search's ends; nothing else is drawn, so the board looks the same until you drag. The widget snaps a cell at a time, its other edges stay put, and a label shows the size and how many shortcuts will move. Shortcuts in the way slide to the nearest empty cells as you drag. The edge stops at the grid edge and the smallest size. Reaching the other widget moves it without resizing it: it slides along with the edge, then, once it reaches the grid edge, moves to the nearest place with room, counting each shortcut it would move as one more cell of distance, with its outline lit and the label naming it. Dragging back undoes either. The outline turns red only when the other widget has nowhere to go or there's no room left to move shortcuts. **Esc** cancels, and **Undo** puts back the other widget and any shortcuts it moved. The **Size** controls in each widget's settings still work, including from the keyboard.
- Links pasted onto the page with **Cmd+V** (**Ctrl+V**) and shortcuts added with **Add multiple shortcuts** now take their page titles with Online features on, as a dropped link does, instead of keeping their hostnames. A shortcut you rename before its title arrives keeps your name. Saving a shortcut in the editor without changing its name no longer puts back the old name when its page title, or a rename in another tab, arrived while the editor was open.
- In the shortcut editor, **Duplicate** and **Copy to** no longer close the editor and lose your unsaved edits. While a shortcut has edits, they read **Save new** and **Save to**: **Save new** adds a new shortcut with your edits, under the name you typed, and **Save to** copies the edited shortcut to another profile. Either way the shortcut you opened keeps what it had saved, and if Save to can't store the shortcut, the editor stays open with your edits. If another tab deletes the shortcut you're editing, the editor says so and its **Add** button brings it back with your edits. Undoing your edits brings back **Duplicate** and **Copy to**, and the buttons keep their width, so nothing beside them moves.
- **Cmd+Z** on a Mac and **Ctrl+Z** on Windows and Linux now do what the **Undo** notification does, outside Notes, Search, and other text boxes, which keep their own undo. The key keeps working after the notification has gone, for the latest change, until anything on the board moves, is added, or is deleted, and a short notice says what came back. Hovering over **Undo** shows the key.
- In dark themes, the row under the pointer in the shortcut editor's **Copy to** menu is now plainly highlighted, instead of one shade off the menu. Rows in the Profiles and search engine menus use the same highlight, so it shows over any wallpaper, and a row reached with the keyboard keeps its focus ring inside the menu.
- A shortcut that slides to a new cell, such as after a swap, a drop, a cancelled drag, a preview, or **Undo**, now passes over Search and Notes instead of disappearing behind them on the way, and goes back under them once it lands. Search or Notes sliding home also passes over the other widget.
- Swapping shortcuts by dragging one onto another now slides the displaced shortcut into the cell it leaves in both directions, instead of snapping it when dragged forward in reading order. Undoing a group move now slides every shortcut back together instead of snapping some of them.
- Dragging Search now shows a glowing bar exactly where it will land, and dragging Notes a glowing card the size and place of the note, instead of a box around the whole cells. With labels hidden, a selected shortcut's check and its edit button now sit on the icon's corner instead of above it.
- When the grid is larger than the window, holding a selection box near the window's edge now scrolls the board that way, so the box can reach shortcuts that were off-screen. A scroll with the wheel or trackpad while drawing the box now grows it right away, instead of after the next pointer move. While you draw the box, a pen or a touch on the board no longer starts a drag or pans it, and an auto-hiding control bar stays out of the way at its edge.
- Releasing a dragged shortcut, Search, or Notes no longer shows the blue drop target fading over it for a moment.
- When the grid is larger than the window, holding a dragged shortcut, group, Search, or Notes near the window's edge now scrolls the board that way, faster nearer the edge, so you can drop it in a part of the grid that was off-screen. The glowing target and the amber previews follow the board as it scrolls, and so does a scroll with the wheel or trackpad during a drag.
- Holding the Columns or Rows slider, or dragging anything on the board, now shows a soft icon-shaped slot in each empty cell, instead of drawing lines across every cell and an outline around the grid. The slider also shows the new size, such as **7 × 5**, at the top of the new size. A size too small for your shortcuts dims the board, which holds still, and shows the requested size as a soft red tray behind it, with **Too small** next to the size. A dragged shortcut now lands on a glowing slot where its icon will sit, and Search and Notes on a glowing card, instead of an outlined cell. Dragging anything outside the grid dims it, instead of turning an outline red.
- Switching to another window while holding the Columns or Rows slider now ends the preview and puts the slider back, instead of leaving the unsaved size on screen.
- Resizing the window during a drag now keeps the drop target on the cell under the pointer, keeps the dragged shortcut, Search, or Notes over it instead of jumping back to where it started, and releasing lands it on the target shown.
- **Undo** after a Columns or Rows change now leaves Settings open, with the slider back at the size you undid to, instead of closing it. Dismissing the notification no longer closes Settings either.
- With profiles on, the settings panel's first heading names the profile you're editing, such as **Personal | Settings**, and follows renames and switches. With profiles off it reads **Profile | Settings**, and the second heading reads **System | Settings**. A person icon and a gear tell the two apart, so neither heading matches the sliders on the Settings button, and a long profile name ends in "…".
- Notes **Yellow** is now a pale butter yellow in light themes and a warmer sticky-note yellow in dark themes, instead of a mustard yellow in dark. Every Notes background now has the same outline as Auto, instead of a light or dark line that followed the note's text color. The Notes and Search settings titles read **Notes | Settings** and **Search | Settings**. Clicking into Notes or Search shows a softer outline, half as bright as before.
- Dragging Search, Notes, or selected shortcuts over other shortcuts now slides them into the cells they will take, with the amber dot, instead of outlining them in place. Moving the Columns or Rows slider shows the board at the new size, with every shortcut, Search, and Notes where releasing will put them. The same goes for shortcuts a Search or Notes resize would move. A Columns or Rows slider that loses focus before its change is saved now shows the saved size again instead of the unsaved one.
- The Notes three-dot control's hover highlight is smaller and sits inside the card's rounded corner instead of running into it, and its keyboard focus ring is no longer cut off at the card's edge.
- A monogram can now show any letter, number, symbol, or emoji you type in the shortcut editor's new **Character** box instead of the name's first letter. Turn off **Fill** to show it straight on your background without the colored tile. A favicon that can't load falls back to the same character.
- Shortcuts you add now show a small blue dot before their name until you've seen them, so you can spot what a paste, a bulk add, or **Copy to** added. Opening, dragging, editing, or selecting a shortcut clears it.
- Shortcuts that Lia moves to make room now show a small amber dot in that tab. That happens when you shrink the grid, resize or drop Search or Notes, turn either on, or drop a group of shortcuts onto others. The dot goes when you touch the shortcut or reload, and **Undo** removes the dots it added.
- On narrow windows, such as a zoomed-in page, the selection bar now shows the count above its buttons instead of running off both edges and hiding **Delete**, and notifications stay above it. An open **Copy to** menu now follows the bar when the window is resized.
- Shortcut, icon, and background addresses, and custom search and chatbot URLs, can now be up to 8,192 characters instead of 2,048, so long links such as filtered dashboards, saved searches, and map directions fit.
- Press **Cmd+C** (**Ctrl+C** on Windows and Linux) to copy selected shortcuts, then **Cmd+V** (**Ctrl+V**) in any Lia tab or profile to paste them with their names and icons. Pasting links copied from anywhere else adds them as shortcuts too.
- **Open** in the selection bar opens every selected shortcut in a background tab, in order, right after Lia's tab. Hold Shift to open them in a new window instead. With more than 10 selected, Lia asks first.
- With the control bar docked at the bottom, notifications such as **Undo** now appear above it instead of covering it. On narrow windows, every notification sits at the same height.
- When two notifications show at once, such as a copy result and a deleted shortcut's **Undo**, they now stack with the newest at the bottom, instead of one covering or replacing the other.
- When another Lia tab switches profiles, an open shortcut editor now closes, instead of staying open on a shortcut from the other profile, sometimes with its buttons stuck disabled.
- **Copy to** in the shortcut editor and the selection bar copies shortcuts into another profile, placing them in its first empty cells and skipping any it already has. It appears when profiles are on and you have more than one.
- The last onboarding step, **Lia is ready**, no longer shows a green checkmark beside its title.
- **Restore defaults** in Search settings no longer switches the bar from chat back to search. It resets the search engine, chatbot, and width, the settings the dialog shows.
- On a grid larger than the window, a shortcut added with **Add shortcut** or **Add multiple shortcuts** now scrolls into view, instead of landing out of sight.
- A duplicated shortcut now slides out of the original into its cell, so you can see where the copy went. With reduced motion it appears in place.
- **Duplicate** now puts the copy in the empty cell nearest the original, preferring the cell to its right, instead of the first empty cell on the grid.
- Cancel, ×, or Escape in **Add multiple shortcuts** now returns to the Add shortcut dialog with its typed URL, instead of closing both.
- Notes no longer slides into place when a new tab opens, and Search and Notes no longer slide when you switch profiles. They appear in place with the rest of the grid.
- Select several shortcuts by holding Cmd+Option (Ctrl+Alt on Windows and Linux) and clicking them or drawing a box. Drag any selected shortcut to move them together, or press Delete to remove them all with one Undo.
- Monogram letters are larger, closer to the size of logo icons beside them.
- A site added with **Add page to Lia** while no Lia tab is open now appears with its icon when you next open a new tab, instead of briefly showing its monogram. Lia downloads the icon when you add the site.
- Closing or leaving a new tab while it is still loading no longer deletes saved site icons or a background added by URL. Before, the next new tab could show monograms and no background until Lia downloaded them again, which needs online features.
- A search provider name too long for a narrow Search bar fades out at the end, like long typed text, instead of being cut off.
- Undo a widget move or resize that also moved shortcuts or the other widget.
- Undo a smaller grid that moved shortcuts or a widget, or shrank a widget. Several slider steps in a row undo together.
- A smaller grid moves each shortcut that no longer fits to the nearest empty cell, as widget resizing does, instead of the first empty cell from the top left.
- Shrinking the grid no longer warns that a hidden Search or Notes will move.
- The Columns and Rows sliders keep keyboard focus after each step saves, so the arrow keys can change the grid by more than one step.
- Notes now keeps the same spacing to nearby shortcuts as shortcuts keep with each other, at every label size and with labels hidden.
- Resize Search and Notes from their settings: Notes from 2×2 up to the grid, Search from 4 cells wide up to the full row. A widget grows into empty rows or columns first, and a map shows the new size and anything that will move. When a widget has no other room, the other widget slides out of the way. A smaller grid shrinks a widget to fit.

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

First private GitHub release. The extension ZIP includes the runtime files and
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
