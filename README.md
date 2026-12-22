<p align="center"><img src="assets/verso.svg" width="92" alt="Verso flashcards"></p>

# Verso

Study French and German with flashcards that work offline. Start with 30 illustrated vocabulary cards or build your own collection. The interface is available in English, French and German.

**[Open Verso](https://verso-cards.pages.dev/)** · [Privacy and security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [GPL-3.0](LICENSE)

## Study anywhere

Open the app and choose **Install Verso**. On iOS, use Safari and add the page to the Home Screen. On Android and desktop, follow the instructions for your browser. Open the installed app once while online to cache it.

- Organize cards in folders, mark favorites and practice in either direction.
- Review due cards, type answers or study a deck in order. Ratings determine the next review date.
- Listen with a local system voice or download an optional voice pack for offline pronunciation.
- Share a deck as a `.verso` file. Importing decks also supports the earlier `.motli` format.
- Use **Share → Back up** for a personal JSON copy that includes your progress. Keep a backup outside the browser, especially before clearing site data.

## Connect your own devices

Sync is optional and disabled by default. It requires no account. Each person should create a separate collection. Pairing two devices gives both access to the same learning history.

1. Back up any existing cards. On the first device, open **Settings → Sync devices → Enable sync on the first device**. Save the recovery code privately.
2. Select **Show QR code**. On the other device, choose **Settings → Sync devices → Link this device → Scan QR code**. Confirm the merge. The code works once for five minutes.
3. For two computers without a camera, enter the recovery code on the second computer instead.

The app syncs when open and retries after reconnecting. Use **Sync now** before switching devices. Cards, folders, favorites, review schedules and daily totals travel together. The current session, interface language and voice settings stay on each device. A linked device stores the recovery key locally. It cannot be recovered from an exported backup.

### Merge rules

A three-way merge compares stable IDs with the last common revision. Independent edits combine. Conflicting edits to the same card text keep both versions. An edit concurrent with deletion preserves the item. For simultaneous folder moves or renames the incoming local edit wins. Import a deck on one device only, because each import generates fresh IDs.

The latest recorded rating determines the review date. Keep device clocks accurate. During pairing, the higher existing count for each day is retained to avoid duplicating an imported history. Later answers are counted per device. Retrying a write does not double those totals.

### Moving from an earlier installation

Browser storage belongs to its web address. On the original address, Verso imports saved cards and sync state into IndexedDB. To switch addresses, export a JSON backup on the original site and restore it here, or use the existing recovery code if sync was enabled. Reinstall the app from the new address for the new shortcut. Keep your original data until you verify the migration.

## Build from source

Use Node.js 22.16 or later. No npm dependency installation is required. The QR libraries, typeface and native launchers are included with the source.

```sh
npm run build
npm test
```

| Command | Result |
| --- | --- |
| `node build.mjs --web` | Cloudflare Pages files in `web/` |
| `node build.mjs` | Local `Verso.html`, `Verso.exe` and `Verso.AppImage` |
| `npm run test:browser` | Chrome and Firefox integration tests with isolated profiles |
| `node tests/sync-browser.mjs` | Two-browser QR pairing, simulated camera and database outage, code recovery and deletion |
| `node tests/sync-size.mjs` | Storage estimates with synthetic cards |

For a local web preview, run `python -m http.server 8080 --bind 127.0.0.1 --directory web` and open [localhost](http://127.0.0.1:8080/). The static preview works without cloud sync. Browser tests use an in-memory SQLite adapter for the API. Set `CHROME` and `FIREFOX` to override browser locations.

The desktop exports are self-contained, unsigned files for Windows and Linux x86-64. They use local storage and do not connect to the sync service. The launchers can be rebuilt on Linux x86-64 with `python3 native/build.py`, GCC, GNU Binutils with PE support, MinGW-w64 import libraries, rsvg-convert and wrestool. Set `MINGW64_LIB` if needed. Run `node tests/desktop.mjs` on Linux with unsquashfs and wrestool to check packaging.

## Publish a change

The [Pages workflow](.github/workflows/pages.yml) runs on pushes to `main` in `Nekromant-cpu/Verso`. It also supports manual runs on `main` from [GitHub Actions](https://github.com/Nekromant-cpu/Verso/actions/workflows/pages.yml). Pull requests, other branches and forks cannot trigger this deployment. Review changes before merging, especially workflow changes and the Worker.

The first job builds and tests the project without Cloudflare credentials. A separate job uses the tested web artifact, checks the current branch tip, publishes to `verso-cards` through Wrangler and checks the public page and sync route. The previous address remains a separate, manually managed project.

For maintainers, the repository variable `VERSO_DEPLOY_ENABLED` controls publishing. Set it to `false` to keep testing new commits without publishing. To enable it, first restrict the `production` environment to the branch `main` and configure its two secrets, `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Use a dedicated token limited to Cloudflare Pages Edit for the hosting account. Then set the repository variable to `true` and run the workflow on `main`.

Keep the deployment dependencies in `.github/pages/` separate from app dependencies. Only the upload step receives Cloudflare credentials. Review the [security notes](SECURITY.md) before granting anyone write access.

## Host an independent instance

1. Build the web target. Create a Cloudflare Pages Direct Upload project. Choose a D1 database for your own installation.
2. Under **Settings → Bindings**, add a production D1 binding named `VERSO_DB`. The Worker initializes the tables on first use. Bind previews only to a separate test database. Update the regional privacy text if your storage is outside the EU.
3. Deploy the contents of `web/` at the site root. Include `_worker.js`, `_routes.json` and `_headers`. Keep the hostname stable for subsequent releases. The API route is `/api/sync`.
4. Update `src/releases.json` and the package version for each release. Test a new build with `node tests/web.mjs chrome web PATH_TO_PREVIOUS_WEB_BUILD` before deploying.

D1 holds a revision index, encrypted blocks and temporary pairing tickets. Each synced collection is limited to 25,000,000 bytes including encoded ciphertext and index data. Only changed blocks and the new index need to be sent. A failed transfer leaves the prior published revision intact. See [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) and [Pages Functions pricing](https://developers.cloudflare.com/pages/functions/pricing/) for separate provider quotas.

## License

Verso is distributed under the [GNU General Public License, version 3 only](LICENSE), without warranty. See [third-party notices](THIRD_PARTY.md) for bundled components and optional speech downloads.
