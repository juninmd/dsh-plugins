# ADR 0003: Agent Plugins as a client of the open format

- Status: accepted, changed by [ADR 0004](0004-app-plugin-formats.md) for the formats of a single app
- Date: 2026-12-22

## Context

Agents used to have one plugin format each. The Agent Plugins specification (1.1.0) defines a common package: a root `plugin.json`, `skills/`, `mcp.json`, and `hooks.json`. The harness (0.3.0-rc.4) does not read it, but has an extension point for each part: skill providers, the MCP manager, and the events of the agent loop.

## Decision

A new plugin, `agent-plugins`, reads the packages and registers their parts. It adds no protocol, skill, or process code of its own.

- `manifest.js` and `package.js` keep the failure boundaries of the specification: a bad manifest rejects the plugin, a bad file disables its component, a bad entry skips only itself. Each one is shown to the user.
- **Review before run.** Reading a source never executes it. The Host refuses to install commands without a confirmation, and an update of a repository is a new review.
- A `${credential:…}` in a package skips that server. The harness would replace it with a stored secret.
- **Sign-in only after a 401.** The harness does not call a server that has OAuth configured and no grant, so a server starts without it, and signing in registers it again.
- The panel shows a command with its environment and folder, because both decide what runs.
- **A denied message fails its turn.** The harness shows nothing for a rejected turn, and shows the text of a failed one.
- `tool_profile` needs the output contract of the harness's own tool, not only its name, because any plugin can register a tool called `bash`.

## Alternatives

| Option | Why not |
|---|---|
| Extend `mcp-connect` | It turns pasted text into one server. Packages have sources, versions, skills, and hooks, with another lifecycle. |
| Read `.claude-plugin` and similar formats | Each has its own variables, events, and tool names. Reading them halfway would run hooks that expect another agent. |
| Convert a package into a harness plugin | It would run as Host code with every permission, and lose the update path. |

## Consequences

- Hook commands run outside the sandbox. The review is the protection.
- Failures of hooks do not block, as the specification recommends, so a hook is not a security boundary.
- Hooks depend on events of the agent loop, which can change between harness versions; `homolog/README.md` has the messages that check all five.
- To roll back, turn the plugin off or uninstall it: its servers, skills, and hooks go with it. Its files stay in `$DSH_HOME/data/agent-plugins`.
