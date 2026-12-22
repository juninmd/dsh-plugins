# Working in this repository

DeepSeek Harness plugins, one standalone package per folder: `a2ui-renderer`, `grok-mode`, `mcp-client`, `pr-dashboard`. Node.js 20.3+, ES modules, no runtime dependencies, no build step.

## Commands

- `npm test`: every suite, the same command CI runs.
- `npm run sync`: rewrite the generated copies after editing `shared/` or `a2ui-renderer/pointer.js`.
- `npm run release-index`: list a plugin's new version in `index.json`, after committing it (README, "Releasing a plugin").
- `node bench/run.mjs [filter]`: Host hot paths; compare with the base branch.
- `homolog/README.md`: run the plugins inside a real harness with a scripted model, no API key.

## Rules

- Never edit `<plugin>/host-kit.js` or the `#region … (generated …)` blocks in `client.js`. Edit the source and run `npm run sync` ([ADR 0001](docs/adr/0001-shared-kit.md)).
- Register routes with `kit.route` and tools with `kit.tool`, and make outbound calls with `fetchWithDeadline`. They carry the authentication, body limits, error codes, and timeouts.
- Tokens stay on the Host: never return, log, or send one to an origin other than the one it was saved for.
- The Host answers failures with a stable `code`; the panel translates it. Add every text to both the `en` and `pt` dictionaries.
- Colors come from the harness theme tokens (`--dsw-alias-*`). Check panels in light and dark, and with the keyboard.
- A bug fix comes with a test that fails without it. A new package file goes in that package's `files`.
- `index.json` is what people install from. Do not edit or repoint a version that is already listed; release a new one.
- `locale/<lang>.json` uses the key `meta` (`title`, `description`); the harness ignores any other.
