# Delivery — uploads, Document Library, Communication, Contact Directory, Compliance Report (Dec 22, 2026)

Four features in one delivery, all on the existing architecture:
one AppData object, mutations through the DataSource, role gates
from the claims, panels registered in PANEL_REGISTRY and
dispatched in ViewPanel. No new dependencies. Nothing committed
or pushed — files only, for Ojas to build, commit, and push.

## 1. File upload (workflow step 3) + Document Library

| File | Change |
|---|---|
| `src/domain/types.ts` | New `Attachment` type — metadata only (id, businessId, stepNumber, fileName, contentType, sizeBytes, uploadedBy, uploadedAt) |
| `src/data/app-data.ts` | `AppData.attachments?: Attachment[]` (optional like `periods`); defaults to `[]` in normalize; seed carries none (see below) |
| `src/data/storage.ts` | **New.** `AttachmentStorage` adapter interface (put/get/remove by id) + `MemoryAttachmentStorage` demo implementation |
| `src/data/source.ts` | `DataSource.addAttachment / removeAttachment / attachmentContent`; `AddAttachmentInput`; `MAX_ATTACHMENT_BYTES` (10 MB) validation in the source layer; LocalSeedSource (injectable adapter) and ApiSource (multipart POST / DELETE / GET content) implementations |
| `src/data/hooks.ts` | `useAttachments(businessId?, stepNumber?)`, `useAddAttachment`, `useRemoveAttachment`, `useDownloadAttachment` (byte channel → browser download) |
| `src/panels/bodies.tsx` | `StepAttachments` block under the step-3 row of the Workflow panel (picker + drag-and-drop, list, download, remove); `DocumentLibraryBody` — every attachment across businesses, filter, business name links to the record, download, admin remove |
| `src/store/layoutSlice.ts` | Registry: `view-documents` "Document Library" |
| `src/panels/ViewPanel.tsx` | Dispatch: `documents` |
| `src/styles/shell.css` | Attachment row/drop-zone styles |

Design decisions:

- **Bytes never enter AppData.** Metadata is a normal collection
  through the normal mutation path; bytes move only through the
  adapter / `attachmentContent` side channel. Nothing file-sized
  can reach the query cache or redux-persist (whose whitelist is
  layout-only anyway), so localStorage state stays small no
  matter what is uploaded.
- **Demo bytes are session-only.** `MemoryAttachmentStorage`
  holds Blobs in a Map; a reload loses them, exactly like the
  local source's edits (a reload re-seeds, and the seed carries
  no attachments — a seeded metadata row would list a file
  nobody can download).
- **One collection, two views.** The step-3 list is
  `useAttachments(businessId, 3)`; the Document Library is
  `useAttachments()`. Same rows — an upload or remove in either
  place is the same mutation, so the views cannot disagree.
- **Host storage** is documented in INTEGRATION.md §4.4: shared
  server folder outside wwwroot, bytes served only through the
  claims-checked content endpoint, never by direct URL.
- Uploads do **not** change step 3's status automatically —
  status stays a manual edit, as with every other step.

## 2. Communication panel

| File | Change |
|---|---|
| `src/domain/types.ts` | New `Message` / `MessageDirection` types |
| `src/data/app-data.ts` | `AppData.messages?: Message[]`; five seeded messages (below) |
| `src/data/source.ts` | `DataSource.sendMessage` (stores as sent, read) + `saveMessage` (read/unread rides on it); `SendMessageInput`; both implementations |
| `src/data/hooks.ts` | `useMessages(businessId?)`, `useSendMessage`, `useSaveMessage` |
| `src/store/uiSlice.ts` | `communicationBusinessId` filter state + action/selector (mirrors `workflowBusinessId`) |
| `src/panels/openers.ts` | `openCommunicationForBusiness` (Redux-first, like the workflow opener) |
| `src/panels/bodies.tsx` | `CommunicationBody` (folders / list / reading pane / compose); a Communication section on the business record (latest 5 + "Open communication") |
| `src/store/layoutSlice.ts` | Registry: `view-communication` "Communication" |
| `src/panels/ViewPanel.tsx` | Dispatch: `communication` |
| `src/styles/shell.css` | Mail three-part layout styles |

