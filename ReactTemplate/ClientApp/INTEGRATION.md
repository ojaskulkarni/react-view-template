# Integrating the React View Template

This document is the integration contract for the React View Template
(RVT). It is written to be handed, together with the library source,
to the AI coding agent that integrates it — **GitHub Copilot Luna
6.0** — integrating the library into an existing .NET MVC project.
Follow it exactly and the template will work against your host
unchanged. No context beyond this document and the library source is
assumed.

## Notes for the integrator (read first)

These invariants govern everything below; the sections after this
one are the normative detail.

- **Source library, not a DLL, not a hosted runtime.** The template
  ships as readable TypeScript/React source, downloaded from GitHub.
  It is a panels-and-lists UI template: a launcher sidebar plus a
  Dockview panel surface of list panels (Periods, Workflow,
  Contacts, Businesses, Users, Document Library, Communication,
  Contact Directory, Compliance Report, Search). It has **no .NET component**
  and adds **no server code** to your project: the host side is
  static-file serving of the built bundle, JSON endpoints, and
  claims issuing — all in the MVC app you already have (§2–§4).
- **The library stays separate from the MVC app.** The app consumes
  a downloaded copy of the library. You never edit library source
  files inside the MVC app — not to fix a bug, not to restyle, not
  to configure (§2). Everything app-specific lives on the host side:
  the startup configuration (§6), the API base URL (§4), the JSON
  endpoints (§4), and the claims issuer (§5).
- **Host, don't rebuild.** The target is an existing MVC app hosted
  the standard Visual Studio way (Program.cs, controllers, static
  files, SPA fallback, Vite front end). Keep all of it. The template
  becomes one generic MVC page inside that host (§3). No new
  hosting app, no separate SPA host.
- **One data object, one load.** The UI renders from a single typed
  object, `AppData`, fetched once from one endpoint and held in one
  query cache. Every mutation answers with a full re-load of that
  object. There are no per-panel endpoints and no search endpoint —
  search runs client-side over the loaded object (§4).
- **Identity comes from the host.** The MVC portal authenticates
  the user and issues a claims token; the template only reads the
  claims. The role claim decides what can be edited. The template
  never determines who is calling and never verifies a signature —
  verification is the host's job at its own boundary (§5).
- **Layout state is one versioned payload.** Panels, arrangement,
  active panel, and layout mode persist as one envelope in the
  browser. A saved layout always wins over the startup
  configuration; the startup configuration applies only until the
  user first changes the layout (§6).
- **The panel engine is internal.** Panels run on Dockview behind
  the template's own facade (`PanelEngineFacade`). No Dockview type
  appears in the template's public contract; integrators call the
  facade's operations only, and the framework renderer must be
  configured `defaultRenderer: "always"` (§7).

## 1. What the library is — and is not

**It is:**

- A reusable **source library** for the tabbed-views / cards /
  tables shape of portal UI: a left launcher that lists the panels
  that can be opened, and a main surface of dockable list panels.
  It is the list-panel sibling of the React Dashboard Template and
  reuses that template's MVC host pattern as-is.
- A **proof-of-concept domain** wired end to end so the shape can be
  evaluated: a seven-step review workflow for small businesses,
  with Businesses, Contacts, Users, Periods, Document Library,
  Communication, Contact Directory, Compliance Report, and Search
  panels, an editable-grid model, and a three-role claims model.
- Built on: React 19, TypeScript, Vite 8, Dockview 8.11.1 (via
  `dockview-react`), Redux Toolkit + redux-persist (layout state),
  TanStack Query (data), Bootstrap 5 (base styles). Exact versions
  are in the library's `package.json`; treat that file as the
  dependency contract.

**It is not:**

- Not a hosted runtime: nothing in the library runs a server.
- Not a DLL or a compiled package: you receive source, and the
  source is built by the host app's front-end build.
- Not a charting/dashboard library: panels hold lists only — no
  graphs, no chart panels, no statistics panels.
