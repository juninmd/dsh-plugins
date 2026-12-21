# A2UI Surfaces (`@local/a2ui-renderer`)

Declarative Agent-to-User Interface (**A2UI v0.9 / v0.9.1 / v1.0**) renderer plugin for DeepSeek Harness.

## Features

- Safe, declarative component catalog (`Column`, `Row`, `Card`, `Text`, `Heading`, `Button`, `TextField`, `TextArea`, `CheckBox`, `Select`, `DateTimeInput`, `Badge`, `Divider`, `Image`, `List`, `Modal`, `ProgressBar`) with zero `dangerouslySetInnerHTML`, zero `eval`, and strict URL sanitization (`http:`, `https:`, `mailto:`).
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
