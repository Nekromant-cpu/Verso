# Working on Verso

- Edit the sources in `src/`, `assets/`, `native/` or `build.mjs`. Keep generated files, secrets, personal decks and browser data out of Git.
- Preserve offline study, existing storage keys and backup compatibility. Keep English, French and German in sync.
- Add a regression test for behavior changes. Run `npm test` and, for UI, storage or sync changes, `npm run test:browser`. Use synthetic data.
- Update [README](README.md) for user steps, [architecture](docs/architecture.md) for data or code changes, [deployment](docs/deployment.md) for release changes and [security](SECURITY.md) for privacy or access changes. Keep [third-party notices](THIRD_PARTY.md) current.
- For a release, match `package.json` to the newest entry in `src/releases.json` and include all three translations.
- A push to `main` tests and, when enabled, publishes to production. Push only when requested. Check both jobs and the live version. Never print credentials.