- Not an authentication system: it consumes a claims token the host
  issues (§5). The demo sign-in bundled for the standalone
  playground is POC material and is never used in a host
  integration.

## 2. Library / app separation, versioning, and updates

This separation is a hard rule of the integration, not a preference.

- **Where the library lives.** Download the library source from
  GitHub into its own folder, outside the MVC app's own source
  tree (a sibling folder the front-end build references, or a
  vendored folder the app treats as read-only). The MVC app's own
  code — controllers, views, the generic host page — is the app's;
  the library folder is the library's. The two never mix.
- **Where the version is pinned.** The library's version is the
  `version` field of the library's own `package.json`
  (`"name": "react-view-template"`). That field is the single
  version pin. When you integrate, record the version you consumed
  in the host's integration notes; when the version changes, that
  record is how you know an update happened.
- **How updates are applied.** An update is: download the new
  library version, replace the library folder wholesale, rebuild
  the front end. There is no patching step and no merge: because
  the app never modifies library files (next rule), a replacement
  can never overwrite an app change.
- **Never edit library source inside the app.** No exceptions for
  configuration: the things an integrator legitimately sets are
  enumerated in §2.1 and none of them requires editing a library
  behavior file. If the library appears to need a code change,
  that change belongs in the library's own repository and arrives
  through the update path above — surface it, do not fork it in
  place.
