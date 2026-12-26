// Launcher visibility tests (Dec 23, 2026): the launcher's
// placement is a pure derivation from the open-panel count —
// zero open, the launcher is the left column; one or more open,
// no column is rendered and the launcher sits behind the host's
// floating toggle + overlay drawer, at every width. And the
// drawer's open state: a session-only ui-slice fact (never
// persisted — the persist whitelist is layout-only), starting
// closed and following launcherDrawerChanged both ways.

import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { serializeDockviewLayout } from "../src/panels/engine";
import layoutReducer, {
  launcherPlacement,
  layoutChanged,
  layoutReset,
  selectLauncherPlacement,
  selectPanels,
  type LayoutState,
} from "../src/store/layoutSlice";
import uiReducer, {
  launcherDrawerChanged,
  selectLauncherDrawerOpen,
  type UiState,
} from "../src/store/uiSlice";

const initLayout = (): LayoutState => layoutReducer(undefined, { type: "@@init" });
const initUi = (): UiState => uiReducer(undefined, { type: "@@init" });

/** A layout state with every panel closed: the binding's
 * layoutChanged carrying an envelope with an empty panel list. */
const noPanelsLayout = (): LayoutState =>
  layoutReducer(initLayout(), layoutChanged(serializeDockviewLayout(null, "", [])));

describe("launcherPlacement", () => {
  test("zero open panels is the column", () => {
    expect(launcherPlacement(0)).toBe("column");
  });

  test("one or more open panels is the toggle", () => {
    expect(launcherPlacement(1)).toBe("toggle");
    expect(launcherPlacement(3)).toBe("toggle");
    expect(launcherPlacement(10)).toBe("toggle");
  });
});

describe("selectLauncherPlacement over the real layout slice", () => {
  test("the startup envelope opens three panels, so a fresh launch is the toggle", () => {
    const s = initLayout();
    expect(selectPanels({ layout: s })).toHaveLength(3);
    expect(selectLauncherPlacement({ layout: s })).toBe("toggle");
  });

  test("closing the last panel brings the column back", () => {
    expect(selectLauncherPlacement({ layout: noPanelsLayout() })).toBe("column");
  });

  test("reset layout restores the startup panels — and the toggle", () => {
    const reset = layoutReducer(noPanelsLayout(), layoutReset());
    expect(selectPanels({ layout: reset })).toHaveLength(3);
    expect(selectLauncherPlacement({ layout: reset })).toBe("toggle");
  });
});

describe("the drawer-open flag (ui slice)", () => {
  test("starts closed and follows launcherDrawerChanged both ways", () => {
    expect(selectLauncherDrawerOpen({ ui: initUi() })).toBe(false);
    const open = uiReducer(initUi(), launcherDrawerChanged(true));
    expect(selectLauncherDrawerOpen({ ui: open })).toBe(true);
    const closed = uiReducer(open, launcherDrawerChanged(false));
    expect(selectLauncherDrawerOpen({ ui: closed })).toBe(false);
  });
});

describe("launcher interaction wiring", () => {
  const appSource = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
  const launcherSource = readFileSync(new URL("../src/panels/Launcher.tsx", import.meta.url), "utf8");
  const bindingSource = readFileSync(new URL("../src/panels/binding.tsx", import.meta.url), "utf8");
  const shellStyles = readFileSync(new URL("../src/styles/shell.css", import.meta.url), "utf8");

  test("a mouse entering the left edge reveals the launcher drawer", () => {
    expect(appSource).toContain('className="launcher-edge-reveal"');
    expect(appSource).toContain('event.pointerType === "mouse"');
    expect(appSource).toContain("dispatch(launcherDrawerChanged(true))");
  });

  test("the layout menu has one React click owner and closes outside", () => {
    expect(launcherSource).toContain("menuOpen ? closeLayoutMenu(true) : openLayoutMenu(\"first\")");
    expect(launcherSource).toContain('document.addEventListener("pointerdown", onPointerDown)');
    expect(launcherSource).not.toContain('data-bs-toggle="dropdown"');
    expect(launcherSource).toContain("launcher-layout-menu");
    expect(launcherSource).not.toContain('className={`dropdown-menu w-100');
  });

  test("the Layout menu supports keyboard navigation and returns focus after Escape", () => {
    expect(launcherSource).toContain("layoutMenuFocusIndex(event.key, currentIndex, items.length)");
    expect(launcherSource).toContain("closeLayoutMenu(true)");
    expect(launcherSource).toContain("event.stopPropagation()");
    expect(launcherSource).toContain("layoutButtonRef.current?.focus()");
    expect(launcherSource).toContain("Ctrl+Tab / Ctrl+Shift+Tab switches panels.");
  });

  test("the Layout dropup uses Bootstrap's upward placement and fits small screens", () => {
    expect(launcherSource).toContain('data-bs-popper="static"');
    expect(shellStyles).toContain(".launcher-layout-menu.show { display: block; max-height: min(60vh, 360px); overflow-y: auto; }");
    expect(launcherSource).toContain("window.innerHeight - 16");
  });

  test("panel selection, hover, keyboard focus, and disabled actions are distinguishable", () => {
    expect(shellStyles).toContain('.panel-surface .dv-tab:is([aria-selected="true"], .dv-active-tab)');
    expect(shellStyles).toContain(".panel-surface .dv-tab:focus-visible");
    expect(shellStyles).toContain(".panel-surface .dv-tab:hover");
    expect(shellStyles).toContain(".rvt-header-menu-items button:disabled");
  });

  test("floating Dockview header actions portal above panel content", () => {
    expect(bindingSource).toContain("createPortal(");
    expect(bindingSource).toContain("document.body");
    expect(shellStyles).toContain(".rvt-header-menu-items {\n  position: fixed;");
  });
});
