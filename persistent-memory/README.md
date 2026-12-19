# Persistent Bot Memory (`@local/persistent-memory`)

Grok-bot-style bot **Soul (`SOUL.md`)**, persistent persona, long-term memory, and cross-conversation history for DeepSeek Harness.

## Features

- **Bot Soul (`SOUL.md`)**: structured identity, voice/personality, core values, and boundaries — plus an optional full `SOUL.md` markdown override prepended to `promptContext`.
- **Persistent Bot Persona**: store name, tone, default language, and custom instructions across conversations.
- **Categorized Long-Term Memory**: `preference`, `fact`, `context`, and `instruction` entries with tags, importance (`1–5`), pinning, optional expiration (`expiresAt`), and automatic deduplication.
- **Weighted Recall & Prompt Context**: ranks memories by token/tag overlap, exact match, pinned status, importance, and recency, producing a compact `promptContext` block.
- **Episodic Conversation Summaries**: keeps concise summaries of previous sessions so the bot retains continuity.
- **Atomic Disk Persistence**: saves to `~/.dsh/persistent-memory.json` (or `DSH_MEMORY_PATH`) using temp-file + atomic rename.
- **Export / Import & A2UI Card Output**: export/import JSON snapshots, read `GET /api/memory/state?format=soul`, and emit an A2UI v1.0 Card surface (`GET /api/memory/state?format=a2ui`).
- **Agent tools**: `memory_recall`, `memory_remember`, `memory_forget`, `memory_soul`, `memory_persona`, and `memory_summarize`.

## Testing

```bash
npm test
```
