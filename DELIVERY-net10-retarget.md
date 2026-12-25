# DELIVERY — ReactTemplate retarget .NET 8 → .NET 10 (Dec 24, 2026)

**Decision (Ojas, Dec 24, 2026, ~9:24 PM ET):** the Azure portal offers
view-ojas-linux only **.NET 10 (LTS)** and **.NET 11 (STS)** — no .NET 8 —
so the ReactTemplate server app retargets to **net10.0** (supersedes the
same-evening ".NET 8 everywhere" call for the Azure-hosted app). Scope:
ReactTemplate + its EfCheck test project + the deploy workflow. No other
project was touched (Dashboard Template, PayLedger untouched); **no
ClientApp source changed**.

## Changes

### `ReactTemplate/ReactTemplate.csproj`

| Item | Before | After |
|---|---|---|
| TargetFramework | net8.0 | **net10.0** |
| Microsoft.AspNetCore.Authentication.Negotiate | 8.0.34 | **10.0.16** |
| Microsoft.EntityFrameworkCore | 8.0.11 | **10.0.16** |
| Npgsql.EntityFrameworkCore.PostgreSQL | 8.0.11 | **10.0.4** |
| Microsoft.Extensions.AI / .OpenAI | 10.3.0 | 10.3.0 — unchanged (already the 10.x line; net10-compatible, no upgrade required) |
| ExcelDataReader 3.7.0, DocumentFormat.OpenXml 2.20.0, QuestPDF 2024.12.3 | — | unchanged (netstandard builds, net10-compatible) |

The Ask-layer comment in the csproj was updated to record the retarget
and its reason. No code changes were needed anywhere: EF Core 10 +
Npgsql 10, cookie auth, the schema pipeline, the Ask layer, exports and
the WebSocket push all compiled and behaved as before.

### `tests-ef/EfCheck/EfCheck.csproj`

| Item | Before | After |
|---|---|---|
| TargetFramework | net8.0 | **net10.0** |
| Microsoft.EntityFrameworkCore.InMemory | 8.0.11 | **10.0.16** |

### `.github/workflows/deploy-view-demo.yml`