- **Host-side customization only.** Everything that varies per
  deployment lives in the host:
  - the startup configuration (which panels open first, which is
    active, tabbed vs docked) — §6;
  - the API base URL the data layer points at — §4;
  - the JSON endpoints themselves (the host's controllers) — §4;
  - the claims issuer (the portal's sign-in) — §5;
  - the generic host page and its route — §3.

### 2.1 The complete list of sanctioned touch points

| Touch point | Where | What you may do |
| --- | --- | --- |
| Startup configuration | `STARTUP_CONFIG` in `src/store/layoutSlice.ts` | Choose the first-launch panels, the active panel, and the layout mode. Configuration only — see §6. |
| Panel registry | `PANEL_REGISTRY` in `src/store/layoutSlice.ts` | The list of panels the launcher can open; add a panel entry when the host adds a panel. |
| API base URL | Build-time environment variable `VITE_RVT_API` | Set it to the portal base URL. No code change (§4). |
| Claims token hand-off | `parseClaims` in `src/auth/claims.ts` is the single reader | Hand the host-issued token in through the auth slice's `signedIn` action; stop calling the demo issuer. No other auth change (§5). |
| Host page | The MVC app's own view + `Program.cs` | Yours entirely (§3). |

## 3. The generic MVC page — hosting the UI

The template is hosted by **one generic MVC page**: a single
controller action and view that serve the UI at its route, whatever
panels the user opens inside it. Panel state is not URL-routed —
the arrangement lives in Redux state persisted in the browser (§6),
never in the address bar — so one page is all the routing the UI
needs, and MVC routes can never break panel state.

### 3.1 Host shape (required)

The host is the existing ASP.NET Core + React app produced by the
Visual Studio template, in the same shape as the Dashboard
Template's host. Keep the host's `Program.cs` pipeline; the
relevant parts are static files and the SPA fallback:

```csharp
var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
builder.Services.AddControllersWithViews();

var app = builder.Build();

// Configure the HTTP request pipeline.
if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Home/Error");
    app.UseHsts();
}

app.UseHttpsRedirection();
app.UseStaticFiles();
app.UseRouting();
app.UseAuthorization();

app.MapControllerRoute(
    name: "default",
    pattern: "{controller}/{action=Index}/{id?}");

app.MapFallbackToFile("index.html");

app.Run();
```

What this means for the integration:

- **Static asset serving.** Build the library with the app's
  front-end build (§3.3) and serve the output from the host's
  `wwwroot` through `UseStaticFiles()`, exactly like every other
  screen of the app. No separate static host, no CDN step.
- **The fallback is the host's existing one.** `MapFallbackToFile`
  serves the app for the UI's paths so a refresh or a deep link
  lands on the page, not on a 404. Do not add a second fallback and
  do not create another hosting app.
- **Development** uses the standard Vite dev-server proxy the VS
  React template sets up; the library adds nothing to it.

### 3.2 The host page element

The built app mounts into one element: a `<div id="root"></div>` in
the served page. `src/main.tsx` looks up `#root` and throws if it
is absent — the element is a hard requirement. The generic page is
therefore:

- one MVC view (served directly, or as the `index.html` the
  fallback returns) whose body carries `<div id="root"></div>` and
  references the built bundle's script and stylesheet;
- nothing else. The header band, the launcher, and the panel
  surface are all rendered by the library inside `#root`. Do not
  wrap the mount element in host chrome that assumes a height — the
  app shell lays itself out at full height.

### 3.3 Build output the MVC app serves

- Layout (Dec 24, 2026): in the reference host the client is its
  own app project at `ReactTemplate/ClientApp/` inside the MVC
  project tree, and the MVC solution (`ReactTemplate.sln`) sits
  at the root of the `ReactTemplate/` folder. Development runs
  the two projects as two processes: `dotnet run` in
  `ReactTemplate/` (the MVC app, :5180) and `npm run dev` in
  `ReactTemplate/ClientApp/` (the Vite shell, :5173 — pinned
  with `strictPort` in `vite.config.ts`).
- Install: `npm install` in the client app folder (dependencies
  are the client `package.json`'s — React, Dockview, Redux
  Toolkit, TanStack Query, Bootstrap; all are ordinary npm
  dependencies, never vendored, never machine-local `file:`
  paths).
- Build: `npm run build` — this runs `tsc -b && vite build`
  (typecheck first; a type error fails the build). The output is
  Vite's default `dist/` folder: an `index.html` plus hashed
  `assets/` bundles.
- Publish: `dotnet publish` on the MVC project does the whole
  job — the publish targets in `ReactTemplate.csproj` run the
  client build and include `dist/` in the publish output via
  `wwwroot`; `index.html` is the file the fallback serves and
  the page §3.2 describes. No separate manual client-build or
  copy step exists.

## 4. Data contract

The data layer is one module, `src/data/source.ts`. It is the only
module that knows where data comes from, behind one interface:

```ts
export interface DataSource {
  load(): Promise<AppData>;
  saveBusiness(business: Business): Promise<AppData>;
  addBusiness(name: string): Promise<AppData>;
  saveContact(contact: Contact): Promise<AppData>;
  addContact(name: string): Promise<AppData>;
  saveUser(user: User): Promise<AppData>;
  savePeriod(period: Period): Promise<AppData>;
  saveWorkflowStep(step: WorkflowStep): Promise<AppData>;
  addAttachment(input: AddAttachmentInput, file: File): Promise<AppData>;
  removeAttachment(id: number): Promise<AppData>;
  attachmentContent(id: number): Promise<Blob | null>;
  sendMessage(input: SendMessageInput): Promise<AppData>;
  saveMessage(message: Message): Promise<AppData>;
}
```

Two implementations ship: `LocalSeedSource` (the bundled sample
data — the reference implementation of every behavior below) and
`ApiSource` (the portal API). Which one runs is decided once, at
build time:

- `VITE_RVT_API` **unset** → `LocalSeedSource`. Standalone
  playground only: edits live for the session, a reload re-seeds.
- `VITE_RVT_API` **set** to the portal base URL → `ApiSource`. This
  is the host integration. Set it in the front-end build
  environment; no code changes.

### 4.1 The load endpoint

```
GET {VITE_RVT_API}/api/rvt/data        (cache: no-store)
→ 200, one AppData JSON object (§4.3)
```

Rules the endpoint must honor:

- **One object, whole.** The response is the entire `AppData` —
  every collection, every time. The UI holds it in one TanStack
  Query cache entry and every panel renders from it; there are no
  per-entity GETs to implement.
- **Shape validation is strict.** The client validates the payload
  (`isAppData`): `businesses`, `contacts`, `users`,
  `businessContacts`, `workflowSteps`, and `workflowHistory` must
  all be present arrays, or the payload is rejected. `periods`,
  `attachments`, and `messages` are the optional members; omit any
  of them and the client defaults it to `[]`.
- **Failure means empty, never seed.** A non-200 response, a
  network failure, or a wrong-shaped payload resolves to the empty
  data object and the panels show their empty/error states. An
  authenticated API's data must never fall back to the bundled
  sample data — do not "help" by serving seed-shaped stand-ins from
  the server either; return a real error and let the UI show it.

### 4.2 Mutation endpoints

Every mutation writes one row, then the client re-runs the §4.1
load — **the GET is the only response the client reads.** A
mutation's own response body is not consumed; return `200`/`204`
on success. A non-OK status rejects the save and the UI shows its
error state with the status; the client never pretends a failed
save happened.

| Operation | Method & route | Body |
| --- | --- | --- |
| Save business | `PUT {base}/api/rvt/businesses/{id}` | the full `Business` row |
| Add business | `POST {base}/api/rvt/businesses` | `{ "name": string }` |
| Save contact | `PUT {base}/api/rvt/contacts/{id}` | the full `Contact` row |
| Add contact | `POST {base}/api/rvt/contacts` | `{ "name": string }` |
| Save user | `PUT {base}/api/rvt/users/{id}` | the full `User` row |
| Save period | `PUT {base}/api/rvt/periods/{id}` | the full `Period` row |
| Save workflow step | `PUT {base}/api/rvt/workflow-steps/{id}` | the full `WorkflowStep` row |
| Save message | `PUT {base}/api/rvt/messages/{id}` | the full `Message` row (the read/unread toggle rides on this) |
| Send message | `POST {base}/api/rvt/messages` | the compose fields (`SendMessageInput`, §4.3) — see §4.5 |
| Add attachment | `POST {base}/api/rvt/attachments` | `multipart/form-data`: the `file` part plus `businessId`, `stepNumber`, `uploadedBy` fields — see §4.4 |
| Remove attachment | `DELETE {base}/api/rvt/attachments/{id}` | — |
| Download attachment | `GET {base}/api/rvt/attachments/{id}/content` | — (response is the file bytes, not JSON) |

Conventions:

- **Save vs add is decided by the id**: a row with a positive `id`
  is a `PUT` to the item route; an add is a `POST` to the
  collection route. (There are no add operations for users,
  periods, or workflow steps in the contract. The attachment
  remove is the contract's one DELETE; it removes the metadata
  row and the stored bytes together.)
- **Add business is a compound create.** On the server it must do
  what the reference implementation does: create the business row,
  its **seven workflow steps** (names in §4.3, all `draft`, step 1
  with `needsScheduling: true`), and its **two review periods**
  (the current period `pending`, the next `upcoming`). The
  follow-up GET must show all of it.
- **Add contact** creates the contact row only.
- **The step-1 scheduling rule is a data rule, not a UI rule** —
  enforce it on the server too: a workflow step with
  `needsScheduling: true` may not be saved with status `reviewed`
  or `complete` unless `scheduledAt` is set. The client enforces
  it in its source layer before sending; a server that accepts a
  violating save is out of contract.
- **Search has no endpoint.** The Search panel filters the loaded
  `AppData` client-side (per-entity, field-based). Do not build a
  search route for this template.

### 4.3 Payload shapes

`src/domain/types.ts` is normative; the shapes below are the wire
contract. Ids are numbers. Dates: `startsOn`/`endsOn` are
`YYYY-MM-DD`; `scheduledAt` and `capturedAt` are ISO timestamps.

```ts
interface AppData {
  businesses: Business[];
  contacts: Contact[];
  users: User[];
  businessContacts: BusinessContact[];
  workflowSteps: WorkflowStep[];
  workflowHistory: WorkflowHistoryEntry[];
  periods?: Period[];            // optional; defaults to []
  attachments?: Attachment[];    // optional; defaults to [] — metadata only
  messages?: Message[];          // optional; defaults to []
}

interface Business { id: number; name: string }
interface Contact  { id: number; name: string }

type UserRole = "admin" | "regular" | "contact";
interface User {
  id: number;
  name: string;
  role: UserRole;
  contactId?: number;            // role "contact": the contacts row represented
}

interface BusinessContact { businessId: number; contactId: number }

type WorkflowStepStatus = "draft" | "reviewed" | "complete";
interface WorkflowStep {
  id: number;
  businessId: number;
  stepNumber: number;            // 1..7
  name: string;
  status: WorkflowStepStatus;
  scheduledAt?: string | null;   // the calendar slot, when one exists
  needsScheduling?: boolean;     // true on step 1
}

type PeriodStatus = "pending" | "upcoming" | "complete";
interface Period {
  id: number;
  businessId: number;
  label: string;
  status: PeriodStatus;
  startsOn?: string;
  endsOn?: string;
}

interface WorkflowHistoryEntry {
  id: number;
  businessId: number;
  stepNumber: number;
  status: WorkflowStepStatus;
  capturedAt: string;            // ISO timestamp of the snapshot
  note?: string;
}

interface Attachment {
  id: number;
  businessId: number;
  stepNumber: number;            // the workflow step the file is attached to
  fileName: string;
  contentType: string;           // MIME type reported at upload time
  sizeBytes: number;
  uploadedBy: string;            // display name from the uploader's claims
  uploadedAt: string;            // ISO timestamp
}

interface AddAttachmentInput {   // the multipart fields of the §4.2 add
  businessId: number;
  stepNumber: number;
  uploadedBy: string;
}

type MessageDirection = "received" | "sent";
interface Message {
  id: number;
  businessId: number;
  contactId?: number;            // the contact the message is with, when known
  direction: MessageDirection;
  from: string;
  to: string;
  subject: string;
  body: string;
  read: boolean;                 // received mail only; sent mail is stored read
  at: string;                    // ISO timestamp (arrived / sent)
}

interface SendMessageInput {     // the §4.2 send body
  businessId: number;
  contactId?: number;
  from: string;
  to: string;
  subject: string;
  body: string;
}
```

The seven workflow steps, in order (`WORKFLOW_STEP_NAMES` in
`src/data/app-data.ts`): 1 "Schedule the appointment",
2 "Schedule the review", 3 "Upload the documents",
4 "Documents read", 5 "Documents tracked", 6 "Meeting held",
7 "Approved". Each business carries its own seven steps; a
business's workflow is edited per business, never as a shared
workflow.

### 4.4 Attachments on the host — the shared folder

Attachment **metadata** is ordinary data: rows in the
`attachments` collection, served inside `AppData` by the §4.1
endpoint and written by the §4.2 endpoints. The **bytes** are
not data-endpoint material at all. On the host they live in a
**shared server folder** — a configured folder on the server
(or a network share every app instance can reach), **outside
`wwwroot`** — and the library stays storage-agnostic about
them: the client's only byte channel is the §4.2 content route.

Host wiring:

- **Configure the folder in the host's own configuration**
  (appsettings / environment), never in library code. Store
  each file under a server-generated name keyed by the
  attachment row's id (the original `fileName` lives on the
  metadata row, for display and for the download's
  `Content-Disposition`).
- **Upload** (`POST /api/rvt/attachments`): the controller
  validates the caller's claims (admin role — the client hides
  the controls from other roles, but the server enforces),
  writes the file into the shared folder, inserts the metadata
  row, and the follow-up GET shows it in both the workflow
  step-3 list and the Document Library panel (the same
  collection — the two views cannot disagree).
