# Deploying the demo to view.ojas.here

One-time setup for the React View Template's own demo site, as a **second**
Azure Web App next to the dashboard demo. demo.ojas.here and
`demo-ojas-linux` are not touched.

| | |
|---|---|
| Address | https://view.ojas.here |
| Web App | `view-ojas-linux` (Linux, resource group `tripagent-rg`, same B1 App Service plan as `demo-ojas-linux`) |
| Repo | `ojaskulkarni/react-view-template`, branch `main` |
| Workflow | `.github/workflows/deploy-view-demo.yml` |
| Deploy style | Same as the dashboard demo: `azure/login@v2` with OIDC federated credentials + `azure/webapps-deploy@v3`. **Not** a publish profile. |

The demo runs on the template's built-in seed data. The workflow does not
set `VITE_RVT_API`, so no backend is called — which is what a public demo
should do.

No server configuration is needed for the app itself: it is a single-page
shell whose panel state lives in the browser, not in URLs, so every visit
is the root page and there is nothing for a rewrite/fallback rule to do.
No `web.config`, no `staticwebapp.config.json`.

---

## Dev prepared (already in the repo — nothing for Ojas to do)

- `.github/workflows/deploy-view-demo.yml` — on push to `main` (or manual
  run): checkout → Node 22 → `npm ci` → `npm run build` → upload `dist/` as
  an artifact → Azure login (OIDC) → deploy the artifact to
  `view-ojas-linux` with `azure/webapps-deploy@v3`. Since the
  ClientApp restructure (Dec 24, 2026) the build steps run in
  `ReactTemplate/ClientApp` (working-directory + artifact path +
  lock-file cache path updated to match). Same two-job shape as
  the dashboard's `main_demo-ojas-linux.yml`; only the toolchain differs
  (Node/Vite instead of Bun/.NET, because this app has no server side).
- This document.

## Ojas does — in order

### 1. Create the Web App (Azure portal)

Portal → **Create a resource → Web App**, then:

- **Subscription:** the same one `demo-ojas-linux` is in
- **Resource group:** `tripagent-rg`
- **Name:** `view-ojas-linux`
- **Publish:** Code
- **Runtime stack:** **Node 22 LTS** — the deploy package is the static
  `dist/` output of a Vite build; there is no .NET or Node server code to
  run. The Node stack is the matching one because App Service serves the
  files in `wwwroot` as static content when there is no server entry
  point, and it keeps the hosted runtime the same family as the build
  toolchain (Node 22).
- **Operating System:** Linux
- **Region / App Service Plan:** pick the **existing** plan that
  `demo-ojas-linux` runs on (the shared B1) — do not create a new plan.
- Leave the rest at defaults → **Review + create → Create**.

### 2. Let GitHub log in to Azure (OIDC — same setup as the dashboard)

The dashboard workflow does not use a publish profile; it signs in with
an Entra ID app registration trusted by GitHub Actions. Reuse that same
registration — it only needs one more federated credential for this repo:

1. Portal → **Microsoft Entra ID → App registrations** → open the
   registration the dashboard deploy uses (its client ID is the value
   behind the dashboard repo's `AZUREAPPSERVICE_CLIENTID_…` secret).
2. **Certificates & secrets → Federated credentials → Add credential**:
   - Scenario: **GitHub Actions deploying Azure resources**
   - Organization: `ojaskulkarni`, Repository: `react-view-template`
   - Entity type: **Branch**, Branch: `main`
   - Name: anything, e.g. `github-view-demo-main` → **Add**.
   (This creates the subject
   `repo:ojaskulkarni/react-view-template:ref:refs/heads/main`, which is
   what the workflow's login presents on push and on manual runs from
   `main`.)
3. Give that registration rights on the new app: portal →
   **Web App `view-ojas-linux` → Access control (IAM) → Add role
   assignment** → role **Website Contributor** → assign to the app
   registration → Save.

### 3. Add the three secrets to GitHub

Repo `ojaskulkarni/react-view-template` → **Settings → Secrets and
variables → Actions → New repository secret**, three times, with these
exact names (the workflow reads them verbatim):

| Secret name | Value — copy from |
|---|---|
| `AZUREAPPSERVICE_CLIENTID_VIEW` | The app registration's **Application (client) ID** (Entra ID → App registrations → the registration → Overview) |
| `AZUREAPPSERVICE_TENANTID_VIEW` | The **Directory (tenant) ID** (same Overview page). Same value as the dashboard's tenant secret. |
| `AZUREAPPSERVICE_SUBSCRIPTIONID_VIEW` | The subscription ID (portal → Subscriptions, or the Web App's Overview). Same value as the dashboard's subscription secret. |

### 4. DNS at Porkbun (ojas.here)

Add two records:

| Type | Host | Value |
|---|---|---|
| CNAME | `view` | `view-ojas-linux.azurewebsites.net` |
| TXT | `asuid.view` | **Copy from portal** — Web App `view-ojas-linux` → Settings → Custom domains shows the exact verification value for this app. Do not copy it from anywhere else. |

Wait a few minutes for DNS to propagate before the next step (validation
will fail until both records resolve).

### 5. Attach the custom domain + free certificate (Azure portal)

1. Web App `view-ojas-linux` → **Settings → Custom domains → Add custom
   domain**.
2. Domain provider: **All other domain services**; Domain:
   `view.ojas.here`; TLS/SSL type: **SNI SSL**; Certificate: **Create
   App Service Managed Certificate** (free) → **Validate** → **Add**.
3. Back in Custom domains, confirm `view.ojas.here` shows **Secured**.
4. Recommended: Web App → Settings → Configuration → General settings →
   **HTTPS Only: On**.

### 6. Push and verify

1. Commit everything — including `package-lock.json` (the workflow runs
   `npm ci`, which fails without a committed lock file) and the workflow
   file — and push to `main`. (Or: GitHub → Actions →
   *Build and deploy Vite app to Azure Web App - view-ojas-linux* →
   **Run workflow**.)
2. Watch the run go green, then open **https://view.ojas.here**:
   - The shell loads: launcher on the left, Periods / Workflow / Contacts
     panels open.
   - Sign in as **Alex Morgan** (admin) from the launcher — Edit buttons
     appear; sign in as **Sam Lee** — same screens, read-only.
   - Open the same address on the phone: panels stack, tables scroll
     inside their cards.

## If a deploy fails

- **Login step fails** → the federated credential's repo/branch does not
  match, or one of the three secrets is wrong. Recheck step 2.2's subject
  and step 3's values.
- **`npm ci` fails** → `package-lock.json` is not committed. Run
  `npm install` locally, commit the lock file, push again.
- **Site loads blank at the azurewebsites address** → open the failed
  run's deploy step log first; then Web App → Log stream. The build is
  the same `npm run build` that passes locally, so a green workflow with
  a blank page points at the app, not the pipeline.
