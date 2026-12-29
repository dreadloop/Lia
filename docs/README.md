# Lia documentation

The documentation is organized by task instead of duplicating one large
description everywhere.

| Document | Purpose |
| --- | --- |
| [Project README](../README.md) | Project overview, installation, and entry points |
| [User guide](USER_GUIDE.md) | Day-to-day use, customization, profiles, and backups |
| [Architecture](ARCHITECTURE.md) | Runtime design, data flows, and invariants |
| [Data and privacy](DATA_AND_PRIVACY.md) | Stored data, network requests, permissions, formats, and limits |
| [Development](DEVELOPMENT.md) | Local workflow, testing, manual QA, and releases |
| [Regression checklist](REGRESSION_CHECKLIST.md) | What to verify for each area a change touches |
| [Chrome Web Store](CHROME_WEB_STORE.md) | Optional future store submission guidance |
| [Privacy policy](PRIVACY.md) | User-facing privacy policy |
| [Contributing](../CONTRIBUTING.md) | How to report bugs, suggest ideas, and send code |
| [Support](../SUPPORT.md) | Safe support-reporting guidance |
| [Security policy](../SECURITY.md) | Private vulnerability-reporting guidance |
| [License](../LICENSE) | MIT license and copyright notice |
| [Agent guide](../AGENTS.md) | Constraints and change workflow for coding agents |
| [Changelog](../CHANGELOG.md) | Release history and unreleased changes |

## Documentation authority

The implementation and browser manifest are the source of truth for current
behavior. Tests capture selected invariants; documentation explains intent and
operation. Product ideas are not evidence that a feature exists.

When behavior changes, update the smallest relevant set:

- User-visible workflow or constraint: `README.md` and/or `USER_GUIDE.md`.
- Runtime mechanism: `ARCHITECTURE.md`, the single detailed home for how each
  invariant is enforced.
- Invariant: a short outcome rule in `AGENTS.md` that links to its
  `ARCHITECTURE.md` section.
- Storage key, format, limit, permission, or network request:
  `DATA_AND_PRIVACY.md`.
- Development command, validation, or release process: `DEVELOPMENT.md`.

Avoid copying exhaustive limit tables or architecture prose into multiple
documents. Link to the authoritative section instead. `DEVELOPMENT.md` and
`DATA_AND_PRIVACY.md` state a rule in one line and link to its mechanism.
