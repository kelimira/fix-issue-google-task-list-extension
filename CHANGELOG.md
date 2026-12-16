# Changelog

All notable changes to this project are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.0] - 2026-12-16

First release of Google Tasks Quick Access, a Chrome and Edge (Manifest V3) toolbar popup for Google Tasks.

### Added

- Sign in with Google (OAuth implicit flow, `https://www.googleapis.com/auth/tasks` scope only). The consent window is run by a service worker, so sign-in completes even when the popup closes.
- Open-task list for the selected Google task list, sorted in Google Tasks order, with UTC-correct due dates.
- List selector. The last chosen list is remembered. A deleted list falls back to the first list silently.
- Complete and reopen tasks with optimistic updates and rollback on failure.
- "Show completed" filter, with the ability to reopen completed tasks.
- Quick add: titles of 1 to 1024 characters, added at once and confirmed by the server.
- Sign out, which revokes the token with Google and clears local preferences.
- Loading, empty, error (with Retry) and offline states. A "Showing first 500" notice for longer lists.
- Build-time configuration through `VITE_GOOGLE_CLIENT_ID`, a runtime setup message when it is missing, and `npm run build:release`, which refuses to build with an empty, placeholder or malformed client ID.
- Unit tests (Vitest, 116 tests, 98.9% statement coverage) and end-to-end tests (Playwright, 11 tests with a stubbed `chrome` API).

### Security

- Token stored only in `chrome.storage.session`. It is never written to synced storage, the console or a URL.
- Strict extension CSP with `connect-src` limited to the two Google origins and `object-src 'none'`.
- OAuth `state` is 128 random bits and single-use. The redirect is checked for origin, token location (fragment only), token type, lifetime and exact scope.
- Titles are rendered as text only. No `innerHTML` is used.
- Least-privilege permissions: `identity` and `storage`, plus two host permissions.
