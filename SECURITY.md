# Security and privacy

Please report security issues privately to the repository maintainer. Use GitHub private vulnerability reporting if available. Do not post a recovery code, QR image, personal backup, session data or API tokens in an issue. Include the version and steps with made-up cards.

## Storage

The web app stores the study collection, sync state and up to three pre-update snapshots in IndexedDB. UI preferences use browser storage. Clearing site data can remove all local copies. Exported JSON backups include personal content and progress in plain text. A backup does not contain the recovery key. Downloaded decks include only selected material.

Sync starts off. Enabling sync creates a 32-byte random collection secret on the device. Web Crypto HKDF-SHA-256 derives separate authentication and AES-256-GCM encryption keys. Every new encryption uses a random 96-bit nonce. The API receives a bearer token over HTTPS. The database uses a SHA-256 digest of the scoped token for lookup. The server sees request metadata, ciphertext sizes, block reuse and revisions. Avoid logging request bodies and authorization headers.

An encrypted index authenticates the ordered block list and the revision. Blocks are authenticated with independent random identifiers. Reused blocks remain immutable. A version check prevents stale writers from publishing over a newer revision. A single D1 batch publishes the new index and retires unused blocks. Interrupted staging records expire after an hour and are cleaned up during uploads.

QR codes use a separate random ticket secret to wrap the collection key. Each encrypted ticket is redeemable once within five minutes. Camera frames remain on the device. The recovery code is a permanent access credential. Anyone holding it can read, change or remove the cloud copy. Disconnecting a device removes its local connection, but cannot revoke a copied secret. To change keys, back up your data, remove the shared cloud copy and set up a new collection on trusted devices.

## Deployment access

The public repository contains the workflow and the names of its secrets. Only the production upload step uses their values. Keep GitHub's `production` environment limited to the exact branch `main`.

The [main ruleset](https://github.com/Nekromant-cpu/Verso/rules/30258668) requires a current branch and the **Verso PR tests** check from GitHub Actions, with no bypass actors. The PR workflow uses `pull_request`, read-only repository access and isolated test data. Keep production credentials and deployment artifacts out of this workflow. The release workflow rebuilds and retests the merged commit.

All external fork PRs require [workflow approval](docs/deployment.md#external-fork-approvals), including those from returning contributors. Review the proposed code before allowing it to run. The build, package scripts and tests can execute code even when workflow files are unchanged.

The sole maintainer can merge their own PR after the required check passes. Granting write access also lets someone approve external runs. Anyone granted merge access could publish application code or change how the workflow handles secrets. Review access and consider requiring an independent approval before adding maintainers.

Cloudflare Pages Edit is an account-level permission. The workflow targets only one Pages project, but the token can affect other Pages projects in the same account. A modified Worker could also use its existing bindings. Do not grant the deployment token additional database or account administration permissions. To stop a deployment in progress, cancel the run. To suspend future deployments, set the repository variable `VERSO_DEPLOY_ENABLED` to `false`. If a token might have leaked, revoke it at Cloudflare and replace the corresponding environment secret before re-enabling deployments.

## Limitations

This design assumes trusted devices and trusted application code served over HTTPS. Browser data is not encrypted by the app at rest. A compromised device or a malicious app update could access local secrets. There is no password reset or independent protection against rollback on a completely new device. No independent cryptographic audit has been performed.

The anonymous API can be subject to abuse and shared hosting quotas. Restrict its route, use a separate database for testing, and monitor resource consumption. Network or quota failures leave local study available. Removing a collection from the app does not control any provider-managed retention or backups.

Voice packs are optional. Their download hosts receive ordinary request metadata such as IP addresses. The bundled local speech path does not send card text to those hosts. System voice behavior depends on the platform.
