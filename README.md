<div align="center">

<img src="grok-mode/icon.svg" alt="" width="72" height="72" />

# dsh-plugins

**Seven plugins that turn [DeepSeek Harness](https://www.npmjs.com/package/@deepseek-ai/dsh) into the place where your day happens.**<br/>
Agents with memory and routines, pull requests, charts in the chat, Google Chat digests, and MCP servers.

[![License](https://img.shields.io/github/license/juninmd/dsh-plugins?style=flat-square)](LICENSE)
![Runtime dependencies: none](https://img.shields.io/badge/runtime_dependencies-none-2ea44f?style=flat-square)
![Node.js 20.3 or newer](https://img.shields.io/badge/node-%E2%89%A5_20.3-339933?style=flat-square)
![Interface in English and Portuguese](https://img.shields.io/badge/interface-EN_%C2%B7_PT-5b5bd6?style=flat-square)

[Install](#installation) · [Plugins](#plugins) · [How it works](#how-it-works) · [Develop](#development) · [Roadmap](#roadmap)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/chat-dark.png" />
  <img src=".github/assets/chat.png" alt="A chat where the agent answers with metrics and a chart, beside a sidebar with three agents and the panels of the plugins" width="860" />
</picture>

</div>

## Installation

In DeepSeek Harness 0.3.0-rc.4 or newer:

1. Open **Plugins** and switch on **Custom plugin indexes** under **Experimental plugins**.
2. In the new **Discover** tab, choose **Add index source** and paste `https://github.com/juninmd/dsh-plugins`.
3. Press **Install** on the plugins you want, then **Enable now**.

Each plugin installs alone. Discover shows **Update available** when there is a newer version. A copy linked from a local folder has to be removed before installing the listed one.

Tested on DeepSeek Harness 0.3.0-rc.5 and 0.4.0-rc.1, on Linux.

## Plugins

| Plugin | What it gives you |
|---|---|
| [Grok mode](grok-mode/README.md) | Your own agents, with personality, memory, voice, group chats, and routines |
| [Pull requests](pr-dashboard/README.md) | Every open pull request of GitHub and GitLab, with CI and what is new, and the agent to review it or explain a failure |
| [A2UI](a2ui-renderer/README.md) | Charts, tables, forms, and buttons that the agent draws inside the chat |
| [Google Chat digest](google-chat-digest/README.md) | Your conversations by subject, three times a day, and what they ask of you |
| [Connect MCP](mcp-connect/README.md) | Any MCP server, from a marketplace or from whatever its page gives you to paste |
| [Agent Plugins](agent-plugins/README.md) | A marketplace of plugins made for Claude Code, Codex, and Cursor, and repositories of skills |
| [MCP Client](mcp-client/README.md) | MCP `2026-07-28` with Tasks and MCP Apps |

### Tour

| | |
|---|---|
| ![Three agents with avatar, style, and routines](.github/assets/grok-mode.png)<br/>**Grok mode.** Agents live in the sidebar, remember what you tell them, and hand work to each other. Routines run on a schedule, after another routine, or when the harness opens. | ![A list of 74 pull requests with search, repository menu, and state buttons](.github/assets/pull-requests.png)<br/>**Pull requests.** GitHub, GitLab, and self-managed servers in one list, with CI, search, filters, and news since your last visit. |
| ![The to-do list of the digests beside a chat](.github/assets/google-chat.png)<br/>**Google Chat digest.** Read-only access, one summary per subject, and one list with what is waiting for you. | ![The marketplace with search, lists, and categories](.github/assets/agent-plugins.png)<br/>**Agent Plugins.** About 2,900 plugins from five public lists, and any list or repository you add. The review shows every command before anything runs. |
| ![The marketplace of MCP servers](.github/assets/connect-mcp.png)<br/>**Connect MCP.** Pick a server from the marketplace, or paste an address, a command, or the JSON of another app. | ![A chart and metrics drawn in the chat, in the dark theme](.github/assets/chat-dark.png)<br/>**A2UI.** The answer is an interface, and a click goes back to the agent. |

The screens are the real harness with sample data and a scripted model.

## How it works

Each plugin has two halves that only talk over HTTP. Tokens stay in the harness, on your computer.

```mermaid
flowchart LR
  subgraph Browser
    P["client.js<br/>panel"]
  end
  subgraph Host["DeepSeek Harness, on your computer"]
    R["index.js<br/>routes and agent tools"]
    C[("credential store<br/>tokens")]
    D[("data folder<br/>state in JSON")]
  end
  A["Agent"] -- tool call --> R
  P -- "authenticated route" --> R
  R --- C
  R --- D
  R -- "with a deadline" --> E["GitHub · GitLab · Google Chat · MCP servers"]
```

- **No token reaches the browser**, a log, or a server other than the one it was saved for.
- **No runtime dependency and no build step**: what is in the repository is what runs.
- **Nothing from a third party runs before you review it** in Agent Plugins and Connect MCP.
- Every text is in English and Portuguese, and the panels follow the light and dark themes.

## Roadmap

Proposals, most valuable first. The first three replace our own code with features the harness now ships (checked on 0.3.0-rc.4).

1. **Routines on `dsh-schedule`**: our own timer for Grok mode's routines could go.
2. **Pull requests through `forge`**: use the GitHub/GitLab account already signed in on the machine when there is one, with no token to paste; keep tokens for the rest. It also opens the way to comment and merge from the panel.
3. **MCP on top of the official manager**: the harness registers each MCP tool natively; this plugin would keep what it lacks, Tasks and MCP Apps.
4. **Better agent voice**: use the harness's text-to-speech for **Listen**, instead of the browser's voices.
5. **Split Grok mode's `client.js`** into one module per screen, joined by the same sync script. No visible change; makes the other items cheaper.

X search still needs an API or an MCP server.

## Development

Requires Node.js 20.3 or newer. There is nothing to install.

```bash
npm test                       # every suite, the same command CI runs
npm --prefix grok-mode test    # one plugin
npm run sync                   # copy shared/ into each plugin after editing it
npm run release-index          # list a new version in index.json
npm run bench                  # Host hot paths; compare with the base branch
```

To work on a plugin inside your harness, link its folder:

```bash
dsh plugin --profile web add link:/path/to/dsh-plugins/grok-mode
```

| Folder | What it holds |
|---|---|
| `<plugin>/` | One package: `index.js` for the harness, `client.js` for the browser, and its tests |
| `shared/` | Code used by every plugin, copied into each one ([ADR 0001](docs/adr/0001-shared-kit.md)) |
| `index.json` | What the harness reads to list and install the plugins |
| `test/` | Contracts every plugin must keep, and the shared fakes |
| [`homolog/`](homolog/README.md) | Runs the plugins in a real harness, with a scripted model and fake servers, without an API key |
| `docs/adr/` | Architecture decisions |
| `bench/` | Micro-benchmarks |

[AGENTS.md](AGENTS.md) has the code map and the rules for people and coding agents.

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
