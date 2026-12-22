# Contributing to Verso

## Branches and pull requests

Start each change on a new branch. If you have write access, you can use the following commands in a clean checkout. For an external contribution, fork Verso first and branch from the latest upstream `main`.

```sh
git fetch origin
git switch --no-track -c fix/card-layout origin/main
```

Choose a branch name that describes your change. After testing, commit the relevant files, run `git push -u origin HEAD` and open a pull request against `Nekromant-cpu/Verso:main`. Describe the change and include your test results.

GitHub requires a pull request for all changes to `main`, including documentation and fixes. Only a merge into `main` starts the automatic [release workflow](docs/deployment.md). Opening a PR or pushing more commits to it leaves production unchanged.

## Local checks

Use Node.js 22.16 or later. Run `npm test` before submitting a patch. For interface, storage or sync changes, also run `npm run test:browser` with Chrome and Firefox installed. These tests use isolated temporary profiles. Use a disposable local database and synthetic cards. Never point automated development tests at someone else's collection.

- Keep English, French and German labels aligned in `src/locales` and add a release note in all three languages.
- Preserve the ability to study offline and open earlier backups. Keep pairing codes and sync credentials out of exports.
- Add a regression test for behavior changes. For storage migrations, verify an upgrade and a fresh start.
- Exclude generated deployments, secret files, private screenshots, personal decks and study histories.

Contributions are accepted under GPL-3.0-only. Include licensing information for any additional assets. For sensitive reports, follow [SECURITY.md](SECURITY.md).