- Seed mail: Priya → Alex about cafe documents (+ Alex's reply),
  Marcus confirming the appointment (unread), Elena asking about
  the dental review steps (unread), Alex → Elena "Your review is
  scheduled". Inbox opens with 2 unread.
- Admin: compose/send, auto-mark-read on open, Mark unread/read.
  Regular: reads, no compose/send/mark controls (hidden, not
  disabled). Contact: no console access, as everywhere.
- Demo "send" stores the message in Sent — no real mail leaves
  the app, and the compose form says so. Host mail wiring
  (host-side SMTP send, host-side inbound ingest, library holds
  no credentials) is INTEGRATION.md §4.5.

## 3. Contact Directory

| File | Change |
|---|---|
| `src/data/app-data.ts` | Pure `directoryEntries(data)` + `searchDirectory(entries, query)` derivation |
| `src/panels/bodies.tsx` | `ContactDirectoryBody` — search-first listings (name link → record, business links → records, representing user + role) |
| `src/store/layoutSlice.ts` | Registry: `view-directory` "Contact Directory" |
| `src/panels/ViewPanel.tsx` | Dispatch: `directory` |
| `src/styles/shell.css` | Directory listing styles |

A view over the existing contacts collection, not a second
store, and deliberately not an editor — editing stays on the
Contacts grid and the contact record.

**Open item — contacts schema gap (for Ojas):** the contacts
schema carries only `id` and `name`. There is **no email field**
(also no phone or notes), so the directory shows none — no field
was invented. If the directory should show email, the schema
(`rvt.contacts`), the Contact type, and the seed need the column
first; say the word and it becomes a small follow-up.

## 4. Compliance Report

| File | Change |
|---|---|
| `src/data/app-data.ts` | Pure `businessCompliance(data, business)` + `complianceSummary(rows)` derivation |
| `src/panels/bodies.tsx` | `ComplianceReportBody` — summary header (fully complete / in progress / not started / overall %), per-business counts, percent, current step, last activity |
| `src/store/layoutSlice.ts` | Registry: `view-compliance` "Compliance Report" |
| `src/panels/ViewPanel.tsx` | Dispatch: `compliance` |
| `src/styles/shell.css` | Summary header styles |

- Derived entirely from the existing workflow steps — the 7
  steps ARE the checklist; no new store. Read-only for admin and
  regular alike; no editing controls in the report.
- "Current step" = first step not complete (where work resumes);
  clicking it opens that business's workflow panel. "Last
  activity" = newest workflow-history snapshot time per business
  (the only activity timestamp the data carries).
- **Period filter not implemented — data does not support it:**
  workflow steps carry no period association in the schema, so
  there is nothing honest to filter by. The report says so in
  its footer. A business-name filter is included instead. If
  steps gain a period link in the schema, the filter becomes a
  small follow-up.

## Tests and verification (staging, Dec 22, 2026)

| Check | Result |
|---|---|
| `bun test tests/` | **99 pass, 0 fail** (467 assertions, 5 files) |
| — engine tests (unchanged) | 72 pass |
| — `tests/attachments.test.ts` (new) | 7 pass — add/list/download/remove, bytes-never-in-AppData, library = same collection, validation, payload normalization, adapter, role gates |
| — `tests/communication.test.ts` (new) | 6 pass — seed shape, send-as-sent, send validation, read/unread toggle, normalization, role gates |
| — `tests/directory.test.ts` (new) | 9 pass — derivation, associations, representing user, no-invented-email, search by name/business, role gates |
| — `tests/compliance.test.ts` (new) | 5 pass — seed counts/percent/current step, summary, fully-complete case, current-step gap rule |
| TypeScript (`tsc --strict`, real dependencies) | clean, 0 errors |
| `vite build` (scratch harness) | succeeds (single-bundle size warning, pre-existing) |
| `oxlint src tests` | 0 warnings, 0 errors |

Verification method: staging has no node_modules/tsconfig, so
the check ran in a scratch copy (`/tmp/rvt-build`) with the real
dependencies installed and a Vite-standard tsconfig — a stronger
check than the old stub harness. **The Mac build is still the
authority**: `npm run build` on the Mac is the final word, as
with every prior step.

## What Ojas needs to do on the Mac

1. `npm run build` in `/Users/ojas/Projects/react-view-template`
   (no `npm install` needed — no dependency changes).
2. Smoke: sign in as Alex Morgan (admin) → Workflow → step 3 of
   Sunny Day Cafe → upload a file → it lists; open Document
   Library → same file; download it; remove it. Communication →
   2 unread in Inbox; open one (marks read); Compose → send →
   lands in Sent. Contact Directory → search "dental" → Elena +
   Priya. Compliance Report → Cafe 1/2/4 at 14% resuming at
   step 1; Dental 0/0/7. Sign in as Sam Lee → no upload/compose
   controls anywhere; as Priya Nair → no-access state.
3. Commit and push when satisfied (deploy workflow runs on push,
   as before).

## Notes / deviations

- **SPEC.md could not be re-read for this delivery** — it lives
  only in the Mac repo and the Mac was offline from the VM
  during this work. The implementation follows SPEC as recorded
  in BINDING-NOTES.md and the existing code's contracts; if
  SPEC.md has newer wording on any of these four features, the
  diffs to reconcile are small and localized.
- Panel order in the launcher is now: Periods, Workflow,
  Contacts, Businesses, Users, Document Library, Communication,
  Contact Directory, Compliance Report, Search. Startup panels
  unchanged (Periods / Workflow / Contacts).
- INTEGRATION.md was updated throughout: DataSource interface,
  §4.1 optional members, §4.2 endpoint table (messages,
  attachments), §4.3 shapes, new §4.4 (shared folder) and §4.5
  (host mail), §6.1 panel list, §8 checklist.
