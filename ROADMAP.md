# Lia roadmap

This file records product ideas, not commitments or current functionality. For
shipped behavior, use the [user guide](docs/USER_GUIDE.md) and the code.

## Nearer-term candidates

- Add a first-run onboarding experience.
- Let future onboarding offer a preferred search engine instead of assuming
  the current DuckDuckGo default is permanent.
- Improve shortcut-label contrast on light and image backgrounds.
- Unify the visual language across controls and dialogs.
- Make control-bar auto-hiding optional.

## Larger features to explore

- Add a keyboard-accessible hot bar.
- Add keyboard shortcuts for profile switching.
- Add shortcut folders.
- Add optional cloud synchronization.
- Explore launching web-based LLM tools from the search bar without requiring
  API credentials.
- If Lia gains additional widgets, replace the current System toggle used to
  restore search with a unified, canvas-oriented widget add flow.

## Low-priority or speculative

- Evaluate opt-in support for local files, browser-internal pages, application
  deep links, or custom protocols through appropriate browser APIs.
- Explore minimal widget support.
- Explore optional LLM API integrations.

Any proposal that adds permissions, host access, remote services, executable
dependencies, or synced user data needs a privacy and threat-model review before
implementation. Move an item out of this roadmap when it ships, and update the
user and architecture documentation in the same change.
