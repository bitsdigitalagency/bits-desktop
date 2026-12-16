# BITS Corporate — desktop app (Mac & Windows)

A thin Electron shell around the live web app (https://bitscorporate.com).
Web deploys reach desktop users instantly; the shell only needs a new
release when *this* folder changes.

## What the shell adds
- Native notifications for messages and mentions (click → opens the chat)
- Unread badge on the Dock / taskbar
- `bits://` deep links (e.g. `bits://messages?c=<id>`)
- Mac menu with shortcuts: ⌘1 Dashboard, ⌘2 Messages, ⌘3 Clients,
  ⌘4 Calendar, ⌘5 Invoices, ⌘, Settings, ⌘[ / ⌘] back/forward
- Remembers window size; "Open at Login"; closing the window keeps it in the Dock
- Google / Microsoft / Meta sign-in popups work inside the app; every other
  link opens in your default browser
- Offline screen that retries by itself
- Auto-update from GitHub Releases

## Run it
```bash
npm install
npm start          # against https://bitscorporate.com
npm run dev        # against the local web app on :5173
npm run check      # syntax + routing tests
```

## Build an installer
```bash
npm run dist:mac:unsigned   # dist/BITS-Corporate-<v>.dmg (unsigned: right-click → Open the first time)
npm run dist:mac            # signed + notarized (needs the Apple env vars below)
npm run dist:win            # dist/BITS-Corporate-Setup-<v>.exe
```

## Release (auto-update)
1. Create the GitHub repo `bitsdigitalagency/bits-desktop` and push this folder.
2. Bump `version` in package.json, commit, then `git tag v1.0.1 && git push --tags`.
3. `.github/workflows/release.yml` builds Mac + Windows and publishes a GitHub Release.
   Installed apps check every 6 hours and offer "Restart to update".

### Signing (Apple Developer account, $99/yr)
Add these repo secrets: `MAC_CERT_P12_BASE64` (Developer ID Application
certificate, base64), `MAC_CERT_PASSWORD`, `APPLE_ID`,
`APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`. Without them the workflow
publishes an unsigned Mac build (macOS warns on first open, and Mac
auto-update needs a signed app).
