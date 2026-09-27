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
| [Chrome Web Store](CHROME_WEB_STORE.md) | Listing copy, disclosures, packaging, and submission checklist |
| [Privacy policy](PRIVACY.md) | Publication-ready user-facing privacy policy source |
| [Support](../SUPPORT.md) | Safe support-reporting guidance |
| [Security policy](../SECURITY.md) | Private vulnerability-reporting guidance |
| [Agent guide](../AGENTS.md) | Constraints and change checklist for coding agents |
| [Changelog](../CHANGELOG.md) | Shipped changes |
| [Audit review](AUDIT_REVIEW.md) | Verified audit findings and remediation |
| [Roadmap](../ROADMAP.md) | Unshipped ideas only |

## Documentation authority

The implementation and browser manifest are the source of truth for current
behavior. Tests capture selected invariants; documentation explains intent and
operation; the roadmap is never evidence that a feature exists.

When behavior changes, update the smallest relevant set:

- User-visible workflow or constraint: `README.md` and/or `USER_GUIDE.md`.
- Runtime responsibility or invariant: `ARCHITECTURE.md` and `AGENTS.md`.
- Storage key, format, limit, permission, or network request:
  `DATA_AND_PRIVACY.md`.
- Development command, validation, or release process: `DEVELOPMENT.md`.
- Product idea ships or is abandoned: `ROADMAP.md`.

Avoid copying exhaustive limit tables or architecture prose into multiple
documents. Link to the authoritative page instead.
