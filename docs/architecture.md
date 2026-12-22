# How Verso works

Verso uses plain JavaScript, CSS and HTML. The web app and desktop files share one study model. Local study works without a server. The hosted app adds installation, updates and optional sync.

## From source to app

[`build.mjs`](../build.mjs) reads the starter vocabulary in [cards.json](../src/cards.json), assigns stable IDs and embeds the UI, translations, font and illustrations in [template.html](../src/template.html). It combines scripts in order, so a new source file must be included in the correct build target.

| Area | Start here | Responsibility |
| --- | --- | --- |
| Study | [model.js](../src/model.js) | Validate data, select due cards, grade answers, import and share decks |
| Interface | [app.js](../src/app.js), [style.css](../src/style.css) | Render study, library and progress views. Dispatch button and form actions |
| Text | [i18n.js](../src/i18n.js), [locales](../src/locales) | English default, French and German translations. User-entered content stays in its original language |
| Audio | [speech.js](../src/speech.js), [piper.js](../src/piper.js) | System voices and optional local speech models |
| Desktop | [desktop.js](../src/desktop.js), [native](../native) | Package a standalone HTML file and Windows and Linux launchers |
| Web | [web.js](../src/web.js), [install.js](../src/install.js), [web.css](../src/web.css) | Connect the shared UI to browser storage, install guidance, updates and sync |

The desktop files use local browser storage. The web build writes `web/`, which includes the service worker and the separate server-side [Pages Worker](../src/_worker.js). Web-only code is stripped from shared desktop exports.

## Saving a card

1. The form in `app.js` validates the input, updates the study state and calls `save()`. The interface shows the local change immediately.
2. On the web, [indexed.js](../src/indexed.js) saves the study state in IndexedDB. A sequence number guards against stale writes from another tab. The app warns about storage failures and waits for pending writes before contacting the sync service.
3. If this browser is linked, [sync.js](../src/sync.js) compares the learning data with the last common revision. A change schedules a sync within about 6.5 seconds, sooner after a long idle period. Another save keeps the earlier deadline.
4. The other linked device checks for changes when it opens, reconnects or returns to the foreground after a pause. A visible, idle app checks about two minutes after the last attempt. Editing dialogs defer the merge. Browsers can suspend hidden or closed apps. Use **Sync now** for an immediate check.

## What travels between devices

[sync-core.js](../src/sync-core.js) selects cards, folders, favorites, review history and daily counts. Voice preferences, interface language and the active round remain local. The [merge rules](../README.md#merge-rules) use the last common state, the current device and the remote version. A concurrent write causes a fresh read and merge, up to three attempts.

[blocks.js](../src/blocks.js) reuses unchanged encrypted blocks. A revision check with no changes returns no collection payload. A changed collection uses an authenticated index and up to 25,000,000 bytes of encoded data including that index.

Only `/api/sync` invokes the Pages Worker. All collections share three D1 tables.

| Table | Contents |
| --- | --- |
| `vaults` | One current revision and index per collection, or an older encrypted snapshot |
| `parts` | Encrypted blocks, including temporary uploads until publication |
| `tickets` | Single-use pairing tickets that expire after five minutes |

The Worker commits the new revision and retires unused blocks together. A failed transfer leaves the prior published revision intact. See [security and privacy](../SECURITY.md) for key handling and limits.

## Updates and recovery

[sw.js](../src/sw.js) caches the app shell under a build hash. [updates.js](../src/updates.js) offers an update when a new worker is ready. [update-backups.js](../src/update-backups.js) keeps up to three local snapshots before starting a changed build. Clearing site data can remove all of them.

The `motli` identifiers in storage keys, older file formats and pairing messages preserve compatibility. Renaming them requires migration tests. A shared `.verso` deck omits learning progress. A personal JSON backup includes the study state but omits the recovery key.

[Build and test](../README.md#build-from-source) · [Deployment guide](deployment.md)
