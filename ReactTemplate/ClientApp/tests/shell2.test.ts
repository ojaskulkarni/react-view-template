// Shell round-2 tests (Dec 23, 2026): the two new session-only
// ui-slice facts and the pure logic behind them — the portrait
// flag (the host drops the header band while it stands) and the
// launcher drawer's dragged position, whose every stored value
// passes through clampLauncherDrawerPosition so the drawer can
// never be parked out of reach. The tab-strip rules are CSS
// only (shell.css) and the active-tab scroll is a DOM effect
// (binding.tsx): neither has pure logic to pin here.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import uiReducer, {
  LAUNCHER_DRAWER_KEEP_PX,
  clampLauncherDrawerPosition,
  launcherDrawerMoved,
  launcherDrawerPositionReset,
  selectLauncherDrawerPos,
  selectViewportPortrait,
  viewportPortraitChanged,
  type LauncherDrawerBounds,
  type UiState,
} from "../src/store/uiSlice";

const initUi = (): UiState => uiReducer(undefined, { type: "@@init" });

describe("the portrait flag (ui slice)", () => {
  test("starts landscape and follows viewportPortraitChanged both ways", () => {
    expect(selectViewportPortrait({ ui: initUi() })).toBe(false);
    const portrait = uiReducer(initUi(), viewportPortraitChanged(true));
    expect(selectViewportPortrait({ ui: portrait })).toBe(true);
    const back = uiReducer(portrait, viewportPortraitChanged(false));
    expect(selectViewportPortrait({ ui: back })).toBe(false);
  });
});

// A desktop-ish viewport and the drawer's real shape: the
// 232px launcher column plus its padding, full height.
const BOUNDS: LauncherDrawerBounds = {
  viewportWidth: 1200,
  viewportHeight: 800,
  drawerWidth: 256,
  drawerHeight: 800,
};

describe("clampLauncherDrawerPosition", () => {
  test("an in-bounds offset passes through untouched", () => {
    expect(clampLauncherDrawerPosition({ x: 100, y: 50 }, BOUNDS)).toEqual({ x: 100, y: 50 });
    expect(clampLauncherDrawerPosition({ x: 0, y: 0 }, BOUNDS)).toEqual({ x: 0, y: 0 });
  });

  test("dragging right stops with the keep strip still on screen", () => {
    const clamped = clampLauncherDrawerPosition({ x: 5000, y: 0 }, BOUNDS);
    expect(clamped.x).toBe(BOUNDS.viewportWidth - LAUNCHER_DRAWER_KEEP_PX);
  });

  test("dragging left stops with the keep strip of the drawer still on screen", () => {
    const clamped = clampLauncherDrawerPosition({ x: -5000, y: 0 }, BOUNDS);
    expect(clamped.x).toBe(LAUNCHER_DRAWER_KEEP_PX - BOUNDS.drawerWidth);
  });

  test("the vertical axis clamps the same way, both directions", () => {
    expect(clampLauncherDrawerPosition({ x: 0, y: 5000 }, BOUNDS).y).toBe(
      BOUNDS.viewportHeight - LAUNCHER_DRAWER_KEEP_PX,
    );
    expect(clampLauncherDrawerPosition({ x: 0, y: -5000 }, BOUNDS).y).toBe(
      LAUNCHER_DRAWER_KEEP_PX - BOUNDS.drawerHeight,
    );
  });

  test("an offset exactly at the clamp boundary is kept", () => {
    const edge = {
      x: BOUNDS.viewportWidth - LAUNCHER_DRAWER_KEEP_PX,
      y: LAUNCHER_DRAWER_KEEP_PX - BOUNDS.drawerHeight,
    };
    expect(clampLauncherDrawerPosition(edge, BOUNDS)).toEqual(edge);
  });
});

describe("the drawer position (ui slice)", () => {
  test("starts null — the drawer sits at its default spot", () => {
    expect(selectLauncherDrawerPos({ ui: initUi() })).toBeNull();
  });

  test("a move stores the clamped offset, not the raw candidate", () => {
    const moved = uiReducer(initUi(), launcherDrawerMoved({ x: 5000, y: 40, ...BOUNDS }));
    expect(selectLauncherDrawerPos({ ui: moved })).toEqual({
      x: BOUNDS.viewportWidth - LAUNCHER_DRAWER_KEEP_PX,
      y: 40,
    });
  });

  describe("the startup loading indicator", () => {
    test("the static HTML and Redux rehydration fallback both show a processing icon", () => {
      const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
      const entry = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
      const styles = readFileSync(new URL("../src/styles/shell.css", import.meta.url), "utf8");
      expect(html).toContain('class="app-startup-loading"');
      expect(html).toContain('class="app-startup-spinner"');
      expect(entry).toContain("Loading saved workspace");
      expect(entry).toContain('className="app-startup-spinner"');
      expect(styles).toContain(".app-startup-spinner");
    });
  });

  test("a later move replaces the position; reset returns it to null", () => {
    const first = uiReducer(initUi(), launcherDrawerMoved({ x: 120, y: 60, ...BOUNDS }));
    const second = uiReducer(first, launcherDrawerMoved({ x: 300, y: 90, ...BOUNDS }));
    expect(selectLauncherDrawerPos({ ui: second })).toEqual({ x: 300, y: 90 });
    const reset = uiReducer(second, launcherDrawerPositionReset());
    expect(selectLauncherDrawerPos({ ui: reset })).toBeNull();
  });
});
