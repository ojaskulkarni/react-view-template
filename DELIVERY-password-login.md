# DELIVERY — Username/password sign-in for ReactTemplate (Dec 24, 2026)

**Direction (Ojas, Dec 24, 2026, ~9:29 PM ET):** build the real
username/password login. Username **"ojas"** (all lowercase); the
password is the **same password he uses on PayLedger**,
case-sensitive, entered by the user at sign-in. Passwords are
stored ONLY in host configuration — never in code, the repo, or
any note. Dev never knows or handles the values.

**Config-shape decision (Ojas, Dec 24, 2026 — supersedes the
Auth:Password shape in the original brief):** mirror PayLedger's
setting names EXACTLY. Verified from PayLedger's code
(`payledger-build/server/index.js`): the supervisor login reads
**LEDGER_USER / LEDGER_PASS**, the view-only login reads
**LEDGER_VIEW_USER / LEDGER_VIEW_PASS**, passwords living only in
.env / host settings, failure = the generic "Wrong username or
password". ReactTemplate now uses the same flat keys, so the same
settings exist on both apps' hosts. (DEV_API_TOKEN is PayLedger's
API-only credential — not part of this task.)

LIBRARY.md §22 (in DELIVERY-ask-layer.md) documents only the
ASP.NET Core Identity create-account fallback as a design; it
specifies no config shape for a configured-password login, so
this build implements the PayLedger arrangement behind the same
cookie/claims pipeline — the gate, the panel sets, `/Account/Me`
and the Ask confirmation rules are untouched downstream.

## Configuration (host-supplied, flat keys)

| Key | Meaning |
|---|---|
| `LEDGER_USER` | Supervisor sign-in name. Default **"ojas"** when unset; Ojas sets it explicitly in Azure anyway |
| `LEDGER_PASS` | Supervisor password — the SAME value as on payledger-ojas-linux. Password mode activates when this is set |
| `LEDGER_VIEW_USER` | Neeta's sign-in name (same as her PayLedger view-only login) |
| `LEDGER_VIEW_PASS` | Neeta's password. Her password sign-in is active only when BOTH viewer keys are set |

No credential value appears in any committed file: `appsettings.json`
is unchanged and carries no LEDGER_* entries at all.

## What changed (staging: ~/workspace/react-view-template)

| File | Change |
|---|---|
| `ReactTemplate/Auth/PasswordSignIn.cs` | **NEW.** The config-driven credentials: `Configure` reads the four LEDGER_* keys from host configuration at startup; `Enabled` = supervisor password configured; `ViewEnabled` = both viewer keys set; `FormMode` = either. `Validate` / `ValidateView` compare both halves with `CryptographicOperations.FixedTimeEquals` over UTF-8 bytes (exact — passwords case-sensitive by construction, usernames must match exactly, as in PayLedger) |
| `ReactTemplate/Auth/PanelHostAuth.cs` | `AddPanelHostAuth` now also calls `PasswordSignIn.Configure(builder.Configuration)` after seeding the users. Modes (cookie/windows/none), cookie properties (SameSite=None + Secure), and the 401-vs-redirect gate are unchanged |
| `ReactTemplate/Controllers/AccountController.cs` | GET Login renders the password form whenever `FormMode` (picker not offered). POST Login in form mode: supervisor pair → sign in as the **supervisor** employee; viewer pair → sign in as the **regular** employee — both through the same `SignInAndRedirect` helper the picker uses (identical cookie + claims + panel sets; her Ask confirmations stay held, her role is unchanged). Any failure returns the generic **"Wrong username or password"** and issues no cookie; an `EmployeeId` (picker) post validates nothing in form mode. Picker flow unchanged when no password is configured |
| `ReactTemplate/ViewModels/AccountViewModels.cs` | `SignInViewModel` gains `PasswordMode`, `UserName`, `Password` (the presented password is never echoed back to the view) |
| `ReactTemplate/Views/Account/Login.cshtml` | Branches on `PasswordMode`: username + password form (antiforgery token, `autocomplete` attributes) vs. the existing picker markup, unchanged |
| `tests-ef/EfCheck/Program.cs` | 10 new checks driving `PasswordSignIn` with clearly fake test-only values (`Test-Only-Password-123`, `Test-Only-View-Password-456` — test code only): mode on when configured; correct supervisor pair validates; wrong-case refused; wrong password refused; username exact; wrong username refused; correct viewer pair validates; the two credentials never cross-validate; viewer stays off until both viewer keys are set; nothing configured → mode off |

