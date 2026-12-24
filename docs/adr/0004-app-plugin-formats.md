# ADR 0004: Read the plugin formats of Claude Code, Codex, and Cursor

- Status: accepted
- Date: 2026-12-24
- Changes: ADR 0003, which left these formats out

## Context

Most published agent plugins still use the format of one app. ADR 0003 refused them because "reading them halfway would run hooks that expect another agent". That reason holds for hooks. It does not hold for skills, commands, and MCP servers, which mean the same in every agent.

## Decision

`agent-plugins` also reads `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, and `.cursor-plugin/plugin.json`, in `app-formats.js`.

- **Skills, commands, and MCP servers are used.** A command becomes a skill. A folder is replaced or extended by the manifest as each app documents.
- **Hooks, agents, rules, and the rest are never run.** They are named under "Left out". A hook that expects the tool `Bash` would never match here, and a user could take it for protection.
- **One set of checks.** A server entry is translated to the open format and goes through the same `checkServer`, so `${credential:…}`, plain http, and programs outside the package are refused in both.
- **No value is invented.** A server that needs `${API_TOKEN}` or `${user_config.key}` is left out with that reason. The variable is not read from the environment of the harness, because the package chooses its name and where it is sent.
- A package that also has the open format is read in the open format.
- Shell lines inside a command (`` !`git status` ``) stay as text, so the agent runs them under the harness's own confirmation, or not at all.

## Alternatives

| Option | Why not |
|---|---|
| Translate hooks too | Events, tool names, inputs, and answers differ per app and version. A guard that silently stops matching is worse than none. |
| Convert the package to the open format on install | The installed copy would differ from the reviewed commit, and a linked folder would need to be written to. |
| Follow the entries of a marketplace to other repositories | One address would fetch many repositories. The user enters the one they want. |

## Consequences

- The apps change their formats without a version field. An unknown server field skips that server instead of guessing.
- To roll back, install version 1.0.1: plugins of these formats then show an error and nothing of them runs.
