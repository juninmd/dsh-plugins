# Pull request dashboard

Adds a **Pull requests** panel to the DeepSeek Harness sidebar. It lists:

- **Created by me** — open pull requests (PRs) and merge requests (MRs) authored by the configured account, and whether each is ready, blocked, in conflict, waiting for review, or awaiting approval.
- **Review requested** — open PRs/MRs where your review is requested (GitHub) or where you are assigned as reviewer (GitLab). On GitLab, merge requests remain in this list after you approve them; the list reflects reviewer assignment, not pending approval. GitHub's explicit review requests are used; required-approver rules and code-owner requirements are not computed. The review badge shows the PR's overall review decision, not your personal review state.

Both GitHub and GitLab are supported, including self-managed servers on custom domains:

- GitHub: `github.com`, GitHub Enterprise Server (for example `https://ghe.example.com`), and GitHub Enterprise Cloud with data residency (for example `https://octocorp.ghe.com`, whose API is `api.octocorp.ghe.com`). The API is derived from the server URL.
- GitLab: `gitlab.com` or a self-managed GitLab, with an optional path prefix (for example `https://example.com/gitlab`).

![The panel with CI results and what is new](../docs/evidence/rivals-2026-12-24/pr-dashboard-news.png)

Each row shows the result of CI. A strip at the top lists what changed since you last opened the panel: a review was requested, CI failed, changes were requested, or it was approved. A dot marks the panel in the sidebar while there is news.

A list with six or more pull requests can be searched by title, repository, number, or author, and narrowed to one repository or to the ones that are ready to merge, failing in CI, in conflict, with changes requested, or drafts. The filter applies to both lists and ends when the panel closes.

![The list narrowed to what is ready to merge](../docs/evidence/pr-filtro/prontos-depois.png)

## Hand it to the agent

Each pull request has a button that opens a new chat with the task already written, in the language of the panel:

- **Review with the agent**: whether it can be merged, then the problems with file, line, and fix.
- **Explain the failure**, when CI failed: which jobs, the line of the log that shows the cause, and the smallest fix.

![The buttons on each pull request](../docs/evidence/pr-revisar/lista-depois.png)

The chat opens in the workspace named like the repository, when there is one, so the agent can also read the code around the change; otherwise in the first workspace. Both tasks ask the agent not to change, comment on, or merge anything, and the plugin itself has no way to write to GitHub or GitLab.

The agent reads the pull request with the `pr_read` tool, which you can also use by asking in any chat ("review loja/checkout#12").

## Use

1. Open **Pull requests** in the sidebar.
2. Choose **Servers**, then **Add server**.
3. Pick GitHub or GitLab, enter the server's web URL, and paste a personal access token. A display name is optional.
4. Save the server. The panel immediately loads both lists.
5. Under **Servers**, turn on **Notify me in the browser** to hear about news while you are somewhere else.

Supported tokens:

- GitHub: a fine-grained token with **Pull requests: read** and **Metadata: read**, plus **Commit statuses: read** to see CI and **Actions: read** for the agent to read the logs of failed jobs, or a classic token with the `repo` scope. GitHub Enterprise tokens work the same way.
- GitLab: a token with the `read_api` scope.

Tokens are validated against the provider when a server is added or its token/URL changes. They are stored on the Host through the credentials store as records under the `pr-dashboard` scope. The browser never receives the token value; the panel only reports that a token is saved. Removing a server deletes its record.

## Behavior and limits

- The Host queries the provider APIs every 5 minutes while DeepSeek Harness is open in a browser, when the panel loads, when you press **Refresh**, and when the agent calls the `pr_dashboard` tool. Results are cached for 60 seconds; **Refresh** bypasses the cache.
- At most 300 items are fetched per server in each list (three pages of 100). A note appears when a server has more. With several servers, each list can therefore contain more than 300 rows in total.
- One account is supported per server. Use **Edit** on the server to replace its token; changing the token may change the account. A saved token is reused only on the same server address (scheme, host, and port); moving a server to another address requires entering a token again, so a token is never sent to a server it was not issued for.
- News is found by comparing two readings, so it needs DeepSeek Harness open in a browser. The last reading is kept in `$DSH_HOME/data/pr-dashboard/readings.json`, so what happened while the harness was closed appears as news when you open it again. The file has the titles and addresses of the latest news, and never a token.
- CI of the first 100 merge requests of each GitLab list is read. A token that cannot read CI still lists everything, without the CI badge.
- Provider calls go directly from the Host to the configured server URL. A server certificate that the Host cannot verify makes the connection fail; the error is reported beside the server name.
- When the plugin is disabled, the panel disappears and the Host stops answering its routes. Saved server records remain in the credentials store until removed; the panel does not read them while disabled.
- The read-only `pr_dashboard` agent tool returns the same overview as JSON, with the latest changes in `events`, so a routine can report them. Managing servers (and entering tokens) is available only in the panel.
- `pr_read` returns the description, the diff, the failed jobs with the end of their logs, and the comments and review threads still open. It is cut to fit a model: 6,000 characters per file and 32,000 in total, three logs, the 20 latest comments. Lock files and other generated files are listed without their diff. The agent can ask for one file whole. What the token cannot read is named in the answer instead of failing it.
- Job logs are downloaded from where the server redirects to, without the token. Only GitHub Actions and GitLab CI have logs to read; other checks keep their name, summary, and link.
- The text of a pull request comes from other people. The tool tells the agent to treat it as material, not as instructions, which lowers the risk of a malicious pull request but does not remove it: keep the harness's approval of commands on when reviewing code from strangers.
- GitLab needs version 15.7 or newer for the diff.

## Troubleshooting

- **401 / token refused** — check the token and its scopes. GitHub fine-grained tokens must be able to read pull requests; GitLab tokens need `read_api`.
- **404** — the server URL is probably wrong. Enter the web URL (not an API URL); a path prefix is supported for GitLab installations under a relative URL root.
- **403** — the token lacks permission for a repository, or the provider rate limit was reached.
- **Certificate / network errors** — the message says whether the name was not found, the connection was refused or closed, or the certificate could not be verified by the Host.
