# Working in this repository

DeepSeek Harness plugins, one standalone package per folder: `a2ui-renderer`, `agent-plugins`, `google-chat-digest`, `grok-mode`, `mcp-client`, `mcp-connect`, `pr-dashboard`. Node.js 20.3+, ES modules, no runtime dependencies, no build step.

## How a plugin works

Each plugin has two halves that only talk over HTTP:

```
client.js (browser panel)  --requestJson-->  kit.route (index.js, Host)  --fetchWithDeadline-->  forge / MCP server
       t('key') texts                         ctx.credentials (tokens)                          origin-checked
agent  --tool call-->  kit.tool (index.js, Host)  -- same functions as the routes
```

- `index.js` is the Host half: `apply(ctx, config)` registers routes, agent tools, prompt sections, and slash commands. Routes and tools call the same functions, so the panel and the agent behave alike.
- `client.js` is the browser half, loaded by `window.__ModuleLoader__`. It renders with the harness React (`h`) and translates with `t`. It never sees a token.
- `locale/<lang>.json` holds only the package `meta` (`title`, `description`). Panel texts live in the dictionaries inside `client.js`.
- `test/` holds the plugin's suites, run against the fakes in `test/support/` (`host.mjs` fakes `ctx`, `client.mjs` fakes the browser runtime).

## Code map

| Plugin | Host files | What they own |
|---|---|---|
| `a2ui-renderer` | `index.js`, `protocol.js`, `pointer.js`, `expressions.js`, `pattern.js`, `charts.js`, `icons.js` | A2UI message engine and surfaces; every file but `index.js` and `protocol.js` is inlined into `client.js`. `pattern.js` matches the agent's regular expressions in bounded time; never build a `RegExp` from its text |
| `agent-plugins` | `index.js`, `sources.js`, `library.js`, `marketplace.js`, `package.js`, `manifest.js`, `app-formats.js`, `files.js`, `frontmatter.js`, `components.js`, `hooks.js`, `hook-runner.js`, `tool-profiles.js` | packages of the open Agent Plugins format and of Claude Code, Codex, and Cursor (`app-formats.js`): download and review, validation, and registration of their skills, MCP servers, and hooks in the harness ([ADR 0003](docs/adr/0003-agent-plugins.md)); `marketplace.js` reads the public lists ([ADR 0006](docs/adr/0006-marketplaces.md)) |
| `google-chat-digest` | `index.js`, `google-auth.js`, `chat.js`, `summary.js`, `media.js`, `digests.js` | Google sign-in, reads from Google's Chat MCP server, one model request without tools, and the three daily digests ([ADR 0004](docs/adr/0004-google-chat-digest.md)) |
| `grok-mode` | `index.js`, `personas.js`, `store.js`, `commands.js`, `crew-base.js`, `crew.js`, `groups.js`, `models.js`, `crew-host.js` | personality prompt, memories in one state file, slash commands, "my agents", group chats, model per agent |
| `mcp-client` | `index.js`, `protocol.js`, `task-store.js` | MCP servers as credential records, stateless MCP calls, tracked Tasks file |
| `mcp-connect` | `index.js`, `command.js`, `parse.js`, `draft.js`, `detect.js`, `catalog.js`, `registry.js`, `sources.js`, `servers.js` | pasted text to a draft without secrets, sign-in detection, and registrations in the harness's `mcpManager` ([ADR 0002](docs/adr/0002-mcp-connect.md)) |
| `pr-dashboard` | `index.js`, `providers.js`, `changes.js`, `detail.js`, `tasks.js` | forge hosts as credential records, GitHub / GHE / GitLab adapters; `detail.js` reads one pull request for the agent (`pr_read`), `tasks.js` has the messages of the buttons that open a chat |

Routes: `/api/a2ui/*`, `/api/agent-plugins/{packages,marketplace}`, `/api/google-chat-digest/{state,digest}`, `/api/grok-mode/state`, `/api/mcp/{servers,tools,call,tasks,resources}`, `/api/mcp-connect/{servers,drafts}`, `/api/pr-dashboard/{hosts,overview,tasks}`.

## Shared kit

`shared/` is the only source of code common to every plugin. `npm run sync` copies it into each plugin (`<plugin>/host-kit.js`, and a `#region shared/client-kit.js (generated …)` block in each `client.js`), because a package must install alone ([ADR 0001](docs/adr/0001-shared-kit.md)).

- `shared/host-kit.js`: `createHostKit(ctx, …)` returns `route`, `tool`; also `describeError`, `sendJson`, `fetchWithDeadline` (timeout plus network `reason`), `readGrants`, `grantPayload`, `sameOrigin`, `RECORD_ID_PATTERN`, `pluginDataFile` (`$DSH_HOME/data/<plugin>/<file>`), `writeJsonAtomic` (0600 file, temp plus rename), `openStateFile` (reads a state file, and keeps a damaged one aside), `clientLocale` (last UI language a panel sent), `followChats` (session controller and Workspaces, to open chats).
- `shared/client-kit.js`: `requestJson`, `kitHeaders`, `kitStyles`, `createClientKit(…)` returns `errorText`, `Tabs`, `tabPanelProps`, `Unreadable`, `glyph`, `register`, `followNavigation` (go to a chat).

Before writing a helper, check these two files. Logic needed by two plugins goes in `shared/`.

## Commands

| Command | When |
|---|---|
| `npm test` | Before every commit. The same command CI runs; `test/` also checks manifests, `index.json`, and that the copies are in sync |
| `npm --prefix <plugin> test` | While working on one plugin |
| `npm run sync` | After editing `shared/` or a file of `a2ui-renderer/` that is inlined (see the code map) |
| `npm run release-index` | Only to publish, after committing the new `version` (README, "Releasing a plugin") |
| `node bench/run.mjs [filter]` | When you touch a Host hot path; compare with the base branch |

To see a change in the real harness without an API key, follow `homolog/README.md`: a scripted model and fake servers. Host edits need a harness restart, `client.js` edits a page reload.

## Rules

- Never edit `<plugin>/host-kit.js` or the `#region … (generated …)` blocks in `client.js`. Edit the source and run `npm run sync`.
- Register routes with `kit.route` and tools with `kit.tool`, and make outbound calls with `fetchWithDeadline`. They carry the authentication, body limits, error codes, and timeouts.
- Tokens stay on the Host: never return, log, or send one to an origin other than the one it was saved for.
- The Host answers failures with a stable `code` and, for network failures, a `reason`; the panel translates them (`error<Code><Reason>` keys). Add every text to both the `en` and `pt` dictionaries, placeholders and `aria-label`s included (a test checks).
- Plugin state on disk goes through `pluginDataFile` and `openStateFile` (or `writeJsonAtomic` for a file that can be rebuilt), and `apply` accepts `config.stateFile` so tests write to a temp folder.
- Colors come from the harness theme tokens (`--dsw-alias-*`). Check panels in light and dark, and with the keyboard.
- A bug fix comes with a test that fails without it. A new package file goes in that package's `files`.
- A pull request that changes the look or the behavior has a print before and after, taken in the real harness and committed under `docs/evidence/<branch>/`.
- Merging a change of `index.json` publishes. Leave `version` and `index.json` out of a pull request that is not meant to publish.
- `index.json` is what people install from. Do not edit or repoint a version that is already listed; release a new one.
