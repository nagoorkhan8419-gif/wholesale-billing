# Building the Android APK

The APK is a **TWA** — a Trusted Web Activity. It contains no application code:
it is a signed wrapper that opens `https://al-leaf.web.app` full-screen using
the phone's own Chrome engine.

That is the whole reason upgrades work the way you wanted. **Shipping a new
version is a `firebase deploy`.** The APK is built once and only needs
rebuilding if the start URL or the signing key changes.

## Before you start

- The site must be live over HTTPS with a valid manifest and real PNG icons.
  Both are already true.
- **JDK 17+** — you have 21 at `/opt/homebrew/opt/openjdk@21`.
- Bubblewrap downloads the Android SDK itself on first run (~500 MB).

## 1. Build it

```bash
export JAVA_HOME=/opt/homebrew/opt/openjdk@21
export PATH="$JAVA_HOME/bin:$PATH"
npx @bubblewrap/cli init --manifest https://al-leaf.web.app/manifest.webmanifest
```

Answers that matter:

| Prompt | Answer |
|---|---|
| Application ID / package | `app.alleaf.twa` |
| App name | Al Leaf |
| Display mode | standalone |
| Signing key | let it create one |

**Guard the keystore it creates, and its password.** Losing it means you can
never ship an update to an already-installed app — every phone would have to
uninstall and reinstall. Back it up somewhere that is not this laptop. It does
not belong in git; `.gitignore` already excludes `*.keystore` and `*.jks`.

```bash
npx @bubblewrap/cli build
```

That produces `app-release-signed.apk`.

## 2. Link the app to the site — do not skip this

Without it the app still works, but shows a browser address bar across the top,
which makes it look like a web page rather than an app.

```bash
npx @bubblewrap/cli fingerprint list
```

Copy the **SHA-256** into `public/.well-known/assetlinks.json`, replacing
`REPLACE_WITH_YOUR_SIGNING_KEY_SHA256`. Then redeploy:

```bash
npm run build && npx firebase deploy --only hosting --project al-leaf
```

Verify it is served — this must return JSON, not HTML:

```bash
curl -s https://al-leaf.web.app/.well-known/assetlinks.json
```

## 3. Install

Send the `.apk` to the phone (WhatsApp, Drive, USB). Android asks to allow
installing from that source — expected for an app not from the Play Store, and
asked once per source.

## iPhone

There is no APK for iOS. Open the site in **Safari → Share → Add to Home
Screen**. It runs full-screen the same way.

## Rebuilding

Only if the start URL or the signing key changes. Everything else — features,
fixes, new screens — reaches installed phones through a normal deploy. The app
checks for a new version every 30 minutes and whenever it is brought back to
the foreground.
