# dsh-plugins

My DeepSeek Harness plugin collection.

## Plugins

### [Grok mode](grok-mode/README.md)

A Grok-style experience: your own agents with personality, avatar, voice, and routines in the main sidebar, plus personality modes, response styles, custom instructions, long-term memory with a private mode, and DeepSearch research reports.

![Agents in the sidebar and an agent profile](docs/evidence/grok-mode/agents-profile-pt.png)

- **Like Grok Bot**: each agent has its own memory plus shared facts about you, live status in the sidebar (working, needs your OK, new reply), browser notifications, a primary agent that hands tasks to teammates (`agent_message`), monthly and one-time routines with run history, and pinned or hidden agents.
- **Group chats** with 2 to 6 agents in one conversation, and **a model per agent** that leaves your default model alone.
- **Bot settings**: a screen to create, edit, duplicate, delete, export, and import agent profiles (JSON). Tools `agent_list`, `agent_create`, `agent_update`, `agent_delete`, `agent_export`, and `agent_import` let you manage the bots from any chat.
- **Sidebar layout**: Standard, Compact (default), or Grid, which restyle the harness's own sidebar so more chats fit.
- **My agents**: each agent is a sidebar row with its avatar and last-message preview; its profile has chat, routines with on/off switches, suggestions, and a voice. `/agent <name>` brings one into any chat.
- Modes: **Grok**, **Fun**, **DeepSearch**, **DeeperSearch**, and **Off**; styles: **Default**, **Concise**, **Formal**, **Socratic**.
- Custom instructions ("what to know about you" and "how to respond"), editable memory with export, and **private mode**.
- Commands `/grok`, `/style`, `/private`, `/remember`, `/forget`, `/memories`, `/agent`; tools `grok_mode`, `memory_remember`/`search`/`update`/`forget`, `agent_routine_create`, `agent_routine_update`, and `agent_message`.

### [Google Chat digest](google-chat-digest/README.md)

Your Google Chat conversations summarized three times a day, by subject, in a sidebar of its own.

![A digest open beside the chat](docs/evidence/google-chat-digest/digest-pt.png)

- One button in the main sidebar, with a dot when there is a new digest.
- Rich text, emojis, pending items, media previews, and links back to each conversation.
- Reads through Google's Chat MCP server with read-only access; the times are yours to choose.

### [Pull request dashboard](pr-dashboard/README.md)

A sidebar panel that lists open pull requests you created and pull requests where your review is requested, across GitHub, GitLab, and self-managed servers (custom domains supported).

- **CI status** on every pull request, and **news** since your last visit: review requested, CI failed, changes requested, approved. A dot in the sidebar and, if you allow it, a browser notification.
- Two tabs: **Created by me** and **Review requested** (GitLab shows merge requests where you are assigned as reviewer).
- Add servers with a URL and a personal access token. Tokens stay on the Host in the credentials store and are never returned to the browser.
- Open PRs/MRs in a new tab; no merge/approve actions from the panel.
- Read-only `pr_dashboard` agent tool that returns the same overview as JSON.
- At most 300 pull requests per server per list; results cached for 60 seconds.

### [A2UI Surfaces](a2ui-renderer/README.md)

Declarative **Agent-to-User Interface (A2UI v0.9 / v0.9.1 / v1.0)** renderer plugin for cards, forms, lists, progress bars, and approval flows.

![A chart and metrics drawn inside the chat](docs/evidence/rivals-2026-12-24/a2ui-chat-dark.png)

- **Inside the chat**: surfaces appear in the agent's answer and stay there; a click goes back to the agent as your message.
- **Charts, sortable tables, tabs, and metrics**, on top of the standard catalog.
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
- Servers can be tested, edited, and removed from the panel, with errors explained in English or Portuguese.
- Agent tools: `mcp_servers`, `mcp_list_tools`, `mcp_call_tool`, `mcp_task`, and `mcp_read_resource`.

### [MCP Connect](mcp-connect/README.md)

The short way to connect an MCP server: paste whatever its page gives you, and the tools reach every agent.

![A pasted server, one from the catalog, and one that failed with its reason](docs/evidence/mcp-connect/servers-pt.png)

- **Paste anything**: an address, an `npx`/`uvx`/`docker` command, `claude mcp add …`, a Cursor install link, or the JSON of another app. Blanks such as `<your key>` become fields.
- **Marketplace**: 12 servers we checked, about 1,400 from GitHub's MCP Registry by stars, and the official registry with thousands more. Also **import** from Claude Desktop, Claude Code, Cursor, VS Code, Windsurf, and Gemini CLI.
- Finds the right path and the sign-in by itself: browser login (OAuth), token, or none.
- Secrets go to the credential store; a local command only runs after you confirm it.
- Connects through the harness's own MCP manager. Use **MCP Client** above for Tasks and MCP Apps.

### [Agent Plugins](agent-plugins/README.md)

