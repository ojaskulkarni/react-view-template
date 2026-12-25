# Mobile shell delivery — auto-hide launcher, placeholder, auto tab mode (Dec 23, 2026)

Ojas's approved design (Dec 23, 2026): on mobile the left launcher
hides so the panel surface gets the full width; a slim placeholder
bar with a "☰ Panels" button takes its place and opens the launcher
as an overlay drawer; while mobile, panels run Tabbed automatically
and the saved layout mode returns on desktop. Built and verified in
VM staging only — nothing delivered to the Mac yet. No new
dependencies; no `npm install` needed on the Mac.

## Breakpoint note (read first)

The design said "≤900px, where shell.css stacks the launcher
today." Checked: shell.css actually stacked the launcher under a
**640px** rule, not 900px. Per the brief's "use 900px
consistently," the mobile breakpoint is **900px everywhere** — one
constant, `MOBILE_BREAKPOINT_PX` in `src/store/layoutSlice.ts`,
consumed by App's matchMedia listener; shell.css's mobile section
is written against the same width. The old 640px stacking rules
were removed: the drawer replaces them (stacking ate the phone's
height; the drawer doesn't touch the surface's).

## Files changed / added

| File | Change |
|---|---|
| `src/store/layoutSlice.ts` (9,428 B) | Added `MOBILE_BREAKPOINT_PX = 900`; pure `effectiveLayoutMode(savedMode, viewportMobile)` — mobile ⇒ `"tabbed"`, desktop ⇒ the saved mode; cross-slice selector `selectEffectiveLayoutMode`. The saved mode, `userModified`, and persistence are untouched by the override. |
| `src/store/uiSlice.ts` (3,513 B) | Added session-only `viewportMobile` flag + `viewportMobileChanged` action + `selectViewportMobile`. The ui slice is not in the redux-persist whitelist (layout-only), so the flag is never persisted. |
| `src/App.tsx` (6,304 B) | Hosts the mobile shell: a `matchMedia("(max-width: 900px)")` listener keeps `viewportMobile` current; on mobile it renders the placeholder bar instead of the launcher column, and the launcher in a fixed overlay drawer (backdrop + drawer) when open. Drawer closes on: a launcher pick (`onNavigate`), backdrop tap, the placeholder toggle, and Escape. Widening back to desktop forgets the drawer was open. Passes `overlayOpen={menuOpen \|\| drawerOpen}` to the surface so the binding's Escape rule yields to the drawer. |
| `src/panels/Launcher.tsx` (8,544 B) | One optional prop, `onNavigate`, called after every pick (panel list, open-panels list, all four layout-menu actions) so the mobile host can close the drawer. Desktop passes nothing — behavior unchanged. The sign-in block rides along inside the drawer unchanged. |
| `src/panels/binding.tsx` (34,341 B) | Subscribes the **effective** mode (`selectEffectiveLayoutMode`) instead of the saved mode, so builds and post-startup opens follow it. New built-mode bookkeeping (`builtModeRef`): a restored arrangement stands as built in the saved mode; `ensureEffectiveMode` rebuilds the current panels whenever the live arrangement is not in the effective mode — on viewport crossings in either direction (an effect on the effective mode, declared after the arrangement-request effect so a menu-driven mode change builds once, through the request) and once at ready (app loaded at mobile width with a saved docked arrangement rebuilds tabbed immediately). The saved mode is never written by any of this. |
| `src/styles/shell.css` (13,018 B) | Removed the 640px launcher-stacking block; added the mobile section: `.launcher-placeholder` (52px bar, full-height toggle button), `.launcher-backdrop` (fixed, z-60), `.launcher-drawer` (fixed left, z-61; the launcher inside keeps its 232px column, capped at `100vw − 64px`). These elements only render at mobile width (host-gated on the same breakpoint), so no media query wraps them. Desktop rules untouched. |
| `tests/mobile-layout.test.ts` (3,139 B, new) | 6 tests in the existing bun:test style: `effectiveLayoutMode` truth table; the viewport flag's reducer/selector both ways; `selectEffectiveLayoutMode` over the real slices — startup docked on desktop, tabbed on mobile with the saved mode still docked, and a mode picked while mobile being saved-not-presented until desktop returns. |

