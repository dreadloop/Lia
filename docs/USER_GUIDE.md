# Lia user guide

Lia replaces the Chromium new-tab page with a local, customizable shortcut
grid. All profiles and settings are saved in the browser profile where Lia is
installed.

## Get started

On a fresh installation, Lia offers a short setup flow. You can keep the
defaults, choose an appearance, search engine, and which widgets to show, or
restore a full Lia configuration backup. A restored backup supplies profiles,
shortcuts, appearance, widgets, and uploaded images; the choice about online features
is installation-local and is always made separately.

Quick setup offers a search engine beneath the enabled Search toggle.
**Browser default** is preselected: it searches with the engine set in your
browser's own settings. Hiding the search bar retains your choice, and
importing a setup preserves its saved engine. This choice applies to the
starting Lia profile; it does not change your browser's search settings.

Online features allow requested website titles, remote images, chat, and
searches with engines other than Browser default. Choosing local-only use keeps
those network features off without disabling local shortcuts, uploaded assets,
profiles, Notes, or searching with Browser default. The choice can
be changed later under **Settings → System | Settings**.

The final setup screen points out Lia's shortcut, widget, organization, and
appearance controls, along with the keys and drags that have no button, such as
selecting several shortcuts, pasting links, and resizing Search and Notes.
Select **More hidden actions** there to see a few more, including the keys that
switch profiles if you turned profiles on, and **Open Help** for the complete
list (see
[Help and keyboard shortcuts](#help-and-keyboard-shortcuts)).

Select **Take the tour** there to set up your page with help, or **Start using
Lia** to go straight to it. The tour shows one instruction at a time at the
bottom of the page: add a few sites, swap two shortcuts, move several together,
resize Search, and choose a background. Everything you do is kept. Select
**Skip step** to move on, or **End tour** (the ×) to close it. Reloading or
closing the tab also ends the tour. To start it later, open **Help**
(press **?**) and select **Take the tour**.

The first profile starts without shortcuts. Empty profiles show a tip about the
ways to add shortcuts: **+**, the website context menu, and dropping or pasting
links. Select **Dismiss tip** to hide it for every profile on this installation. The tip stays
hidden after reload and is not included in configuration backups. Search or Notes
may cover the tip's fixed row, which hides the tip until that space is clear.

## Add shortcuts

Select **+**, enter a website, and select **Next**. Lia accepts full HTTP(S)
URLs and bare hostnames; a bare hostname defaults to HTTPS. Other schemes,
including browser-internal pages and local files, are rejected.

Saving a shortcut stores its address in the form the browser uses, so
`HTTP://EX.COM` becomes `http://ex.com/` and a missing path gets a trailing `/`.
A host with non-ASCII letters, such as `bücher.de`, stays in that readable form
when you edit the shortcut again. A shortcut address may include a username and
password. Lia never sends them in its own requests: title suggestions are
skipped for such an address, and the default icon request names only the host.
Clicking the shortcut opens the page with them.

The shortcut editor opens immediately. Lia starts with the hostname as the
name, then may suggest a better title from the page's HTML. Typing in the name
or URL field cancels that suggestion so Lia does not overwrite your edit.
Lia fetches the page without your cookies or sign-in, so the title of a page
that requires sign-in may be generic.

Choose one icon source:

- **Favicon** requests the site's icon through Google's favicon service.
- **Monogram** draws the name's first letter on a color you can change. Type
  one or two characters, or an emoji, in **Characters** to use them instead;
  leave it empty to follow the name. Letters stay uppercase or lowercase as you
  type them. Turn off **Fill** to drop the colored tile and show the characters
  on the background. A favicon that can't load shows the same monogram.
- **Image** uses an image you provide. Type or paste an HTTP(S) image URL, and
  Lia downloads it without your cookies or sign-in and keeps a validated local
  cache. Images that need a sign-in do not load. Or paste an image with Cmd+V
  (Ctrl+V on Windows and Linux) or the field's right-click **Paste**, drop an
  image file on the field, or select **Choose…**; Lia stores a processed copy
  as durable local extension data.

Lia checks a local image as soon as you add it and shows any problem below the
field, keeping the previous image. A local image appears as a chip in the
field with a thumbnail and the image's size in pixels, and typing does not
change it; paste, drop, or choose another image to
replace it. Select the **×** in the field to clear it. A shortcut saved with an
empty Image field shows its monogram.

For a favicon or image URL icon, select the refresh button on the icon
preview's corner to request it again. If a favicon could not be downloaded and
the preview shows a letter instead, the refresh button appears on the left
corner, beside the color button. Lia keeps the current icon if the
refresh fails; local images do not show the refresh control.

Select **Save** to commit the shortcut.

### New shortcuts

A shortcut you add shows a small blue dot before its name, so you can find
what landed after a paste, a copy to another profile, or a bulk add. Every way
of adding a shortcut marks it, including **Duplicate**, dropping a link, and
**Add page to Lia**. Importing a configuration or a profile, duplicating a
profile, and **Undo** do not.

A shortcut counts as seen once it has been on screen for about a second. Its
dot stays until you switch profiles or reload or close the tab, so you can look
around first, but a new tab no longer shows it. Opening, dragging, editing, selecting, or
right-clicking a shortcut clears its dot at once. Shortcuts copied to another profile keep
their dots until you switch to that profile and see them.

### Moved shortcuts

When Lia moves shortcuts to make room, they show a small amber dot in the same
place, so you can see what changed. That happens when you make the grid
smaller, resize or drop Search or Notes onto shortcuts, turn Search or Notes
on, or drop a group of shortcuts onto others. Swapping one shortcut with
another doesn't mark them.

The amber dot shows only in that tab and goes away when you reload it or
switch profiles, or when you open, drag, edit, select, or right-click the shortcut. **Undo** removes the
dots it added. A shortcut that is also new shows the blue dot.

### Add many URLs

In the first add dialog, select **Add multiple shortcuts** (the list icon beside
**Cancel**). Paste a list of addresses, or type one and press **Enter**. Each
address gets a row with its icon. With Online features on, Lia downloads the icon
when the row appears.

A row that can't be added says why: it isn't a web address, it is already added,
or there is no room on the grid. Select an address to correct it, or **×** to
remove it. If the grid is full, select **Change grid size**, change **Columns** or
**Rows**, and close Settings. Your list comes back. Enter a site's full address, such as `youtube.com`. For a computer on
your network, include `http://`.

The button shows how many shortcuts it will add. Select it, or press **Enter** in
the empty field. The shortcuts fill the first available grid cells in the order
of the list. If some addresses could not be added, the dialog stays open with
those rows. Correct them and add again, or select **Done** to close the dialog
without them. Before you add anything, **Cancel** returns to the first add
dialog.

The new shortcuts appear right away, named by their hostnames, with default
favicons. With Online features on, Lia then replaces each name with the page's
title, a few pages at a time, unless you rename the shortcut first.

### Add the current page

Right-click an HTTP(S) page and choose **Add page to Lia**. The browser service
worker queues the shortcut for the profile active at click time. Lia processes
the queue in an open or subsequent new tab. If that profile no longer exists,
the current profile is used. The queue holds the 50 newest pending additions;
opening Lia drains it before older additions are displaced by new ones.

When the active profile's grid has no free cell, the menu item is greyed out and
reads **Add page to Lia (grid is full)**. If the grid fills just after you open
the menu, Lia says which page was not added and keeps the message in every Lia
tab until you close it.

### Drop a link

Add a shortcut by dragging a link from a web page, the bookmarks bar, or the
address bar's site icon onto an empty grid cell. A glowing slot shows where
its icon will land. The shortcut appears right away, titled with the link text or the
site's hostname. With Online features on, Lia then replaces that with the page's
title, the same title it suggests when you add a shortcut with **+**, unless you
rename the shortcut first. Drops on shortcuts, Search, Notes, outside the grid, and links
that are not HTTP(S) are ignored, and so is plain dragged text unless it is a
web address. Dropping into a text field keeps its normal
text-drop behavior.

## Organize the grid

- Drag a shortcut by its icon or three-dot button ⋮ to an empty cell to move it.
- Drag it onto another shortcut to swap their positions.
- Press **Escape** to cancel a shortcut or widget drag.
- While dragging, Lia shows a slot in each empty cell, and the place the
  shortcut will land glows blue. A blocked place glows red, and dragging
  beyond the grid dims what you hold.
  Starting a drag closes any open menu.
- When the grid is larger than the window, hold a dragged shortcut, group,
  Search, or Notes near the window's edge to scroll the board that way. The
  nearer the edge, the faster it scrolls; move away from the edge to stop.
  A drag that starts near an edge scrolls only once you move toward it.
- Drag empty board space to pan when the configured grid is larger than the
  viewport.
- Open the shortcut's three-dot button ⋮ to edit, duplicate, or delete it.
  **Duplicate** names the copy "GitHub copy", then "GitHub copy 2", and puts it
  in the empty cell nearest the original, preferring the cell to its right. The
  copy slides out of the original into place, unless your system is set to
  reduce motion.
- With profiles on and more than one profile, **Copy to** copies the saved
  shortcut into another profile (see [Copy shortcuts to another
  profile](#copy-shortcuts-to-another-profile)).
- Once you change anything in the editor, **Duplicate** reads **Save new** and
  **Copy to** reads **Save to**. **Save new** adds a new shortcut with your
  edits, under the name you typed, and **Save to** copies the edited shortcut
  to another profile. The shortcut you opened keeps what it had saved; select
  **Save** to change it too. If the other profile already has the link or has
  no room, the editor stays open with your edits.
- If you delete a shortcut in another tab while it's open in Shortcut details,
  the editor says so, and **Add** puts it back, with your edits, in its old
  place when that's still free. Undo your edits and the buttons read **Duplicate**
  and **Copy to** again.
- After deleting a shortcut, select **Undo** in the notification within five
  seconds to restore it. The notification pauses while hovered or keyboard-focused. You can also
  press **Cmd+Z** (**Ctrl+Z** on Windows and Linux), even after the
  notification has gone (see [Undo with the keyboard](#undo-with-the-keyboard)).

Settings allow 1–25 columns and 1–25 rows. Lia refuses a smaller grid that
cannot hold all current shortcuts and refuses new shortcuts when no cell is
available. While a dimension slider is being adjusted, the board shows the
new size in place, with its size at the top and a slot in each
empty cell: shortcuts that would move slide into their new cells with
the amber moved dot, the search bar and notes move or shrink with it, and an
inline warning also reports when the search bar will move. A shortcut that no
longer fits, or that a widget now covers, moves to the nearest empty cell.
Releasing a valid slider change saves it and leaves everything where the
preview showed it. A size too small for your shortcuts dims the board, which
stays where it is, shows the requested size as a soft red tray behind it with
**Too small** next to the size, and returns to the current value on release.

When a smaller grid moves shortcuts or a widget, or shrinks a widget, a
notification offers **Undo** for five seconds. Undo restores the earlier grid
size and puts everything back, as long as nothing else in the layout changed
since. Several slider steps in a row, such as repeated arrow keys, undo
together.

### Undo with the keyboard

Press **Cmd+Z** on a Mac, or **Ctrl+Z** on Windows and Linux, to do what the
notification's **Undo** does: restore deleted shortcuts, or put back a layout
that a drop, a resize, a group move, or a smaller grid changed. Hover over
**Undo** to see the key.

- The key keeps working after the notification has gone, for the most recent
  change in this tab, as long as the board still looks the way that change left
  it. Any later move, add, delete, or grid change ends it, even if you put
  things back afterward, and so do switching profiles, importing a
  configuration, and closing or reloading the tab. Closing the notification
  yourself doesn't end it, unless the Undo is still saving: then closing
  cancels it. A short notification then says what came back.
- While you type in Notes, Search, or any other text box, the key undoes your
  typing as usual, and the board stays as it is.
- An open dialog, such as the shortcut editor, keeps the key to itself, and so
  do the Copy to and search engine menus and a drag that is still in progress. Settings and other panels can stay
  open: undoing a Columns or Rows change leaves Settings open.
- There is no redo.

### Close notifications with the keyboard

Press **Escape** to close the notification that has keyboard focus, or otherwise
the newest one. Each press closes one. If a drag, a menu, a dialog, or a selection is
active, Escape ends that first. In a text box, Escape leaves notifications
alone.

### Use the grid from the keyboard

- Press an arrow key to go from one shortcut to the next. **Left** and **Right**
  stay in the row and pass over empty cells, Search, and Notes. **Up** and **Down**
  go to the nearest row that has a shortcut. **Home** and **End** go to the first
  and last shortcut in the row. At the edge of the grid, focus stays where it is.
- Press **Enter** to open the focused shortcut. Press **Tab**, then **Enter**, to
  open its details.
- Hold **Shift** and press arrow keys to move the focused shortcut. Let go of
  **Shift** to place it, or press **Escape** first to cancel. **Enter** and
  **Space** place it too, and **Tab** cancels. A shortcut it lands
  on takes its old place, as when you drag it. It skips cells it can't take, such
  as the ones under Search.
- If the focused shortcut is selected, the whole selection moves with it. Shortcuts
  that make room show no amber dot, unlike when you drag.
- To move Search or Notes, press **Tab** until its three-dot button ⋮ is focused,
  then hold **Shift** and press arrow keys. To reorder profiles, hold **Shift**
  and press **Up** or **Down** on a handle in **Profiles**. To resize Search or Notes, use the **Size** controls in
  its settings.
- A new tab starts with the cursor in the browser's address bar. Press **Tab**, or
  on Windows and Linux **F6**, to move into the page. Once nothing on the page is
  focused, an arrow key goes straight to the grid, to the shortcut you used last
  or else the first. From an empty search box, **Up** and **Down** go to the
  grid too. Press **/** to go back to Search.

### Select several shortcuts

Hold **Cmd+Option** on a Mac, or **Ctrl+Alt** on Windows and Linux. The pointer
becomes a crosshair and every shortcut shows a circle.

- Click shortcuts to add or remove them.
- Drag a box to select the shortcuts it touches. The box replaces the current
  selection; hold **Shift** as well to add to it. A box can start on top of a
  shortcut, and it never selects Search or Notes. When the grid is larger than
  the window, hold the box near the window's edge to scroll the board and
  reach shortcuts that were off-screen. Once a box has started, you can let go
  of the keys; the box ends when you let go of the mouse.
- On a focused shortcut, press **Cmd+Option+Enter** (**Ctrl+Alt+Enter**) to
  add or remove it.

Let go of the keys and the selection stays, shown by a filled check, and a bar
at the bottom shows how many are selected. Then:

- Drag any selected shortcut to move them together. The group keeps its shape.
  Shortcuts it lands on swap into the cells the group left, and nothing else
  moves. A drop that would put any of them off the grid or on Search or Notes
  snaps back. When the group pushed other shortcuts aside, select **Undo** to
  put everything back; a move into empty cells is undone by dragging back.
- Select **Open** in the bar to open them all in background tabs, right after
  Lia's tab, in order from top to bottom and left to right. Lia stays in front
  and the selection stays. With more than 10 selected, Lia asks first. If the
  browser cannot open a tab, Lia stops there, keeps the tabs that opened, and
  says how many did. Hold **Shift** as you select **Open** to open them all
  in one new window instead.
- Press **Delete** or **Backspace**, or select **Delete** in the bar, to delete
  them all. On Windows and Linux, let go of **Ctrl+Alt**, then press
  **Delete**. One **Undo** restores every one.
- Select **Copy to** in the bar to copy them all into another profile.
- Press **Cmd+C** (**Ctrl+C**) to copy them; see [Copy and paste
  shortcuts](#copy-and-paste-shortcuts).
- Press **Escape** or click empty space to end the selection. Clicking empty
  space also works while you hold the keys, unless you hold **Shift** too.
  Without the keys, clicking a shortcut ends the selection and opens the
  shortcut as usual. Switching profiles also ends it.

### Copy shortcuts to another profile

With profiles on and more than one profile, **Copy to** appears next to
**Duplicate** in the shortcut editor and next to **Delete** in the selection
bar. It lists your other profiles in the order of the profile menu. A profile
whose saved data Lia cannot read is listed but cannot be chosen.

- Each copy keeps the name, URL, icon, and monogram color, characters, and
  Fill, including an uploaded icon. Search and Notes are never copied.
- Copies go into the other profile's first empty cells, left to right and top
  to bottom, in the order the shortcuts appear here. Nothing already in that
  profile moves.
- A shortcut whose URL the other profile already has is skipped, and the
  notification says how many were.
- When the other profile has too few empty cells, nothing is copied and the
  notification says how many would fit.

The profile you are viewing does not change, and a selection stays selected.
There is no Undo for a copy; delete the copies in the other profile instead.

### Copy and paste shortcuts

With shortcuts selected, press **Cmd+C** on a Mac or **Ctrl+C** on Windows and
Linux. Their URLs go on the clipboard, one per line, so you can paste them into
any app, and a notification says how many were copied.

Press **Cmd+V** (**Ctrl+V**) anywhere on the page outside a text field to paste
into the open profile. You can switch profiles, or use another Lia tab or
window, first.

- Shortcuts copied in Lia keep their names, icons, and monogram colors,
  characters, and Fill. After you delete the original of a shortcut with an
  uploaded icon, Lia soon removes that icon, and a later paste uses the site's
  favicon instead.
- Links copied from anywhere else, one per line, become shortcuts the way
  **Add multiple shortcuts** adds them, and take their page titles the same
  way. A line can be a full `http://` or
  `https://` URL or a bare address such as `example.com`. If any line is not a
  link, nothing is pasted.
- Pasted shortcuts go into the first empty cells, left to right and top to
  bottom. Nothing already on the grid moves.
- A shortcut whose URL the profile already has is skipped, and the notification
  says how many were.
- When there are too few empty cells, nothing is pasted and the notification
  says how many would fit.

Lia keeps its copy of the names and icons until you copy something else or quit
the browser. Pasting does not select the new shortcuts or end a selection, and
there is no Undo for a paste. In Search, Notes, and every other text field,
copy and paste work on text as usual.

## Search the web or chat with AI

Every new profile starts with a search bar five cells wide, centered in its grid. Enter a
query and submit it to search with your selected engine. The default,
**Browser default**, uses the engine set in your browser's own settings, as the
address bar does, so the bar reads "Search the web" without naming it. The
search bar can also use DuckDuckGo, Google, Brave Search, Bing, Startpage,
Kagi, or Yandex.

Pressing Tab from the browser enters Lia at the search input, then moves through
the search controls, a visible Notes widget, the control bar, and the grid. The
grid takes two stops: the shortcut you used last, or else the first, and its
details button. Arrow keys go to the other shortcuts (see [Use the grid from the
keyboard](#use-the-grid-from-the-keyboard)). When the search bar is hidden, keyboard navigation begins at Notes when
visible, otherwise at the control bar.

Press **/** from the idle page to focus the visible search input without
entering the slash. Lia leaves the shortcut inactive while typing, dragging,
using a menu or dialog, or when the search bar is hidden. Browser and operating
system shortcuts continue to take precedence.

Use the two buttons at the left of the bar to switch between web search and
chatbot mode. Chatbot mode can send the prompt to ChatGPT, Claude, Grok, or
Perplexity. Switching modes preserves the text in the input and does not contact
either provider.

Each profile can also retain one custom search engine and one custom chatbot.
Choose **Custom search engine…** or **Custom chatbot…** in the search-bar
settings, then enter an HTTPS URL containing `%s` where the encoded query or
prompt should appear. For example:

```text
https://example.com/search?q=%s
```

Lia suggests a name from the URL's main hostname label; edit it if the service
uses another name. Custom URLs cannot contain embedded usernames or passwords.
The template is stored in the profile and included in exports. Lia validates its format locally and does not
visit it during setup.

The selected provider may require sign-in or place the prompt in a composer
for you to review and send. Account requirements and URL behavior can change
independently of Lia.

Select the active magnifying-glass or AI button again to open its quick
provider menu. Choosing an item changes that profile's regular provider; it
does not submit or discard the current draft. The choice is retained after
reload. A configured custom provider also appears in the corresponding quick
menu, while creating or editing one remains in Search settings.

Select the search bar's three-dot button ⋮ to open its settings. The same
button is its drag handle:

- click or keyboard-activate it to choose the search engine and chatbot service,
  or to change its width;
- drag it to move the complete search bar;
- use the glowing preview to see whether its current destination is valid;
- when a valid destination covers shortcuts, Lia moves those shortcuts into
  the cells the search bar just vacated, in the same arrangement. Before the
  drop, those shortcuts already sit in their new cells with the amber moved dot.

The search bar occupies one row of cells, five by default. Shortcuts cannot be
placed inside it. Lia rejects a grid size that cannot hold both the bar and
every shortcut, or that has fewer than four columns while the bar is visible.
A narrower grid makes a wide bar narrower to fit.

Use **Widgets → Search** to hide or restore it. Hiding the bar frees
its cells but retains its mode, both
providers, width, and last position. If shortcuts later occupy
that position, Lia moves them to available cells when the bar is restored.
**Restore defaults** in the search settings modal selects Browser default, ChatGPT,
and a width of five cells without changing between search and chat, hiding the
bar, or erasing either retained custom definition. If Notes is in the way, it slides aside; if it
can't, the width stays as it is. The change applies when you select **Save**.

Press Enter or select the arrow button to open a search or prompt in the
current tab. Press Cmd+Enter on macOS or Ctrl+Enter on Windows/Linux, or
Cmd/Ctrl-click or middle-click the arrow, to open it in a background tab right
after Lia, behind any searches you opened that way, and keep Lia and your draft
available. The arrow appears once you type.

Lia does not request suggestions or save search queries. A query is sent only
when it is submitted, at which point the selected search or chatbot provider
receives it. With Browser default, Lia hands the query to the browser, which
sends it to its own engine. That search works with online features off; chat
and every other engine need them on, and ask for them when you submit.

Gemini, DeepSeek, and Kimi are not built-in options. A service can be used as a
custom chatbot only when it supports a standalone HTTPS prompt-passthrough URL.
Lia does not use provider APIs, API keys, automatic account access, or
provider-specific automation.

## Notes

Open **Widgets** from the control bar and enable **Notes** to add a plain-text
note, three cells square, to the active profile. Notes starts off in every new
profile. Text saves automatically after a short pause and when focus leaves the
note; hiding Notes retains its text, color, text size, size, and position. Lia retries a
temporary save failure once automatically. If saving still fails, the draft stays visible
with **Not saved** and a **Retry** button. Keep the tab open until the save
succeeds, or copy the text before reloading.

Use the Notes three-dot button ⋮ to open its settings or drag the complete widget.
Choose **Auto** to match the search bar in every theme and style. Choose
**Yellow** for a pale butter yellow, warmer in dark themes, or
**Custom** to pick a fixed solid color. Yellow and Custom stay solid in both
styles. Switching backgrounds keeps your custom color available.

Under **Text**, pick one of four sizes, each shown as an **Aa** drawn at that
size: Small, Default, Large, and Extra large. Small fits more on a small note,
and the larger sizes fill a big one. While Notes settings is open, the note
stays sharp above the dimmed board, so each background and text size shows on
the note itself before you save. **Cancel** or **Esc** puts back the saved
choice. Each profile's Notes keeps its own text size.

**Restore defaults** in Notes settings selects **Auto**, the Default text size,
and a size of three cells square without hiding Notes, changing its text, or
erasing your custom color. If Search is in the way, it slides aside; if it
can't, or the grid has no room, the size stays as it is and the line under
**Size** says why. The change applies when you select **Save**.

Search and Notes cannot overlap. Dragging one never moves the other; only a
resize can slide it aside (see below). A valid widget move may relocate only
shortcuts covered by that widget into cells it vacated, and those shortcuts
keep their arrangement. Turning a widget on, resizing it, or shrinking the grid
moves them to the nearest empty cells instead. Lia rejects a move or grid size that
cannot preserve all visible widgets and shortcuts. On a short grid, a Search
bar on a middle row can leave no room for Notes at its size. Lia then names
Search and suggests moving it. Notes text stays in local profile storage and is
never part of online features.

## Resize Search and Notes

Drag an edge or a corner of Notes, or either round end of Search, to resize it.
The pointer turns into a resize arrow on the edge; drag, and the widget
grows or shrinks a cell at a time while its other edges stay put. A label shows
the size, such as **4 × 3** or **Width 6**, and how many shortcuts will move.
Shortcuts in the way slide to the nearest empty cells with the amber dot.
The edge stops at the grid edge and at the smallest size. If it reaches the
other widget, that widget moves out of the way without changing size: it slides
along with the edge, and when it reaches the grid edge it moves to the nearest
place with room, counting each shortcut it would move as one more cell of
distance. Drag back and it follows you back. Its outline lights up while it's
moved, and the label names it. Only when the other widget has no
place to go does the edge stop at it, in red. Let go to keep the
size, or press **Esc** first to put everything back, including the other
widget. Nothing is drawn on the
edges, so the board looks the same as before until you drag one.

You can also open a widget's settings from its three-dot button ⋮ and use **Size**. Notes has
**Width** and **Height**, from 2×2 up to the size of the grid. Search has
**Width**, from four cells up to the full row. Each press shows the new size
on the board behind the dialog, with any shortcuts that would move already in
their new cells and marked with the amber dot. **Save** keeps it; **Cancel**
puts everything back. The buttons work from the keyboard too.

Notes grows right and down, and Search grows evenly on both sides. A widget
first grows into completely empty rows or columns beside it, so it moves no
shortcut it doesn't have to. If the grid
edge or the other widget is in the way, the widget grows the other way. If it
has nowhere else to grow, the other widget slides straight out of the way, in
the direction the widget grows when there is room, and the board shows it in
its new place. Shortcuts the widgets cover move to the nearest empty cells, and
the dialog says what will move. A
button is unavailable when the next size would go past the grid edge, need
more empty cells than the grid has, or need the other widget to slide off the
grid; the line under the buttons says which.

If you make the grid smaller than a widget, the widget shrinks to fit and keeps
that smaller size.

When moving or resizing a widget also moves shortcuts or the other widget, a
notification offers **Undo** for five seconds. Undo puts everything back as
long as nothing else in the layout changed since.

## Customize appearance

Open **Settings**:

- Under the first heading, which names the active profile when profiles are
  on (for example **Personal | Settings**) and reads **Profile | Settings**
  otherwise, choose the **Theme** (Auto follows the browser or
  operating system appearance) and **Style** in that order, then pick
  the background type, set icon size, toggle shortcut labels, set label size,
  and choose the label color; the same section also covers grid dimensions.
  Search visibility is controlled separately under **Widgets → Search**.
  Theme and appearance carry per profile.
- Under **System | Settings**, enable profiles, toggle control-bar
  **auto-hide**, place the control bar along the top, right, bottom, or left
  edge, open the import or export tools, and open **Help**. These
  preferences apply across profiles; the control bar defaults to the right
  edge, and auto-hide defaults off.

Control-bar menus fit beside the bar in narrow or zoomed windows. Settings
options stack when the menu narrows, and long menus scroll. Select the menu's
control-bar button again or press Escape to close it. With auto-hide enabled,
the bar hides when Lia loses window focus unless one of its menus is open. Moving the pointer
near the bar's position reveals it even while the browser address bar has focus.
Hovering the bar keeps it open. The bar stays hidden while you drag a shortcut
or widget.

**Style** is stored per profile and controls the translucency of Lia's
control bar, flyout menus, search bar, Notes with an **Auto** background, and
dialogs. **Opaque** (the default) uses a solid fill for sharper legibility. **Glass** lets the background show through a tinted, blurred surface
in both light and dark themes. Onboarding's quick start offers the same Style
choice beneath its theme picker. Because the setting travels with each profile, one profile can stay Glass while
another is Opaque.

**Theme** is stored per profile. **Auto** (the default) follows the browser or
operating system appearance, while **Light** and **Dark** pin a profile to one
palette regardless of the system scheme. Because the setting travels with each
profile, one profile can stay light for daytime work while another defaults to
dark. The theme is exported and imported with each profile.

**Label color** is stored per profile. For a solid background, **Automatic**
chooses whichever of Lia's near-white and near-black label colors has greater
contrast. For an image it makes the same choice from the representative color
Lia derives locally from the image. On gradient backgrounds, and on images Lia
could not sample, it follows the profile's effective theme: light text in a dark
theme and dark text in a light theme. Because an image can contain both light and
dark areas, **White**, **Black**, and **Custom** remain available as manual
overrides. Lia retains the custom color when another mode is selected.
The first time **Custom** is selected, it starts with the label color currently
on screen instead of changing the label unexpectedly.

**Gradient** offers seven color presets under **Colors**. Each preset has a
light and a dark version that follows the profile's theme. **Default** is
Lia's original gradient.

An **Image** background uses the same field as shortcut icons: type or paste
an HTTP(S) image URL, or paste, drop, or choose an image from your device. Lia
remembers an image URL when you switch to another background type. Select the
field's **×** to clear the image, including that remembered URL; the page then
shows a plain theme color until you add another image.

Gradient and Solid color each have a **Pattern** setting. Each background type
remembers its own selection within the profile. Choose **None** to remove it.
Available patterns are Grid, Dots, Horizontal stripes, Vertical stripes,
Diagonal stripes, Diamonds, Triangles, Rings, and Starfield. Rings circle the
middle of the window. Starfield scatters white stars of a few sizes, a few
with a soft glow, and draws them brighter in light themes.
Image backgrounds do not use patterns.

Image backgrounds are validated before display. A failure or
cache warning appears in Background settings. After Lia has validated an image
background, new tabs use a representative color from that image while the
complete profile is restored, reducing the contrast before the atomic render.
Uploaded and fallback shortcut icons are decode-warmed with the rest of the
grid so the complete tile set appears at once.

## Use profiles

Turn on **Enable profiles** in Settings to show the profile switcher. This
changes the visibility of the switcher; it does not delete existing profiles.

Each profile has its own shortcuts, search bar configuration, Notes content and
color, grid, icon and label settings, and background. The profile menu can:

- switch profiles;
- add a blank profile;
- rename a profile;
- duplicate a profile and its settings;
- drag a profile by its handle into a new order (**Esc**, or letting go well away from
  the menu, puts it back);
- delete a profile after confirmation.

A new profile has no name of its own yet, so it shows its place in the list, such
as **Profile 3**, and the number changes when you add, delete, or reorder
profiles. Rename it to give it a name that stays. Save the field empty to leave it
unnamed.

A duplicate is named after the original: "Work copy", then "Work copy 2".

Lia supports one to five profiles and will not delete the last profile.
Switches wait for the destination's stored images to be ready, then replace the
complete view at once.

To switch profiles from the keyboard, press **⌥1** to **⌥5** (**Alt+1** to
**Alt+5** on Windows and Linux). Each number selects the profile at that
position in the profile menu. The keys work whenever profiles are on, except
while you type or while a dialog is open. Operating system or browser shortcuts
take precedence if a key combination is reserved.

## Back up and move data

Open **Settings → Import or export**.

The dialog has two rows, each with **Import** and **Export**:

- **Everything → Export** downloads every profile and indicates which profile
  is active.
- **Everything → Import** checks the file, then asks before replacing all
  existing Lia profiles, shortcuts, Notes text, settings, and uploaded images.
  It shows how many profiles and shortcuts you have now and how many the file
  holds. **Export first** saves your current configuration before you decide.
- **One profile → Export** downloads only the active profile.
- **One profile → Import** adds a copy with new internal IDs and a unique name.
  It does not replace the existing configuration.

Exports use Lia JSON format version 2. Uploaded images are embedded once in a
top-level asset table even if several shortcuts share one. Cached copies of
remote images are not exported because they can be downloaded again.

Exports wait for pending profile saves and save the current Notes draft first.
If Notes cannot save, the export stops and the draft stays available to retry.
Duplicating the active profile also saves its latest Notes draft first.

In the installed extension, changes in another Lia tab can invalidate a pending
save, even when you are viewing different profiles. Lia reports a conflict and
refreshes from storage. Retry your change after the refresh; unsaved Notes remain
available. Configuration imports also stop on a conflict without replacing the
existing configuration. Select the file again after synchronization to retry.

Keep exports private: they contain your shortcut URLs, profile names,
preferences, and uploaded images. A full configuration import cannot be undone,
so select **Export first** when Lia asks, unless you already have a backup.

## Help and keyboard shortcuts

Press **?** on the page, outside text fields, dialogs, open menus, and drags,
or select **Settings → Help**, to see the list below in Lia.
The list there shows your platform's keys.
It leaves out Search while it is hidden, Search and Notes gestures while both
are hidden, and profile switching while profiles are off.

### Anywhere on the page

| Action | Mac | Windows and Linux |
| --- | --- | --- |
| Open Help | ? | ? |
| Focus Search | / | / |
| Undo the last change | Cmd+Z | Ctrl+Z |
| Paste links as shortcuts | Cmd+V | Ctrl+V |
| Switch profiles | Option+1 to Option+5 | Alt+1 to Alt+5 |
| Cancel a move, or close a menu or notification | Esc | Esc |

### Select shortcuts

| Action | Mac | Windows and Linux |
| --- | --- | --- |
| Select or deselect one | Cmd+Option + click | Ctrl+Alt + click |
| Select with a box | Cmd+Option + drag | Ctrl+Alt + drag |
| Add a box to the selection | Cmd+Option+Shift + drag | Ctrl+Alt+Shift + drag |
| Select the focused shortcut | Cmd+Option+Enter | Ctrl+Alt+Enter |
| Move them | Drag one, or Shift + arrow keys | Drag one, or Shift + arrow keys |
| Copy their links | Cmd+C | Ctrl+C |
| Delete them | Delete | Delete or Backspace. Let go of Ctrl+Alt, then press Delete. |
| Open them in a new window | Shift + click Open | Shift + click Open |
| End the selection | Esc | Esc |
| Same, with the mouse | Click empty space | Click empty space |

### Mouse

| Action | How |
| --- | --- |
| Add a link | Drop it on an empty cell |
| Add the page you're on | Right-click it, then Add page to Lia |
| Move a shortcut | Drag it to an empty cell |
| Swap two shortcuts | Drag one onto the other |
| Move Search or Notes | Drag its three-dot button ⋮ |
| Resize Search or Notes | Drag an edge |
| Pan a large grid | Drag empty space |

### Keyboard

| Action | Mac | Windows and Linux |
| --- | --- | --- |
| Go to a shortcut | Arrow keys | Arrow keys |
| Go to the first or last in a row | Home or End | Home or End |
| Open its details | Tab, then Enter | Tab, then Enter |
| Move it | Shift + arrow keys, then let go | Shift + arrow keys, then let go |
| Move a widget | Same, from its button ⋮ | Same, from its button ⋮ |
| Reorder profiles | Shift + ↑ or ↓ on a handle | Shift + ↑ or ↓ on a handle |

### Search

| Action | Mac | Windows and Linux |
| --- | --- | --- |
| Search in this tab | Enter | Enter |
| Search in a background tab | Cmd+Enter | Ctrl+Enter |
| Same, from the arrow | Cmd + click, or middle-click | Ctrl + click, or middle-click |

## Supported images and limits

Local and remote icons support static PNG, JPEG, WebP, and ICO. Local
icons may be normalized to fit storage limits. Backgrounds support static PNG,
JPEG, and WebP. Lia retains the original background, unless a local image is
over 10 MB, in which case Lia saves a full-resolution compressed copy instead.
Lia may also generate a disposable display-sized copy to make later new tabs
faster. Animated PNG and
WebP, plus GIF, AVIF, and SVG, are not supported.

For the exact byte, pixel, profile, cache, and transfer ceilings, see
[data and privacy](DATA_AND_PRIVACY.md#enforced-limits).

## Troubleshooting

### A shortcut or background does not load

Check that its URL is reachable over HTTP or HTTPS and points directly to a
supported image. Remote servers can reject cross-origin requests or return an
HTML error page instead of an image. Lia retains the last valid cached remote
icon when refresh fails; backgrounds report the failure in Settings.

### The grid is full

Increase rows or columns in Settings, or delete an existing shortcut. The
**Add page to Lia** context-menu item stays greyed out until a cell is free.

### Changes are not saved

Reload the new tab. If Lia reports that browser storage is unavailable, check
that the extension remains enabled and that the browser profile can store local
extension data. Export a configuration backup before troubleshooting or
reinstalling.

### A local source preview behaves differently

Opening `newtab.html` directly can exercise part of the interface using a
`localStorage` fallback, but it does not reproduce extension permissions,
context menus, extension storage events, or the full browser lifecycle. Load
the unpacked extension for authoritative testing.
