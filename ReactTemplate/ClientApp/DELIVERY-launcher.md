# Launcher visibility delivery — hides once a tab is open, floating toggle reopens it (Dec 23, 2026)

Ojas's approved design (Dec 23, 2026, later the same day as the
mobile shell): the left launcher panel hides once at least one
tab/panel is open, and reopens without using any space on the
left — at every width. Built and verified in VM staging only —
nothing delivered to the Mac yet. No new dependencies; no
`npm install` needed on the Mac. This builds on the mobile
shell (`DELIVERY-mobile.md`); its addendum points here.

## The rule

Launcher placement is a pure derivation from the open-panel
count (the layout envelope's panel list), never stored:

- **Zero panels open → "column":** the launcher is the normal
  232px left column, at every width, exactly as the shell
  always behaved. That is the state where the user needs it in
  front of them to open something.
- **One or more open → "toggle":** no column is rendered and
  no layout space is reserved for it, at desktop and mobile
  widths alike. A small floating "☰ Panels" pill overlays the
  surface's lower-left corner; tapping it opens the same
  launcher as an overlay drawer from the left.

Consequence, implemented as designed: STARTUP_CONFIG opens
three panels, so a fresh launch starts in "toggle" — launcher
hidden, floating ☰ present. Closing the last open panel flips
the placement back and the column returns (an open drawer is
forgotten at the flip).

The drawer closes the same four ways as the mobile drawer did:
a launcher pick (the existing `onNavigate` path), a backdrop
tap, Escape, and the toggle re-tapped. The sign-in block rides
inside the drawer, as on mobile. Escape layering is unchanged:
layout menu → drawer → the binding's panel close, held off
through the existing `overlayOpen` channel
(`overlayOpen={menuOpen || drawerOpen}`).

Mobile (≤900px): the 52px placeholder bar shipped with the
mobile shell is REMOVED — the floating toggle replaces it.
Everything else about mobile is untouched: the tabbed
presentation override, the saved mode never overwritten,
`MOBILE_BREAKPOINT_PX` unchanged.

State: the placement is derived (layout slice selector over the
envelope); the drawer-open flag moved from App-local state into
the ui slice (`launcherDrawerOpen`), session-only like
`viewportMobile` — the ui slice is outside the redux-persist
whitelist (layout-only), so nothing new is persisted and the
layout slice's persistence is untouched.

## Files changed / added

| File | Change |
|---|---|
| `src/store/layoutSlice.ts` (10,918 B) | Added the pure derivation `launcherPlacement(openPanelCount)` (`"column"` at 0, `"toggle"` at ≥1) with the `LauncherPlacement` type, and the `selectLauncherPlacement` selector over the envelope's panels. Also refreshed the `MOBILE_BREAKPOINT_PX` comment: the breakpoint now drives only the tabbed override — placement is count-driven, not width-driven. |
| `src/store/uiSlice.ts` (4,194 B) | Added session-only `launcherDrawerOpen` + `launcherDrawerChanged` + `selectLauncherDrawerOpen`. Refreshed the `viewportMobile` comment (it no longer mentions the placeholder). |
| `src/App.tsx` (7,457 B) | Placement-driven shell: column placement renders the `Launcher` as before (no `onNavigate`); toggle placement renders the floating `.launcher-toggle` button (only while the drawer is closed) and the backdrop + `.launcher-drawer` when open — at all widths. Drawer state now read/dispatched through the ui slice. Removed the mobile-only placeholder rendering and the widen-to-desktop drawer reset; added the placement-flip effect that forgets an open drawer when the column returns. The matchMedia listener, the menu/drawer Escape listener (with its menu stand-down), and `overlayOpen={menuOpen \|\| drawerOpen}` are unchanged. Header comment rewritten for the placement rule. |
| `src/panels/Launcher.tsx` (8,661 B) | Comments only: the host-placement paragraph and the `onNavigate` prop doc now describe the count-derived placement (column vs drawer) instead of desktop-vs-mobile. No code change — the launcher still neither knows nor cares where it is rendered. |
| `src/styles/shell.css` (13,073 B) | Removed the `.launcher-placeholder` rules. Added `.launcher-toggle`: a pill `position: fixed` at the surface's lower-left (`left: 24px; bottom: 24px; z-index: 50`), overlaying content, reserving no layout space. `.launcher-backdrop` / `.launcher-drawer` unchanged. The section comment now describes the toggle + drawer as placement-driven at every width. |
| `tests/launcher-visibility.test.ts` (2,906 B, new) | 6 tests in the existing bun:test style: the `launcherPlacement` truth table (0 → column; 1/3/10 → toggle); `selectLauncherPlacement` over the real layout slice — startup envelope (3 panels) is "toggle", an emptied envelope is "column", Reset layout restores "toggle"; the ui slice's drawer flag starts closed and follows `launcherDrawerChanged` both ways. |
| `DELIVERY-mobile.md` | Addendum appended (history untouched): the placeholder bar is superseded by this change; the mobile facts (breakpoint, tabbed override, session-only viewport flag) still stand. |

## Verification (staging scratch harness, /tmp/rvt-build)

Staging has no node_modules/tsconfig; checks ran in the scratch
harness (staging `src/` and `tests/` copied in and confirmed
byte-identical with `diff -r`), same as prior deliveries. The
Mac build remains the authority.

| Check | Before | After |
|---|---|---|
| `bun test tests/` | 105 pass, 0 fail (481 assertions) | **111 pass, 0 fail (493 assertions)** — 105 existing + 6 new |
| TypeScript strict (`tsc --noEmit`, src) | clean | **clean** (with `vite/client` types, as in the mobile delivery's harness; a bare run without them reports only the 4 pre-existing CSS side-effect-import notices in `main.tsx`, untouched by this change) |
| `vite build` | succeeds | **succeeds** |
| `oxlint src tests` | 0 errors, 0 warnings | **0 errors, 0 warnings** |

## Manual smoke checklist (Mac, after `npm run build`)

Any width first:
- [ ] Fresh load (desktop width): the launcher column is NOT
      showing — the startup panels (Periods, Workflow, Contacts)
      fill the width, and a floating "☰ Panels" pill sits over
      the surface's lower-left corner.
- [ ] Tap "☰ Panels": the launcher opens as a drawer over the
      surface (dimmed backdrop), with the sign-in block, panel
      list, open-panels list, and Layout menu all working.
- [ ] The drawer closes all four ways: (1) pick a panel — it
      opens/focuses and the drawer closes; (2) tap the backdrop;
      (3) tap "☰ Panels" again (after reopening); (4) press
      Escape. With the drawer's Layout menu open, Escape closes
      the menu only; with the menu closed, Escape closes the
      drawer and does NOT close the active panel.
- [ ] Close every open panel (each panel's header close): when
      the last one closes, the launcher column returns on the
      left and the floating pill is gone.
- [ ] From the column, open any panel (e.g. Businesses): the
      column hides again and the floating pill returns — the
      surface takes the full width.
- [ ] Reload with panels open: the saved layout restores, the
      launcher starts hidden behind the pill (no drawer open
      after reload — the flag is session-only).

Cross the breakpoint (DevTools device toolbar, or resize):
- [ ] With panels open, narrow to ≤900px: the pill and drawer
      behave exactly as on desktop (same open/close gestures),
      and the open panels rebuild as **tabs** (the mobile
      override). No placeholder bar appears at any width.
- [ ] Widen back past 900px with the drawer open: the drawer
      stays open (placement doesn't change with width), and the
      panels rebuild in the **saved** mode — the tabbed override
      applies on mobile only and leaves the saved layout
      untouched.
- [ ] Sign in as the contact user with panels open: the
      no-access state shows, and the ☰ pill → drawer still lets
      you sign back out.