Installs plugins of the open [Agent Plugins](https://agent-plugins.org) format, and the ones made for Claude Code, Codex, and Cursor.

![Plugins installed from the AWS repository and from a folder](docs/evidence/agent-plugins/installed-pt.png)

- **Marketplace** with about 2,900 plugins from the lists of Claude Code, Cursor, Codex, and AWS, and from any list you add.
- Also from a GitHub repository, any https git address, or a local folder.
- Brings **skills**, **MCP servers** (with browser sign-in), and **hooks** for the five events of the format.
- Shows every command in a review, and runs nothing before you allow it. An update is reviewed again.

## Roadmap

Proposals, most valuable first. The first three replace our own code with features the harness now ships (checked on 0.3.0-rc.4).

1. **Routines on `dsh-schedule`**: our own timer for Grok mode's routines could go.
2. **Pull requests through `forge`**: use the GitHub/GitLab account already signed in on the machine when there is one, with no token to paste; keep tokens for the rest. It also opens the way to review and merge actions.
3. **MCP on top of the official manager**: the harness registers each MCP tool natively; this plugin would keep what it lacks, Tasks and MCP Apps.
4. **Better agent voice**: use the harness's text-to-speech for **Listen**, instead of the browser's voices.
5. **Split Grok mode's `client.js`** into one module per screen, joined by the same sync script. No visible change; makes the other items cheaper.

X search still needs an API or an MCP server.

## Installation

From the DeepSeek Harness UI:

1. Open **Plugins** and switch on **Custom plugin indexes** under **Experimental plugins**.
2. In the new **Discover** tab, choose **Add index source** and paste `https://github.com/juninmd/dsh-plugins`.
3. Press **Install** on the plugins you want, then **Enable now**.

![The four plugins in Discover](docs/evidence/plugin-index-2026-12-22/discover-pt.png)

Discover shows **Update available** when a newer version is listed. A copy linked from a local folder has to be removed before installing the listed one.

To work on a plugin, link its folder from a local checkout instead:

```bash
dsh plugin --profile web add link:/path/to/dsh-plugins/grok-mode
```

Tested on DeepSeek Harness 0.3.0-rc.5 and 0.4.0-alpha.1. 0.3.0-rc.4 is the oldest version MCP Connect and Agent Plugins accept. Routes use the WebServer's `auth: 'required'` admission introduced in 0.2.2.

## Repository layout

```text
grok-mode/               Grok-style personality, memory, and DeepSearch plugin package
pr-dashboard/            Pull request dashboard plugin package
a2ui-renderer/           A2UI v0.9/v0.9.1/v1.0 declarative UI renderer plugin
google-chat-digest/      Google Chat summaries by subject, three times a day
agent-plugins/           Installs skills, commands, MCP servers, and hooks from agent plugins
mcp-connect/             Connects MCP servers from pasted text, a catalog, or other apps
mcp-client/              MCP 2026-07-28 stateless client (Tasks + MCP Apps) plugin
shared/                  Host and client code used by every plugin (copied into each one)
scripts/                 sync-shared.mjs writes those copies; build-index.mjs updates index.json
index.json               Plugin index the harness reads to list and install the plugins
test/                    Contracts every plugin must keep, and the shared test fakes
docs/adr/                Architecture decisions
homolog/                 Scripted model for homologating the plugins inside a real harness
bench/                   Micro-benchmarks for the Host-side hot paths
```

All plugins have zero runtime npm dependencies: the client receives React from the DeepSeek Harness module loader, and the Host uses Node's built-in `fetch` and `node:crypto`.

## Development

Requires Node.js 20.3 or newer; no install step is needed.

Code used by more than one plugin lives in `shared/`. After changing it, run `npm run sync` to copy it into each package; `npm test` fails while a copy is out of date. The reasons are in [ADR 0001](docs/adr/0001-shared-kit.md).

Run every suite with `npm test` from the repository root (this is what the `Validate` workflow runs on each pull request through `juninmd/base-actions`), or one plugin at a time:

```bash
npm test                       # every plugin, the same command CI runs
npm --prefix pr-dashboard test
npm --prefix a2ui-renderer test
npm --prefix mcp-client test
npm --prefix mcp-connect test
npm --prefix agent-plugins test
npm --prefix grok-mode test
npm --prefix google-chat-digest test
```

To check the plugins inside a running DeepSeek Harness without an API key, follow [homolog/README.md](homolog/README.md).

To measure the Host-side hot paths (memory search, A2UI updates, the state route the panel polls, MCP SSE parsing), run `node bench/run.mjs`; pass words to filter cases (`node bench/run.mjs a2ui`) or `--json` for machine-readable output. Run it on the base branch and on yours to compare.

### Releasing a plugin

1. Raise `version` in the plugin's `package.json` and commit it with the change.
2. Run `npm run release-index` and commit `index.json`. It pins the new version to the commit from step 1; versions already listed never change.
3. Merge the pull request in any way. After a squash the pinned commit is not in `main`, but GitHub keeps it in the pull request (`refs/pull/<number>/head`) and the harness downloads by commit. Do not rewrite the branch between step 2 and the merge: that commit would be lost.

Merging is what publishes: the harness reads `index.json` from `main`. To withdraw a version, raise the number again with the fix, or delete its entry from `index.json`.

## CI and security guardrails

All pull requests run the shared [juninmd/base-actions](https://github.com/juninmd/base-actions) guardrails from `.github/workflows/`:

- `validate.yml` — secret scan, dependency audit, and project validation on `pull_request`.
- `security-scan.yml` — Gitleaks + TruffleHog over git history on pull requests, pushes to `main`, weekly schedule, and manual dispatch.
- `sast.yml` — TruffleHog, Trivy, Semgrep, and zizmor filesystem scan on pull requests, pushes to `main`, and manual dispatch.
- `comments-scan.yml` — scans issues, pull requests, reviews, and comments for leaked secrets on events, weekly schedule, and manual dispatch.

Every workflow declares least-privilege `permissions`, uses `concurrency` (cancelling superseded runs), and reuses the actions via `@main`.

## License

[MIT](LICENSE). It covers every plugin in this repository.
