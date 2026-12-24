# ADR 0004: the Google Chat digest signs in by itself and summarizes without an agent

- Status: accepted
- Date: 2026-12-24

## Context

The digest needs Google's Chat MCP server, a routine, and a model. The harness offers an MCP manager with OAuth (`ctx.mcpManager`), scheduled tasks (`dsh-schedule`), and a right sidebar. Checked on 0.3.0-rc.4:

- The manager's OAuth accepts only public clients. Google has no dynamic registration and requires the client secret in every token exchange, for desktop clients too.
- A scheduled task sends a prompt to a conversation, where an agent with tools reads the messages.
- The right sidebar exists only inside a conversation.

## Decision

- The plugin runs the OAuth flow for installed apps (PKCE, a callback server on 127.0.0.1 open only during the sign-in) and calls the MCP server directly, on `/mcp/v1self`, the endpoint for hosts without approval prompts.
- The Host reads the messages and makes one model request **without tools**. Chat messages are untrusted text; an agent reading them could be told to act. The answer is JSON; the Host attaches media and links from the cited messages and drops any address that was not in them.
- The routine is the plugin's own timer: it stores up to when messages were read, so a missed time is caught up once and a failure loses nothing.
- The button is a row of the main sidebar. A row can only select a main panel, so the plugin gives the selection back and toggles its own sidebar in `shell.overlay`. If that stopped working, the row would still open the same content as a page.

## Consequences

- The Chat tools are not available to agents; that would be a separate, explicit choice.
- Each user creates a Google Cloud client.
- When the harness's MCP manager accepts a client secret, `google-auth.js` can go.
