# MCP Connect (`@local/mcp-connect`)

Connects MCP servers to DeepSeek Harness from whatever you have at hand. The tools of each server reach every agent as `mcp__<name>__<tool>`.

![Servers connected from the catalog, a paste, and an import](../docs/evidence/mcp-connect/servers-pt.png)

## Use

Open **Connect MCP** in the sidebar and choose one way in:

1. **Paste** what the server's page gives you and press **Connect** (or Ctrl/Cmd+Enter):

   | You paste | Example |
   |---|---|
   | an address | `mcp.linear.app/mcp` |
   | a command | `npx -y @company/mcp-server --api-key <key>` |
   | a command for another tool | `claude mcp add …`, `claude mcp add-json …`, `codex mcp add …`, `gemini mcp add …` |
   | JSON of another app | `{ "mcpServers": { … } }`, VS Code's `servers`, or just a fragment; comments are fine |
   | an install link of Cursor or VS Code | `cursor://…/mcp/install?…`, `vscode:mcp/install?…` |

2. **Marketplace** tab, **Checked by us**: GitHub, Notion, Linear, Sentry, Jira & Confluence, Supabase, Context7, DeepWiki, Hugging Face, Microsoft Learn, Playwright, and Filesystem, connected with one click.
3. **Marketplace** tab, **All servers**: about 1,400 servers of [GitHub's MCP Registry](https://github.com/mcp), the most starred first, searched by name and description. Change the source to search the [official MCP Registry](https://registry.modelcontextprotocol.io), with thousands more, by name; there the owner of a domain comes first (`com.notion/mcp` for "notion"). A result always opens a review before it connects.
4. **Import from my apps**: Claude Desktop, Claude Code (user scope), Cursor, VS Code, Windsurf, Gemini CLI, and Codex CLI, with their headers and environment variables. The files are read only when you press the button.

An address that needs nothing else connects at once. Otherwise a form asks only for what is missing: `<your key>`, `YOUR_API_KEY`, `${input:token}`, `/path/to/folder`, and empty keys become fields.

![A local command waiting for confirmation](../docs/evidence/mcp-connect/review-pt.png)

![The marketplace, the most starred first](../docs/evidence/marketplace-2026-12-25/mcp-pt.png)

## What it works out for you

- **Path**: a home page or an old `/sse` address is also tried at `/mcp`.
- **Sign-in**: opens the browser login when the server supports OAuth, asks for a token when it does not, and offers a token if the login fails.
- **`mcp-remote`**: replaced by a direct connection to the address it wraps.
- **Failures**: program not installed, token refused, address not found, and others are explained in the card, with the technical text one click away.

## Security

- Tokens and keys go to the harness credential store. The plugin's file (`$DSH_HOME/data/mcp-connect/servers.json`), the panel, and error messages never show them.
- A local command runs on your computer, outside the sandbox, with your permissions. The panel shows the exact command, and the Host refuses it without your confirmation. A hidden value that could contain a program is shown in the form, so nothing runs unseen.
- A `${credential:NAME}` in pasted text never reads a stored credential; it becomes an empty field.
- Tokens are not sent to another origin when a server redirects. A token over plain `http://` shows a warning.
- Catalog packages are pinned to a version, and so are the ones of both registries: an entry without an exact version is not offered.
- Anyone can publish in the official registry, and GitHub's does not vouch for a server either. A registry checks who owns a name, not what a server does. Read the publisher and the command before you connect.
- Opening the marketplace contacts `api.mcp.github.com`. A search sends its text, and nothing else, to the registry you chose.

## Limits

- Needs DeepSeek Harness 0.3.0-rc.4 or newer, for its MCP manager.
- Servers that only speak the old HTTP+SSE transport are not supported by the harness.
- Codex's `config.toml` is read from `$CODEX_HOME` (or `~/.codex`); profiles are not applied.
- The harness's experimental **Connectors** tab imports other apps that are not listed here.
- Turning the plugin off disconnects its servers; turning it on brings them back. Remove the servers before uninstalling, so their credentials are deleted too.
- The official registry searches names only, not descriptions. Servers that need a `.mcpb` bundle, NuGet, or Cargo, or that have no exact version, are not listed.
- For Tasks and MCP Apps, use [MCP Client](../mcp-client/README.md).

## Testing

```bash
npm test
```
