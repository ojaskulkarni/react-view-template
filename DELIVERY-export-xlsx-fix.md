# DELIVERY — Export fixes: Excel repair prompt + Word chart missing (Dec 25, 2026)

Two user-reported defects in the export family, both fixed at the generator:

1. **"excel not downlading"** — the chart report downloaded, but Excel
   refused it: *"We found a problem with some content in
   'chart-report.xlsx'. Do you want us to try to recover as much as we
   can?"* (his screenshot, Dec 25, 2026 ~9:17 AM ET).
2. **"word doesn't show chart"** — the .docx chart export opened fine
   and carried the summary text and the full data table, but no chart
   anywhere in the document (his screenshot, ~9:18 AM ET).

## Root causes — .xlsx chart report (`Support/OpenXmlExport.cs`)

Reproduced by generating the workbook and running the OpenXML SDK's
`OpenXmlValidator` over it: the bar report carried **5 schema errors**,
and line/point/pie reports **threw before producing a file at all**.

| # | Defect | Fix |
|---|---|---|
| 1 | `barChart`/`lineChart` groups had **no `<c:axId>` pair** — required children (exactly 2) naming the category/value axes | Both chart groups now emit `<c:axId val="1111111"/>` + `<c:axId val="2222222"/>`, matching the axes' ids and their `crossAx` references |
| 2 | Chart title put `<c:rich>` **directly under `<c:title>`** — the rich text must sit inside a `<c:tx>` wrapper | Title now built as `Title(ChartText(RichText(...)), Overlay)` |
| 3 | The drawing's `graphicFrame` had **no `<xdr:xfrm>`** — required, before `<a:graphic>` | `Xdr.Transform` (offset 0,0; extents 6096000×3810000 EMU) added; the two-cell anchor still positions the chart on the sheet |
| 4 | `graphicFrameLocks` was passed as a child of `nvGraphicFramePr` instead of inside `cNvGraphicFramePr` | Moved inside `NonVisualGraphicFrameDrawingProperties(...)` |
| 5 | The `twoCellAnchor` had **no `<xdr:clientData>`** — required last child | `new Xdr.ClientData()` appended |
| 6 | **Line/point/pie crashed**: the `<c:cat>`/`<c:val>` elements were built once and handed to a second series constructor — an OpenXML element can sit in only one tree ("Cannot insert … it is part of a tree") | Category/value/series-text are now built by per-branch factories (`MakeCategories()` / `MakeValues()` / `MakeSeriesText()`), never shared |

After the fix, all four chart types validate with **zero errors** and
generate without exception.

## Root cause — .docx chart report (no chart)

`BuildReportDocx` had no chart input at all — the Chart endpoint's
docx path passed only summary lines + the table. Now:

- **New file `Support/ChartImage.cs`** — renders the chart to PNG
  (1444×499 at 200 DPI for the sample) from the **same SVG** the PDF
  report draws (`PdfReport.BuildChartSvg` — bars for bar/pie, polyline
  for line, dots for point), rasterized through QuestPDF's own image
  generation on a page of exactly the SVG's 520×180 aspect. One
  rendering source for PDF and Word; **no new dependency**.
- `OpenXmlExport.BuildReportDocx` gained an optional `byte[]? chartPng`
  parameter; when present, the image is embedded as a picture part and
  placed **with the summary, before the data table**, at the 6.5″ text
  width with aspect preserved. Existing callers (table/entity exports)
  are unchanged.
- `ExportController.BuildFile`'s docx case passes the PNG whenever the
  export carries groups.
- Same-class defect found and fixed in the same builder: the Word
  table had **no `<w:tblGrid>`** — required between `tblPr` and the
  first row. Word tolerated it; the package was schema-invalid. The
  grid is now emitted with equal column widths summing to 9360 twips.

Verified on the generated package: exactly one image part, its
relationship is the one the body's `<a:blip r:embed>` references, the
drawing precedes the table, and the embedded PNG is a real render of
the chart (77,600 pixels of the chart blue #2563eb in the sample).

## PDF chart export — checked, NOT affected

`PdfReport.BuildChartReportPdf` already draws the chart (the shared
SVG, embedded via QuestPDF's Svg element). Verified end-to-end:
page 1 of a generated chart PDF rasterizes with **10,080 chart-blue
pixels** (the bars), vs 0 for a no-data report. No change made.

## Plain exports — checked

| Format | Result |
|---|---|
| Chart report .xlsx (bar/line/point/pie) | 0 validator errors (was 5 / crash) |
| Plain table .xlsx | 0 validator errors (was already clean) |
| Report .docx (no chart) | 0 validator errors (was 1 — missing tblGrid) |
| Chart report .docx | 0 validator errors + chart image embedded |
| Chart report .pdf | Chart verified drawn; unchanged |

Every part of every generated package was also unzipped and parsed —
all XML parts well-formed; the workbook carries the expected parts
(workbook, 2 sheets, drawing, chart, all rels, content types).

## Regression coverage (EfCheck)

Appended cleanly at the end of `tests-ef/EfCheck/Program.cs` (before
the final summary; the Ask round's sections untouched) — 9 new checks,
all PASS, suite ends **EF CHECK: ALL PASS**:

- bar/line/point/pie chart report workbooks each validate with
  **zero OpenXmlValidator errors**
- plain table .xlsx and plain report .docx validate with zero errors
- chart report .docx validates with zero errors, carries exactly one
  image part referenced from the body, drawing before the table

App build: `dotnet build -c Release` — **0 warnings, 0 errors**.

## Files changed

| File | Change |
|---|---|
| `ReactTemplate/Support/OpenXmlExport.cs` | Chart-space + drawing schema fixes; docx chart-image embedding; tblGrid |
| `ReactTemplate/Support/ChartImage.cs` | NEW — chart PNG renderer (shared SVG via QuestPDF rasterization) |
| `ReactTemplate/Controllers/ExportController.cs` | docx case passes the chart PNG for chart exports |
| `tests-ef/EfCheck/Program.cs` | Export-validity regression block appended at the end |
| `DELIVERY-export-xlsx-fix.md` | This note |

## PC delivery

Diff-first, byte-verified to `C:\Users\ojas_\source\repos\react-view-template`
— see the delivery record appended below. No commit, no push (Ojas's step).

## Ojas's smoke (after commit + push + deploy)

1. Open a chart panel → export **xlsx** → the workbook opens in Excel
   with **no repair prompt**, chart visible on the Report sheet.
   Repeat with the chart type set to line, point, and pie.
2. Export the same chart as **docx** → the document shows the chart
   image under the summary, above the data table.
3. Export as **pdf** → chart drawn at the top (unchanged, re-check).

## Delivery record (Dec 25, 2026)

Diff-first, byte-verified to the PC clone
`C:\Users\ojas_\source\repos\react-view-template` — PC copies were
hashed first (all 3 existing files differed; the EfCheck copy was
exactly the pre-append version, no PC-side divergence), then written
and read back:

| File | sha256 (PC read-back = staging) |
|---|---|
| `ReactTemplate\Support\OpenXmlExport.cs` | `3aac1290…` |
| `ReactTemplate\Support\ChartImage.cs` (new) | `faf8780e…` |
| `ReactTemplate\Controllers\ExportController.cs` | `e5735f02…` |
| `tests-ef\EfCheck\Program.cs` | `abc38119…` |
| `DELIVERY-export-xlsx-fix.md` | re-delivered after this record was appended |

No commit, no push.
