// Mobile shell tests (Dec 23, 2026): the effective layout mode
// derivation — tabbed while the viewport is mobile, the saved
// mode otherwise — and the two slice facts it joins: the ui
// slice's session-only viewport flag and the layout slice's
// saved mode, which the viewport flag must never rewrite (the
// auto tab mode is a presentation override, not a mode change).

import { describe, expect, test } from "bun:test";
import layoutReducer, {
  effectiveLayoutMode,
  layoutModeChanged,
  selectEffectiveLayoutMode,
  selectLayoutMode,
  type LayoutState,
} from "../src/store/layoutSlice";
import uiReducer, {
  selectViewportMobile,
  viewportMobileChanged,
  type UiState,
} from "../src/store/uiSlice";

const initLayout = (): LayoutState => layoutReducer(undefined, { type: "@@init" });
const initUi = (): UiState => uiReducer(undefined, { type: "@@init" });
const mobileUi = (): UiState => uiReducer(initUi(), viewportMobileChanged(true));
const state = (layout: LayoutState, ui: UiState) => ({ layout, ui });

describe("effectiveLayoutMode", () => {
  test("desktop keeps the saved mode, either way", () => {
    expect(effectiveLayoutMode("docked", false)).toBe("docked");
    expect(effectiveLayoutMode("tabbed", false)).toBe("tabbed");
  });

  test("mobile is always tabbed, whatever is saved", () => {
    expect(effectiveLayoutMode("docked", true)).toBe("tabbed");
    expect(effectiveLayoutMode("tabbed", true)).toBe("tabbed");
  });
});

describe("the viewport flag (ui slice)", () => {
  test("starts desktop and follows viewportMobileChanged both ways", () => {
    expect(selectViewportMobile({ ui: initUi() })).toBe(false);
    expect(selectViewportMobile({ ui: mobileUi() })).toBe(true);
    const back = uiReducer(mobileUi(), viewportMobileChanged(false));
    expect(selectViewportMobile({ ui: back })).toBe(false);
  });
});

describe("selectEffectiveLayoutMode over the real slices", () => {
  test("the startup saved mode is docked; desktop presents docked", () => {
    const s = state(initLayout(), initUi());
    expect(selectLayoutMode(s)).toBe("docked");
    expect(selectEffectiveLayoutMode(s)).toBe("docked");
  });

  test("going mobile presents tabbed and leaves the saved mode docked", () => {
    const s = state(initLayout(), mobileUi());
    expect(selectEffectiveLayoutMode(s)).toBe("tabbed");
    expect(selectLayoutMode(s)).toBe("docked");
  });

  test("a mode picked while mobile is saved, not presented, until desktop returns", () => {
    // On mobile the user picks Docked in the layout menu: the
    // SAVED mode changes (and persists), the presentation stays
    // tabbed, and widening the viewport presents the pick.
    const picked = layoutReducer(initLayout(), layoutModeChanged("tabbed"));
    const thenDocked = layoutReducer(picked, layoutModeChanged("docked"));
    const onMobile = state(thenDocked, mobileUi());
    expect(selectLayoutMode(onMobile)).toBe("docked");
    expect(selectEffectiveLayoutMode(onMobile)).toBe("tabbed");
    const backOnDesktop = state(thenDocked, initUi());
    expect(selectEffectiveLayoutMode(backOnDesktop)).toBe("docked");
  });
});
