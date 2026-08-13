# Chrome Web Store Submission

Use this document to complete the Privacy practices dashboard and store
listing. Recheck the final package and current dashboard wording before every
submission.

## Single purpose

**Single-purpose description:** Lia replaces the browser's new-tab page with a
customizable, locally stored grid of shortcuts, optional search and chat
launchers, backgrounds, and profiles.

## Permission justifications

| Permission | Copy-ready justification |
| --- | --- |
| `storage` | Stores shortcuts, profiles, preferences, durable uploaded assets, pending context-menu additions, and bounded cache metadata in the browser profile. |
| `unlimitedStorage` | Keeps user-selected images and configuration durable beyond the browser's small default extension-storage quota. Lia separately enforces size limits. |
| `contextMenus` | Provides the user-invoked “Add page to Lia” page context-menu action. |
| `http://*/*`, `https://*/*` | After affirmative consent, retrieves requested shortcut titles and remote raster images from arbitrary saved HTTP(S) destinations. It does not read browsing history or inspect open tabs. |

**Remote code:** No. Lia packages and executes all JavaScript locally. It does
not download or execute remote code, WebAssembly, or remotely hosted scripts.

## Data and connected-feature disclosure

**Prominent-disclosure summary:** Lia stores its configuration locally. With
connected features enabled, it sends a shortcut URL to that site for title
lookup, an origin to Google's favicon service, an image URL to its host, or a
submitted query or prompt to the selected provider. Lia has no collection
server, analytics, advertising, or tracking. Users can choose local-only mode
and change the choice later.

Dashboard classification should disclose **website content** because Lia can
process user-entered shortcut URLs, labels, provider templates, and uploaded
images. Disclose **user activity** if the live dashboard places submitted
search or chat text in that category. Lia does not collect personally
identifiable, health, financial, authentication, personal-communication,
location, or browsing-history data. Reconcile labels against the live dashboard.

**Limited Use certification:** Check the certification. Copy: “Lia's use and
transfer of information complies with the Chrome Web Store User Data Policy,
including its Limited Use requirements.”

**Privacy policy URL:** Publish `docs/PRIVACY.md` through GitHub Pages and enter
the anonymously reachable project URL ending in `/privacy/`. Do not submit
while this field is a placeholder or returns an error.

## Listing disclosure

> Lia works locally by default. Optional connected features retrieve requested
> page titles and images and open submitted searches or chats with your chosen
> provider. Lia has no accounts, analytics, advertising, tracking, or
> collection server. You choose whether to enable these features and can turn
> them off at any time.

## Manual publication record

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
