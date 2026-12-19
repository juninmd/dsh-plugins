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

### [Persistent Bot Memory](persistent-memory/README.md)

Grok-bot-style bot **Soul (`SOUL.md`)**, persistent bot persona, long-term memory, and cross-conversation summaries.

- **Bot Soul (`SOUL.md`)**: identity, voice, core values, boundaries, and optional freeform `SOUL.md` markdown override.
- Stores bot name, tone, default language, and custom instructions across sessions.
- Categorized memories (`preference`, `fact`, `context`, `instruction`) with tags, importance (`1–5`), pinning, expiration, and deduplication.
- Weighted recall scoring with compact `promptContext` output, episodic session summaries, atomic disk persistence (`~/.dsh/persistent-memory.json`), JSON export/import, and A2UI Card export.
- Agent tools: `memory_recall`, `memory_remember`, `memory_forget`, `memory_soul`, `memory_persona`, and `memory_summarize`.

## Grok-bot Experience Roadmap

Planned follow-up plugins building on the A2UI + MCP + Persistent Memory foundation:

- **Scheduler / Reminders (cron)**: recurring tasks and alerts that can trigger A2UI approval/notification cards.
- **Extended GitHub/GitLab Actions**: issues, checks, diffs, comments, and PR review actions beyond the read-only dashboard.
- **Real-time Web & X Search**: live search tool integration (via API/MCP server) with structured A2UI result cards.

## Installation

This repository is a collection of standalone plugin packages, one folder per plugin. For a local checkout, open **Plugins** in DeepSeek Harness, choose **Add plugin**, and install from the plugin's folder (for example `pr-dashboard`, `a2ui-renderer`, `mcp-client`, or `persistent-memory`). Installing the folder links it into the active profile.

## Repository layout

```text
pr-dashboard/            Pull request dashboard plugin package
a2ui-renderer/           A2UI v0.9/v0.9.1/v1.0 declarative UI renderer plugin
mcp-client/              MCP 2026-07-28 stateless client (Tasks + MCP Apps) plugin
persistent-memory/       Persistent bot persona, memory, and session summaries plugin
```

All plugins have zero runtime npm dependencies: the client receives React from the DeepSeek Harness module loader, and the Host uses Node's built-in `fetch`, `node:fs`, and `node:crypto`.

## Development

Requires Node.js 20 or newer; no install step is needed.

```bash
npm --prefix pr-dashboard test
npm --prefix a2ui-renderer test
npm --prefix mcp-client test
npm --prefix persistent-memory test
```

## License

No license has been added yet. All rights reserved by the repository owner.
