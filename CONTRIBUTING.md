# Contributing to Verso

Use Node.js 22.16 or later. Run `npm test` before submitting a patch. For interface, storage or sync changes, also run `npm run test:browser` with Chrome and Firefox installed. These tests use isolated temporary profiles. Use a disposable local database and synthetic cards. Never point automated development tests at someone else's collection.

- Keep English, French and German labels aligned in `src/locales` and add a release note in all three languages.
- Preserve the ability to study offline and open earlier backups. Keep pairing codes and sync credentials out of exports.
- Add a regression test for behavior changes. For storage migrations, verify an upgrade and a fresh start.
- Submit source changes and the exact local verification steps. Exclude generated deployments, secret files, private screenshots, personal decks and study histories.

Contributions are accepted under GPL-3.0-only. Include licensing information for any additional assets. For sensitive reports, follow [SECURITY.md](SECURITY.md).
