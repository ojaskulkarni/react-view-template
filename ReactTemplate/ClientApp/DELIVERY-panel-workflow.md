# Delivery — PanelHost 0.7.3 panel workflow fixes

## What changed

- Ask remains a resizable floating panel, opened near the lower-right corner. Opening a regular panel while Ask has focus now uses the last active docked workspace panel as its placement reference, so the new panel is not added inside Ask. With no docked workspace panel, it opens in an independent floating group.
- Ask context now follows the last active docked panel while Ask is focused. Record-first updates such as “Update Elena Brooks's phone number to 111” resolve the named entity and target its already-open MVC edit form when available. Existing role checks and save confirmation are unchanged.
- Chart panels now include a Value selector populated from numeric fields in the loaded entity schema. The chart's original aggregate remains selectable, and changing the selected field drives the chart and its month-filtered list. Existing schema-backed query filters remain available.
- Kept the manifest at v1 and incremented PanelHost to 0.7.3.

## Integration points

- Panel placement and Ask context: `src/panels/binding.tsx`, `src/panels/engine.ts`, and `src/panels/openers.ts`.
- Record-first Ask update parsing and open-form preference: `Agent/AskUpdateResolver.cs`.
- Schema-driven chart values and aggregation: `src/schema/chart-panels-core.ts` and `src/schema/chart-panels.tsx`.

## Validation

- `npm test`: 658 passed, 0 failed.
- `npm run lint`: passed with existing warnings.
- `npm run build`: passed; Vite reports the existing large JavaScript chunk warning.
- `dotnet build ReactTemplate/ReactTemplate.sln -c Debug --no-restore`: passed.
- `dotnet run --project tests-ef/EfCheck/EfCheck.csproj -c Debug`: all smoke checks passed, including the record-first update against an open MVC form.

## Remaining diagnostic

The slower queued panel load was not changed or attributed to Azure. If it recurs, capture per-request timings and compare them with Azure app and database telemetry.

## Deployment

Pushing these validated changes to `main` triggers the repository's Azure deployment workflow. Confirm the workflow run succeeds before treating the public site as updated.
