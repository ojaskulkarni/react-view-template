# PanelHost samples

## SampleHost — one entity end-to-end

`SampleHost/` is the smallest working PanelHost host: a `net8.0`
ASP.NET Core MVC project with ONE entity (**widgets**) carried
through the whole library path:

- `Support/PanelManifest.cs` — the manifest declaration (one entry).
- `Controllers/PanelsController.cs` — `GET /Panels/Manifest`.
- `Controllers/WidgetsController.cs` + `WidgetsEditController.cs` —
  the dual-mode master + edit form pair (standalone PRG; panel mode
  returns fragments with the `HX-Trigger` change signal).
- `Services/` — the in-memory repository (seeded, lock-guarded).
- `Views/` — the fragments (`_Master`, `_Results`, `_EditForm`) and
  the standalone pages that render them inside `_Layout`.

Run it:

```
cd samples/SampleHost
dotnet run
# http://localhost:5000/Widgets           — standalone master page
# http://localhost:5000/Panels/Manifest   — the manifest the shell reads
```

Point the reference shell at it by serving the shell with the MVC
base URL aimed at this host (the shell's `mvcBaseUrl()`), and the
Widgets panel appears in the launcher's dynamic section with no
shell change — that is the fastest way to see the integration work.

The Ask layer is optional for a host: when wanted, add the
`Microsoft.Extensions.AI` packages and the `Agent/` folder from the
reference host (`ReactTemplate/Agent`) plus the `Ai`/`Ask`
configuration sections — the step-by-step is in `LIBRARY.md`
("Include the library in an existing project") and
`DELIVERY-ask-layer.md`.

Status markers: everything under `samples/` is NEW (Dec 24, 2026)
and self-contained — the reference host does not depend on it.