- **Download** (`GET /api/rvt/attachments/{id}/content`): the
  controller checks the caller's claims (any role with console
  access), then streams the file from the shared folder with
  the row's `contentType` and `fileName`.
- **Remove** (`DELETE /api/rvt/attachments/{id}`): admin only;
  delete the row and the file together.
- **Security — the folder is never served directly.** Do NOT
  place the shared folder under `wwwroot`, do NOT add a static
  file mapping or a virtual directory onto it, and do NOT hand
  out direct file URLs. The content route is the only way bytes
  leave the server, precisely so every download passes the
  claims/role check. A folder reachable by URL would bypass the
  role model entirely.
- **Size limit**: the client refuses files over 10 MB before
  sending (`MAX_ATTACHMENT_BYTES` in `src/data/source.ts`);
  enforce the same (or a stricter) limit server-side — a
  client-side refusal is a courtesy, not a control.

The standalone demo backs bytes with the in-memory
`AttachmentStorage` adapter (`src/data/storage.ts`): session
only, nothing persisted, nothing in localStorage. That adapter
is the seam a non-API host embedding the library with its own
`DataSource` replaces; the API host above does not need it.

### 4.5 Mail on the host

The Communication panel is a mail-shaped view over the
`messages` collection. The boundary is explicit: **the library
never sends mail and never holds mail credentials.** It has no
SMTP client, no mailbox access, and no configuration for
either. All real mail is the host's:

