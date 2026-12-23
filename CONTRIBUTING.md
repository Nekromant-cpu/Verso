# Contributing to Verso

## Branches and pull requests

Start each change on a new branch. If you have write access, you can use the following commands in a clean checkout. For an external contribution, fork Verso first and branch from the latest upstream `main`.

```sh
git fetch origin
git switch --no-track -c fix/card-layout origin/main
```

Choose a branch name that describes your change. After testing, commit the relevant files, run `git push -u origin HEAD` and open a pull request against `Nekromant-cpu/Verso:main`. Describe the change and include your test results.

GitHub requires **Verso PR tests** for every pull request to `main`, including documentation changes. Opening or reopening the PR, marking it ready for review or pushing more commits requests a new check.

If you contribute from an external fork, a maintainer must [approve the workflow run](docs/deployment.md#external-fork-approvals) before tests start, even if you have contributed before. **Awaiting approval** means the run is waiting for review. Tests on the repository owner's PRs start automatically.

Fix failures on the same branch. If `main` advances, update your branch and wait for the new check to pass.

The [release workflow](docs/deployment.md) tests the merged commit again on `main` before publishing. The PR check uses isolated test data and has no access to the production environment.

## Local checks

Use Node.js 24 to match CI. With Chrome and Firefox installed, run `npm test` followed by `npm run test:browser`. These tests use isolated temporary profiles. Use a disposable local database and synthetic cards. Never point automated development tests at someone else's collection.

- Keep English, French and German labels aligned in `src/locales` and add a release note in all three languages.
- Preserve the ability to study offline and open earlier backups. Keep pairing codes and sync credentials out of exports.
- Add a regression test for behavior changes. For storage migrations, verify an upgrade and a fresh start.
- Exclude generated deployments, secret files, private screenshots, personal decks and study histories.

Contributions are accepted under GPL-3.0-only. Include licensing information for any additional assets. For sensitive reports, follow [SECURITY.md](SECURITY.md).