- `actions/setup-dotnet` now installs **10.0.x** (step renamed "Set up
  .NET 10"). Everything else from the MVC-hosting rewrite is unchanged:
  `dotnet publish` of ReactTemplate, artifact = publish output only
  (name `mvc-app`, retention-days: 1), same `azure/login@v2` OIDC
  secrets, same `azure/webapps-deploy@v3` to `view-ojas-linux`,
  `VITE_MVC_BASE_URL` still deliberately unset.

### Not retargeted

- `samples/SampleHost/SampleHost.csproj` stays net8.0 — it is a
  standalone sample, not part of `ReactTemplate.sln`, not referenced by
  the app or EfCheck, and outside this task's scope. Flagging it so the
  choice is visible, not silent.

## Verification (staging, SDK 10.0.405)

| Check | Result |
|---|---|
| `dotnet build -c Release` (ReactTemplate) | **0 errors**, 1 warning — see flag 1 |
| `tests-ef/EfCheck` | **88 PASS / 0 FAIL — EF CHECK: ALL PASS** (identical to the net8.0 baseline) |
| `dotnet publish -c Release` | **76 files / 106 entries, 106 MB**; `ReactTemplate.runtimeconfig.json` tfm **net10.0**; wwwroot = `assets/`, `css/`, `index.html` (built client present); **zero node_modules** |

Published-app smoke — the published output run locally in Production
mode (`http://127.0.0.1:5180`) against the local scratch PostgreSQL 16
`paneltest` database with the `rvt` schema (same scratch setup as the
azure-hosting note; no real connection string or password used or
printed — the real PanelDb value stays in Ojas's config only):

| # | Check | Result |
|---|---|---|
| a | `GET /index.html` | **PASS.** 200, the shell index (`<title>react-view-template</title>`); `GET /` → 302 → `/Account/Login?ReturnUrl=%2F`, same as net8 |
| b | Sign-in, seeded supervisor | **PASS.** Login page 200 with antiforgery token; POST (`EmployeeId=test-supervisor`) → 302 → `/`, `.AspNetCore.Cookies` cookie issued and accepted by all later checks |
| c | `GET /Account/Me` | **PASS.** 200: "Test Supervisor", account `TEST\supervisor`, role `supervisor`, **18 panels** |
| d | `GET /Panels/Manifest` | **PASS.** 200, `version: 1`, relative same-origin URLs (`/Contacts?panel=1`, …) |
| e | `GET /Contacts?panel=1` | **PASS.** 200 fragment rendering live DB rows from the scratch contacts table (rows are the "Imported One/Two" test rows left in this shared scratch DB by earlier import checks — the fragment serves whatever the table holds, as on net8) |
| f | Unknown client route | **PASS.** `GET /some/client/route` → 200, byte-identical to `index.html` (`MapFallbackToFile` works on net10) |

### Flags

1. **One new build warning (not an error):** `ASP0026` on
   `AccountController` — the .NET 10 analyzers now flag that its
   `[Authorize]` is overridden by an `[AllowAnonymous]` "from farther
   away." The net8 build reported 0 warnings. This is an analyzer
   observation about the pre-existing attribute arrangement (the
   controller is class-level anonymous with per-action authorize, by
   design); **no behavior difference was observed** — the auth gate
   behaved identically in every smoke check (signed-out `/` still
   bounces to login; data surfaces still require the cookie). Left
   as-is deliberately; silencing or restructuring it is a separate
   call.
2. **Behavior differences net8 → net10: none found.** Same routes,
   same redirects, same cookie behavior, same manifest, same
   fragments, same fallback. The two known standing flags from
   DELIVERY-azure-mvc-hosting.md are unchanged: the site root is the
   MVC default route (the shell opens at `/index.html`), and the
   built-in sign-in is the seeded-user pick with **no password** —
   the production-auth decision is still Ojas's, still pending.

## Delivery to the PC clone

`C:\Users\ojas_\source\repos\react-view-template` (device OJAS-2N1):

| File | How | Verification |
|---|---|---|
| `tests-ef\EfCheck\EfCheck.csproj` | PC copy was identical to staging's pre-change version → staging file copied over | Read back via files.upload: **byte-identical** (1,098 B) |
| `.github\workflows\deploy-view-demo.yml` | Same — PC copy identical to pre-change staging → copied over | Read back: **byte-identical** (3,510 B) |
| `ReactTemplate\ReactTemplate.csproj` | **Merged in place, NOT overwritten** — the PC copy carries Ojas's own `UserSecretsId` (from his user-secrets re-init) plus three Visual-Studio-generated ItemGroups (Content / None / TypeScriptCompile item lists). Only the five retarget edits were applied via files.edit: TFM, the Ask-layer comment, Negotiate, EF Core, Npgsql | Read back and diffed (line-ending/BOM-normalized) against staging: the **only** differences are the preserved `UserSecretsId` line and the three VS ItemGroups, plus one cosmetic VS formatting difference (the `ResolvedFileToPublish` element on one line with an escaped `->`). All retarget values confirmed in place: net10.0, Negotiate 10.0.16, EF Core 10.0.16, Npgsql 10.0.4 |

No commit or push was made — that is Ojas's step.

## Ojas's remaining Azure steps (updated for .NET 10)

1. **Stack:** view-ojas-linux → Configuration → Stack settings →
   **.NET 10 (LTS)** → Save. (The browser check earlier tonight
   confirmed only .NET 10/11 are offered and nothing was saved.)
2. **Connection string BEFORE pushing:** Configuration → Connection
   strings → Name **`PanelDb`**, value entered by Ojas himself,
   Type **PostgreSQL** → Save. Without it the app stops at startup
   with a clear error — by design, no fallback.
3. Make sure `SCM_DO_BUILD_DURING_DEPLOYMENT` is not `true`.
4. **Commit + push** (his step). The push runs the updated workflow:
   .NET 10 publish → deploy to view-ojas-linux.
5. Smoke: https://view.ojas.here/index.html → sign in → open the
   Contacts POC panel (loads same-origin, no localhost).
