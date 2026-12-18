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

## License

No license has been added yet. All rights reserved by the repository owner.
