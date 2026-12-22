# ADR 0001: shared code is copied into each plugin by a script

Status: accepted, 2026-12-21

## Context

The four plugins repeated the same route guards, error replies, request deadlines, credential reads, tabs, styles, and fetch helpers. The copies drifted: some routes checked the content type and others did not, one request had a deadline and its twin had none, and the A2UI panel had its own JSON Pointer writer that broke lists.

Two constraints limit how code can be shared:

- Each plugin folder is installed on its own (`dsh plugin add link:<repo>/<plugin>`) and may be published on its own, so it cannot import from a sibling folder.
- The harness serves exactly one browser file per plugin, `client.js`.

## Decision

`shared/host-kit.js` and `shared/client-kit.js` are the only sources. `npm run sync` writes `<plugin>/host-kit.js` and the marked region inside each `client.js` (plus `a2ui-renderer/pointer.js` into its own client). The copies are committed, and a test fails when one is out of date.

## Alternatives

| Option | Why not |
|---|---|
| `import '../shared/…'` | Breaks as soon as a folder is installed from a registry or copied. |
| A fifth "kit" plugin that the others inject | Every install needs two plugins, and a kit upgrade can break the others at runtime. |
| An npm package plus a bundler | Adds a build step, a release to manage, and the first dependencies in a repository that has none. |
| `@deepseek-ai/dsh-client-ui-primitives` for the UI | Its API is still in a release candidate. Worth another look at 0.3.0 stable. |

## Consequences

- A fix in the kit reaches all four plugins in one commit; the diff shows the same change four more times (marked as generated in `.gitattributes`).
- Everyone who edits the kit has to run `npm run sync`. Forgetting it fails `npm test`.
- The kit is coupled to all plugins, so it should hold only what at least two of them use.
- To undo: delete `shared/` and the script. The copies are ordinary files and keep working.
