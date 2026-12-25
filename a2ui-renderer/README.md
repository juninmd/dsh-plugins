# A2UI Surfaces (`@local/a2ui-renderer`)

Declarative Agent-to-User Interface (**A2UI v0.9 / v0.9.1 / v1.0**) renderer plugin for DeepSeek Harness.

![A sales dashboard drawn inside the agent's answer](../docs/evidence/rivals-2026-12-24/a2ui-chat-dark.png)

## Features

- **Draws inside the chat.** `a2ui_render` shows its surface in the conversation while the agent works, and under the finished answer afterwards. The A2UI panel keeps the last 50 surfaces of every chat.
- **Clicks answer in the chat.** A button sends its action and the form values as your next message, so the agent carries on by itself. A click in the panel, or one with more than 8,000 characters, waits for `a2ui_actions`.
- **Charts** (`bar`, `line`, `area`, `pie`, `donut`) with a reading line for mouse and arrow keys, a table view of the same numbers, and colors checked for color blindness in the light and dark themes. No library: the plugin draws the SVG.
- **The official v0.9 and v1.0 catalog**: icons, choice pickers, sliders, dialogs, media, simple Markdown, one component repeated for each item of a list, checks that explain what is missing, and functions such as `formatString` and `formatDate`. Both spellings work (`path` and `@path`, `call` and `@call`).
- **Sortable tables**, **tabs**, and **metrics** with a change against another period.
- Surfaces survive a restart (`$DSH_HOME/data/a2ui-renderer/surfaces.json`, readable by you only; set `stateFile` in the plugin config to move it). When there are 50, a new one replaces the one untouched for longest.
- An image, video, or sound inside a chat loads only after you click, because loading it tells its server that you opened the chat.
- Safe, declarative component catalog (`Column`, `Row`, `Card`, `Text`, `Heading`, `Button`, `TextField`, `TextArea`, `CheckBox`, `Select`, `DateTimeInput`, `Badge`, `Divider`, `Image`, `List`, `Modal`, `ProgressBar`, `Chart`, `Table`, `Tabs`, `Metric`, `Icon`, `ChoicePicker`, `Slider`, `Video`, `AudioPlayer`) with zero `dangerouslySetInnerHTML`, zero `eval`, and strict URL sanitization (`http:`, `https:`, `mailto:`).
- RFC 6901 JSON Pointer data binding with prototype-pollution guards (`__proto__`, `constructor`, `prototype` blocked) and two-way form binding.
- Supports all A2UI agent-to-renderer messages: `createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`, `callRendererFunction` (v1.0), and `agentFunctionResponse` (v1.0).
- Parses JSON objects, arrays, JSONL streams, and `<a2ui-json>...</a2ui-json>` blocks.
- `ProgressBar`: with `max`, `value` is measured against it; without it, values up to 1 are fractions (`0.7` is 70%) and larger ones are percentages.
- A component that contains itself is drawn once, and each surface draws at most 2000 components, so a faulty message cannot freeze the panel.
- Built-in JSON Composer with one-click **Approval Card** and **Form Surface** samples.
- Authenticated Host routes: `GET`/`DELETE /api/a2ui/surfaces`, `POST /api/a2ui/messages`, `GET`/`POST /api/a2ui/actions`.
- Agent tools: `a2ui_render` and `a2ui_actions`. Each action returned by `a2ui_actions` includes the surface's `dataModel` as it was when the user clicked, so typed form values reach the agent even when the button declares no `context` bindings.

## Testing

```bash
npm test
```
