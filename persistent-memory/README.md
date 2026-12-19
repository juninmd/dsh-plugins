# Persistent Bot Memory (`@local/persistent-memory`)

Grok-bot-style **persistent chat**, **secure credential/secret input cards**, **Soul (`SOUL.md`)**, persistent persona, long-term memory, and cross-conversation history for DeepSeek Harness.

## Features

- **Persistent Bot Chat (default tab)**: Grok-bot-style thread pinned at the top of the left sidebar (`order: 5`), persisted across sessions with slash commands (`/remember <fact>`, `/secret <KEY_NAME>`, `/clear`) and one-click **Remember** buttons on messages.
- **Secure Credential / Secret Input Cards**: inline masked password cards rendered inside the chat (either manually via **+ Secret / Password** or triggered by the agent via `bot_request_secret`). Secret values are stored exclusively in the Host `credentials` store (`persistent-memory/secret/<key>`) and are never saved in chat history or returned to the browser.
- **Bot Soul (`SOUL.md`)**: structured identity, voice/personality, core values, and boundaries — plus an optional full `SOUL.md` markdown override prepended to `promptContext`.
- **Persistent Bot Persona**: store name, tone, default language, and custom instructions across conversations.
- **Categorized Long-Term Memory**: `preference`, `fact`, `context`, and `instruction` entries with tags, importance (`1–5`), pinning, optional expiration (`expiresAt`), and automatic deduplication.
- **Weighted Recall & Prompt Context**: ranks memories by token/tag overlap, exact match, pinned status, importance, and recency, producing a compact `promptContext` block.
- **Episodic Conversation Summaries**: keeps concise summaries of previous sessions so the bot retains continuity.
- **Atomic Disk Persistence**: saves non-secret state to `~/.dsh/persistent-memory.json` (or `DSH_MEMORY_PATH`) using temp-file + atomic rename.
- **Export / Import & A2UI Card Output**: export/import JSON snapshots, read `GET /api/memory/state?format=soul`, and emit an A2UI v1.0 Card surface (`GET /api/memory/state?format=a2ui`).
- **Agent tools**: `memory_recall`, `memory_remember`, `memory_forget`, `memory_soul`, `memory_persona`, `memory_summarize`, `bot_chat_history`, `bot_request_secret`, and `bot_has_secret`.

## Testing

```bash
npm test
```
