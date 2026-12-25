# DELIVERY — ReactTemplate revert .NET 10 → .NET 8 with roll-forward (Dec 24, 2026)

**Decision (Ojas, Dec 24, 2026, 9:49 PM ET):** keep the project on
**net8.0** — his Visual Studio 2022 17.14 cannot load net10 projects
(the red-arrow solution), and the library's consumers are .NET 8-based
— while the Azure host stays on the **.NET 10 stack**. The published
net8 app runs there via **roll-forward** (`LatestMajor`). This
supersedes the same-evening .NET 10 retarget for the app project
(DELIVERY-net10-retarget.md); the Azure side does not change at all:
view-ojas-linux stays .NET 10 (LTS) with startup command
`dotnet ReactTemplate.dll`, and the site is already live on it.

## Changes

### `ReactTemplate/ReactTemplate.csproj`

| Item | Before | After |
|---|---|---|
| TargetFramework | net10.0 | **net8.0** |
| RollForward | — | **LatestMajor** (added to the main PropertyGroup, with an explanatory comment) |
| Microsoft.AspNetCore.Authentication.Negotiate | 10.0.16 | **8.0.34** |
| Microsoft.EntityFrameworkCore | 10.0.16 | **8.0.11** |
| Npgsql.EntityFrameworkCore.PostgreSQL | 10.0.4 | **8.0.11** |
| Microsoft.Extensions.AI / .OpenAI | 10.3.0 | 10.3.0 — unchanged (they were on the net8 build before the retarget and serve both lines) |
| ExcelDataReader 3.7.0, DocumentFormat.OpenXml 2.20.0, QuestPDF 2024.12.3 | — | unchanged |

The Ask-layer comment was updated to record the revert. No code
changes were needed anywhere.

### `tests-ef/EfCheck/EfCheck.csproj`

| Item | Before | After |
|---|---|---|
| TargetFramework | net10.0 | **net8.0** |
| Microsoft.EntityFrameworkCore.InMemory | 10.0.16 | **8.0.11** |

### `.github/workflows/deploy-view-demo.yml`

