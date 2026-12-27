# Homologation inside DeepSeek Harness

Unit tests mock the harness. This folder runs the plugins inside a **real** DeepSeek Harness, with a scripted model standing in for DeepSeek, so every route, tool, prompt section, and panel is exercised through the actual Host, agent loop, and Web UI without an API key.

## Steps

```bash
# 1. Install the harness (any folder) and link the plugins into a profile.
npm install @deepseek-ai/dsh@0.3.0-rc.4
export DSH_HOME=$PWD/dsh-home
for p in pr-dashboard a2ui-renderer mcp-client mcp-connect agent-plugins grok-mode google-chat-digest; do
  npx dsh plugin --profile web add link:/path/to/dsh-plugins/$p
done

# 2. Start the scripted model (logs every request to /tmp/mock-llm.jsonl).
node /path/to/dsh-plugins/homolog/mock-llm.mjs &

# 3. Boot the Web profile against it.
DEEPSEEK_BASE_URL=http://127.0.0.1:4900/anthropic DEEPSEEK_API_KEY=sk-mock \
  npx dsh web --no-open --port 4810
```

Open the printed URL, pick a workspace, and chat:

| Message | What it proves |
|---|---|
| `hello` | The reply lists every tool the harness offered the model, so each plugin's tools are loaded. |
| `CALL memory_remember {"text":"Has a cat called Byte"}` | The model calls the tool; the chat shows the plugin's real result. |
| `CALL a2ui_render {...}` then open **A2UI** | The surface renders in the panel. |
| `/grok fun`, `/remember …`, `/memories` | Slash commands run on the Host. |
| `/agent Mika`, then any message | The reply starts with "Oi, aqui é Mika": the agent persona reached the system prompt. |

`/tmp/mock-llm.jsonl` holds each request the harness sent, including the assembled `system` prompt (look for `# Grok mode`) and the `<grok-mode-memories>` runtime context.

### Pull request dashboard

Run `node homolog/fake-github.mjs` and add the server `http://127.0.0.1:4960` in the panel, with any token. It has 74 pull requests in seven repositories, and a diff and a job log for each.

### Google Chat digest

Run `node homolog/fake-google.mjs` and point the plugin at it in `$DSH_HOME/profiles/web/cordis.patch.yml`:

```yaml
- id: google-chat-digest
  config:
    chatUrl: http://127.0.0.1:4950/mcp
    google: { authorize: 'http://127.0.0.1:4950/auth', exchange: 'http://127.0.0.1:4950/token', revoke: 'http://127.0.0.1:4950/revoke' }
```

Connect with the client `123-abc.apps.googleusercontent.com` and the secret `fake-secret`.

## Last run (2026-12-20, DeepSeek Harness 0.3.0-rc.4)

- All four plugins load; their tools reach the model (`pr_dashboard`, `a2ui_render`, `a2ui_actions`, `mcp_*`, `grok_mode`, `memory_*`).
- Found and fixed: every panel answered **HTTP 400** because `connection.requestRejection` was removed in 0.2.2. Routes now declare `auth: 'required'`.
- Grok mode: the personality section lands in the system prompt, a mid-session `/grok deepsearch` arrives as an incremental update with its replacement notice, memories arrive as runtime context, and state persists across restarts.

Second run (same day, Grok mode v2): styles, private mode, custom instructions, DeeperSearch, and `memory_update` checked the same way. A switch made by a tool call reaches the model on the very next step. The mock now reads every message since the last assistant turn, because the harness can append a prompt update after the user's text.

Third run (same day, agents): the starter agents appear as sidebar rows with avatars and previews; an agent created in the panel appears at once. **Chat** creates a session titled with the agent's name in the first workspace and opens it; the mock's reply starts with "Oi, aqui é Mika", which it only does when the system prompt carries `# You are Mika (grok-mode agent)`. **Run now** queues the routine prompt in that session, `/agent Byte` binds an ordinary session, and the title-generation request, which is not a chat turn, carries no persona. The sidebar preview follows each reply.

Fourth run (same day, redesign and human voice): the agent's chat shows its avatar with "online" in the title and an **Agent** card in the side panel. Every agent request in `/tmp/mock-llm.jsonl` carried the persona, the conversation rules ("texting someone they know"), and the `<grok-mode-agent>` context with time, routines, and teammates, and none carried the "↳" follow-ups block. The mock now says which of these it received.

Fifth run (same day, bot settings and sidebar):
- Importing a three-profile file through the file picker created Luna and Pixel and kept both copies of Byte as "Byte (2)", and Pixel's routine arrived paused.
- **Export all** downloaded `grok-mode-agents.json` with all six profiles.
- In a chat, `CALL agent_create`, `agent_update`, and `agent_delete` created Nova in the sidebar, made Byte formal, and deleted "Byte (2)".
- The Compact and Grid layouts restyle the native sidebar live, and Standard restores it.

Sixth run (2026-12-21, QA pass): see [docs/qa-2026-12-21.md](../docs/qa-2026-12-21.md).

