# ADR 0002: MCP Connect registers servers in the harness's MCP manager

- Status: accepted
- Date: 2026-12-22

## Context

Connecting an MCP server means turning what its page shows (an address, a command, another app's JSON) into a transport, a sign-in, and a place for the secrets. `mcp-client` asks for an address and a token and offers its own five tools. The harness ships an MCP manager (`ctx.mcpManager`) that connects stdio and HTTP servers, signs in with OAuth, and gives each remote tool to the model as a native tool. Its only interface to add servers, the Connectors tab, is experimental, off by default, and drops headers and environment variables on import.

## Decision

A new plugin, `mcp-connect`, owns only the path from pasted text to a registration. `mcpManager.register()` owns connections, retries, OAuth, and tools.

- Servers are kept in the plugin's own file and registered at start. Secrets are credential references (`MCP_CONNECT_<NAME>__<FIELD>`); the file holds only `${credential:…}` tokens.
- A `${credential:…}` in pasted text is treated as an empty field. Honoring it would let a copied snippet send another plugin's key to its own server.
- A local command needs an explicit confirmation, checked on the Host.
- Pasted secrets stay on the Host in a draft that expires in 30 minutes; the panel only learns that a value exists.

- **The MCP Registry is searched, not mirrored** (2026-12-24, version 1.1.0). The catalog holds the few servers we checked; the registry has the rest. Its entries become the same drafts as pasted text, so secrets, `${credential:…}` tokens, and commands follow the same rules. They never connect without a review, and only exact versions are offered.

## Alternatives

| Option | Why not |
|---|---|
| Extend `mcp-client` | Its value is Tasks and MCP Apps over its own protocol code; stdio, OAuth, and native tools would duplicate the harness. |
| Write rows to the profile, as the Connectors tab does | Servers would survive uninstalling the plugin and be editable there, but it depends on the configuration editor's internals and a bad write can affect the profile. |

## Consequences

- Turning the plugin off withdraws its servers; turning it on brings them back.
- It needs a harness with `mcpManager` (0.3.0-rc.4 is the tested version).
- Servers do not appear in the Connectors tab, and servers added there do not appear here; the manager still refuses a repeated name.
