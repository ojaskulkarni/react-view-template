# Delivery - Dockview, chart, and Ask improvements

PanelHost 0.7.4. This delivery completes the requested View Template improvements. The Dashboard Template remained read-only and was not built or modified.

## What changed

- Dockview headers now expose only supported actions, use the live selected panel callbacks, and keep refresh/export errors visible. The More menu is compact and rendered in a fixed-position portal, so a floating panel's body cannot intercept its actions.
- Ctrl+Tab and Ctrl+Shift+Tab activate the next/previous Dockview panel. The Layout dropup supports keyboard navigation, Escape, focus return, and small viewports.
- Direct-entity and embedded entity charts share schema-backed category, series, and numeric measure mappings. Forced refreshes wait for any active fetch, then publish the fresh rows to every open consumer; mappings are sanitized against the current schema.
- Ask can export the active table using its current filters and displayed columns. Exports include all matching rows, not just a page. The client rejects redirects, login/error pages, wrong MIME types, and empty files; negated export instructions do not start a download.
- Chart reports are used only for mappings the server can represent. Scatter, multi-series, and signed-value mappings export the filtered table instead; negative pie charts show a clear explanation rather than invalid slices.
- Voice input waits 1.2 seconds after a final result, suppresses repeated finals, and leaves the recognized request editable or cancellable before submission. If Ask is busy, the pending transcript waits instead of being dropped.
- The loading screen now includes an accessible spinner. Redux Persist's CommonJS reconciler interop is guarded and covered so old saved layouts do not strand the shell at startup.
- MVC save confirmation and validation flows remain intact; no MVC master/edit behavior was intentionally changed. Unauthenticated `/Export` requests now return 401 instead of redirecting to the sign-in page.

## Changed files and byte sizes

Sizes are the complete working-tree file sizes after the changes, not diff sizes. The table lists the 46 implementation, test, and library-documentation files; this delivery note itself and the pre-existing `.gitignore` edit are intentionally excluded.

