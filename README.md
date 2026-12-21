# dsh-plugins

My DeepSeek Harness plugin collection.

## Plugins

### [Grok mode](grok-mode/README.md)

A Grok-style experience: your own agents with personality, avatar, voice, and routines in the main sidebar, plus personality modes, response styles, custom instructions, long-term memory with a private mode, and DeepSearch research reports.

![Agents in the sidebar and an agent profile](docs/evidence/grok-mode/agents-profile-pt.png)

- **Bot settings**: a screen to create, edit, duplicate, delete, export, and import agent profiles (JSON). Tools `agent_list`, `agent_create`, `agent_update`, `agent_delete`, `agent_export`, and `agent_import` let you manage the bots from any chat.
- **Sidebar layout**: Standard, Compact (default), or Grid, which restyle the harness's own sidebar so more chats fit.
- **My agents**: each agent is a sidebar row with its avatar and last-message preview; its profile has chat, routines with on/off switches, suggestions, and a voice. `/agent <name>` brings one into any chat.
- Modes: **Grok**, **Fun**, **DeepSearch**, **DeeperSearch**, and **Off**; styles: **Default**, **Concise**, **Formal**, **Socratic**.
- Custom instructions ("what to know about you" and "how to respond"), editable memory with export, and **private mode**.
- Commands `/grok`, `/style`, `/private`, `/remember`, `/forget`, `/memories`, `/agent`; tools `grok_mode`, `memory_remember`/`search`/`update`/`forget`, and `agent_routine_create`.

### [Pull request dashboard](pr-dashboard/README.md)

A sidebar panel that lists open pull requests you created and pull requests where your review is requested, across GitHub, GitLab, and self-managed servers (custom domains supported).

- Two tabs: **Created by me** and **Review requested** (GitLab shows merge requests where you are assigned as reviewer).
- Add servers with a URL and a personal access token. Tokens stay on the Host in the credentials store and are never returned to the browser.
- Open PRs/MRs in a new tab; no merge/approve actions from the panel.
- Read-only `pr_dashboard` agent tool that returns the same overview as JSON.
- At most 300 pull requests per server per list; results cached for 60 seconds.

### [A2UI Surfaces](a2ui-renderer/README.md)

Declarative **Agent-to-User Interface (A2UI v0.9 / v0.9.1 / v1.0)** renderer plugin for cards, forms, lists, progress bars, and approval flows.

- Safe component catalog with zero `dangerouslySetInnerHTML`/`eval` and strict URL sanitization.
- RFC 6901 JSON Pointer data binding with prototype-pollution guards and two-way form inputs.
- Supports `createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`, `callRendererFunction`, and `agentFunctionResponse`.
- Agent tools: `a2ui_render` and `a2ui_actions`.

### [MCP Client (2026-07-28)](mcp-client/README.md)

Stateless **Model Context Protocol (`2026-07-28`)** client plugin with optional `2025-11-25` legacy mode.

- Sends `MCP-Protocol-Version: 2026-07-28` and `Mcp-Method` per request with ETag caching and SSE response parsing.
- **Tasks (`io.modelcontextprotocol/tasks`, SEP-2663)**: `tasks/get`, `tasks/update`, and `tasks/cancel`.
- **MCP Apps (`io.modelcontextprotocol/ui`, SEP-1865)**: validates `ui://` and `text/html;profile=mcp-app`, rendered inside a sandboxed `<iframe>`.
- Tokens stay in the Host `credentials` store and never reach the browser.
- Agent tools: `mcp_servers`, `mcp_list_tools`, `mcp_call_tool`, `mcp_task`, and `mcp_read_resource`.

## Grok-bot Experience Roadmap

- **Persistent Memory**: done in [Grok mode](grok-mode/README.md).
- **Real-time search**: Grok mode's DeepSearch drives the harness's built-in `web_search` and `web_fetch`; X search still needs an API or MCP server.
- **Scheduler / Reminders**: the harness now ships `schedule_*` tools; a follow-up can surface them as A2UI notification cards.
- **Extended GitHub/GitLab Actions**: issues, checks, diffs, comments, and PR review actions beyond the read-only dashboard.

## Installation

This repository is a collection of standalone plugin packages, one folder per plugin. For a local checkout, open **Plugins** in DeepSeek Harness, choose **Add plugin**, and install from the plugin's folder (for example `grok-mode`, `pr-dashboard`, `a2ui-renderer`, or `mcp-client`). Installing the folder links it into the active profile. From a terminal:

```bash
dsh plugin --profile web add link:/path/to/dsh-plugins/grok-mode
```

Tested on DeepSeek Harness 0.3.0-rc.4. Routes use the WebServer's `auth: 'required'` admission introduced in 0.2.2.

## Repository layout

```text
grok-mode/               Grok-style personality, memory, and DeepSearch plugin package
pr-dashboard/            Pull request dashboard plugin package
a2ui-renderer/           A2UI v0.9/v0.9.1/v1.0 declarative UI renderer plugin
mcp-client/              MCP 2026-07-28 stateless client (Tasks + MCP Apps) plugin
homolog/                 Scripted model for homologating the plugins inside a real harness
bench/                   Micro-benchmarks for the Host-side hot paths
```

All plugins have zero runtime npm dependencies: the client receives React from the DeepSeek Harness module loader, and the Host uses Node's built-in `fetch` and `node:crypto`.

## Development

Requires Node.js 20 or newer; no install step is needed.

Run every suite with `npm test` from the repository root (this is what the `Validate` workflow runs on each pull request through `juninmd/base-actions`), or one plugin at a time:

```bash
npm test                       # every plugin, the same command CI runs
npm --prefix pr-dashboard test
npm --prefix a2ui-renderer test
npm --prefix mcp-client test
npm --prefix grok-mode test
```

To check the plugins inside a running DeepSeek Harness without an API key, follow [homolog/README.md](homolog/README.md).

To measure the Host-side hot paths (memory search, A2UI updates, the state route the panel polls, MCP SSE parsing), run `node bench/run.mjs`; pass words to filter cases (`node bench/run.mjs a2ui`) or `--json` for machine-readable output. Run it on the base branch and on yours to compare.

## CI and security guardrails

All pull requests run the shared [juninmd/base-actions](https://github.com/juninmd/base-actions) guardrails from `.github/workflows/`:

- `validate.yml` — secret scan, dependency audit, and project validation on `pull_request`.
- `security-scan.yml` — Gitleaks + TruffleHog over git history on pull requests, pushes to `main`, weekly schedule, and manual dispatch.
- `sast.yml` — TruffleHog, Trivy, Semgrep, and zizmor filesystem scan on pull requests, pushes to `main`, and manual dispatch.
- `comments-scan.yml` — scans issues, pull requests, reviews, and comments for leaked secrets on events, weekly schedule, and manual dispatch.

Every workflow declares least-privilege `permissions`, uses `concurrency` (cancelling superseded runs), and reuses the actions via `@main`.

## License

No license has been added yet. All rights reserved by the repository owner.
