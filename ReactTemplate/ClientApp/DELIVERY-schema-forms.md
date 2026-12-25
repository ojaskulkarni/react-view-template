# DELIVERY — Schema-forms (Phase 3, Part B item 1)

**Date:** Dec 24, 2026 · **Tree:** `ReactTemplate/` (server) + `ReactTemplate/ClientApp/` (shell)
**Full round:** see `DELIVERY-phase3.md` (this note is the schema-forms slice of it).

## What was built

MVC form pairs for the two PayLedger-shaped entities, following the Contacts
pattern exactly (master + edit controllers, dual-mode actions — full page
standalone, `?panel=1` fragment in the shell; panel-mode POSTs return the
updated `_Results` fragment + `HX-Trigger`, never a bare redirect):

| Entity | Master | Edit | List columns |
|---|---|---|---|
| entry (`public.entries`) | `EntriesController` | `EntriesEditController` | Period / Date / Item / Forecast / Status |
| paymentRecord (`public.payment_records`) | `PaymentRecordsController` | `PaymentRecordsEditController` | Kind / Part / Item / Amount / Paid |

- Models `Models/Entry.cs`, `Models/PaymentRecord.cs`; repository interfaces
  `Services/IEntryRepository.cs`, `Services/IPaymentRecordRepository.cs` with
  EF Core implementations in `Services/EfRepositories.cs` (EF Core only — no
  in-memory fallback; EF InMemory remains test-only in tests-ef).
- Slim form ViewModels with a `carry` record, so a save never clears columns
  the form does not show (entries: `locked`, `added_to_credit`, `sort_order`,
  split locators/`paid_at`).
- `PanelManifest` gained `entries` + `paymentRecords`; the client manifest
  mirror (`mvc-manifest.ts` BUILTIN_ENTITIES, now 6) and the generated tests
  (`tests/mvc-entities-generated.test.ts`, regenerated with the existing
  generator) cover both. The Agent contract + dispatcher gained save/search/
  open/delete arms for both entities.
- Both panels are in the seeded standard panel set (`view-mvc-entries`,
  `view-mvc-paymentRecords`), so both seeded users can open them.

## Verification

- Live (local PostgreSQL, published app): `GET /Entries?panel=1` returned
  all 1,000 seeded entries (363,935-byte fragment, 0.016–0.035 s warm);
  `GET /PaymentRecords?panel=1` 200 with the seed payment; a panel form
  write (`POST /EntriesEdit/Save?panel=1`) returned 200 and fired the
  WebSocket change notification.
- The shipped tree contains NO runtime PayLedger API reference — pinned by
  `tests/no-runtime-api.test.ts`, which walks `src/` and the `ReactTemplate`
  tree asserting no `ojas.here` URLs and no `api.payledger` string.

## Known schema gap (not part of this build)

The live `rvt.periods` table still needs creating via the dev API when a
periods panel is first opened; the schema document appends the EF-model
periods entity in the meantime (see DELIVERY-phase3.md).