| File | Change | Bytes |
|---|---|---:|
| `LIBRARY-CHANGELOG.md` | Record PanelHost 0.7.4 behavior and `/Export` authentication handling. | 23,977 |
| `LIBRARY.md` | Document current toolbar, chart, Ask, keyboard, refresh, and export behavior. | 39,559 |
| `ReactTemplate/Auth/PanelHostAuth.cs` | Return 401 for unauthenticated export data requests instead of login HTML. | 10,723 |
| `ReactTemplate/ClientApp/LIBRARY-CHANGELOG.md` | Keep the client library changelog and host auth note in sync. | 6,287 |
| `ReactTemplate/ClientApp/LIBRARY.md` | Keep the client library behavior documentation in sync. | 19,312 |
| `ReactTemplate/ClientApp/index.html` | Add the accessible startup loading indicator. | 1,100 |
| `ReactTemplate/ClientApp/src/App.tsx` | Wire panel cycling and startup shell behavior. | 17,324 |
| `ReactTemplate/ClientApp/src/main.tsx` | Render the initial loading state and initialize the app. | 2,703 |
| `ReactTemplate/ClientApp/src/agent/AskPanel.tsx` | Route Ask actions through live callbacks; preserve pending dictation while Ask is busy. | 27,332 |
| `ReactTemplate/ClientApp/src/agent/ask-core.ts` | Reject negated export intents and describe table-only chart fallbacks; version 0.7.4. | 19,857 |
| `ReactTemplate/ClientApp/src/agent/ask-panels.ts` | Resolve current panel data/actions and keep Ask-opened panels in the main workspace. | 29,533 |
| `ReactTemplate/ClientApp/src/agent/ask-voice.ts` | Delay/deduplicate final speech and reschedule until Ask can submit. | 6,519 |
| `ReactTemplate/ClientApp/src/data/queryClient.ts` | Serialize forced in-flight refreshes and notify every shared-row consumer. | 4,320 |
| `ReactTemplate/ClientApp/src/panels/ExportMenu.tsx` | Reuse the current panel export snapshot and clarify all-filtered-rows behavior. | 2,903 |
| `ReactTemplate/ClientApp/src/panels/Launcher.tsx` | Add keyboard-operable Layout menu behavior and viewport-fit dropup placement. | 30,341 |
| `ReactTemplate/ClientApp/src/panels/binding.tsx` | Add capability-aware header actions, panel cycling, and the floating-menu portal. | 59,108 |
| `ReactTemplate/ClientApp/src/panels/engine.ts` | Implement panel activation, layout actions, and support-aware Dockview operations. | 60,122 |
| `ReactTemplate/ClientApp/src/panels/export-client.ts` | Export filtered rows/columns; validate file MIME/body and reject signed chart reports. | 6,348 |
| `ReactTemplate/ClientApp/src/panels/facade.ts` | Expose the active panel operations used by the shell and Ask. | 1,798 |
| `ReactTemplate/ClientApp/src/panels/mvc-bodies.tsx` | Supply MVC master export snapshots and protect dirty edits from refresh. | 28,011 |
| `ReactTemplate/ClientApp/src/schema/chart-panels-core.ts` | Share numeric measure coercion for chart aggregation. | 7,462 |
| `ReactTemplate/ClientApp/src/schema/chart-panels.tsx` | Add schema-backed controls and subscribe to shared entity rows. | 18,779 |
| `ReactTemplate/ClientApp/src/schema/chart-view.tsx` | Render mapped multi-series data and explain invalid negative pie slices. | 16,171 |
| `ReactTemplate/ClientApp/src/schema/charts.ts` | Add aggregation/report capability helpers and reject negative pie geometry. | 11,204 |
| `ReactTemplate/ClientApp/src/schema/direct-entity-core.ts` | Add the shared entity-row cache key and query helpers. | 11,466 |
| `ReactTemplate/ClientApp/src/schema/direct-entity.tsx` | Synchronize entity filters/chart mappings and use table-only exports for unsupported mappings. | 30,708 |
| `ReactTemplate/ClientApp/src/schema/er-diagram.tsx` | Share selected-entity chart settings with the direct entity view. | 8,569 |
| `ReactTemplate/ClientApp/src/schema/panel-settings.ts` | Sanitize and persist chart field mappings and panel settings. | 7,532 |
| `ReactTemplate/ClientApp/src/schema/query-conditions.ts` | Keep query-condition application consistent across chart/list views. | 10,179 |
| `ReactTemplate/ClientApp/src/store/layoutSlice.ts` | Preserve sanitized settings snapshots through Redux layout updates. | 28,957 |
| `ReactTemplate/ClientApp/src/store/store.ts` | Safely unwrap the Redux Persist CommonJS reconciler export. | 6,294 |
| `ReactTemplate/ClientApp/src/styles/shell.css` | Compact the toolbar and distinguish selected/focused/disabled states; layer the portal menu above floating content. | 24,979 |
| `ReactTemplate/ClientApp/tests/ask-contract.test.ts` | Cover negated export routing and chart-omission receipts. | 5,637 |
| `ReactTemplate/ClientApp/tests/ask-file-export.test.ts` | Cover filtered exports, login-page/empty-file rejection, and signed chart guards. | 6,796 |
| `ReactTemplate/ClientApp/tests/ask-panels.test.ts` | Cover current-panel resolution and Ask panel routing. | 16,984 |
| `ReactTemplate/ClientApp/tests/ask-voice.test.tsx` | Cover delayed submission, busy retry, and duplicate-final suppression. | 7,064 |
| `ReactTemplate/ClientApp/tests/chart-view.test.tsx` | Cover mapped charts and negative-pie explanation. | 6,623 |
| `ReactTemplate/ClientApp/tests/engine.test.ts` | Cover actual panel actions and keyboard panel activation. | 68,197 |
| `ReactTemplate/ClientApp/tests/launcher-visibility.test.ts` | Cover Layout menu keyboard/focus behavior, selected states, and floating-menu portal rendering. | 5,730 |
| `ReactTemplate/ClientApp/tests/panel-list-filters.test.ts` | Cover filter behavior across list/chart views. | 11,196 |
| `ReactTemplate/ClientApp/tests/panel-settings.test.ts` | Cover chart mapping persistence and stale schema fields. | 13,402 |
| `ReactTemplate/ClientApp/tests/rehydrate-old-layout.test.ts` | Cover old persisted layouts and reconciler compatibility. | 5,642 |
| `ReactTemplate/ClientApp/tests/schema-charts.test.ts` | Cover schema aggregation, export mapping limits, and signed pie values. | 7,462 |
| `ReactTemplate/ClientApp/tests/schema-direct-entity.test.ts` | Cover synchronized forced refreshes for active queries and all consumers. | 12,622 |
| `ReactTemplate/ClientApp/tests/schema-er-diagram.test.ts` | Cover selected-entity chart settings and data integration. | 4,076 |
| `ReactTemplate/ClientApp/tests/shell2.test.ts` | Cover startup and shell-level behavior. | 4,810 |

