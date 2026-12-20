# Grok mode

A Grok-style experience for DeepSeek Harness: a witty personality layer, long-term memory across sessions, DeepSearch research reports, follow-up suggestions, slash commands, and a sidebar panel to control it all.

![Grok mode panel](../docs/evidence/grok-mode-panel.png)

## What it adds

| Feature | How it works |
|---|---|
| **Personality modes** | `grok` (default: witty, direct, truth-seeking, at most one joke), `fun` (playful and irreverent, still accurate), `deepsearch` (3 to 6 web searches, cross-checked report with sources), `off`. Rendered as the `grok-mode:personality` system-prompt section at order 10100, after first-party guidance and before the deployment persona suffix. |
| **Long-term memory** | Facts and preferences saved with `memory_remember` are given to the model in every session as the `grok-mode:memories` runtime context (newest 40, at most 4,000 characters), marked as background rather than instructions. |
| **Follow-up suggestions** | On by default: answers end with up to three follow-up questions under a `↳` line. Toggle in the panel or with `grok_mode({ followUps: false })`. |
| **Real-time first** | Every mode tells the model to use `web_search` / `web_fetch` for anything that can change and to cite links. |
| **Answers in your language** | Every mode answers in the language the user writes in. |

Mode changes apply to every session from the next model step. A running session receives the new personality as an incremental system update with a replacement notice, so earlier turns keep their cache.

## Agent tools

| Tool | Purpose |
|---|---|
| `grok_mode` | Read or switch the mode (`grok`, `fun`, `deepsearch`, `off`) and the follow-up setting. |
| `memory_remember` | Save one self-contained fact (at most 500 characters, up to 5 tags). Duplicates are merged. |
| `memory_search` | Search memories, ignoring accents and case; no query lists the newest. |
| `memory_forget` | Delete by id, or by query when exactly one memory matches; otherwise returns candidates. |

## Slash commands

| Command | Effect |
|---|---|
| `/grok [grok\|fun\|deepsearch\|off]` | Show or switch the mode. |
| `/remember <fact>` | Save a memory without spending a model turn. |
| `/forget <id\|words>` | Forget a memory. |
| `/memories [words]` | List memories. |

Commands register only where the composition mounts `@deepseek-ai/dsh-commands` (the Web and TUI profiles do).

## Panel

**Grok mode** in the sidebar lets you pick a mode, toggle follow-ups, add, filter, and forget memories, and copy prompt ideas. English and Portuguese.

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
