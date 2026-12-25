# Delivery — PanelHost 0.7.1 direct-entity hook fix

## Changes

| File | Change |
| --- | --- |
| `ReactTemplate/ClientApp/src/schema/direct-entity.tsx` | Moved the filtered-row `useMemo` above the invalid-entity early return so React hook order is stable for every descriptor. |
| `ReactTemplate/ClientApp/package.json` | Added `npm test` and `npm run test:coverage`, using Bun with four parallel workers. |
| `ReactTemplate/ClientApp/src/agent/ask-core.ts` | Bumped the PanelHost version to 0.7.1. |
| `LIBRARY.md`, `LIBRARY-CHANGELOG.md` | Updated the library version, test commands, compatibility row, and changelog. |

## Verification

Checked in an isolated copy of the clean local repository:

- `npm run lint`: passes with 10 existing warnings and no errors.
- `npm run test:coverage`: 647 passed, 0 failed; 87.56% functions and 89.64% lines.
- `npm run build`: passes; output JS 1,015.85 kB raw / 276.42 kB gzip and CSS 383.19 kB raw / 45.61 kB gzip. Vite reports the existing >500 kB JS chunk warning.
- `dotnet build ReactTemplate.sln -c Debug --no-restore`: passes with 0 warnings and 0 errors.

## Scope and remaining work

This patch fixes a real lint-blocking hook-order issue and makes the passing test setup repeatable. It does not complete a full extraction into a separately published package: library components still use the reference application's Redux store, API routes, and host configuration. A host adapter/provider boundary remains the main maintainability step before claiming the library can be dropped into an arbitrary MVC application without code changes.

The local web app was not started because it requires the host's configured `PanelDb` connection. No Azure publish was attempted. The client test/build outputs are ignored build artifacts; no generated `bin`, `obj`, `dist`, or `node_modules` content belongs in Git.

## Owner smoke steps

1. Start the MVC app with its configured `PanelDb` connection.
2. Start the client dev server or open the published app.
3. Open the Entity Diagram and a direct-entity panel; confirm its list, filters, and chart render.
4. Run `npm test`, `npm run test:coverage`, `npm run lint`, `npm run build`, and `dotnet build`.
5. Review the diff and delivery note before committing.