## Verification

| Check | Result |
|---|---|
| `npm test` | 704 passed, 0 failed. |
| `npm run test:coverage` | 704 passed, 0 failed; 89.63% function coverage and 91.69% line coverage. |
| Focused launcher/menu regression test | 12 passed, 0 failed. |
| `npm run lint` | Exit 0; 13 React warnings remain, no lint errors. |
| `npm run build` | `tsc -b` and Vite production build succeeded. JS: 1,042.62 kB raw / 284.76 kB gzip; CSS: 386.63 kB raw / 46.23 kB gzip. Vite retains its >500 kB chunk advisory. |
| `dotnet build ReactTemplate/ReactTemplate.sln` | Succeeded with 0 warnings and 0 errors. |
| `dotnet test ReactTemplate/ReactTemplate.sln` | Exit 0; the solution contains no .NET test project. |
| `dotnet run --project tests-ef/EfCheck/EfCheck.csproj` | 134 PASS, 0 FAIL. |
| `dotnet publish ReactTemplate/ReactTemplate.csproj -c Release` | Succeeded; published `wwwroot/index.html` references the generated JS and CSS, and both hashed assets are present. |
| `git diff --check` | Passed. |

## Runtime smoke and remaining limits

- Launched MVC at `http://127.0.0.1:5180` and Vite at `http://127.0.0.1:5173`; verified the authenticated shell and database-backed panels in the browser. After the final changes, both local modes returned HTTP 200 and the Vite document contained the startup spinner. Both development services remain running on those ports.
- Verified an unauthenticated `GET /Export/Entity/entry?format=xlsx` returns HTTP 401 rather than redirecting to the login page.
- Verified Ctrl+Tab/Ctrl+Shift+Tab, Layout menu keyboard navigation/focus return, schema-backed category/series/measure selection, chart updates after filtering, Ask remaining separate, and floating-panel Dock right succeeding from the portaled action menu.
- Ask received successful server responses for Excel (69 filtered rows, 14 columns) and PDF (1 filtered row, 7 columns). The browser download event/file landing was not independently observable, so file arrival is not claimed.
- GitHub Actions run [#26](https://github.com/ojaskulkarni/react-view-template/actions/runs/52025328242) succeeded for commit `980b4bb42cfa7289434c6f4b35faf8bbe42f2145`. Public `/index.html` references `index-BkWP36lH.js`; the downloaded bundle matched the local build's SHA-256 and contained the portal, export-validation, and negative-pie markers. `/` redirects to `/Account/Login` (HTTP 200); no authenticated post-deployment smoke is claimed.
- `npm ci` during publish initially hit a Windows file lock while Vite was running. After stopping the verified Vite process, publish succeeded; `wwwroot/index.html` referenced present `index-BkWP36lH.js` (1,042,629 bytes) and `index-CuXCdvwz.css` (386,637 bytes), and the temporary directory was removed. The HTML still references a missing `favicon.svg`; that pre-existing issue is outside this delivery.

## Smoke checklist

1. Start MVC on port 5180 with `PanelDb` configured and the Vite client on port 5173.
2. Sign in and confirm Entries and both chart panels load.
3. Switch panels with Ctrl+Tab and Ctrl+Shift+Tab; open Layout with the keyboard, move through options, activate one, then close with Escape and confirm focus returns.
4. Undock a panel, open More actions, dock it back, and confirm the selected panel/toolbar context follows it. Check that unsupported actions are absent and errors are visible.
5. Open an entity chart, change category/series/measure, apply a filter, and verify every open view reflects a forced refresh. Check scatter, multi-series, and signed-value exports are table-only, and negative pie charts explain the limitation.
6. Ask for Excel and PDF exports from a filtered table; verify the files themselves and confirm the exported rows/columns match the active panel. With an expired session, confirm `/Export` returns 401 and Ask does not claim a file is ready.
7. Test voice recognition with repeated final results and while another Ask action is busy; edit or cancel the recognized request before auto-submit when desired.
8. Reload with a pre-feature persisted layout and confirm the shell renders; check MVC save confirmation and validation before accepting the delivery.
