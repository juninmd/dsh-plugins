# Grok mode

A Grok-style experience for DeepSeek Harness: personality modes, response styles, custom instructions, long-term memory with a private mode, DeepSearch and DeeperSearch research reports, follow-up suggestions, slash commands, and a sidebar panel to control it all.

![Grok mode panel in Portuguese](../docs/evidence/grok-mode/panel-pt.png)

## Inspired by Grok

| Grok | Grok mode in DeepSeek Harness |
|---|---|
| Witty, "Hitchhiker's Guide" personality and Fun mode | **Grok** and **Fun** modes |
| DeepSearch and DeeperSearch | **DeepSearch** (3 to 6 searches) and **DeeperSearch** (8 to 15 searches on primary sources, structured report with a confidence line) using the harness's `web_search` and `web_fetch` |
| Customize presets: Concise, Formal, Socratic | **Response style**: Default, Concise, Formal, Socratic, combinable with any mode |
| Custom instructions: "What should Grok know about you?" and "How should Grok respond?" | The same two fields, 4,000 characters each, sent with every session |
| Memory you can review, edit, and delete | Memory list with edit, forget, forget all, filter, and JSON export; the agent can remember, search, correct, and forget |
| Private Chat | **Private mode**: memories are hidden from the agent and nothing new is saved |
| Tasks | Every mode tells the agent to use the harness's `schedule_create` for reminders and recurring work |
| Suggested follow-ups | Up to three follow-up questions under a `↳` line (off in Concise style) |

## Screenshots

All taken inside DeepSeek Harness 0.3.0-rc.4 (see [homolog](../homolog/README.md)).

| Personality, style, and private mode (English) | Memory and prompt ideas |
|---|---|
| ![English panel](../docs/evidence/grok-mode/panel-en.png) | ![Memory](../docs/evidence/grok-mode/memory-pt.png) |

| Private mode on | Slash commands in the chat |
|---|---|
| ![Private mode](../docs/evidence/grok-mode/private-pt.png) | ![Commands](../docs/evidence/grok-mode/chat-commands.png) |

![Agent switching to DeeperSearch and searching memories](../docs/evidence/grok-mode/chat-tools.png)

## How it reaches the model

| Piece | Where |
|---|---|
| Mode, style, memory rules, follow-ups | System-prompt section `grok-mode:personality` at order 10100, after first-party guidance and before the deployment persona suffix |
| Custom instructions | Section `grok-mode:custom-instructions` at order 10110, marked as user preferences that never override safety or permission rules |
| Memories | Runtime context `grok-mode:memories` (newest 40, at most 4,000 characters), marked as background rather than instructions; empty in private mode |

Changes apply to every session from the next model step. A running session receives them as an incremental system update with a replacement notice, so earlier turns keep their cache.

## Agent tools

| Tool | Purpose |
|---|---|
| `grok_mode` | Read or switch the mode (`grok`, `fun`, `deepsearch`, `deepersearch`, `off`), the style (`default`, `concise`, `formal`, `socratic`), and follow-ups. Private mode is left to the user. |
| `memory_remember` | Save one self-contained fact (at most 500 characters, up to 5 tags). Duplicates are merged. Refused in private mode. |
| `memory_search` | Search memories, ignoring accents and case; no query lists the newest. |
| `memory_update` | Correct a memory by id. |
| `memory_forget` | Delete by id, or by query when exactly one memory matches; otherwise returns candidates. |

## Slash commands

| Command | Effect |
|---|---|
| `/grok [grok\|fun\|deepsearch\|deepersearch\|off\|status]` | Show the status or switch the mode. |
| `/style [default\|concise\|formal\|socratic]` | Show or switch the response style. |
| `/private [on\|off]` | Toggle private mode. |
| `/remember <fact>` | Save a memory without spending a model turn. |
| `/forget <id\|words>` | Forget a memory. |
| `/memories [words]` | List memories. |

Commands register only where the composition mounts `@deepseek-ai/dsh-commands` (the Web and TUI profiles do).

## Storage and privacy

State lives in `$DSH_HOME/data/grok-mode/state.json` (default `~/.dsh/data/grok-mode/state.json`), written atomically with `0600` permissions inside a `0700` directory. Nothing leaves the machine except what the model sees in its prompt. Set `stateFile` in the plugin config to move it. The `memory_remember` tool tells the model never to store secrets. At most 200 memories are kept; the least recently updated one is dropped first.

HTTP route: `GET`/`POST /api/grok-mode/state` with `auth: 'required'`, so only authenticated owner connections reach it.

## Install

Open **Plugins → Add plugin** and choose this folder, or:

```bash
dsh plugin --profile web add link:/path/to/dsh-plugins/grok-mode
```

## Test

```bash
npm --prefix grok-mode test
```

## Sources for the Grok features

- [Grok customization presets (Grokipedia)](https://grokipedia.com/page/Grok_customization_presets)
- [Grok features overview (Suprmind)](https://suprmind.ai/hub/grok/grok-features/)
- [Grok custom instructions guide (uniflow)](https://www.uniflow.kr/en/grok-custom-instructions-setup-guide-workspaces-agents/)