## Verification (staging, .NET 10 SDK 10.0.405, net10.0 tree)

| Check | Result |
|---|---|
| `dotnet build -c Release` | **0 errors** (1 warning: the pre-existing ASP0026 analyzer note on AccountController, already flagged in DELIVERY-net10-retarget.md — not introduced by this change) |
| `tests-ef/EfCheck` | **98 PASS / 0 FAIL — EF CHECK: ALL PASS** (88 baseline + 10 password checks) |
| ClientApp bun suite | Not run — no ClientApp file was touched |

**Published-app smoke** — `dotnet publish -c Release` output run in
Production mode against the local scratch PostgreSQL (`paneltest`,
`rvt` schema; no real connection string or password used or
printed), credentials supplied as the flat environment keys
`LEDGER_PASS` / `LEDGER_VIEW_USER` / `LEDGER_VIEW_PASS` with fake
test values, the login done **through the form**:

Password mode (supervisor + viewer configured) — 14/14 PASS:
login page shows the username + password form; picker NOT
offered; wrong password / wrong-case password / wrong username
each → 200 "Wrong username or password" with NO auth cookie;
picker POST attempt → no cookie; correct supervisor pair → 302 +
cookie, `/Account/Me` = supervisor with **exactly 18 panels**;
correct viewer pair → 302 + cookie, `/Account/Me` = regular user
with **exactly the 14 standard panels** and no management panels.

No password configured — 4/4 PASS: picker shown, no password
field; picker sign-in → 302 + cookie; `/Account/Me` = supervisor
(picker behavior unchanged).

## Ojas's steps — set the passwords himself (nobody else handles them)

The values are the same ones already set on payledger-ojas-linux.

1. **On Azure (view-ojas-linux):** Configuration → **Application
   settings** (app settings — NOT connection strings) → add:
   - `LEDGER_USER` = `ojas`
   - `LEDGER_PASS` = *(the same value as LEDGER_PASS on
     payledger-ojas-linux — he copies it himself)*
   - Optionally, for Neeta's sign-in: `LEDGER_VIEW_USER` and
     `LEDGER_VIEW_PASS` = the same values as on
     payledger-ojas-linux.
   → Save. Until `LEDGER_PASS` exists there, the hosted app stays
   in picker mode — set it before announcing the URL. Caution:
   if the viewer pair is set, set `LEDGER_PASS` too — with any
   credential configured, the picker is gone for everyone.
2. **Locally (user secrets),** in the `ReactTemplate` folder:
   `dotnet user-secrets set "LEDGER_PASS" "<the PayLedger password>"`
   (and `LEDGER_VIEW_USER` / `LEDGER_VIEW_PASS` the same way if he
   wants her sign-in locally). Then run the app and sign in as
   `ojas` with that password.

Changing a password later = changing the setting on the host
(and on PayLedger's host, if he wants them to stay the same) —
no code change, nothing in the repo.

## PC delivery (Dec 24, 2026)

Delivered to `C:\Users\ojas_\source\repos\react-view-template`
(device OJAS-2N1) via `files.write` (vm_path), each file read
back via `files.upload` and compared with `cmp`:

| File | Result |
|---|---|
| `ReactTemplate\Auth\PasswordSignIn.cs` | NEW — **byte-identical** (5,987 B) |
| `ReactTemplate\Auth\PanelHostAuth.cs` | **byte-identical** (10,088 B) |
| `ReactTemplate\Controllers\AccountController.cs` | **byte-identical** (6,389 B) |
| `ReactTemplate\ViewModels\AccountViewModels.cs` | **byte-identical** (1,225 B) |
| `ReactTemplate\Views\Account\Login.cshtml` | **byte-identical** (2,395 B) |
| `tests-ef\EfCheck\Program.cs` | **byte-identical** (27,580 B) |
| `DELIVERY-password-login.md` (this note) | Delivered to the clone root |

Diff-first discipline held: before any overwrite, each PC copy
was uploaded and diffed (line-ending/BOM-normalized) against
staging — every difference was exactly this change set, no
Copilot divergence in any of these files, so nothing was
stopped. `ReactTemplate\appsettings.json` needed no delivery:
the PC copy is already identical to staging (unchanged by this
work — no credential entries anywhere).

No commit or push — that is Ojas's step. His remaining steps
before the hosted app requires the password: the Azure app
settings in step 1 above, then commit + push, then smoke
https://view.ojas.here/index.html → sign in as `ojas`.
