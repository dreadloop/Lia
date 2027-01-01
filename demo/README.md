# Web demo

Lia running as an ordinary web page, so anyone can try it without installing
anything.

```sh
npm run demo          # build it and open http://localhost:4173/
npm run demo:build    # only write dist/demo, ready for any static host
npm run demo:art      # redraw demo/media after changing art/icons.cjs
```

## How it works

The build copies the files the extension ships and adds nothing to them.
`lia.html` is `newtab.html` with a few tags added, and it runs in a frame that
fills `index.html`. The sample's note says what Lia is, and its Install, Privacy,
and Try shortcuts open dialogs in `index.html`. A change to Lia is in the demo after the next build. Nothing here
goes into the release package.

| File | Purpose |
| --- | --- |
| `extension-shim.js` | Stands in for the `chrome.*` calls Lia makes. Storage goes to the visitor's browser; tabs go to the window frame. |
| `bridge.js` | Lets the page around Lia read its state for the tour. |
| `setup.cjs` | The sample profiles, the page's own shortcuts, and the sites that have a name and an icon. |
| `index.html`, `demo.css`, `demo.js` | The page, its tab strip, the dialogs, Reset, and the phone preview. |
| `tasks.js`, `coach.js` | The tour and the Things to try list, and the bar that guides them. |
| `art/`, `media/` | Original sample icons and wallpaper. No company logos. |

## Keeping it current

- When Lia gains a feature, add a task to `tasks.js`. A task finishes when Lia's
  own state shows that the visitor did it.
- When Lia starts using another `chrome.*` call, add it to `extension-shim.js`.
- `tests/e2e/demo-*.spec.cjs` does every task with a mouse and keyboard, so a
  change to Lia that breaks the demo fails there.

## Rules

- No requests that a visitor would not expect. The demo answers Lia's icon and
  title lookups from `setup.cjs`. Only an image address the visitor enters, or a
  link or search they open, leaves the page. No trackers, fonts, or scripts from
  other sites.
- What a page cannot do (replace the new tab page, add a page from its
  right-click menu) is shown as a labeled animation, not imitated.