Seventh run (2026-12-21, shared kit), pt-BR, light and dark, against local MCP and GitHub fakes:
- MCP: added three servers, edited one without retyping its token, removed one after confirming, ran a tool, a Task, and an MCP App. A stopped server reads "O servidor recusou a conexão".
- Pull requests: a bad token is refused in the form, a good one lists both tabs. A2UI: the edited form value reached `a2ui_actions` in the chat.
- `mcp_servers`, `pr_dashboard`, `memory_remember`, and `a2ui_actions` answered through the agent loop. Arrow keys and End move between tabs.

Eighth run (2026-12-22, plugin index), from an empty profile: added this repository's branch as an index source, installed and enabled the four plugins from **Discover** without a terminal, and opened every panel.

Ninth run (2026-12-22, MCP Connect), pt-BR, light and dark:
- DeepWiki (real, no sign-in) and the pinned Filesystem package connected from the catalog; a local server was imported from a Cursor file with its token.
- A bare address of a local OAuth fake was completed with `/mcp`, opened the sign-in page, and connected after the callback.
- All of them reconnected after a restart; a wrong token and a missing program were explained in the card; a chat called `mcp__notes__create_note`.

Tenth run (2026-12-22, Agent Plugins), pt-BR, light and dark:
- Two plugins installed from the real `awslabs/agent-plugins` repository connected their servers (25 and 5 tools), and their skills reached the model.
- A local OAuth fake was offered for sign-in after its 401 and connected after the callback.
- A folder plugin with a hook for each event: context reached the model at the start, with the message, and after a tool; a message and `CALL bash {"command":"rm -rf build"}` were blocked with the reason; `Stop` made the agent continue once. `CALL skill {"name":"…"}` returned the text of the skill.
- Found and fixed: the harness hides `GIT_CONFIG_KEY_*` from processes, which broke `git`; a server with OAuth configured and no grant was never called; a rejected message disappeared from the chat without a reason.

Sixth run (2026-12-22, closer to Grok Bot):
- In Mika's chat, `memory_remember` saved one shared fact and one of Mika's own; the Memory tab showed who sees each.
- `agent_message` handed a task to Radar. The mock waits 25 s on messages containing `SLOW`, so the sidebar showed Radar as "trabalhando…", then "resposta nova".
- With notifications on and the window unfocused, the browser notification quoted Radar's reply.
- Hiding Radar took it out of the sidebar, and showing it brought it back.

Twelfth run (2026-12-25, grok-mode 1.6.0, pictures and event routines), pt-BR:
- **Edit > Use a photo** on Mika and Radar: the state kept WebP data URLs of about 3 to 4 thousand characters, shown in the sidebar, profile, and chat header.
- A Mika routine set to start after Radar's "Lançamentos de modelos abertos": **Run now** on Radar's routine, and Mika's chat got the routine with Radar's last reply quoted; both runs ended "concluída".
- `CALL agent_routine_create {"on":"startup",…}` in Mika's chat, then a harness restart: the routine ran once on the first scheduler tick.
- Found and fixed: the harness gives every element `corner-shape: superellipse(1.5)`, so round pictures came out as squircles; round shapes now set `corner-shape: round`.

Eleventh run (2026-12-24, Google Chat digest), pt-BR, light, dark, and at 390px, against `fake-google.mjs`:
- Setup, a wrong secret explained, sign-in, and the first digest; the injected picture and link of the scripted answer did not reach the page.
- A time set one minute ahead ran by itself. The button toggled the sidebar over a chat and over **Plugins** without changing either.
- Cancelling a sign-in returned to the setup, and disconnecting and connecting again made a new digest.
- Found and fixed: Escape stopped working after a screen change took the focused field away.

Twelfth run (2026-12-25, marketplaces, harness 0.3.0-rc.5), pt-BR, light, dark, and at 390px, against the real lists and registries:
- Agent Plugins: searched "figma" in five lists, reviewed and installed one, and the card changed to **Installed**. Added and removed the list `wshobson/agents`; a list already there was refused.
- 80 plugins spread over the four largest lists were downloaded for review: 76 had a part the harness can use, 3 only had parts of their app, and 1 repository was gone. Half of them took under a second.
- MCP Connect: loaded more popular servers, searched both registries, reviewed a local command, and connected Context7 from a review and DeepWiki with one click.

Thirteenth run (2026-12-27, harness 0.4.0-rc.1 and 0.3.0-rc.5), pt-BR, light, dark, and at 390px:
- The seven plugins loaded in both, and every panel opened without an error in the page or a failed request.
- Pull requests: **Explain the failure**, with the keyboard, opened a titled chat where the model called `pr_read` and got the diff and the log. **Review with the agent** chose the workspace `catalogo` for `loja/catalogo`, though it was not the first.
- Outside the harness, `detail.js` read a merge request of the real gitlab.com, the log of a real GitHub Actions failure was cut at its error, and the GraphQL query was validated against GitHub's published schema.

Fourteenth run (2026-12-27, grok-mode without a workspace, harness 0.4.0-rc.1 and 0.3.0-rc.5), from an empty profile, pt-BR:
- Found and fixed: **Chat** on an agent before any workspace existed opened an empty chat that took no typing, and it stayed the agent's chat after a workspace was added. The panel now asks for the workspace first, and a chat left like that by an older version is replaced.

Screenshots: [`docs/evidence`](../docs/evidence).