- **Sending**: the §4.2 `POST /api/rvt/messages` endpoint is a
  host controller action. It validates the caller's claims
  (admin role), sends the message through the **host's own mail
  configuration** (the portal's SMTP settings and credentials,
  which live in the host's configuration only), stores the sent
  row, and the follow-up GET returns it in the Sent folder.
  If the host has no mail configuration, the endpoint should
  fail the POST — the client shows its error state — rather
  than storing a message that was never sent.
- **Receiving**: inbound mail is the host's responsibility to
  ingest — however the portal receives mail (a mailbox it
  polls, a webhook, a manual import) — into rows in the
  `messages` collection with `direction: "received"`, tied to a
  business (and a contact, when the host can match one). The
  panel then shows them in the Inbox through the ordinary §4.1
  load. The library defines no inbound transport.
- **Read/unread** is data, not mail state: it rides the §4.2
  `PUT /api/rvt/messages/{id}` like any other row save. It does
  not map to flags on a real mailbox unless the host chooses to
  sync it.

In the standalone demo, `LocalSeedSource.sendMessage` simply
stores the composed message as sent — no mail leaves the app —
and the seeded received messages are sample data.

## 5. Claims and auth

The host model: **the .NET MVC portal authenticates the user and
issues a claims token; the template reads the claims and nothing
more.** The template contains no sign-in logic of its own in a host
integration, performs no credential handling, and verifies no
signatures — signature verification happens at the host boundary,
in the portal, never in panel code.

### 5.1 The token and the claims

`parseClaims` in `src/auth/claims.ts` is the **single reader** of
the token, for demo and host tokens alike. Its wire rule is exact:
the token is `<prefix>.<base64url(JSON claims)>` — it takes
everything after the **first** `.` and base64url-decodes it as the
claims JSON. The host-issued token must be handed to the template
in a shape this reader consumes; if the portal's native token
format differs, the adaptation happens at this one documented swap
point and nowhere else.

The claims:

```ts
interface Claims {
  sub: string;                   // the user id, as a string
  name: string;
  role: UserRole;                // "admin" | "regular" | "contact"
  contactId?: number;            // role "contact": the contacts row represented
  iat: number;                   // issued-at, epoch milliseconds
}
```

`sub`, `name`, and a `role` in the three-value set are required —
a token whose payload lacks them, or whose role is anything else,
parses to `null`, and `null` claims are treated as **signed out**,
never as an error.

### 5.2 Handing the token in

The token enters through the auth slice: dispatch the `signedIn`
action (`src/store/authSlice.ts`) with the host-issued token
string; the slice parses it via `parseClaims` and stores the
claims. Sign-out is the `signedOut` action. Auth state is
deliberately **not persisted** — not in the layout envelope and
not under a key of its own — so the host hands the token in per
session, and a page reload returns to the signed-out default until
it does.

### 5.3 What each role gates

| Role | Console access | Editing |
| --- | --- | --- |
| `admin` | Full | **The only role that can edit** — every grid, plus workflow approval (step 7) |
| `regular` | Full, read-only | None — edit/approve actions are hidden, not disabled; navigation and links still work |
| `contact` | **None** — the panel surface is replaced by a clear no-access state | None |
| Signed out (no token) | Read-only default viewer | None |

### 5.4 The demo token — POC only, replace it

The standalone playground has no portal, so `issueDemoToken` in
`src/auth/claims.ts` mints an **unsigned** token locally —
`demo.<base64url(JSON claims)>` — for one of the seeded demo users
(Alex Morgan, admin; Sam Lee, regular; Priya Nair, contact). The
`demo.` prefix and the missing signature are deliberate: nothing
verifies a demo token and no code path may treat one as proof of
identity. In a host integration: **stop calling `issueDemoToken`**,
issue a real signed token in the portal, and hand it in per §5.2.
That is the entire auth swap.

## 6. Startup configuration and layout persistence

### 6.1 STARTUP_CONFIG

`STARTUP_CONFIG` in `src/store/layoutSlice.ts` declares the first
launch:

```ts
export const STARTUP_CONFIG = {
  panels: [ /* Periods, Workflow, Contacts descriptors */ ],
  activePanelId: "view-periods",
  layoutMode: "docked",           // "tabbed" | "docked"
};
```

- `panels` — descriptors drawn from `PANEL_REGISTRY` (the ten
  registered panels: Periods, Workflow, Contacts, Businesses,
  Users, Document Library, Communication, Contact Directory,
  Compliance Report, Search). The shipped default opens Periods,
  Workflow, and Contacts; the rest are registered but not opened
  — they open on demand from the launcher.
- `activePanelId` — the panel that comes forward at first launch.
- `layoutMode` — `"docked"`: panels sit in docked groups side by
  side, and a panel opened later docks as its own group;
  `"tabbed"`: panels stack as tabs in one group. The mode governs
  the startup build and every panel opened after startup alike,
  and remains a live user choice in the launcher's layout menu.

Setting `STARTUP_CONFIG` is configuration (§2.1), done once at
integration time. Panel descriptors are `{ id, kind: "panel",
title, panelId }`; identity is the descriptor `id` — deterministic,
which is what makes the engine's reuse rule (one panel, one
instance; reopening focuses it) work from every open path.

