# Delivery — PanelHost 0.7.2 panel interactions and Ask chart routing

## What changed

- Added a narrow left-edge hover target that opens the existing panel launcher for mouse users. The existing launcher button remains available, and the hover target is disabled on touch-only devices.
- Replaced the layout menu's Bootstrap JavaScript toggle with a React-controlled menu. A click opens it; an outside click or Escape closes it.
- Exposed schema-backed query builders when chart and direct-entity panels open. Their field choices come from the existing entity schema.
- Added closed built-in panels to Ask context while keeping Ask itself out of the context list. Ask can now open a registered chart panel in its own window. Existing open panel context is preserved for edit/change/save requests.
- Kept the manifest contract at v1 and incremented PanelHost to 0.7.2.

## Integration points

- The edge reveal is in `ClientApp/src/App.tsx` and `ClientApp/src/styles/shell.css`.
- Layout menu state is owned by `ClientApp/src/panels/Launcher.tsx`.
- Chart routing and closed-panel context span `ClientApp/src/agent/AskPanel.tsx`, `ask-panels.ts`, `ask-client.ts`, `panels/openers.ts`, and `Agent/AskService.cs`.
- Query field pickers are controlled by `queryOpen` in `ClientApp/src/schema/chart-panels.tsx` and `direct-entity.tsx`.

## Validation

- `npm test`: 652 passed, 0 failed.
- `npm run test:coverage`: 652 passed, 0 failed.
- `npm run lint`: passed with 10 warnings.
- `npm run build`: passed; Vite reports the existing large JavaScript chunk warning.
- `dotnet build ReactTemplate.sln -c Debug --no-restore`: passed.
- `dotnet run --project tests-ef/EfCheck/EfCheck.csproj -c Debug`: all checks passed.

## Follow-up observation

The delayed spinner is associated with queued panel data requests. Azure database latency is plausible, but this change set did not measure request duration or inspect Azure telemetry. It remains a low-priority diagnostic item; capture per-request timings and compare them with Azure database/app logs before changing queue or spinner behavior.

## Deployment

Pushing the validated changes to `main` triggers the repository's Azure deployment workflow. Confirm the new workflow run reaches success before treating the public site as updated.
