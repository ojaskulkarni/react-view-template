# Delivery — shell round 2 (Dec 23, 2026)

Four approved changes: the header band hides in portrait, the
launcher drawer is movable, the tab strip is friendlier with
many tabs open, and the Layout menu's "Docked layout" item is
hidden on mobile. Built in VM staging, verified in the scratch
harness; delivery to the Mac is a separate step.

## Files changed

| File | Size | What changed |
| --- | --- | --- |
| `src/store/uiSlice.ts` | 8,089 B | Two new session-only facts (the ui slice is outside the persist whitelist — nothing here is stored): `viewportPortrait` + `viewportPortraitChanged` + `selectViewportPortrait`; `launcherDrawerPos` (`{x, y} \| null`) + `launcherDrawerMoved` / `launcherDrawerPositionReset` + `selectLauncherDrawerPos`. The pure `clampLauncherDrawerPosition(pos, bounds)` and `LAUNCHER_DRAWER_KEEP_PX = 48` live here too — the move reducer clamps every candidate through it. |
| `src/App.tsx` | 11,556 B | Second matchMedia listener, `(orientation: portrait)`, beside the width one. The `.app-header` band renders only when NOT portrait (unmounted — its margin is on the element, so no gap remains; the flex column gives the body the full height). Drawer drag: pointerdown on the new handle strip records the pointer start, the drawer's measured size and the viewport; window pointermove dispatches `launcherDrawerMoved` candidates (reducer clamps); pointerup ends the drag. The stored offset renders as a `transform: translate(...)` on `.launcher-drawer`. The placement-flip effect also dispatches `launcherDrawerPositionReset` when the column returns. |
| `src/styles/shell.css` | 15,059 B | `.launcher-drawer` is now a column (handle strip, then the launcher card flexing below it); `.launcher-drawer-handle` rules — 22px strip, `cursor: grab` / `grabbing` while active, `touch-action: none`, centered grip pill via `::before`. New many-tab rules scoped to `.panel-surface` (see change 3). |
| `src/panels/binding.tsx` | 35,472 B | `scrollActiveTabIntoView`: on the framework's active-panel change, find `.dv-tab.dv-active-tab` inside the panel's group element and `scrollIntoView({ block: "nearest", inline: "nearest" })`, deferred one animation frame, best-effort (try/catch, like the other live-DOM reads in this file). |
| `src/panels/Launcher.tsx` | 9,076 B | The Layout menu reads `selectViewportMobile`; the "Docked layout" item renders only when NOT mobile. Dock, Reset layout and Tabbed layout are untouched, as is the whole desktop menu. |
| `tests/shell2.test.ts` | 4,039 B (new) | 9 tests: the portrait flag reducer both ways; the clamp (pass-through in bounds, all four edges, boundary values kept); the drawer-position reducer (starts null, stores the clamped value, replaces on a later move, reset returns null). |

## The four changes, as built

1. **Header hidden in portrait — flag approach** (not CSS-only,
   so it is testable and the fact is available to any future
   consumer). Portrait = `(orientation: portrait)`, i.e.
   height ≥ width. Landscape renders the band exactly as
   before. Nothing else referenced the header's presence.

2. **Movable drawer.** Drag by the handle strip only — the
   launcher's buttons and its inner scrolling never start a
   drag. The position is a translate offset from the default
   spot (left edge, full height). Clamping keeps at least
   48px of the drawer inside the viewport on each axis, so it
   can slide mostly off any edge but never out of reach.
   Closing and reopening keeps the dragged spot for the
   session; the placement flip back to the column (last panel
   closed) resets it to null, so the drawer next opens at the
   default spot. A reload also resets it (session-only).

3. **Friendlier tab strip.** CSS only, scoped to
   `.panel-surface` so it applies to this template's Dockview
   surface and nothing else: the strip scrolls horizontally
   only (`overflow-x: auto; overflow-y: hidden` — Dockview
   already scrolled and already keeps tabs `flex-shrink: 0`;
   these rules pin it down), tabs get `min-width: 96px` and
   `max-width: 220px` with the title content ellipsizing, so
   no tab crushes and no long title eats the strip. Plus the
   binding's scroll-into-view on activation. Tabbed and
   docked groups share the strip; the rules are neutral for
   docked groups (few tabs each) and the min/max widths only
   bite when tabs are plentiful or titles long. No tab close
   buttons were added — `.dv-default-tab-action` stays
   hidden, panel close stays in the header-action slot.
   CSS/DOM behavior can't be unit-tested in this suite — it
   is covered by the smoke checklist below instead.

4. **Docked item hidden on mobile.** At ≤900px the Layout
   menu shows Dock / Reset layout / Tabbed layout only. The
   saved mode is untouched — widening back to desktop brings
   the item (and the saved docked presentation) back.

## Verification (scratch harness, copies byte-identical to staging via `diff -r`)

| Check | Before | After |
| --- | --- | --- |
| `bun test tests/` | 111 pass / 0 fail (493 assertions) | **120 pass / 0 fail (507 assertions)** |
| TypeScript strict (src, vite/client types) | clean | **clean** |
| `vite build` | succeeds | **succeeds** |
| `oxlint src tests` | 0 / 0 | **0 errors / 0 warnings** |

## Mac smoke checklist

Header / portrait:
- [ ] Desktop landscape: the "React View Template" header band shows, as before.
- [ ] Narrow the window until it is taller than wide (or rotate a tablet/phone): the band disappears and the surface takes the full height — no gap where the band was.
- [ ] Widen back to landscape: the band returns.

Movable drawer:
- [ ] Open any panel, tap "☰ Panels": the drawer has a grip-pill handle strip at its top.
- [ ] Drag the handle: the drawer follows the pointer; the launcher's buttons do not drag, and its list still scrolls.
- [ ] Drag it hard toward each screen edge: it stops with a strip (~48px) still on screen — never fully lost.
- [ ] Park it mid-screen, close it (pick / backdrop / Escape), reopen: it is where you left it.
- [ ] Close every panel (launcher column returns), open a panel again, open the drawer: it is back at the left edge (position reset with the column flip).

Many tabs:
- [ ] Switch to Tabbed layout and open 8+ panels (use the launcher — records too): the tab strip scrolls horizontally; every tab is reachable.
- [ ] Tabs keep a readable width; a long title (e.g. "Document Library", a record name) caps and ellipsizes instead of crushing its neighbours.
- [ ] Focus a tab that is scrolled out of view (launcher → Open panels, or close a neighbour): the newly active tab scrolls into view in the strip.
- [ ] Docked layout still looks right: groups side by side, tabs unchanged in feel.

Layout menu on mobile:
- [ ] At ≤900px wide: Layout menu shows Dock, Reset layout, Tabbed layout — no "Docked layout" item.
- [ ] Back at desktop width: "Docked layout" is in the menu again, and picking it works as before.