### 6.2 The saved-layout-wins rule

The layout persists through redux-persist:

- **Storage key**: `persist:rvt-layout` (persist config key
  `rvt-layout`, version `1`), browser local storage.
- **Whitelist**: the `layout` slice only. Auth and UI session
  state are never persisted (§5.2).
- **Payload**: the layout envelope, `LAYOUT_PAYLOAD_VERSION = 1` —
  `{ version, engine: "dockview", panels, dockview, activePanelId }`:
  the panel descriptors (the content source of truth) plus the
  engine's serialized arrangement. A payload of an unknown version
  resets the arrangement gracefully; a view never wedges on an old
  payload.
- **The rule**: `STARTUP_CONFIG` applies **only** until the user
  changes the layout. From the first change on, the persisted
  envelope — panels, arrangement, active panel, and layout mode —
  wins on every reload. An explicit **Reset layout** (in the
  launcher's layout menu) restores the startup configuration, and
  that reset state itself then persists. Rendering is held by
  `PersistGate` until rehydration lands, so the surface mounts
  once, with the final state — never a flash of the startup layout
  over a saved one.

**Integrator boundary**: you may set `STARTUP_CONFIG` and
`PANEL_REGISTRY` (§2.1). The envelope format, the persist key and
version, the whitelist, and the reset semantics are
library-internal — do not rename the key, fork the payload, or
persist additional slices; a payload change is a library version
change and arrives through the §2 update path.

## 7. Panel engine rules the host must keep

From `src/panels/engine.ts` (the engine core) and its binding:

- **Facade only.** Host and panel code call `PanelEngineFacade`
  (open / focus / close / close-all / close-others / active panel /
  cascade / serialize / restore) over panel ids and plain JSON. No
  Dockview type appears in the public contract.
- **Always-mounted renderer.** The binding configures Dockview
  with `defaultRenderer: "always"` — hidden panels stay mounted,
  so in-progress edits survive panel switches. Dockview's default
  renderer unmounts hidden panels; do not let the configuration
  drift.
- **One content component.** Every panel mounts under the single
  component named by `PANEL_ENGINE.contentComponent`
  (`"viewPanel"`), dispatched by panel id. There is no second
  panel kind.
- **Pinned engine.** Dockview is pinned at **8.11.1**
  (`DOCKVIEW_VERSION` in the engine core; `dockview` and
  `dockview-react` in `package.json`). MIT core only — the
  commercial `dockview-enterprise` edition is never a dependency.
  A Dockview bump is a deliberate library change, never an
  integrator-side upgrade.
- **Chrome is minimal by design**: maximize and close only, both
  through the framework. The one layout menu lives on the launcher
  as an overlay. Do not add per-panel settings menus.

## 8. Verification checklist

After hookup, confirm each of these before calling the integration
done:

- [ ] `npm run build` passes in the library folder (`tsc -b` clean,
      bundle emitted to `dist/`), and the host serves that output
      from `wwwroot` — the generic page loads with no 404s and no
      console error about a missing `#root`.
- [ ] A refresh on the UI's route returns the page (the fallback
      works); the app mounts once, with no flash of a default
      layout over a saved one.
