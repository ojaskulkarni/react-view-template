# DELIVERY — Blank-page fix: pre-0.5.0 saved layouts crashed the new shell (Dec 25, 2026)

PanelHost **0.5.0 → 0.5.1**. Client-only. No server files, no
`AccountController.cs`, no appsettings.

## Symptom

After the e6ccb23 deploy (Actions run #13 succeeded, Azure
reported the package active 11:59 AM ET), view.ojas.here
served a blank white page — title only, no sign-in, panels, or
error — from the 12:01 PM reload onward, for signed-in
browsers that had used the previous build. The old build had
loaded fine at 11:58 AM.

## Diagnosis (all observed, in order)

| Check | Result |
|---|---|
| GitHub Actions run #13 | Success — build 0 warnings / 0 errors, artifact mvc-app 44.4 MB, Azure deploy active |
| Live `/Panels/Manifest` | HTTP 200, `shell` member present, all five flags true — backend healthy |
| Live bundle `/assets/index-CfL207ue.js` | HTTP 200, hash identical to a local production build of the same code — deployed code = this tree |
| Live CSS | HTTP 200 |
| Production bundle, fresh environment (local harness) | Mounts and renders the shell — no error |
| Production bundle + OLD-format saved layout seeded | **Crashes**: `TypeError: Cannot read properties of undefined (reading 'ask')`, root element empty — the live symptom, reproduced |

## Root cause

0.5.0 (and 0.4.0 before it) added fields to the persisted
layout slice: `visibility`, `visibilityUserSet`,
`panelHistory`, `parkedPanels`. redux-persist's default
reconciler, autoMergeLevel1, hard-replaces the whole layout
slice with the persisted object — it does not merge the
slice's own fields. A payload saved by the previous build
therefore rehydrated with `visibility === undefined`, and
`selectShellCategoryVisible` (`state.layout.visibility[category]`)
threw during the first render, unmounting the whole shell.
Fresh browsers had no saved payload and mounted fine, which
is why the unit/smoke gates (all fresh-state) never saw it.

## Fix

| File | Change |
|---|---|
| `ClientApp/src/store/store.ts` | Persist config uses **autoMergeLevel2** (merges one level deeper: fields a payload predates fall back to the slice's initial state). Adding a layout field no longer needs a persist version bump — its initial value is the old users' default. `RootState` is now derived from the combined reducer so the config can be typed without a circular reference |
| `ClientApp/src/store/layoutSlice.ts` | Defense in depth: `selectShellVisibility` / `selectShellCategoryVisible` tolerate a missing visibility (read as all-shown); `shellVisibilityChanged` starts from the all-shown default instead of throwing |
| `ClientApp/src/panels/shell-visibility.ts` | `shellCategoryVisible` and the module mirror (`setCurrentShellVisibility`) normalize a missing visibility to all-shown |
| `ClientApp/src/agent/ask-core.ts` | `PANELHOST_LIBRARY_VERSION` 0.5.0 → 0.5.1 |
| `ClientApp/tests/rehydrate-old-layout.test.ts` | NEW — 4 regression tests (reconciler fill, tolerant selectors, tolerant reducer, mirror normalization) |
| `LIBRARY-CHANGELOG.md` | 0.5.1 entry + compatibility row |

## Verification (staging, this run)

| Gate | Result |
|---|---|
| Client tests | **572 pass / 0 fail** (568 + 4 new) |
| Coverage | 86.58% functions / 88.82% lines (gate held) |
| Lint (oxlint) | 0 / 0 |
| Client build (`tsc -b && vite build`) | Clean |
| End-to-end (production bundle + old-format payload, local harness) | Shell mounts and renders — was: crash, empty root |

One harness artifact to ignore: the local jsdom harness logs
an unhandled rejection inside redux-persist's rehydrate
completion for ANY seeded payload (old- or new-format); it
does not occur in the fresh run, does not block mounting, and
is a limitation of the harness's storage emulation, not of
the app. The live re-verify after deploy is the deciding
check.

## His steps

1. Local run via the 5173 flow, signed in — confirm the shell
   loads (his browser holds an old saved layout, so his own
   sign-in is the real regression test).
2. Commit + push (suggested message: "Fix blank page for
   pre-0.5.0 saved layouts (PanelHost 0.5.1)").
3. Live re-verify on view.ojas.here: shell loads with the
   existing saved layout, then the pending checks — layout
   menu (Single, Back, Close All, five Show toggles), the
   three panel categories, refresh-queue behavior.

Workaround if a browser is needed before the fix deploys:
clear the site's local storage for view.ojas.here (DevTools →
Application → Local Storage → delete `persist:rvt-layout`) —
the shell then starts from the default layout.
