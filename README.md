# dsh-plugins

My DeepSeek Harness plugin collection.

## Plugins

### [Pull request dashboard](pr-dashboard/README.md)

A sidebar panel that lists open pull requests you created and pull requests where your review is requested, across GitHub, GitLab, and self-managed servers (custom domains supported).

- Two tabs: **Created by me** and **Review requested** (GitLab shows merge requests where you are assigned as reviewer).
- Add servers with a URL and a personal access token. Tokens stay on the Host in the credentials store and are never returned to the browser.
- Open PRs/MRs in a new tab; no merge/approve actions from the panel.
- Read-only `pr_dashboard` agent tool that returns the same overview as JSON.
- At most 300 pull requests per server per list; results cached for 60 seconds.

## Installation

This repository is a collection of standalone plugin packages, one folder per plugin. For a local checkout, open **Plugins** in DeepSeek Harness, choose **Add plugin**, and install from the plugin's folder (for example `pr-dashboard`). Installing the folder links it into the active profile.

## Repository layout

```text
pr-dashboard/            Pull request dashboard plugin package
  index.js               Host half: authenticated HTTP routes + pr_dashboard agent tool
  providers.js           GitHub / GitLab API adapters, pagination, status mapping, token validation
  client.js              Browser half: sidebar entry, panel UI, forms, locale dictionaries
  cordis.patch.yml       Bundle patch that registers the plugin
  locale/{en,pt}.json    Plugin metadata translations
  test/*.test.mjs        Host, provider, and client registration tests (node:test)
  package.json           Plugin manifest, exports, DSH bundle/client metadata
```

The plugin has no runtime npm dependencies: the client receives React from the DeepSeek Harness module loader, and the Host uses Node's built-in `fetch`.

## Development

Requires Node.js 20 or newer; no install step is needed.

```bash
cd pr-dashboard
npm test
```

The test suite covers URL normalization and host ids, GitHub GraphQL and GitLab REST fetching (including pagination, truncation, timeout/cancellation, and error mapping), Host route validation, credential storage, cache behavior, token non-disclosure, and client slot/dictionary registration.

## License

No license has been added yet. All rights reserved by the repository owner.