- `actions/setup-dotnet` back to **8.0.x** (step renamed "Set up
  .NET 8"). Nothing else changed: same `dotnet publish`, same
  publish-output-only artifact (`mvc-app`, retention 1 day), same
  OIDC `azure/login@v2` + `azure/webapps-deploy@v3` to
  view-ojas-linux. (The .NET 10 SDK on the runner could also build
  net8, but 8.0.x matches the project again.) Header comments from
  the retarget round were left as-is per the change scope; this note
  is the current record.

### Not touched

- `samples/SampleHost` — already net8.0.
- ClientApp — no changes.
- **Azure — no changes.** Stack stays .NET 10 (LTS); startup command
  stays `dotnet ReactTemplate.dll`; the LEDGER_* app settings and the
  PanelDb connection string are already in place.

## Verification (staging, SDK 8.0.428 for the net8 projects)

| Check | Result |
|---|---|
| `dotnet build -c Release` (ReactTemplate) | **0 errors, 0 warnings** (the ASP0026 analyzer warning the .NET 10 build added is gone — back to the net8 baseline) |
| `tests-ef/EfCheck` | **98 PASS / 0 FAIL — EF CHECK: ALL PASS** (88 baseline + the 10 password-login checks, on net8) |
| `dotnet publish -c Release` | **91 files**; `ReactTemplate.runtimeconfig.json` shows **tfm net8.0** AND **"rollForward": "LatestMajor"**; wwwroot = `assets/`, `css/`, `index.html` (built client present); **zero node_modules** |

### Smoke A — normal run (net8 runtime present)

Published output run in Production mode (`http://127.0.0.1:5180`)
against the local scratch PostgreSQL 16 (`paneltest` DB, `rvt`
schema; no real connection string or password used or printed — the
real PanelDb value stays in Ojas's config only):

| # | Check | Result |
|---|---|---|
| a | `GET /index.html`; `GET /` | **PASS.** 200 shell (`<title>react-view-template</title>`); `/` → 302 → `/Account/Login?ReturnUrl=%2F` |
| b | Picker sign-in, seeded supervisor | **PASS.** Login 200 with antiforgery token; POST (`EmployeeId=test-supervisor`) → 302 → `/`, `.AspNetCore.Cookies` issued |
| c | `GET /Account/Me` | **PASS.** Test Supervisor, account `TEST\supervisor`, role `supervisor`, **18 panels** |
| d | `GET /Panels/Manifest` | **PASS.** 200, `version: 1`, 6 entities, relative same-origin URLs (`/Contacts?panel=1`, …) |
| e | `GET /Contacts?panel=1` | **PASS.** 200 fragment rendering live DB rows from the scratch contacts table ("Imported One/Two" test rows, as in prior rounds) |
| f | Unknown client route | **PASS.** Authenticated `GET /some/client/route` → 200, byte-identical to `index.html` (anonymous requests 302 to login first — the auth gate, as designed) |

### Smoke B — roll-forward proof (the point of this change)

**Isolation method:** a scratch .NET root `/tmp/dotnet10only` was
assembled containing a copy of the dotnet muxer plus symlinks to
ONLY the 10.0.16 shared frameworks (`Microsoft.NETCore.App 10.0.16`,
`Microsoft.AspNetCore.App 10.0.16`) and hostfxr 10.0.16. Verified
before the run: that root's `dotnet --list-runtimes` lists **only**
the two 10.0.16 frameworks — no 8.0 runtime is visible to it. The
installed runtimes under `~/dotnet` were not moved or modified.

**Negative control:** the same published output launched under the
isolated root with `DOTNET_ROLL_FORWARD=Disable` **refused to
start**: "You must install or update .NET to run this application…
Framework: 'Microsoft.NETCore.App', version '8.0.0'" — proving the
app truly needs 8.0 and the isolation is real.

**Run:** the SAME published output (unmodified) launched under the
isolated root with no roll-forward override — the published
runtimeconfig's `LatestMajor` does the work:

| # | Check | Result |
|---|---|---|
| a | App start | **PASS.** "Now listening on: http://127.0.0.1:5180", "Application started" |
| b | `GET /` | **PASS.** 302 → `/Account/Login?ReturnUrl=%2F` |
| c | Login page + picker sign-in | **PASS.** Login 200; POST sign-in → 302 → `/`, cookie issued |
| d | `GET /Account/Me` | **PASS.** Test Supervisor, role `supervisor`, **18 panels** |
| e | `GET /Panels/Manifest` | **PASS.** 200, `version: 1`, 6 entities |
| f | Runtime actually loaded | **PASS.** The running process's memory maps show **205 mappings from `Microsoft.NETCore.App/10.0.16`** and **410 from `Microsoft.AspNetCore.App/10.0.16`**, hostfxr 10.0.16 — and **zero** references to any 8.0 framework. The net8 binary executed entirely on the .NET 10.0.16 runtime. |

This is exactly the Azure arrangement: view-ojas-linux's .NET 10
container offers only the 10 runtime, and the published net8 app
rolls forward to it.

## Delivery to the PC clone

`C:\Users\ojas_\source\repos\react-view-template` (device OJAS-2N1).
Diff-first discipline held: every PC file was uploaded and diffed
against staging's pre-change version before any write.

| File | How | Verification |
|---|---|---|
| `tests-ef\EfCheck\EfCheck.csproj` | PC copy identical (BOM/line-ending-normalized) to staging's pre-change version → staging file written over | Read back: **byte-identical** to staging (1,096 B) |
| `.github\workflows\deploy-view-demo.yml` | Same → written over | Read back: **byte-identical** to staging (3,508 B) |
| `ReactTemplate\ReactTemplate.csproj` | **Merged in place via 4 targeted edits, NOT overwritten** — TFM + RollForward block, Ask-layer comment, Negotiate, EF Core + Npgsql. The PC copy's only pre-change differences from staging were his `UserSecretsId` line, the three Visual Studio ItemGroups (Content / None / TypeScriptCompile) and one cosmetic VS formatting difference in the publish target — all preserved | Read back and diffed (normalized) against staging: the **only** differences are the preserved `UserSecretsId`, the three VS ItemGroups, and that same cosmetic formatting difference. All revert values confirmed in place: net8.0, `RollForward` LatestMajor, Negotiate 8.0.34, EF Core 8.0.11, Npgsql 8.0.11 |

**The PC clone also holds the uncommitted password-login delivery
from earlier tonight** (`ReactTemplate\Auth\PasswordSignIn.cs` and
its companion changes, verified present). **His next commit carries
both changes together** — the password login and this .NET 8
revert. No commit or push was made by Dev — that is Ojas's step.

## Ojas's remaining steps

1. **Commit + push** in Visual Studio / VS Code. The one commit
   carries the password login + the .NET 8 roll-forward revert.
   Visual Studio 2022 loads the net8 solution again — the red arrow
   is gone.
2. **Watch the workflow run** ("Build and deploy MVC app to Azure
   Web App - view-ojas-linux"): setup-dotnet 8.0.x → publish →
   deploy to view-ojas-linux (stack stays .NET 10; the net8 app
   rolls forward there — proven in Smoke B).
3. **Smoke the live site:** https://view.ojas.here/index.html →
   sign in as **ojas** with the password (the LEDGER_* settings are
   already in Azure, so the hosted app is in password mode — no
   picker) → open the Contacts POC panel.