- [ ] First launch matches `STARTUP_CONFIG`: the configured panels
      open, the configured panel is active, the layout mode is the
      configured one. Open a panel from the launcher — it focuses
      if already open, opens if not.
- [ ] Change the layout, reload: the changed layout — not the
      startup configuration — is restored. Reset layout from the
      launcher menu: the startup configuration returns.
- [ ] With `VITE_RVT_API` set, the network log shows exactly one
      `GET {base}/api/rvt/data` feeding all panels, and the panels
      show the portal's data — not the bundled seed businesses.
      Take the endpoint down: panels show empty/error states, not
      sample data.
- [ ] As an admin token: edit a row in each grid and save — the
      network log shows the §4.2 `PUT` followed by a fresh `GET`,
      and the change is present after a reload. Add a business: its
      seven draft steps and two periods exist. Try to mark step 1
      reviewed with no scheduled time: the save is refused.
- [ ] As a regular token: no edit or approve control appears
      anywhere; period → workflow and name → record links still
      navigate. As a contact token: the no-access state replaces
      the panels. Signed out: the read-only default viewer.
- [ ] Attachments: as admin, upload a file at workflow step 3 —
      it appears in the step's list and in the Document Library
      panel; download returns the same bytes; remove clears both
      views. As regular: the file lists and downloads, with no
      upload or remove control. Confirm the shared folder is NOT
      reachable by any URL (§4.4).
- [ ] Mail: as admin, compose and send — the message lands in
      Sent, and (with host mail configured) actually arrives;
      opening a received message marks it read, and Mark unread
      reverses it. As regular: messages read, with no compose or
      send control. The Compliance Report matches the workflow
      panels' step counts for every business, and the Contact
      Directory finds each contact by name and by business.
- [ ] The library folder in the app is byte-identical to the
      downloaded version (only §2.1 touch points differ in the
      host's own records) — no library file was edited in place.
