# ADR 0006: Marketplaces inside Agent Plugins and MCP Connect

- Status: accepted
- Date: 2026-12-25
- Changes: ADR 0005, which did not follow lists of plugins to other repositories

## Context

Both plugins could install almost anything, but only for a user who already had its address. ADR 0005 refused to follow a `marketplace.json` because one address would fetch many repositories. Showing the list and fetching only the plugin the user picks does not have that problem.

## Decision

A **Marketplace** tab in each panel, not a third plugin: finding is new, and the review, the installation, and the secrets stay where they were.

**Agent plugins** (`marketplace.js`)

- Five public lists come ready: Claude Code, Claude Code Community, Cursor, Codex, and AWS. The user can add any public GitHub repository that has a `marketplace.json`.
- The Host downloads the lists, keeps them in memory for ten minutes, and searches them; the panel gets 24 entries at a time.
- An entry becomes a place to download and nothing else. It goes through the same review as a typed address. Entries without a git address, with a path that leaves the repository, or whose parts exist only in the list are not offered.
- The commit a list names is the one downloaded, because it is the one its curators saw. An update asks the list again, not the branch.
- A plugin in a folder of a repository downloads only that folder when the git server allows it. This also applies to typed addresses.

**MCP servers** (`registry.js`)

- GitHub's MCP Registry is the first source: it answers without a sign-in, in order of stars, searches descriptions, and speaks the same API as the official registry, so the same code turns its entries into drafts. The official registry stays as the second source, for what GitHub does not list.
- Every result opens a review before it connects, as before.

## Alternatives

| Option | Why not |
|---|---|
| A new `marketplace` plugin | It would need the review, library, and credentials of both plugins, copied or called across packages that must install alone. |
| One combined marketplace | A plugin and a server have different reviews, risks, and places where they show up later. |
| Smithery, PulseMCP | They need an account or a key. |
| The list of GitHub Copilot (`github/awesome-copilot`) | Of the 118 plugins it holds itself, 5 had a part the harness can use. It can still be added by hand. |

## Consequences

- Opening the tab contacts `raw.githubusercontent.com` or `api.mcp.github.com`. A search of plugins stays on the Host; a search of servers is sent to the registry.
- The lists carry no popularity, so plugins keep the order of each list.
- GitHub documents its registry for editors and may change it. When it fails, the panel says so and the official registry still works.
- To roll back, install Agent Plugins 1.3.0 or the previous MCP Connect. Installed plugins and servers keep working; an update then follows the branch again.