## Escape layering (checked, not just built)

Three Escape listeners coexist, in priority order: the launcher's
layout menu (its own listener, closes the menu) → the drawer
(App's listener, which stands down while the menu is open) → the
binding's panel close (held off whenever either overlay is open,
through the existing `overlayOpen` channel — the drawer was added
to it). No listener was modified; the drawer joins the existing
pattern.

## Verification (staging scratch harness, /tmp/rvt-build)

Staging has no node_modules/tsconfig; checks ran in the scratch
harness (staging copied in, real dependencies installed), same as
prior deliveries. The Mac build remains the authority.

| Check | Before | After |
|---|---|---|
| `bun test tests/` | 99 pass, 0 fail (467 assertions) | **105 pass, 0 fail (481 assertions)** — 99 existing + 6 new |
| TypeScript strict (`tsc --noEmit`, src) | clean | **clean** |
| `vite build` | succeeds | **succeeds** |
| `oxlint src tests` | 0 errors, 0 warnings | **0 errors, 0 warnings** |

## Manual smoke checklist (Mac, after `npm run build`)

Desktop first:
- [ ] Desktop width (>900px): everything exactly as before —
      launcher column visible, no placeholder bar, saved layout
      mode in effect, reload restores the saved layout.
- [ ] Layout menu still works: Dock, Reset layout, Tabbed/Docked
      switch and rebuild as before.

Go mobile (DevTools device toolbar, or narrow the window to ≤900px):
- [ ] Crossing down: the launcher column disappears, the slim
      "☰ Panels" placeholder bar stands at the left, the surface
      takes the full remaining width, and the open panels rebuild
      as **tabs** in one group.
- [ ] Tap "☰ Panels": the launcher slides in as a drawer over
      the surface (dimmed backdrop behind it), with the sign-in
      block, panel list, open-panels list, and Layout menu all
      present and working.
- [ ] Drawer closes all four ways: (1) pick a panel — it opens/
      focuses and the drawer closes; (2) tap the backdrop;
      (3) tap "☰ Panels" again; (4) press Escape.
- [ ] With the drawer's Layout menu open, Escape closes the menu
      only (drawer stays, no panel closes behind it). With the
      drawer open and the menu closed, Escape closes the drawer
      and does NOT close the active panel.
- [ ] In the drawer, Layout → Docked: the checkmark moves (the
      saved mode changed) but panels stay tabbed while mobile.
- [ ] Widen back past 900px: the drawer/placeholder vanish, the
      launcher column returns, and the panels rebuild in the
      **saved** mode (Docked, if that's what's saved) — the
      mobile tab override left no trace in the saved layout.
- [ ] Reload while mobile: panels come up tabbed; reload while
      desktop: the saved arrangement and mode come up as saved.
- [ ] Sign in as Alex Morgan from the drawer on mobile, open a
      record panel, sign out — all through the drawer; sign in
      as the contact user on mobile: the no-access state shows,
      and the placeholder/drawer still lets you sign back out.

## Addendum (Dec 23, 2026, later) — placeholder bar superseded

The launcher-visibility change (see `DELIVERY-launcher.md`)
supersedes the placeholder-bar parts of this note: the 52px
`.launcher-placeholder` bar no longer exists, on mobile or
anywhere else. The launcher's placement is now derived from the
open-panel count at every width — column when nothing is open,
a floating "☰ Panels" toggle + the same overlay drawer when
anything is open. The mobile facts in this note still stand:
`MOBILE_BREAKPOINT_PX = 900`, the tabbed presentation override
(saved mode untouched, never persisted over), the session-only
`viewportMobile` flag, and the binding's effective-mode rebuilds.
Where the checklist above says "placeholder bar," read "floating
toggle"; where it says the drawer/placeholder vanish on widening,
note the toggle and drawer now behave the same at desktop width
too — only the tabbed override is mobile-only.
