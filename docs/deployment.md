# Publishing Verso

The public app lives at [verso-cards.pages.dev](https://verso-cards.pages.dev/). It uses a Cloudflare Pages **Direct Upload** project. [GitHub Actions](https://github.com/Nekromant-cpu/Verso/actions/workflows/pages.yml) handles publishing. The earlier web address is managed separately.

## Release checklist

1. [Create a branch](../CONTRIBUTING.md#branches-and-pull-requests) from the latest `origin/main`. For a user-facing release, update `package.json` and prepend a matching version to [releases.json](../src/releases.json) with English, French and German notes.
2. With Node.js 24, Chrome and Firefox installed, run `npm test` followed by `npm run test:browser`. To test an upgrade, keep the previous build in a separate directory and run `node tests/web.mjs chrome web PATH_TO_PREVIOUS_WEB_BUILD`.
3. Push your branch and open a pull request targeting `main`. Include test results. Review the diff, especially changes to workflows, the shared test action, build script, Worker and deployment dependencies. Update your branch if `main` advances. Wait for **Verso PR tests** to pass on the latest revision and merge on GitHub.
4. Open the [workflow history](https://github.com/Nekromant-cpu/Verso/actions/workflows/pages.yml) and check **Build and test** and **Publish to Cloudflare Pages** for that commit. A skipped publishing job leaves production unchanged. For a retry, choose **Run workflow** on the current `main`.
5. In Cloudflare, open **Workers & Pages → verso-cards → Deployments** and match the production commit. In the app, open **Settings → Installation and updates**. An already installed app can use **Check for updates** and **Update now**. Close other Verso windows first.

## Before the merge

The [main ruleset](https://github.com/Nekromant-cpu/Verso/rules/30258668) requires a pull request, an up-to-date branch and **Verso PR tests** from GitHub Actions. It blocks force pushes and deletion. The bypass list is empty, so the rules apply to administrators too. The sole maintainer can merge a passing PR without another review.

The [PR workflow](../.github/workflows/pull-request.yml) requests a check of the proposed merge on opening, reopening, marking ready for review and each new push to the PR. A newer run cancels an older run for that PR. The job has read-only repository permissions, no production environment and no upload step. Keep the job name in sync with the required check in GitHub Settings → Rules → Rulesets.

Both workflows call the [shared test action](../.github/actions/test/action.yml). It builds Verso, runs the Node.js tests, then runs the Chrome, Firefox and two-way sync tests. A failure stops the job. Tests that write to the live service remain manual.

### External fork approvals

In [Settings → Actions → General](https://github.com/Nekromant-cpu/Verso/settings/actions), keep **Require approval for all external contributors** selected. GitHub stores this policy in the repository settings. Tests on the owner's PRs start automatically. External fork runs wait for approval even after an earlier contribution was merged.

1. Open the PR and review **Files changed** for the latest commit. Check the workflow, shared actions, package scripts, build code and tests before running them.
2. If the code is safe to run, a maintainer with write access can select **Awaiting approval → Approve workflows to run**. [GitHub's approval guide](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/approve-runs-from-forks) describes the controls.
3. Wait for **Verso PR tests** to pass. Approval only starts the tests. A maintainer still needs to merge the PR to trigger the release workflow.

## After the merge

The [workflow](../.github/workflows/pages.yml) listens for the `push` event that GitHub generates when a merge updates `main`. This works for merge commits, squash merges and rebase merges. Branch pushes, open PRs and PRs closed without merging do not trigger publication. Manual runs on the current `main` remain available for retries.

The first job takes a clean checkout of the merged commit, reruns the same tests and uploads only the generated `web/` directory as an artifact. If that run fails, production stays on the previous deployment.

The next job installs the locked [Wrangler dependencies](../.github/pages/package-lock.json), downloads that artifact, checks required files and confirms the commit is still at the tip of `main`. Only the upload step receives Cloudflare credentials. Wrangler deploys the app and Worker to `verso-cards`. The last step compares the public HTML to the tested file and expects HTTP 405 for a GET request to the POST-only sync route. That check does not exercise database writes.

For an explicit production sync check, `node tests/sync-live.mjs --confirm-live` creates a temporary collection, exercises pairing, block transfers and conflict handling, then deletes the test collection. For routine development, use the isolated local tests.

## Access and emergency controls

| Where | Setting |
| --- | --- |
| GitHub → Settings → Environments → `production` | Allow only the branch `main`. Keep `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` as environment secrets. |
| GitHub → Settings → Secrets and variables → Actions → Variables | Set the repository variable `VERSO_DEPLOY_ENABLED` to `true` for automatic publication or `false` to pause it. Cancel any active deployment separately. |
| Cloudflare → Settings → Access management → Account API tokens | Use a dedicated [Pages Edit token](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/) for the hosting account. Revoke a suspected leak immediately. Replace the GitHub secret before resuming releases. |
| Cloudflare Pages → Settings → Bindings | Keep the production D1 binding named `VERSO_DB`. Use a separate database for previews. |

Pages Edit covers other Pages projects in the same account. A modified Worker can use its existing bindings. Review [security and privacy](../SECURITY.md) before granting anyone write access to the repository.

If a release breaks the app, pause deployments, then choose a known compatible production build under **Deployments → … → [Rollback to this deployment](https://developers.cloudflare.com/pages/configuration/rollbacks/)**. A rollback changes served code. It does not undo D1 writes or local data migrations. Fix or revert the change on a new branch, test compatibility and merge the corrective PR. Re-enable publishing and run the workflow on the updated `main`. Verify both jobs and the live app.

For a separate deployment, follow [Host an independent instance](../README.md#host-an-independent-instance). A fork must change the repository guard, project name, production and verification URLs, and supply its own credentials.
