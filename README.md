# Google Tasks Quick Access

Chrome and Edge (Manifest V3) toolbar popup for Google Tasks: see your tasks, check them off, and add new ones.

## Documentation

- [User guide](docs/USER-GUIDE.md): signing in, daily use, and troubleshooting.
- [Tutorial](TUTORIAL.md): architecture, design decisions, source layout, lab, and how to extend it.
- [Changelog](CHANGELOG.md).

## Setup

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable the **Google Tasks API**.
2. Configure the OAuth consent screen and add the scope `https://www.googleapis.com/auth/tasks`.
3. Create an OAuth client of type **Web application**.
4. Build once, load the extension, and copy its redirect URL (see below). Add it under **Authorized redirect URIs**:
   `https://<extension-id>.chromiumapp.org/`
   The id changes per machine unless you set a stable `key` in `public/manifest.json`.
5. Put the client id in `.env.local` (see `.env.example`):
   ```
   VITE_GOOGLE_CLIENT_ID=<id>.apps.googleusercontent.com
   ```

## Build and load

```
npm install
npm run build            # dev build; works with the placeholder client id
npm run build:release    # fails if VITE_GOOGLE_CLIENT_ID is empty, placeholder or malformed
```

Load `dist/` as an unpacked extension at `chrome://extensions` or `edge://extensions` (enable Developer mode). Until a valid client id is built in, the popup shows a setup message and the Sign-in button stays disabled.

The OAuth window runs in a small service worker (`src/background.ts`), because the popup closes when the consent window takes focus. Sign-in completes even then; reopen the popup to see your tasks.

## Behavior notes

- The access token lives only in `chrome.storage.session` (cleared when the browser closes). Sign out revokes it and clears preferences.
- No offline queue: failed changes roll back and show an error.
- The first 500 tasks of a list are shown; a pill notes truncation.

## Test

```
npm test -- --coverage   # Vitest unit tests (coverage threshold 80%)
npm run test:e2e         # Playwright; builds and serves the popup with a stubbed chrome.* API
```

E2E writes screenshots to `qa/screenshots/`. Manual check (not CI): load unpacked in Chrome and Edge with a real client and confirm sign-in completes while the popup closes during consent, and that `chrome.identity.getRedirectURL()` matches the registered redirect URI.
