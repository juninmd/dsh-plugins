# Grok mode

A Grok-style experience for DeepSeek Harness: **your own agents** with a name, personality, avatar, voice, and daily routines right in the main sidebar, plus personality modes, response styles, custom instructions, long-term memory with a private mode, DeepSearch and DeeperSearch research reports, follow-up suggestions, and slash commands.

![An agent's profile, with the agents in the main sidebar](../docs/evidence/grok-mode/agents-profile-pt.png)

## My agents

Each agent is a row in the harness's **main left sidebar**, under Grok mode: its avatar, its name, and a preview of its last message (or its role until it says something). A green dot means it has an active routine. There is no separate list screen.

Click an agent to open its profile:

- **Chat** opens the agent's own session (created on first use, titled with its name, in your first workspace). **New chat** starts another one. Typing in **Message …** or clicking a **suggestion** sends it to that session and opens it.
- The profile opens with a hero card tinted in the agent's color, an "online" presence dot, and the agent's mode and chats.
- **Conversation** shows the agent's latest reply as a chat bubble, with **Listen** to hear it in the agent's voice, a rounded composer, and suggestion cards.
- **Routines** run a prompt in the agent's chat at a local time. A routine repeats weekly on chosen weekdays, monthly on one day (short months use their last day), or once on a date and then pauses. A time missed while the harness was closed runs once when it opens again (the latest one, up to 7 days late; a one-time routine at any delay), and the agent knows it is late. Each one has an on/off switch, **Run now** (a test that leaves the schedule alone), edit, delete, and the result of its last run (running, done, or failed). The agent can also create and manage routines when you ask in the chat (`agent_routine_create`, `agent_routine_update`).
- **Voice** picks one of the browser's speech-synthesis voices for the agent.
- **Edit** changes the name, role, personality text, mode, response style, the model, and the avatar (10 colors, 6 faces, 4 shapes, drawn as SVG).

Inside an agent's chat, the title bar shows the agent's avatar with an "online" chip, and the chat's side panel gets an **Agent** card: avatar, role, two suggestions that go straight into that chat, routine switches, a link to the profile, and **Listen to the last reply**.

In a bound session the agent's persona replaces the global personality: the system prompt says "You are Mika", adds the role and personality text, and applies the agent's own mode and style. Other sessions keep the global Grok mode. Type `/agent <name>` in any chat to bring an agent there, or `/agent off` to remove it.

### Talking to an agent feels like talking to a person

Every agent shares a set of conversation rules in its prompt. It writes like someone texting a person they know, matching your language and energy. It answers with the substance, not with "Great question", and skips headings and bullets in casual chat. It acknowledges feelings before solving, asks at most one question at a time, and brings up what it knows about you naturally. It has opinions, checks facts with tools instead of guessing, and is honest about being an AI agent if you sincerely ask. Agents do not add the "↳ follow-ups" block.

To be smarter about you and the moment, each agent chat also receives a short runtime context with:
- the local date and part of the day;
- the agent's active routines;
- its teammates, so it can suggest `/agent Radar` when research fits better.

Three starter agents are created on first use (Mika, generalist with an 08:00 daily summary; Radar, research with sources; Byte, pragmatic engineer). Create more in **Grok mode → My agents** (up to 24), a grid of agent cards with a **New agent** card. A new agent shows up in the sidebar at once and its profile opens.

| Chat with Mika: avatar in the title, Agent card in the side panel | Grok mode → My agents |
|---|---|
| ![Chat](../docs/evidence/grok-mode/agents-chat-pt.png) | ![Crew](../docs/evidence/grok-mode/agents-crew-pt.png) |

| Agents in the sidebar | A new agent's profile | `/agent Byte` in an ordinary session |
|---|---|---|
| ![Sidebar](../docs/evidence/grok-mode/agents-sidebar-pt.png) | ![Luna](../docs/evidence/grok-mode/agents-luna-pt.png) | ![Command](../docs/evidence/grok-mode/agents-command-pt.png) |

The replies in these screenshots come from the homologation's scripted model. It answers in character and lists what reached the prompt (persona, conversation rules, time and team), so the real tone comes from the model you configure.

![Profile in English](../docs/evidence/grok-mode/agents-profile-en.png)

## Group chats and a model per agent

New in 1.4.0.

- **Group chats.** **Agents > New group** puts 2 to 6 agents in one chat (up to 12 groups). Name who should answer ("Radar and Byte, what is missing?"), speak to everyone, or let the agent who fits best reply. Each answer starts with the agent's name.
- **One turn, one model.** A single reply plays every agent that speaks, so a group costs about the same as an ordinary chat and runs on that chat's model. Group chats see only the shared memories, not each agent's own.
- **A model per agent.** Each agent can use any model the harness offers, for example a cheap one for routines and a strong one for code. It applies to that agent's current and new chats (going back to the default applies to its new chats), and your default model for other chats stays as it is. If the model goes away, the agent's new chats use the default model. Exported profiles leave the model out, because it depends on each harness.
- Deleting an agent takes it out of its groups; a group left with one agent is deleted. The chats stay.

| New group | The group's chat |
|---|---|
| ![New group](../docs/evidence/rivals-2026-12-24/grok-group-new.png) | ![Group chat](../docs/evidence/rivals-2026-12-24/grok-group-chat.png) |

![Model of an agent](../docs/evidence/rivals-2026-12-24/grok-model.png)

## Working like Grok Bot

Version 1.3.0 brings the agents closer to xAI's Grok Bot ([how it works](https://docs.grok.com/grok-bot/how-grok-bot-works)):

- **Each agent has its own memory.** In an agent's chat, `memory_remember` saves to that agent by default. Facts every agent should know, such as your name and time zone, are saved with `scope: "shared"`. A plain chat sees only shared memories. The Memory tab shows who sees each memory and can move it. Deleting an agent deletes its own memories.
- **Live status in the sidebar.** Each agent row shows **working…**, **needs your OK**, **new reply**, or **stopped with an error**. The status comes from the harness's own session status table (`uiSession:sessionStatus`).
- **Notifications.** **Appearance > Notifications** sends a browser notification when an agent finishes, fails, or needs your OK while you are in another tab or window. The notification quotes the reply.
- **Primary agent and hand-offs.** One agent is the primary (⭐): your first contact, told that it coordinates the team. Any agent can hand a task to a teammate with `agent_message`; the teammate works on it in its own chat, which starts with `↪ Name: …`. A guard allows 8 hand-offs every 10 minutes, so agents cannot pass work back and forth forever.
- **Pin and hide.** Pinned agents sit at the top of the sidebar, after the primary. Hidden agents leave the sidebar but keep working; show them again from the Agents tab.

| Hand-off: Radar working on Mika's request | Notifications and the new reply in the sidebar |
|---|---|
| ![Hand-off](../docs/evidence/grok-mode/handoff-working-pt.png) | ![Notifications](../docs/evidence/grok-mode/notify-pt.png) |

| Profile with its own memory and routine history | Who sees each memory |
|---|---|
| ![Profile](../docs/evidence/grok-mode/profile-memory-pt.png) | ![Memory](../docs/evidence/grok-mode/memory-owner-pt.png) |

### Pictures and event routines (1.6.0)

- **Your own picture as the avatar.** In **Edit**, **Use a photo** takes a PNG, JPEG, WebP, or GIF. The panel crops the middle square and shrinks it to a small WebP (at most 24,000 characters as a data URL), so it lives in the state file and never leaves the computer. The shape sets its corners. The picture shows in the sidebar, the profile, the chat header, and in notifications, and it breathes while the agent works. **Remove photo** goes back to the drawn face. Exported profiles carry the picture.
- **Routines that start on an event.** Besides weekly, monthly, and once, a routine can repeat **when something happens**:
  - **after another routine ends** (when it is done, when it fails, or either way). The new run gets the other agent's last reply, so "when Radar's research is done, Mika sums it up in 3 lines" works across agents. A routine cannot follow itself, directly or through others, and at most 10 runs can start each other every 10 minutes;
  - **when the harness opens**, once a day, for a greeting or a "what was left from yesterday".
  In the chat, `agent_routine_create` takes `on: "after-routine"` with `afterAgent` and `afterRoutine` (title or id), or `on: "startup"`.

| Your own picture | A routine that follows Radar's |
|---|---|
| ![Picture](../docs/evidence/grok-mode/photo-edit-pt.png) | ![Event routine](../docs/evidence/grok-mode/event-routine-form-pt.png) |

| Mika starts as soon as Radar is done, with its reply | Routines after another one and on opening |
|---|---|
| ![Chain](../docs/evidence/grok-mode/event-routine-chain-pt.png) | ![Startup](../docs/evidence/grok-mode/event-routine-startup-pt.png) |

## Bot settings, import and export

**Grok mode** opens on four tabs: **Agents**, **Personality**, **Memory**, and **Appearance**.

The **Agents** tab is the bot settings screen. Each agent is a row with its avatar, role, mode, style, routine count, and these actions:
- **Profile**;
- **Edit**, which opens the editor inline;
- **Export**, which downloads one profile;
- **Duplicate**;
- **Delete**, which asks for confirmation.

The toolbar has **New agent**, **Import**, and **Export all**. The **Same name** choice decides what an import does when an agent with that name already exists: keep both (the import becomes "Mika (2)"), replace, or skip.

Profiles are JSON in the format `grok-mode.agent-profiles` (version 1). A profile carries the name, role, personality, mode, style, voice, avatar, and routines. It never carries ids, chat bindings, or last messages. Import accepts a full file, an array of profiles, or one profile. Imported routines always start paused, so a shared profile never runs prompts on its own.

![Bot settings](../docs/evidence/grok-mode/bots-manager-pt.png)

| Editing an agent inline | Bots managed from the chat with tools |
|---|---|
| ![Edit](../docs/evidence/grok-mode/bots-edit-pt.png) | ![Tools](../docs/evidence/grok-mode/bots-tools-pt.png) |

## Sidebar layout

**Appearance** restyles the harness's own left sidebar so more fits on screen:

| Standard | Compact (default) | Grid |
|---|---|---|
| The harness's original spacing | 28px rows and tighter gaps | Compact, with panels and agents in two columns; previews hide |

![Compact sidebar](../docs/evidence/grok-mode/sidebar-compact-pt.png)
![Grid sidebar](../docs/evidence/grok-mode/sidebar-grid-pt.png)

The layouts are a stylesheet scoped to the sidebar plugin's root (`[data-plugin="@deepseek-ai/dsh-client-ui-sidebar"]`). It matches the readable suffixes the harness keeps in its CSS-module class names (`_panelRow`, `_sessionRow`, `_panelList`). A harness update that renames those classes falls back to the standard look rather than breaking anything. Pick **Standard**, or turn the plugin off, to get the original back.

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
| Agent persona (bound sessions) | Same section `grok-mode:personality`: "You are <name>", role, personality text, then the agent's own mode and style rules |
| Group chat | Same section: the members with their role and personality text, and the rules for who answers |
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
| `agent_list` | List the agents with role, mode, style, avatar, and routines. |
| `agent_create` | Create an agent (name, role, personality, mode, style, voice, avatar). |
| `agent_update` | Change any of those fields on a named agent, or on the agent of this chat. |
| `agent_delete` | Delete an agent. Requires `confirm: true`, which the model sets only when the user asked. |
| `agent_export` | Return profiles as portable JSON, for all agents or the ones named. |
| `agent_import` | Import profiles from JSON (rename, replace, or skip on name conflicts); routines arrive paused. |
| `agent_routine_create` | Add a routine (title, `HH:MM`, prompt; weekly on weekdays, monthly on a day, once on a date, or on an event: after another routine or when the harness opens) to the agent of this chat or to a named one. |
| `agent_routine_update` | Pause, resume, run now, edit, or delete a routine by title or id. |
| `agent_message` | Hand a task to a teammate agent, queued in its own chat (8 hand-offs every 10 minutes at most). |

## Slash commands

| Command | Effect |
|---|---|
| `/grok [grok\|fun\|deepsearch\|deepersearch\|off\|status]` | Show the status or switch the mode. |
| `/style [default\|concise\|formal\|socratic]` | Show or switch the response style. |
| `/private [on\|off]` | Toggle private mode. |
| `/remember <fact>` | Save a memory without spending a model turn. |
| `/forget <id\|words>` | Forget a memory. |
| `/memories [words]` | List memories. |
| `/agent [name\|off]` | Bring one of your agents into this session, or remove it. |

Commands register only where the composition mounts `@deepseek-ai/dsh-commands` (the Web and TUI profiles do).

## Storage and privacy

State lives in `$DSH_HOME/data/grok-mode/state.json` (default `~/.dsh/data/grok-mode/state.json`), written atomically with `0600` permissions inside a `0700` directory. A file that cannot be read (a disk error, a slip in a manual edit) is renamed to `state.json.unreadable-<time>` instead of being replaced, and the panel says where it is until you repair or delete that file. Nothing leaves the machine except what the model sees in its prompt. Set `stateFile` in the plugin config to move it. The `memory_remember` tool tells the model never to store secrets. At most 200 memories are kept; the least recently updated one is dropped first.

Agents, groups, routines, session bindings, and last-message previews live in the same file. Routines run while the harness is running: a 30-second timer checks for due routines (local time, one run per scheduled time) and sends the prompt through the harness's session controller; one that cannot start is tried 3 times, 10 minutes apart. Set `agentCwd` in the plugin config to put agent chats in a specific directory instead of the first workspace.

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
