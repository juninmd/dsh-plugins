# MCP Client (`@local/mcp-client`)

Model Context Protocol (**2026-07-28** stateless core) client plugin for DeepSeek Harness, with optional **2025-11-25** legacy compatibility.

## Features

- **Stateless HTTP core (`2026-07-28`)**: sends `MCP-Protocol-Version: 2026-07-28` and `Mcp-Method: <method>` on every request without mandatory `initialize` or `Mcp-Session-Id`.
- **Legacy fallback (`2025-11-25`)**: per-server option that performs `initialize` + `notifications/initialized` and forwards `Mcp-Session-Id`.
- **Tasks Extension (`io.modelcontextprotocol/tasks`, SEP-2663)**: poll-based `tasks/get`, `tasks/update` (for `input_required`), and cooperative `tasks/cancel`, plus `-32021` extension-required error handling.
- **MCP Apps Extension (`io.modelcontextprotocol/ui`, SEP-1865)**: detects `_meta.ui.resourceUri` (and early `_meta['ui/resourceUri']`), validates `ui://` URIs and `text/html;profile=mcp-app` MIME type, and renders HTML strictly inside a sandboxed `<iframe sandbox="allow-scripts" referrerPolicy="no-referrer">`.
- **Streamable HTTP & ETag caching**: parses JSON and `text/event-stream` responses and sends `If-None-Match` for cacheable read methods (`tools/list`, `resources/list`, `resources/read`, `prompts/list`).
- **Secure credentials**: bearer tokens stay in the Host `credentials` store (`mcp-client/<serverId>`) and are never returned to the browser.
- **Agent tools**: `mcp_servers`, `mcp_list_tools`, `mcp_call_tool`, `mcp_task`, and `mcp_read_resource`.

## Use

1. Open **MCP** in the sidebar and fill in **Add MCP Server**. The token is optional.
2. **Test** connects and counts the server's tools. A failure says what went wrong: name not found, connection refused, certificate, timeout, or token refused.
3. **Edit** changes a saved server. Leave the token empty to keep it; a new address (scheme, host, or port) needs a new token.
4. **Tools** lists every tool of the server, also when it answers in pages, with a search. **Use** opens a form with what the tool takes, required fields first, or the same as JSON, and runs it directly (up to 4 minutes, with **Cancel**) or as a Task, **Tasks** follows and answers running ones, and **MCP Apps** opens `ui://` resources.

The last 100 tasks are kept in `$DSH_HOME/data/mcp-client/tasks.json`, so a restart does not lose them. A list is read up to 50 pages or for a minute, and the panel says when a part is missing.

## Testing

```bash
npm test
```
