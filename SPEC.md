# React View Template — spec (in progress)

Started Dec 19, 2026, as a POC. Published by Ojas to GitHub as a
private repository (react-view-template), Dec 19, 2026. A portal/view template — sibling to the
React Dashboard Template, but for the tabbed views/cards/tables shape
(PayLedger, GC portal) instead of Dockview panels and charts.

## Settled
- Build approach (decided Dec 19, 2026): a fresh standalone template,
  pulling the Dockview panel code from the Dashboard Template — not
  an extraction of the portal pattern from PayLedger.
- Name: React View Template (alternatives considered: React App Template,
  React Console Template — "React View Template" is the name).
- Responsive: compatible with mobile view and tablet view (plus desktop).
- State management: included — Redux Toolkit (chosen Dec 19, 2026).
- Layout: a side dashboard (sidebar) with different panels — a panel view.
- Panel content is lists, not charts. No detailed charts.
- Panels run on Dockview and are dockable. The code comes from the
  React Dashboard Template's Dockview implementation — the template is
  derived from that codebase. (Dictation note: "dark view" = Dockview,
  not a dark theme.)
- Panel chrome is minimal: maximize and close only. No settings menu
  on the panels. The layout menu (dock / restore — reset layout)
  lives on the left panel as an overlay; docking itself is by
  dragging panel tabs.
- No graphs/chart functionality — stats are not shown as charts.
- Search capability in the panels/lists. Design: every list panel
  carries an in-panel filter box (filter as you type), plus a
  dedicated search panel per entity — contacts, businesses, periods —
  with field-based search and a results list. Clicking a result opens
  the linked panel (the business workflow, the contact). Search runs
  through TanStack Query against the MVC portal's search endpoints;
  results are lazy and paged.
- Storage capability: layout/settings persist in storage. Panel
  state is stored and loaded back from the last state.
- The layout is configurable on startup: a startup configuration
  defines which panels open and their state at launch; once the user
  changes the layout, the saved state wins (same rule as the
  Dashboard Template).
- Mobile friendly (with the mobile and tablet views above).
- Host integration: talks closely with a .NET MVC portal — built to
  embed in an MVC host, the way the Dashboard Template supports
  Vite/MVC hosts.

## Transplant sources (Dec 19, 2026)
The fresh scaffold is filled from two existing codebases, file by
file, with domain specifics stripped:
- From the React Dashboard Template: the Dockview engine
  (library/src/dockview.ts) — panel docking, layout save/restore,
  the startup-config vs saved-state rule, maximize/restore — plus
  its test file (library/tests/dockview-engine.test.ts), adapted.
  No chart panels or chart code come across; panels are lists only.
- From PayLedger: src/index.css (the mobile/tablet responsive
  system — breakpoints 900px/640px, in-card table scrolling, tap
  targets), the inline edit patterns from PeriodView.tsx and
  App.tsx, the expandable-row pattern from AccountView.tsx, the
  collapsible list/tree rendering from LedgerView.tsx, and the
  typed data-layer shape from src/data and src/domain. PayLedger's
  finance domain and Express backend do not come across.

## Packaging and reusability (Dec 19, 2026)
- Reusable the way the Dashboard Template is: a source library that
  other projects drop in, distributed from GitHub as downloadable
  source (pull it once, it is yours) — not a hosted runtime.
- Library-first: the library must bundle on its own. The deliverable
  is the library alone.
- A demo MVC host project is included in the repo/workspace so the
  library can be tried inside an MVC host, but the demo host is not
  part of the library bundle.
- No new MVC-specific code is written for this template — the MVC
  host pattern already exists from the Dashboard Template and is
  reused as-is.

