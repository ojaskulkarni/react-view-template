# DELIVERY — Shell is the default landing (Dec 24, 2026)

The fix for the live defect reported Dec 24, 2026: after signing in
at view.ojas.here the browser landed on `/`, which served the
standalone MVC Contacts page; the React shell only opened at
/index.html directly. Per Ojas's decision — "index HTML will be
default" and "make sure default landing page is react and the MVC
views load in react as well."

## The change (staging: ~/workspace/react-view-template)

| File | Change |
|---|---|
| `ReactTemplate/Program.cs` | The default controller route no longer carries a default controller: pattern is now `{controller}/{action=Index}/{id?}` (was `{controller=Contacts}/{action=Index}/{id?}`). An explanatory comment block records the design. |
| `ReactTemplate/Controllers/AccountController.cs` | `SignInAndRedirect`'s no-ReturnUrl fallback now redirects to `/` (the shell) instead of `RedirectToAction("Index", "Contacts")` — a sign-in that started on the login page directly also lands on the shell. **Verified in staging; NOT delivered to the PC — see the delivery section.** |

No TFM or package changes; the tree stays net8.0 + RollForward
LatestMajor. The workflow is untouched.

## Design choice

Two candidate implementations were considered:

1. **Remove the default controller from the route (chosen).**
   `/` then matches no controller route and falls through to the
   existing `MapFallbackToFile("index.html")` — the mechanism the
   shell already used for unknown routes. One-line change, no new
   endpoint, no extra redirect round-trip: the shell is served at
   `/` itself. The auth gate is NOT weakened: the fallback
   authorization policy still challenges an anonymous hit on `/`
   to /Account/Login first (verified below — 302 with
   ReturnUrl=%2F), and after sign-in the flow returns to `/`,
   which now serves the shell. `/Account/*` routes are controller
   routes matched before the fallback, so they are never
   swallowed by the shell, and the login flow cannot loop
   (login → `/` → shell, with the cookie already issued).
2. An explicit root endpoint redirecting `/` → `/index.html`
   (rejected: adds a round-trip and a second moving part for the
   same result; the URL would also change to /index.html for no
   benefit).

Standalone MVC pages keep working at their own routes
(/Contacts, /Periods, /Businesses, /Users, …), panel fragments
(?panel=1) are unaffected, and unknown routes still return the
shell via the same fallback. Considered and left as-is:
`HomeController.Index` still redirects an explicit /Home request
to Contacts — a named route behaving as before, not the default
landing; the ContactsEdit save/delete redirects to the Contacts
list are standalone-flow behavior and also unchanged.

## Verification (staging)

| Check | Result |
|---|---|
| `dotnet build` (ReactTemplate.csproj, Release) | **0 errors, 0 warnings** |
| `tests-ef/EfCheck` | **98 PASS / 0 FAIL — EF CHECK: ALL PASS** (unchanged) |

**Published-app smoke** — `dotnet publish -c Release` output run
in Production mode against the local scratch PostgreSQL
(paneltest / rvt schema; no real connection string used),
18/18 PASS:

Picker mode (no password configured):
- Anonymous `/` → **302 to /Account/Login?ReturnUrl=%2F** (auth gate intact)
- Picker sign-in with ReturnUrl=/ → **302 to `/`**
- **(User check 1)** Authenticated `/` serves the shell — **byte-identical to /index.html**, asset bundle referenced, NOT the Contacts page
- `/index.html` → 200
- `/Contacts` standalone → 200 with its own MVC content; `/Periods` standalone → 200 with its own MVC content
- `/Contacts?panel=1` → 200 fragment (no full-page layout)
- `/Panels/Manifest` → 200, points the launcher at panel fragments
- **(User check 2)** MVC views open INSIDE the shell as panels: `/Contacts?panel=1`, `/Periods?panel=1`, `/Businesses?panel=1`, `/Users?panel=1` each → **200 fragment markup** (no standalone page) — these fragments are exactly what the shell's launcher fetches and renders in Dockview panels, so the default flow is: land in React, open MVC views in React. (Server-side verification of the fragment path the shell consumes; the shell's in-browser rendering of these fragments was confirmed in earlier live checks.)
- Unknown route → 200 shell (fallback intact)

Password mode (fake LEDGER_PASS test value via env):
- Login page shows the password form
- Password sign-in with ReturnUrl=/ → 302 to `/`; `/` serves the shell
- Password sign-in with NO ReturnUrl (login page opened directly) → 302 to `/` (the shell — the AccountController fallback fix)

Scratch-infra note: this VM's PostgreSQL cluster had come back
empty (no paneltest database) and its postgres user had no
password set, so the first smoke run failed on database access
alone (unrelated to this change). The scratch database was
rebuilt from the PanelDbContext model with test-only seed rows
(the two seeded employees, "Imported One/Two" contacts, one
business, one period) and a test-only local password — local
test infrastructure only; no real credential was used, read, or
recorded anywhere.

## PC delivery (Dec 24, 2026)

Diff-first discipline held: each PC copy was uploaded and diffed
against staging's pre-change version before any write.

| File | Result |
|---|---|
| `ReactTemplate\Program.cs` | PC copy matched staging's pre-change version exactly → delivered via files.write; read back and compared with `cmp`: **byte-identical** (9,804 B) |
| `ReactTemplate\Controllers\AccountController.cs` | **STOPPED — divergence.** The PC copy is the **pre-password-login version** of the file: it has none of the Dec 24 password-mode code (no `PasswordSignIn.FormMode` branch, no `SignInAndRedirect` helper). It was NOT overwritten. Scoping check: the other four password-delivery files on the PC (Auth\PasswordSignIn.cs, Auth\PanelHostAuth.cs, Views\Account\Login.cshtml, ViewModels\AccountViewModels.cs) all still match staging exactly — only AccountController.cs reverted, sometime after the 9:37 PM password delivery (which had verified it byte-identical). As the PC clone stands, the password sign-in is missing its controller wiring (the rest of the feature is present). |

Resolution (one step, on his word): re-deliver staging's
AccountController.cs to the PC — that single file carries BOTH
the password sign-in wiring and this round's fallback fix. If
the revert was deliberate, say so instead and the staging file
will be reconciled the other way.

## Ojas's remaining steps

1. Confirm the AccountController.cs re-delivery above (or say
   the revert was deliberate).
2. Commit + push — this rides with the password login and the
   net8 revert already delivered to the clone.
3. Watch the workflow run ("Build and deploy MVC app to Azure
   Web App - view-ojas-linux") go green.
4. Smoke view.ojas.here: open the root, sign in as `ojas` with
   the password — you should land on the React shell, and
   Contacts / Periods / Businesses / Users should open as panels
   inside it.
