// ---------------------------------------------------------- claims
// Identity for the POC, in the shape the production host uses: a
// claims token. The .NET MVC portal authenticates the user and
// issues the token; the template only READS the claims — the role
// claim decides what can be edited (SPEC: "Editable grids, login,
// and claims", Dec 19, 2026).
//
// DEMO TOKEN — POC ONLY. For the standalone playground there is no
// portal to sign in to, so `issueDemoToken` mints an UNSIGNED
// token locally for one of the seeded demo users, in the same
// wire shape a host-issued token would carry:
//
//     demo.<base64url(JSON claims)>
//
// The "demo." prefix and the missing signature are deliberate and
// visible: nothing here verifies anything, and no code path may
// treat a demo token as proof of identity. When the template is
// embedded in the MVC portal, the portal issues a real signed
// token and hands it to the template; `parseClaims` is the only
// reader either way, so the swap is: stop calling issueDemoToken,
// start accepting the host's token (and verify its signature at
// the host boundary, never in panel code).

import type { User, UserRole } from "../domain/types";

/** The claims the template reads. `sub` is the user id (as a
 * string, per token convention); `role` drives every edit gate. */
export interface Claims {
  sub: string;
  name: string;
  role: UserRole;
  /** For role "contact": the contacts row this user represents. */
  contactId?: number;
  /** Issued-at, epoch milliseconds (demo bookkeeping only). */
  iat: number;
  /** Where this identity came from (Dec 24, 2026): "demo" — a
   * locally minted demo token (issueDemoToken); "server" — the
   * MVC host's authenticated session, read from /Account/Me
   * (issueServerToken). The shell renders the two differently:
   * a server identity replaces the demo sign-in entirely.
   * Absent on tokens minted before this field existed = demo. */
  source?: "demo" | "server";
  /** For a server identity: the host's own role string
   * ("supervisor" / "regular"), kept for display and for the
   * Ask gate, whose roles are the server's. `role` above is
   * its translation into the template's role vocabulary. */
  serverRole?: string;
}

const ROLES: readonly string[] = ["admin", "regular", "contact"];

function base64UrlEncode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(encoded: string): string {
  const b64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** Mint a demo token for a seeded demo user. POC ONLY — see the
 * header. The claims are copied from the user row so the demo
 * sign-in can never invent a role the seed does not carry. */
export function issueDemoToken(user: User): string {
  const claims: Claims = {
    sub: String(user.id),
    name: user.name,
    role: user.role,
    ...(user.contactId != null ? { contactId: user.contactId } : {}),
    iat: Date.now(),
    source: "demo",
  };
  return "demo." + base64UrlEncode(JSON.stringify(claims));
}

/** Translate the MVC host's role into the template's role
 * vocabulary (Dec 24, 2026): the host's SUPERVISOR is the
 * template's admin (the only role that can edit, and the Ask
 * gate's confirmer); the host's regular user is the template's
 * regular (read-only). Anything unrecognized maps to regular —
 * least privilege, never an invented edit right. */
export function roleForServerRole(serverRole: string): UserRole {
  return serverRole.trim().toLowerCase() === "supervisor" ? "admin" : "regular";
}

/** Build the claims token for the MVC host's authenticated
 * user (Dec 24, 2026): the shell reads the identity from
 * GET /Account/Me (panels/user-profile.ts) after the host's
 * cookie sign-in and hands it to the auth slice through this
 * token, in the same wire shape as a demo token but with the
 * "server." prefix — parseClaims is the only reader either
 * way (the header's prescribed swap). The token carries no
 * proof of its own: the host session (the cookie) is the
 * credential; this only mirrors its identity into the shell so
 * the header, the launcher, and every role gate can see it. */
export function issueServerToken(profile: { id: string; name: string; role: string }): string {
  const claims: Claims = {
    sub: profile.id,
    name: profile.name,
    role: roleForServerRole(profile.role),
    iat: Date.now(),
    source: "server",
    serverRole: profile.role,
  };
  return "server." + base64UrlEncode(JSON.stringify(claims));
}

/** Read the claims out of a token. Returns null for anything that
 * is not a well-formed claims payload — callers treat null as
 * "signed out", never as an error worth a panel of its own. */
export function parseClaims(token: string | null | undefined): Claims | null {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  try {
    const raw: unknown = JSON.parse(base64UrlDecode(token.slice(dot + 1)));
    if (!raw || typeof raw !== "object") return null;
    const c = raw as Record<string, unknown>;
    if (typeof c.sub !== "string" || typeof c.name !== "string") return null;
    if (typeof c.role !== "string" || !ROLES.includes(c.role)) return null;
    return {
      sub: c.sub,
      name: c.name,
      role: c.role as UserRole,
      ...(typeof c.contactId === "number" ? { contactId: c.contactId } : {}),
      iat: typeof c.iat === "number" ? c.iat : 0,
      source: token.slice(0, dot) === "server" ? "server" : "demo",
      ...(typeof c.serverRole === "string" ? { serverRole: c.serverRole } : {}),
    };
  } catch {
    return null;
  }
}

// -------------------------------------------------- identity display
// What the shell shows for the current identity (Dec 24, 2026):
// the launcher's sign-in block and the header band both derive
// from these, so the two can never disagree.

/** The launcher sign-in block's three states: a SERVER identity
 * (the MVC host authenticated the user — the demo sign-in is
 * hidden, the identity + server sign-out show instead); a DEMO
 * identity (a demo user picked in the standalone shell); or the
 * PICKER (nobody signed in — the demo sign-in is available).
 * The picker is therefore available exactly when no MVC user
 * is authenticated: a loaded server profile installs server
 * claims at startup (App.tsx), leaving the picker unreachable
 * in a hosted session. */
export type AuthView = "server" | "demo" | "picker";

export function authView(claims: Claims | null): AuthView {
  if (!claims) return "picker";
  return claims.source === "server" ? "server" : "demo";
}

/** The one-line identity for the header band: "Name · Role".
 * A server identity shows the host's role (Supervisor /
 * Regular); a demo identity shows the template role. Null when
 * signed out (the header shows nothing). */
export function identityLabel(claims: Claims | null): string | null {
  if (!claims) return null;
  if (claims.source === "server") {
    const role = (claims.serverRole ?? claims.role).trim();
    return `${claims.name} · ${role.charAt(0).toUpperCase()}${role.slice(1)}`;
  }
  return `${claims.name} · ${claims.role}`;
}

// ------------------------------------------------------- role gates
// The three questions every panel asks, in one place so the role
// model cannot drift between panels (SPEC role model + user-
// friendliness item 3: actions a role cannot perform are hidden,
// not merely disabled).

/** Admin: full access — edits every grid and approves the
 * workflow. This is the ONLY role that can edit. */
export function canEdit(claims: Claims | null): boolean {
  return claims?.role === "admin";
}

/** Who may use the console at all: admin and regular. A contact
 * has NO access (SPEC role model) — the app shows a clear
 * no-access state instead of the panels. Signed-out (null claims)
 * is the read-only default viewer: panels render, nothing edits. */
export function canAccessConsole(claims: Claims | null): boolean {
  return claims === null || claims.role === "admin" || claims.role === "regular";
}

export function isContact(claims: Claims | null): boolean {
  return claims?.role === "contact";
}
