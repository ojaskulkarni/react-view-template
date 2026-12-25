// ------------------------------------------------ user profile
// The signed-in user's profile from the MVC host (Dec 24,
// 2026) — part of the PanelHost library (see LIBRARY.md).
// GET /Account/Me serves the signed-in EMPLOYEE (read from the
// host's employee table after sign-in): name, account, role,
// and the user's DEFAULT PANEL SET — the panels their daily
// workflow needs, as data on the employee record. The shell
// shapes its left panel from that set: a regular user sees the
// standard defaults only; a supervisor sees the defaults PLUS
// the management panels. (Down the line the same shape can be
// served from claims — the flow is identical, only the source
// changes.)
//
// The profile is module-level state like the manifest cache:
// loaded once at startup; until it loads (or when the host has
// no auth), the launcher shows every panel, exactly as before.
//
// NEW file (Dec 24, 2026, auth rework). Reintegration
// inventory: DELIVERY-ask-layer.md §22.

import { handleMvcUnauthorized, mvcBaseUrl, type LauncherSections } from "./mvc-core";
import { launcherSections } from "./mvc-core";
import { libraryLog } from "../store/log";

/** The signed-in employee as the shell consumes it. `panels`
 * names launcher entries (descriptor ids — certified panels
 * and dynamic MVC masters alike). */
export interface UserProfile {
  id: string;
  account: string;
  name: string;
  role: string;
  panels: string[];
}

let currentProfile: UserProfile | null = null;
let profileRequest: Promise<UserProfile | null> | null = null;

/** The loaded profile, or null when none has loaded (yet). */
export function currentUserProfile(): UserProfile | null {
  return currentProfile;
}

/** Test hook / host seam: set the profile directly. */
export function setCurrentUserProfile(profile: UserProfile | null): void {
  currentProfile = profile;
}

/** Whether a launcher entry belongs to the profile's panel
 * set. A null profile keeps everything (the pre-auth shell
 * behavior); a loaded profile keeps exactly its set. */
export function panelInUserSet(panelId: string, profile: UserProfile | null): boolean {
  return profile === null || profile.panels.includes(panelId);
}

/** The launcher sections shaped by the user's panel set:
 * both sections filtered to the set (certified + dynamic are
 * filtered by the same data). */
export function filterSectionsByUser(
  sections: LauncherSections,
  profile: UserProfile | null,
): LauncherSections {
  if (profile === null) return sections;
  return {
    certified: sections.certified.filter((p) => panelInUserSet(p.id, profile)),
    dynamic: sections.dynamic.filter((p) => panelInUserSet(p.id, profile)),
  };
}

/** The launcher sections for the currently loaded profile —
 * what the Launcher renders after sign-in. */
export function launcherSectionsForUser(): LauncherSections {
  return filterSectionsByUser(launcherSections(), currentProfile);
}

/** The management entries in a section list — the entries a
 * supervisor's set adds over the standard defaults (used by
 * tests and diagnostics; the shell itself just filters). */
export function managementEntries(
  sections: LauncherSections,
  standard: UserProfile,
  supervisor: UserProfile,
): string[] {
  const inStandard = new Set(standard.panels);
  const all = [...sections.certified, ...sections.dynamic].map((p) => p.id);
  return supervisor.panels.filter((id) => !inStandard.has(id) && all.includes(id));
}

/** Fetch the signed-in profile once (GET /Account/Me). Never
 * rejects: a 401 routes to sign-in (the access gate) and leaves
 * the profile unset; other failures leave it unset too — the
 * launcher keeps the full set rather than breaking. */
export function loadCurrentUserProfile(
  base: string = mvcBaseUrl(),
  fetcher: typeof fetch = fetch,
): Promise<UserProfile | null> {
  if (currentProfile) return Promise.resolve(currentProfile);
  if (!profileRequest) {
    profileRequest = (async () => {
      try {
        const res = await fetcher(`${base}/Account/Me`, { credentials: "include" });
        if (handleMvcUnauthorized(res.status, base)) return null;
        if (!res.ok) return null;
        const data = (await res.json()) as UserProfile;
        if (!data || typeof data.role !== "string" || !Array.isArray(data.panels)) return null;
        currentProfile = data;
        libraryLog(
          "panel",
          `Signed-in profile loaded: ${data.name} (${data.role}) — ${data.panels.length} default panels.`,
        );
        return data;
      } catch {
        return null;
      } finally {
        profileRequest = null;
      }
    })();
  }
  return profileRequest;
}

/** Test hook: forget the loaded profile. */
export function resetCurrentUserProfile(): void {
  currentProfile = null;
  profileRequest = null;
}

/** Sign out of the MVC host (Dec 24, 2026): the host's sign-out
 * is POST /Account/Logout behind its antiforgery token, and
 * the token lives on the sign-in page's form — so the flow is:
 * fetch the sign-in page, read the token, post the logout with
 * the session cookie. Best-effort by design: whatever happens,
 * the caller clears the local identity and navigates to the
 * sign-in page (the access gate re-challenges anything the
 * logout missed). Resolves true when the host accepted the
 * logout post. */
export async function signOutOfServer(
  base: string = mvcBaseUrl(),
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const page = await fetcher(`${base}/Account/Login`, { credentials: "include" });
    if (!page.ok) return false;
    const html = await page.text();
    const match = /name="__RequestVerificationToken"[^>]*value="([^"]+)"/.exec(html);
    if (!match) return false;
    const body = new URLSearchParams({ __RequestVerificationToken: match[1]! });
    const res = await fetcher(`${base}/Account/Logout`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    return res.ok || res.status === 302;
  } catch {
    return false;
  }
}
