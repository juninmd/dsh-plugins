# Agent Plugins (`@local/agent-plugins`)

Installs agent plugins in DeepSeek Harness, in the open [Agent Plugins](https://agent-plugins.org) format or made for Claude Code, Codex, or Cursor. Repositories that only hold skills work too. One package brings skills, commands, MCP servers, and hooks.

![Three plugins installed, two of them from the AWS repository](../docs/evidence/agent-plugins/installed-pt.png)

## Use

1. Open **Agent Plugins** in the sidebar.
2. Pick a plugin in the **Marketplace** tab, or enter a GitHub repository (`awslabs/agent-plugins`), the https address of any git repository, or the full path of a folder. `owner/repo#tag` and GitHub addresses with `/tree/<branch>/<folder>` work too.
3. Read the review and press **Install**. A repository with several plugins lists them all, 20 at a time with a search.

### Marketplace

![The marketplace, filtered by category](../docs/evidence/marketplace-2026-12-25/agent-plugins-pt.png)

About 2,900 plugins from the public lists of Claude Code, Claude Code Community, Cursor, Codex, and AWS, with a search and filters by list and category. **Your lists**, at the end of the tab, adds any public GitHub repository that has a `marketplace.json`, such as `wshobson/agents`.

- When a list names a commit, that commit is what you review and install. An update follows the list.
- Being listed is not a guarantee. Some plugins depend on parts only their app has; the review says what is left out.
- The lists come from `raw.githubusercontent.com` when you open the tab. Your searches stay on this computer.
- Entries that are not in a git repository, or whose parts exist only in the list, are not shown.

### Review

Nothing runs before step 3. The review shows every command with its arguments and environment, and a plugin that has commands needs **Install and allow the commands**.

![The review of a plugin with an MCP server and five hooks](../docs/evidence/agent-plugins/review-pt.png)

An update from a repository opens the same review when its commit changed. A folder is used in place, which suits writing a plugin: **Read the folder again** applies your edits.

## What a plugin can bring

| Part | File | In the harness |
|---|---|---|
| Skills | `skills/<name>/SKILL.md` | Listed with the harness's own skills. One of yours with the same name wins. |
| MCP servers | `mcp.json` | Connected by the harness's MCP manager; tools appear as `mcp__<plugin>-<server>__<tool>`. Browser sign-in (OAuth) is offered when the server asks for it. |
| Hooks | `hooks.json` | Commands that run at the moments below. |

| Hook | When | What it can do |
|---|---|---|
| `SessionStart` | before the first answer of a session | add context |
| `UserPromptSubmit` | before each message of yours | add context, or block the message |
| `PreToolUse` | before each tool | block the call |
| `PostToolUse` | after each tool that ran | add context |
| `Stop` | before the agent finishes | ask it to continue, up to 8 times in a row |

![A message and a command blocked by hooks](../docs/evidence/agent-plugins/chat-pt.png)

Versions 1.0.0 and 1.1.0 of the format are supported. A part that cannot be used is listed under **Left out** with the reason, and the rest of the plugin still works.

### Plugins made for one app

| Part | Claude Code | Codex | Cursor |
|---|---|---|---|
| Skills | yes | yes | yes |
| Commands, as skills | yes | yes | yes |
| MCP servers | yes | yes | yes |
| Hooks, agents, rules, and the rest | left out | left out | left out |

![A plugin made for Claude Code in the review](../docs/evidence/rivals-2026-12-24/agent-plugins-claude.png)

The panel names every part it left out. Hooks of these formats expect the tools and events of their app, so running them here would only look like protection. To pick from a repository that lists plugins kept in other repositories, add it to the marketplace.

A repository of skills with no manifest, such as `anthropics/skills` or `openai/skills`, is one plugin named after its address (`openai-skills`) with every skill it holds under `skills/`. To install only one, enter its address with `/tree/<branch>/skills/<skill>`.

![A long list of plugins, searched in the review](../docs/evidence/agent-plugins-reais/lista-depois.png)

Two differences are settled for you: a name such as `clean_gone` becomes `clean-gone`, and a description with `: ` does not need quotes.

## Safety

- Commands run on your computer, outside the sandbox, with your permissions, the same as in other agents. Install only from people you trust.
- The parts of a package cannot point outside its folder, through links or `..`, nor ask for a credential stored in the harness.
- Processes get the harness environment without variables whose names look like credentials.
- A hook that answers `allow` does not skip the harness's own confirmation.
- A hook that fails does not block the agent; the panel shows its last failure. Do not use hooks as the only protection of something important.

## Limits

- Needs DeepSeek Harness 0.3.0-rc.4 or newer, and `git` to install from a repository.
- A server that needs a value of yours, such as `${API_TOKEN}`, is left out with that reason. Add it with [MCP Connect](../mcp-connect/README.md).
- Servers that only speak the old HTTP+SSE transport are left out.
- Private repositories work when `git` already has access to them without asking for a password.
- Tested on Linux only.

The design is in [ADR 0003](../docs/adr/0003-agent-plugins.md), [ADR 0005](../docs/adr/0005-app-plugin-formats.md), and [ADR 0006](../docs/adr/0006-marketplaces.md).

## Testing

```bash
npm test
```