## Stack (locked Dec 19, 2026)
- React + TypeScript + Vite (same base as the Dashboard Template).
- Dockview for panels/docking (code derived from the Dashboard
  Template's Dockview implementation).
- Redux Toolkit for state management; redux-persist for the stored
  panel state.
- TanStack Query for data fetched from the .NET MVC portal.

## Layout and behavior (Dec 19, 2026)
- Start window has three panels. The left panel shows what panels can
  be opened — it is the launcher / side view.
- Panels maximize and minimize (maximize / restore); close as recorded
  above.
- Panel state is stored: which panels are open and what state each is
  in (the state-management + storage requirements above).
- The template is a container: other forms are called from it and open
  inside panels.
- Navigation between panels: a link item in one panel can open another
  panel, and you can come back to the panel you were in.
- Full screen: only the side view on the left shows.

## POC scope
- Use case: a review workflow for small businesses.
- For the sample, only the one workflow is tracked, and the dashboard
  shows the status of the workflow.
- Two entities: Contacts and Users.
- Each small-business setup has a workflow of seven steps, marked per
  business: 1 Schedule the appointment, 2 Schedule the review,
  3 Upload the documents, 4 Documents read, 5 Documents tracked,
  6 Meeting held, 7 Approved.
- Every step carries a status: Draft or Reviewed.
- Contacts access a small business and review its steps; a contact
  marks each workflow step complete or reviewed.
- Work history is tracked per small business, periodically — a
  history of workflow status over time, beyond the current status
  table. In the database this is rvt.workflow_history (periodic
  snapshots of every step's status); first snapshot seeded Dec 19,
  2026. The periodic review can be scheduled, and the period is
  dynamic: manually configured periods or repeating periods.
- Step 1 (Schedule the appointment) needs a calendar schedule before
  it can be marked reviewed — calendar scheduling is part of the
  workflow.

## Data and access (Dec 19, 2026)
- Sample database tables and sample data live in our database (the
  PayLedger Postgres) in their own schema, rvt: businesses, contacts,
  users, business_contacts, workflow_steps, workflow_history. Created and seeded
  Dec 19, 2026: 2 businesses, 3 contacts, 3 users (admin / regular /
  contact), 7 workflow steps per business; step 1 (Schedule the
  appointment) is the scheduling step.
- Three user roles (Dec 19, 2026):
  1. Admin user — full access, approves the workflow.
  2. Regular user — has access to the workflow approval process for
     monitoring, read-only.
  3. Contact — the person who requested the small business setup.
     Just a contact; no access.
  (This replaces the earlier note that a contact login approves the
  workflow.)
- Login itself is NOT in scope for the POC — the login workflow comes
  later. Scope is a usable user interface.
- Demo users exist with different access: login users have different
  roles (for example admin vs contact).
- The main panel shows the different scheduled tasks for the signed-in
  user — the contact user, or the admin user.
- Edit screens: a contacts edit screen, and calendar screens (one
  workflow step needs a calendar setup).
- One panel shows the review periods: which periods are pending and
  which are upcoming for review. Clicking a period opens the linked
  small business's workflow for that period — the seven steps with
  their state (draft / reviewed / complete) — and you can come back
  to the periods panel.

## User-friendliness (Dec 19, 2026)
Added at Ojas's direction. None of these add settings or menus —
they fit the minimal-chrome rule. Items 1–4 are built in step 4
(the POC panels); item 5 lands with the scheduled-tasks panel.
1. Status at a glance: each business shows its workflow progress
   without opening the workflow — e.g. "4 of 7 steps reviewed" —
   with a progress indicator and text labels for step status
   (draft / reviewed / complete), never color alone.
2. Loading, empty, and error states on every list: a loading
   indicator while data loads, a clear "no results" state, and
   an error state with a retry — never a blank panel.
3. Role-aware actions: the UI follows the signed-in role. A
   read-only (regular) user does not see edit or approve actions
   that would fail — they are hidden or disabled up front. The
   admin's Approve appears only where it is actionable.
4. Save feedback and unsaved-edit protection: a save confirms
   visibly ("Saved"), and closing a panel with unsaved edits
   asks before discarding them.
5. Friendly dates in the scheduled-tasks panel: relative,
   human-readable dates and times ("Tomorrow, 3:00 PM"), not
   raw timestamps.

## Open
- What the POC has to prove.
- Views/tabs the template ships with.
