# Chrome Web Store submission

This is optional guidance for a future store release. A GitHub source backup
does not require a store listing, promotional assets, or a hosted privacy
policy. See [GitHub preparation](DEVELOPMENT.md#github-preparation) first.

Use this document to complete the Privacy practices dashboard and store
listing. Recheck the final package and current dashboard wording before every
submission.

## Local release package

Run the complete automated gate:

```sh
npm run release:check
```

This runs the syntax, unit, installed-extension, coverage, and release-package
checks, then creates and verifies `dist/lia-<manifest-version>.zip`. The manifest
is at the archive root, and the archive contains only the explicit file allowlist
maintained in `scripts/package-release.cjs`, including the MIT license notice.
Verification checks source-byte parity and rejects ZIP comments and extra
metadata fields. Validation checks page references and literal `importScripts`
dependencies in the background worker and its imported scripts. To rebuild
without rerunning the test suites, use `npm run release:package`; to re-inspect
the existing archive, use `npm run release:verify`.

Run `npm audit` separately while online before release. Registry availability
must not determine whether the deterministic local gate succeeds.

## Single purpose

**Single-purpose description:** Lia replaces the browser's new-tab page with a
customizable, locally stored grid of shortcuts with optional Notes, search and
chat launchers, backgrounds, and profiles.

## Permission justifications

| Permission | Copy-ready justification |
| --- | --- |
| `storage` | Stores shortcuts, profiles, preferences, durable uploaded assets, pending context-menu additions, and bounded cache metadata in the browser profile. |
| `unlimitedStorage` | Keeps user-selected images and configuration durable beyond the browser's small default extension-storage quota. Lia separately enforces size limits. |
| `contextMenus` | Provides the user-invoked “Add page to Lia” page context-menu action. |
| `search` | The new-tab search bar defaults to the user's own browser search settings: a submitted query goes to `chrome.search.query`, which searches with the browser's default engine. |
| `http://*/*`, `https://*/*` | After affirmative consent, retrieves requested shortcut titles and remote raster images from arbitrary saved HTTP(S) destinations. It does not read browsing history or inspect open tabs. |

**Remote code:** No. Lia packages and executes all JavaScript locally. It does
not download or execute remote code, WebAssembly, or remotely hosted scripts.

## Data disclosure for online features

**Prominent-disclosure summary:** Lia stores its configuration locally. With
online features enabled, it sends a shortcut URL to that site for title
lookup, a hostname to Google's favicon service, an image URL to its host, or a
submitted prompt, or a query for an engine other than Browser default, to the
selected provider. A search with Browser default, the default, goes through
the browser's own search engine and settings, as from the address bar. Title, favicon, icon, and
background requests are sent without cookies or saved credentials. Lia has no
collection server, analytics, advertising, or tracking. Users can choose
local-only mode and change the choice later.

Review the live dashboard's data categories against the packaged behavior.
Lia processes user-entered URLs, labels, provider templates, Notes text, and
uploaded images locally; online features also send the data described
above to the requested services. User-entered text can contain personal or
sensitive information even though Lia has no collection server. Do not assume
that local storage or the absence of analytics exempts that processing from
disclosure. Resolve the dashboard's current definitions before submission;
see the [official user-data FAQ](https://developer.chrome.com/docs/webstore/user_data).

**Limited Use certification:** Check the certification. Copy: “Lia's use and
transfer of information complies with the Chrome Web Store User Data Policy,
including its Limited Use requirements.”

**Privacy policy URL:** Deferred until the public repository exists. Publish
`docs/PRIVACY.md` at an anonymously reachable HTTPS URL, verify it while signed
out, and enter that exact URL. Do not insert a placeholder or submit while the
page is unavailable.

## Listing disclosure

> Lia works locally by default. Its search bar uses your browser's own search
> engine unless you choose another. Optional online features retrieve
> requested page titles and images and open submitted chats, or searches with
> another engine, with your chosen provider. Lia has no accounts, analytics, advertising, tracking, or
> collection server. You choose whether to enable these features and can turn
> them off at any time.

## Manual publication record

- [x] Version metadata aligned at `1.1.1` in the manifest and npm metadata.
- [x] MIT license and local support/security guidance included in the source.
- [x] Allowlisted package generation and archive inspection automated.
- [x] Manifest icon set includes a padded, transparent 128×128 store icon.
- [ ] At least one 1280×800 store screenshot created from the real extension.
- [ ] Required 440×280 promotional tile created without personal data.
- [ ] Exact store archive loaded unpacked and smoke-tested.
- [ ] Packaged manifest declares Chromium 111 as the minimum version, matching
      the public installation and development documentation.
- [ ] Policy page reachable in a signed-out browser.
- [ ] Published policy matches packaged behavior.
- [ ] Permission justifications match `manifest.json`.
- [ ] Remote-code answer is **No**.
- [ ] Data categories reconciled against the live dashboard.
- [ ] Limited Use certification checked.
- [ ] Listing disclosure added.
- [ ] Promotional assets contain no personal data.

Store screenshots, promotional artwork, the hosted privacy endpoint, dashboard
record, upload, and submission are separate from local packaging and GitHub
backup.
