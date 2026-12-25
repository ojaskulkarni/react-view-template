// --------------------------------------- server identity
// The Dec 24, 2026 (late) fix, found on the live site: the MVC
// cookie sign-in worked end to end, but the shell never read
// the server identity — the launcher kept showing the client
// demo sign-in and panels treated the session as signed out.
// The fix: the shell reads GET /Account/Me at startup and
// installs the identity as claims (issueServerToken), so the
// header/launcher show the real user, the demo sign-in hides,
// and every role gate follows the MVC role.
//
// Pinned here at the logic level:
//   - supervisor profile → admin claims (editing ENABLED),
//     source "server", identity shown, demo section hidden
//     (authView "server");
//   - regular profile → regular claims (READ-ONLY), identity
//     shown, demo section hidden;
//   - no server profile (anonymous / standalone / picker
//     mode) → claims stay null and the demo sign-in remains
//     available (authView "picker");
//   - a demo identity still reads as the demo view.

import { describe, expect, test } from "bun:test";
import {
  authView,
  canAccessConsole,
  canEdit,
  identityLabel,
  issueDemoToken,
  issueServerToken,
  parseClaims,
  roleForServerRole,
} from "../src/auth/claims";
import authReducer, { signedIn, signedOut, selectClaims } from "../src/store/authSlice";

const supervisorProfile = { id: "test-supervisor", name: "Test Supervisor", role: "supervisor" };
const regularProfile = { id: "test-user", name: "Test User", role: "regular" };

describe("roleForServerRole — the MVC role in template vocabulary", () => {
  test("supervisor maps to admin (the only editing role)", () => {
    expect(roleForServerRole("supervisor")).toBe("admin");
    expect(roleForServerRole("Supervisor")).toBe("admin");
  });

  test("regular maps to regular; anything unknown maps to regular (least privilege)", () => {
    expect(roleForServerRole("regular")).toBe("regular");
    expect(roleForServerRole("something-else")).toBe("regular");
    expect(roleForServerRole("")).toBe("regular");
  });
});

describe("the server identity as claims", () => {
  test("supervisor: identity shown, source server, editing enabled", () => {
    const claims = parseClaims(issueServerToken(supervisorProfile));
    expect(claims).not.toBeNull();
    expect(claims!.name).toBe("Test Supervisor");
    expect(claims!.role).toBe("admin");
    expect(claims!.source).toBe("server");
    expect(claims!.serverRole).toBe("supervisor");
    expect(canEdit(claims)).toBe(true);
    expect(canAccessConsole(claims)).toBe(true);
    expect(authView(claims)).toBe("server");
    expect(identityLabel(claims)).toBe("Test Supervisor · Supervisor");
  });

  test("regular user: identity shown, read-only where the rules say so", () => {
    const claims = parseClaims(issueServerToken(regularProfile));
    expect(claims).not.toBeNull();
    expect(claims!.name).toBe("Test User");
    expect(claims!.role).toBe("regular");
    expect(claims!.source).toBe("server");
    expect(canEdit(claims)).toBe(false);
    expect(canAccessConsole(claims)).toBe(true);
    expect(authView(claims)).toBe("server");
    expect(identityLabel(claims)).toBe("Test User · Regular");
  });

  test("the auth slice installs the server claims and clears them on sign-out", () => {
    let state = authReducer(undefined, { type: "@@init" });
    state = authReducer(state, signedIn(issueServerToken(supervisorProfile)));
    expect(selectClaims({ auth: state })?.source).toBe("server");
    expect(selectClaims({ auth: state })?.role).toBe("admin");
    state = authReducer(state, signedOut());
    expect(selectClaims({ auth: state })).toBeNull();
  });
});

describe("the demo sign-in's availability rule", () => {
  test("no identity (anonymous / standalone / picker mode): the demo sign-in is available", () => {
    expect(authView(null)).toBe("picker");
    expect(identityLabel(null)).toBeNull();
    // Signed-out is the read-only default viewer.
    expect(canEdit(null)).toBe(false);
    expect(canAccessConsole(null)).toBe(true);
  });

  test("a demo identity reads as the demo view (not the server view)", () => {
    const demoUser = { id: 7, name: "Alex Morgan", role: "admin" as const, contactId: undefined };
    const claims = parseClaims(issueDemoToken(demoUser));
    expect(claims!.source).toBe("demo");
    expect(authView(claims)).toBe("demo");
    expect(identityLabel(claims)).toBe("Alex Morgan · admin");
  });
});
