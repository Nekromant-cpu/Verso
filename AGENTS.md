# Working on Verso

- Start each change on a new branch from the latest `origin/main`. Commit there. Never push directly to `main` or bypass its rules.
- Edit the sources in `src/`, `assets/`, `native/` or `build.mjs`. Keep generated files, secrets, personal decks and browser data out of Git.
- Preserve offline study, existing storage keys and backup compatibility. Keep English, French and German in sync.
- Add a regression test for behavior changes. Run `npm test` followed by `npm run test:browser` with synthetic data. Keep both CI runs aligned in [the shared test action](.github/actions/test/action.yml).
- Update [README](README.md) for user steps, [architecture](docs/architecture.md) for data or code changes, [deployment](docs/deployment.md) for release changes and [security](SECURITY.md) for privacy or access changes. Keep [third-party notices](THIRD_PARTY.md) current.
- For a release, match `package.json` to the newest entry in `src/releases.json` and include all three translations.
- Push the branch and open a PR targeting `main` when requested. Include test results, keep the branch up to date and wait for **Verso PR tests** to pass. Merge only when authorized.
- Owner PRs run automatically. Leave [external fork runs](docs/deployment.md#external-fork-approvals) pending for the maintainer to review and approve.
- After merging, verify the fresh test run on `main` and, when enabled, the Cloudflare deployment and live app. Never print credentials.
