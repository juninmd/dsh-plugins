# Agent Plugins (`@local/agent-plugins`)

Installs packages of the open [Agent Plugins](https://agent-plugins.org) format in DeepSeek Harness. One package brings skills, MCP servers, and hooks, and the same package works in every agent that follows the format.

![Three plugins installed, two of them from the AWS repository](../docs/evidence/agent-plugins/installed-pt.png)

## Use

1. Open **Agent Plugins** in the sidebar.
2. Enter a GitHub repository (`awslabs/agent-plugins`), the https address of any git repository, or the full path of a folder. `owner/repo#tag` and GitHub addresses with `/tree/<branch>/<folder>` work too.
3. Read the review and press **Install**. A repository with several plugins lists them all.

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

## Safety

- Commands run on your computer, outside the sandbox, with your permissions, the same as in other agents. Install only from people you trust.
- The parts of a package cannot point outside its folder, through links or `..`, nor ask for a credential stored in the harness.
- Processes get the harness environment without variables whose names look like credentials.
- A hook that answers `allow` does not skip the harness's own confirmation.
- A hook that fails does not block the agent; the panel shows its last failure. Do not use hooks as the only protection of something important.

## Limits

- Needs DeepSeek Harness 0.3.0-rc.4 or newer, and `git` to install from a repository.
- Formats of a single app (`.claude-plugin`, `.codex-plugin`, `.cursor-plugin`) are not read.
- Servers that only speak the old HTTP+SSE transport are left out. A server that needs a token can be added with [MCP Connect](../mcp-connect/README.md).
- Private repositories work when `git` already has access to them without asking for a password.
- Tested on Linux only.

The design is in [ADR 0003](../docs/adr/0003-agent-plugins.md).

## Testing

```bash
npm test
```
