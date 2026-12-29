---
title: Lia privacy policy
permalink: /privacy/
---

# Lia privacy policy

Last updated: December 28, 2026

Lia is a browser new-tab extension. It has no accounts, analytics, advertising,
tracking, or Lia-operated collection server. Profiles, shortcuts, Notes text,
preferences, and uploaded icons and backgrounds are stored locally in the
browser profile.

## Online features

Lia asks before enabling features that contact other services. If enabled, it
may send:

- a shortcut URL to that website to look up its page title;
- a website hostname to Google's favicon service to retrieve a default icon;
- an image URL to its host when the user requests a remote icon or background;
- submitted query or prompt text to a chat provider, or to a search engine other
  than Browser default, selected by the user, by navigating to that provider's
  HTTPS page.

A search with Browser default, Lia's default engine, works without online
features. Lia hands the submitted text to the browser, which searches with the
engine set in the browser's own settings, as it does from the address bar.

These requests are made directly from the browser for the requested feature.
Title, favicon, icon, and background requests are sent without cookies or saved
credentials, so they are not tied to the user's accounts. As a result, images
that need a sign-in do not load, and the title of a page that requires sign-in
may be generic. The receiving service's privacy policy applies. Lia does not
send the shortcut collection, profiles, preferences, or uploaded files with
those requests.
Online features can be disabled at any time in Settings. Disabling them
prevents new requests but does not erase saved URLs or already cached images.

## Retention, deletion, and transfers

Lia retains its data in browser-local extension storage and Cache Storage until
the user changes or deletes it, clears the extension's data, or uninstalls the
extension. Remote-image caches are bounded and disposable. Configuration
exports are created only on request and may contain the user's saved
configuration, Notes text, and embedded uploaded assets. Imports are read and
validated locally after explicit file selection. Replacing the existing
configuration requires a separate confirmation. The choice about online features
is not exported or imported.

## Data use and Limited Use

Lia uses data only to provide its single purpose: a customizable
new-tab page. Lia's use and transfer of information complies with the Chrome
Web Store User Data Policy, including its Limited Use requirements. Lia does
not sell user data, use it for advertising, creditworthiness, or lending, or
transfer it to data brokers. No human reads user data through Lia because Lia
does not operate a service that receives it.

## Contact

Open questions and privacy requests in
[Lia's issue tracker](https://github.com/dreadloop/Lia/issues). Issues are
public. Security-sensitive reports should use the repository's private reporting
channel described in the [security policy](../SECURITY.md). Do not include
private browsing data, configuration exports, uploaded assets, or
undisclosed vulnerabilities in a public issue.
