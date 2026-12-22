# Pull request dashboard

Adds a **Pull requests** panel to the DeepSeek Harness sidebar. It lists:

- **Created by me** — open pull requests (PRs) and merge requests (MRs) authored by the configured account, and whether each is ready, blocked, in conflict, waiting for review, or awaiting approval.
- **Review requested** — open PRs/MRs where your review is requested (GitHub) or where you are assigned as reviewer (GitLab). On GitLab, merge requests remain in this list after you approve them; the list reflects reviewer assignment, not pending approval. GitHub's explicit review requests are used; required-approver rules and code-owner requirements are not computed. The review badge shows the PR's overall review decision, not your personal review state.

Both GitHub and GitLab are supported, including self-managed servers on custom domains:

- GitHub: `github.com`, GitHub Enterprise Server (for example `https://ghe.example.com`), and GitHub Enterprise Cloud with data residency (for example `https://octocorp.ghe.com`, whose API is `api.octocorp.ghe.com`). The API is derived from the server URL.
- GitLab: `gitlab.com` or a self-managed GitLab, with an optional path prefix (for example `https://example.com/gitlab`).

## Use

1. Open **Pull requests** in the sidebar.
2. Choose **Servers**, then **Add server**.
3. Pick GitHub or GitLab, enter the server's web URL, and paste a personal access token. A display name is optional.
4. Save the server. The panel immediately loads both lists.

Supported tokens:

- GitHub: a fine-grained token with **Pull requests: read** and **Metadata: read**, or a classic token with the `repo` scope. GitHub Enterprise tokens work the same way.
- GitLab: a token with the `read_api` scope.

Tokens are validated against the provider when a server is added or its token/URL changes. They are stored on the Host through the credentials store as records under the `pr-dashboard` scope. The browser never receives the token value; the panel only reports that a token is saved. Removing a server deletes its record.

## Behavior and limits

- The Host queries the provider APIs on demand: when the panel loads, when you press **Refresh**, and when the agent calls the `pr_dashboard` tool. Results are cached for 60 seconds; **Refresh** bypasses the cache.
- At most 300 items are fetched per server in each list (three pages of 100). A note appears when a server has more. With several servers, each list can therefore contain more than 300 rows in total.
- One account is supported per server. Use **Edit** on the server to replace its token; changing the token may change the account. A saved token is reused only on the same server address (scheme, host, and port); moving a server to another address requires entering a token again, so a token is never sent to a server it was not issued for.
- The panel does not push notifications or update by itself; it refreshes on open and on demand.
- Provider calls go directly from the Host to the configured server URL. A server certificate that the Host cannot verify makes the connection fail; the error is reported beside the server name.
- When the plugin is disabled, the panel disappears and the Host stops answering its routes. Saved server records remain in the credentials store until removed; the panel does not read them while disabled.
- The read-only `pr_dashboard` agent tool returns the same overview as JSON. Managing servers (and entering tokens) is available only in the panel.

## Troubleshooting

- **401 / token refused** — check the token and its scopes. GitHub fine-grained tokens must be able to read pull requests; GitLab tokens need `read_api`.
- **404** — the server URL is probably wrong. Enter the web URL (not an API URL); a path prefix is supported for GitLab installations under a relative URL root.
- **403** — the token lacks permission for a repository, or the provider rate limit was reached.
- **Certificate / network errors** — the message says whether the name was not found, the connection was refused or closed, or the certificate could not be verified by the Host.
