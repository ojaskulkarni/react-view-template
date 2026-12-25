using System.Globalization;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Spreadsheet;
using W = DocumentFormat.OpenXml.Wordprocessing;
using A = DocumentFormat.OpenXml.Drawing;
using PIC = DocumentFormat.OpenXml.Drawing.Pictures;
using WP = DocumentFormat.OpenXml.Drawing.Wordprocessing;
using C = DocumentFormat.OpenXml.Drawing.Charts;
using Xdr = DocumentFormat.OpenXml.Drawing.Spreadsheet;
using SpreadsheetCell = DocumentFormat.OpenXml.Spreadsheet.Cell;
using WordTable = DocumentFormat.OpenXml.Wordprocessing.Table;

namespace ReactTemplate.Support;

/// <summary>
/// Server-side export generation (Dec 24, 2026) — NEW file.
/// Tabular data downloads as .xlsx; report-style content as
/// .docx; chart reports as a workbook whose first sheet is the
/// report (the chart itself as a NATIVE Excel chart over the
/// grouped series, plus the summary) and whose second sheet is
/// the full underlying data list. Built on the Microsoft
/// OpenXML SDK (DocumentFormat.OpenXml — approved for the Ask
/// file feature and reused here; no new dependency).
///
/// Exports always carry the FULL data set — no record cap
/// anywhere (Dec 24, 2026 correction).
/// </summary>
public static class OpenXmlExport
{
    public const string XlsxContentType =
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    public const string DocxContentType =
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    // ------------------------------------------------------------ cells

    /// <summary>One cell value → its text form (dates ISO,
    /// numbers invariant, booleans true/false).</summary>
    public static string ValueText(object? value) => value switch
    {
        null => "",
        string s => s,
        bool b => b ? "true" : "false",
        DateTime dt => dt.ToString("yyyy-MM-ddTHH:mm:ss", CultureInfo.InvariantCulture),
        DateTimeOffset dto => dto.ToString("yyyy-MM-ddTHH:mm:sszzz", CultureInfo.InvariantCulture),
        DateOnly d => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        Guid g => g.ToString(),
        System.Text.Json.JsonElement je => je.ValueKind switch
        {
            System.Text.Json.JsonValueKind.String => je.GetString() ?? "",
            System.Text.Json.JsonValueKind.Null or System.Text.Json.JsonValueKind.Undefined => "",
            _ => je.GetRawText(),
        },
        _ => Convert.ToString(value, CultureInfo.InvariantCulture) ?? "",
    };

    private static bool IsNumeric(object? value) => value switch
    {
        byte or sbyte or short or ushort or int or uint or long or ulong or float or double or decimal => true,
        System.Text.Json.JsonElement je => je.ValueKind == System.Text.Json.JsonValueKind.Number,
        _ => false,
    };

    private static SpreadsheetCell MakeCell(object? value, string reference)
    {
        if (IsNumeric(value))
        {
            return new SpreadsheetCell
            {
                CellReference = reference,
                DataType = CellValues.Number,
                CellValue = new CellValue(ValueText(value)),
            };
        }
        if (value is bool b)
        {
            return new SpreadsheetCell
            {
                CellReference = reference,
                DataType = CellValues.Boolean,
                CellValue = new CellValue(b),
            };
        }
        return new SpreadsheetCell
        {
            CellReference = reference,
            DataType = CellValues.InlineString,
            InlineString = new InlineString(new Text(ValueText(value)) { Space = SpaceProcessingModeValues.Preserve }),
        };
    }

    /// <summary>Column A=1 → spreadsheet letters.</summary>
    public static string ColumnName(int index)
    {
        var name = "";
        var n = index;
        while (n > 0)
        {
            var rem = (n - 1) % 26;
            name = (char)('A' + rem) + name;
            n = (n - 1) / 26;
        }
        return name;
    }

    private static SheetData TableSheetData(
        IReadOnlyList<string> columns,
        IReadOnlyList<IReadOnlyList<object?>> rows)
    {
        var data = new SheetData();
        var header = new Row { RowIndex = 1 };
        for (var c = 0; c < columns.Count; c++)
            header.Append(MakeCell(columns[c], $"{ColumnName(c + 1)}1"));
        data.Append(header);
        for (var r = 0; r < rows.Count; r++)
        {
            var row = new Row { RowIndex = (uint)(r + 2) };
            for (var c = 0; c < columns.Count; c++)
            {
                var value = c < rows[r].Count ? rows[r][c] : null;
                row.Append(MakeCell(value, $"{ColumnName(c + 1)}{r + 2}"));
            }
            data.Append(row);
        }
        return data;
    }

    // ------------------------------------------------------------ xlsx

    /// <summary>A one-sheet workbook carrying the full table.</summary>
    public static byte[] BuildTableXlsx(
        IReadOnlyList<string> columns,
        IReadOnlyList<IReadOnlyList<object?>> rows,
        string sheetName = "Data")
    {
        using var output = new MemoryStream();
        using (var doc = SpreadsheetDocument.Create(output, SpreadsheetDocumentType.Workbook))
        {
            var workbookPart = doc.AddWorkbookPart();
            workbookPart.Workbook = new Workbook();
            var sheetPart = workbookPart.AddNewPart<WorksheetPart>();
            sheetPart.Worksheet = new Worksheet(TableSheetData(columns, rows));
            var sheets = workbookPart.Workbook.AppendChild(new Sheets());
            sheets.Append(new Sheet
            {
                Id = workbookPart.GetIdOfPart(sheetPart),
                SheetId = 1,
                Name = SafeSheetName(sheetName),
            });
            workbookPart.Workbook.Save();
        }
        return output.ToArray();
    }

    /// <summary>
    /// The chart report workbook (Dec 24, 2026): sheet 1
    /// "Report" — title, chart type, generation time, the
    /// grouped summary AS A TABLE, and the chart itself as a
    /// native Excel chart over that table; sheet 2 "Data" —
    /// the full underlying rows the panel was showing.
    /// </summary>
    public static byte[] BuildChartReportXlsx(
        string title,
        string chartType,
        IReadOnlyList<(string Label, double Value)> groups,
        IReadOnlyList<string> columns,
        IReadOnlyList<IReadOnlyList<object?>> rows)
    {
        using var output = new MemoryStream();
        using (var doc = SpreadsheetDocument.Create(output, SpreadsheetDocumentType.Workbook))
        {
            var workbookPart = doc.AddWorkbookPart();
            workbookPart.Workbook = new Workbook();
            var sheets = workbookPart.Workbook.AppendChild(new Sheets());

            // ---- Report sheet: text lines + the grouped table.
            var reportPart = workbookPart.AddNewPart<WorksheetPart>();
            var reportData = new SheetData();
            uint rowIndex = 1;
            void Line(string text)
            {
                var row = new Row { RowIndex = rowIndex };
                row.Append(MakeCell(text, $"A{rowIndex}"));
                reportData.Append(row);
                rowIndex++;
            }
            Line(title);
            Line($"Chart type: {chartType}");
            Line($"Generated (UTC): {DateTime.UtcNow:yyyy-MM-dd HH:mm:ss}");
            rowIndex++; // blank line
            var groupHeaderRow = rowIndex;
            var headerRow = new Row { RowIndex = rowIndex };
            headerRow.Append(MakeCell("Group", $"A{rowIndex}"));
            headerRow.Append(MakeCell("Value", $"B{rowIndex}"));
            reportData.Append(headerRow);
            rowIndex++;
            var groupFirstRow = rowIndex;
            foreach (var (label, value) in groups)
            {
                var row = new Row { RowIndex = rowIndex };
                row.Append(MakeCell(label, $"A{rowIndex}"));
                row.Append(MakeCell(value, $"B{rowIndex}"));
                reportData.Append(row);
                rowIndex++;
            }
            var groupLastRow = rowIndex - 1;
            var totalRow = new Row { RowIndex = rowIndex };
            totalRow.Append(MakeCell("Total", $"A{rowIndex}"));
            totalRow.Append(MakeCell(groups.Sum(g => g.Value), $"B{rowIndex}"));
            reportData.Append(totalRow);

            var reportSheet = new Worksheet(reportData);
            reportPart.Worksheet = reportSheet;
            sheets.Append(new Sheet
            {
                Id = workbookPart.GetIdOfPart(reportPart),
                SheetId = 1,
                Name = "Report",
            });

            // ---- The native chart over the grouped table.
            if (groups.Count > 0)
            {
                var drawingsPart = reportPart.AddNewPart<DrawingsPart>();
                reportSheet.Append(new Drawing { Id = reportPart.GetIdOfPart(drawingsPart) });
                var chartPart = drawingsPart.AddNewPart<ChartPart>();
                chartPart.ChartSpace = BuildChartSpace(title, chartType, groupFirstRow, groupLastRow);
                var graphicFrame = new Xdr.GraphicFrame
                {
                    NonVisualGraphicFrameProperties = new Xdr.NonVisualGraphicFrameProperties(
                        new Xdr.NonVisualDrawingProperties { Id = 2, Name = "Chart 1" },
                        new Xdr.NonVisualGraphicFrameDrawingProperties(
                            new A.GraphicFrameLocks { NoGrouping = true })),
                    // xfrm is REQUIRED inside a graphic frame
                    // (before <a:graphic>); the anchor below is
                    // what positions the chart on the sheet.
                    Transform = new Xdr.Transform(
                        new A.Offset { X = 0, Y = 0 },
                        new A.Extents { Cx = 6096000, Cy = 3810000 }),
                    Graphic = new A.Graphic(new A.GraphicData(
                        new C.ChartReference { Id = drawingsPart.GetIdOfPart(chartPart) })
                    { Uri = "http://schemas.openxmlformats.org/drawingml/2006/chart" }),
                };
                drawingsPart.WorksheetDrawing = new Xdr.WorksheetDrawing(
                    new Xdr.TwoCellAnchor(
                        new Xdr.FromMarker(new Xdr.ColumnId("0"), new Xdr.ColumnOffset("0"), new Xdr.RowId((groupLastRow + 2).ToString()), new Xdr.RowOffset("0")),
                        new Xdr.ToMarker(new Xdr.ColumnId("10"), new Xdr.ColumnOffset("0"), new Xdr.RowId((groupLastRow + 22).ToString()), new Xdr.RowOffset("0")),
                        graphicFrame,
                        // clientData is REQUIRED as the last
                        // child of a two-cell anchor.
                        new Xdr.ClientData()));
                reportSheet.Save();
            }

            // ---- Data sheet: the full list.
            var dataPart = workbookPart.AddNewPart<WorksheetPart>();
            dataPart.Worksheet = new Worksheet(TableSheetData(columns, rows));
            sheets.Append(new Sheet
            {
                Id = workbookPart.GetIdOfPart(dataPart),
                SheetId = 2,
                Name = "Data",
            });
            workbookPart.Workbook.Save();
        }
        return output.ToArray();
    }

    private static C.ChartSpace BuildChartSpace(
        string title, string chartType, uint firstRow, uint lastRow)
    {
        // The category/value references are built by factories,
        // never shared instances: an OpenXML element can sit in
        // exactly ONE tree, so handing the same <c:cat>/<c:val>
        // to a second series constructor throws ("part of a
        // tree") — the Dec 25, 2026 bug that made line/point/
        // pie chart reports fail outright.
        C.CategoryAxisData MakeCategories() => new()
        {
            StringReference = new C.StringReference
            {
                Formula = new C.Formula($"Report!$A${firstRow}:$A${lastRow}"),
            },
        };
        C.Values MakeValues() => new()
        {
            NumberReference = new C.NumberReference
            {
                Formula = new C.Formula($"Report!$B${firstRow}:$B${lastRow}"),
            },
        };
        C.SeriesText MakeSeriesText() => new(
            new C.StringReference { Formula = new C.Formula($"Report!$B${firstRow - 1}") });

        C.PlotArea plotArea;
        var normalized = (chartType ?? "bar").Trim().ToLowerInvariant();
        if (normalized == "pie")
        {
            var pie = new C.PieChart(
                new C.VaryColors { Val = true },
                new C.PieChartSeries(
                    new C.Index { Val = 0 },
                    new C.Order { Val = 0 },
                    MakeSeriesText(),
                    MakeCategories(), MakeValues()));
            plotArea = new C.PlotArea(new C.Layout(), pie);
        }
        else if (normalized == "line" || normalized == "point")
        {
            var lineSeries = new C.LineChartSeries(
                new C.Index { Val = 0 },
                new C.Order { Val = 0 },
                MakeSeriesText(),
                new C.Marker(new C.Symbol { Val = normalized == "point" ? C.MarkerStyleValues.Circle : C.MarkerStyleValues.None }),
                MakeCategories(), MakeValues(),
                new C.Smooth { Val = false });
            plotArea = new C.PlotArea(
                new C.Layout(),
                new C.LineChart(
                    new C.Grouping { Val = C.GroupingValues.Standard }, lineSeries,
                    // axId pair (cat, val) — REQUIRED children
                    // of every axis chart group; without them
                    // Excel repairs the workbook (Dec 25, 2026).
                    new C.AxisId { Val = 1_111_111 },
                    new C.AxisId { Val = 2_222_222 }),
                new C.CategoryAxis(
                    new C.AxisId { Val = 1_111_111 },
                    new C.Scaling(new C.Orientation { Val = C.OrientationValues.MinMax }),
                    new C.AxisPosition { Val = C.AxisPositionValues.Bottom },
                    new C.CrossingAxis { Val = 2_222_222 }),
                new C.ValueAxis(
                    new C.AxisId { Val = 2_222_222 },
                    new C.Scaling(new C.Orientation { Val = C.OrientationValues.MinMax }),
                    new C.AxisPosition { Val = C.AxisPositionValues.Left },
                    new C.MajorGridlines(),
                    new C.CrossingAxis { Val = 1_111_111 }));
        }
        else
        {
            var series = new C.BarChartSeries(
                new C.Index { Val = 0 },
                new C.Order { Val = 0 },
                MakeSeriesText(),
                MakeCategories(),
                MakeValues());
            plotArea = new C.PlotArea(
                new C.Layout(),
                new C.BarChart(
                    new C.BarDirection { Val = C.BarDirectionValues.Column },
                    new C.BarGrouping { Val = C.BarGroupingValues.Clustered },
                    series,
                    new C.GapWidth { Val = 150 },
                    // axId pair (cat, val) — REQUIRED children
                    // of every axis chart group; without them
                    // Excel repairs the workbook (Dec 25, 2026).
                    new C.AxisId { Val = 1_111_111 },
                    new C.AxisId { Val = 2_222_222 }),
                new C.CategoryAxis(
                    new C.AxisId { Val = 1_111_111 },
                    new C.Scaling(new C.Orientation { Val = C.OrientationValues.MinMax }),
                    new C.AxisPosition { Val = C.AxisPositionValues.Bottom },
                    new C.CrossingAxis { Val = 2_222_222 }),
                new C.ValueAxis(
                    new C.AxisId { Val = 2_222_222 },
                    new C.Scaling(new C.Orientation { Val = C.OrientationValues.MinMax }),
                    new C.AxisPosition { Val = C.AxisPositionValues.Left },
                    new C.MajorGridlines(),
                    new C.CrossingAxis { Val = 1_111_111 }));
        }

        var chart = new C.Chart(
            new C.Title(
                // The rich text sits inside <c:tx> (ChartText);
                // a bare <c:rich> under <c:title> is schema-
                // invalid and Excel repairs it (Dec 25, 2026).
                new C.ChartText(
                    new C.RichText(
                        new A.BodyProperties(),
                        new A.ListStyle(),
                        new A.Paragraph(new A.ParagraphProperties(new A.DefaultRunProperties()),
                            new A.Run(new A.RunProperties { Language = "en-US" }, new A.Text(title))))),
                new C.Overlay { Val = false }),
            new C.AutoTitleDeleted { Val = false },
            plotArea,
            new C.DisplayBlanksAs { Val = C.DisplayBlanksAsValues.Gap });
        return new C.ChartSpace(
            new C.Date1904 { Val = false },
            new C.EditingLanguage { Val = "en-US" },
            chart);
    }

    private static string SafeSheetName(string name)
    {
        var cleaned = new string(name.Select(ch =>
            ch is '\\' or '/' or '?' or '*' or '[' or ']' or ':' ? '_' : ch).ToArray()).Trim();
        if (cleaned.Length == 0) cleaned = "Data";
        return cleaned.Length <= 31 ? cleaned : cleaned[..31];
    }

    // ------------------------------------------------------------ docx

    /// <summary>A report-style Word document: title, summary
    /// lines, the chart image (chart reports only — Dec 25,
    /// 2026: the chart itself, embedded as a PNG with the
    /// summary, before the table), then the full table.</summary>
    public static byte[] BuildReportDocx(
        string title,
        IReadOnlyList<string> summaryLines,
        IReadOnlyList<string> columns,
        IReadOnlyList<IReadOnlyList<object?>> rows,
        byte[]? chartPng = null)
    {
        using var output = new MemoryStream();
        using (var doc = WordprocessingDocument.Create(output, WordprocessingDocumentType.Document))
        {
            var main = doc.AddMainDocumentPart();
            var body = new W.Body();
            body.Append(new W.Paragraph(
                new W.Run(
                    new W.RunProperties(new W.Bold(), new W.FontSize { Val = "28" }),
                    new W.Text(title) { Space = SpaceProcessingModeValues.Preserve })));
            foreach (var line in summaryLines)
            {
                body.Append(new W.Paragraph(new W.Run(new W.Text(line) { Space = SpaceProcessingModeValues.Preserve })));
            }
            if (chartPng is not null)
            {
                var imagePart = main.AddImagePart(ImagePartType.Png);
                using (var stream = new MemoryStream(chartPng))
                    imagePart.FeedData(stream);
                var (pxWidth, pxHeight) = ChartImage.PngSize(chartPng);
                const long cx = 5943600; // 6.5" in EMUs — the text width
                var cy = pxWidth > 0 ? cx * pxHeight / pxWidth : cx / 3;
                body.Append(new W.Paragraph(new W.Run(new W.Drawing(
                    new WP.Inline(
                        new WP.Extent { Cx = cx, Cy = cy },
                        new WP.EffectExtent { LeftEdge = 0, TopEdge = 0, RightEdge = 0, BottomEdge = 0 },
                        new WP.DocProperties { Id = 1, Name = "Chart" },
                        new WP.NonVisualGraphicFrameDrawingProperties(
                            new A.GraphicFrameLocks { NoChangeAspect = true }),
                        new A.Graphic(new A.GraphicData(
                            new PIC.Picture(
                                new PIC.NonVisualPictureProperties(
                                    new PIC.NonVisualDrawingProperties { Id = 1, Name = "chart.png" },
                                    new PIC.NonVisualPictureDrawingProperties()),
                                new PIC.BlipFill(
                                    new A.Blip { Embed = main.GetIdOfPart(imagePart) },
                                    new A.Stretch(new A.FillRectangle())),
                                new PIC.ShapeProperties(
                                    new A.Transform2D(
                                        new A.Offset { X = 0, Y = 0 },
                                        new A.Extents { Cx = cx, Cy = cy }),
                                    new A.PresetGeometry(new A.AdjustValueList())
                                    { Preset = A.ShapeTypeValues.Rectangle })))
                        { Uri = "http://schemas.openxmlformats.org/drawingml/2006/picture" }))
                    { DistanceFromTop = 0, DistanceFromBottom = 0, DistanceFromLeft = 0, DistanceFromRight = 0 }))));
            }
            var table = new WordTable(
                new W.TableProperties(
                    new W.TableBorders(
                        new W.TopBorder { Val = W.BorderValues.Single, Size = 4 },
                        new W.LeftBorder { Val = W.BorderValues.Single, Size = 4 },
                        new W.BottomBorder { Val = W.BorderValues.Single, Size = 4 },
                        new W.RightBorder { Val = W.BorderValues.Single, Size = 4 },
                        new W.InsideHorizontalBorder { Val = W.BorderValues.Single, Size = 4 },
                        new W.InsideVerticalBorder { Val = W.BorderValues.Single, Size = 4 })));
            // tblGrid is REQUIRED between tblPr and the first
            // row (CT_Tbl: tblPr, tblGrid, tr*) — without it
            // the document is schema-invalid (Dec 25, 2026).
            if (columns.Count > 0)
            {
                var grid = new W.TableGrid();
                var perColumn = 9360 / columns.Count;
                for (var c = 0; c < columns.Count; c++)
                {
                    var width = c == columns.Count - 1
                        ? 9360 - perColumn * (columns.Count - 1)
                        : perColumn;
                    grid.Append(new W.GridColumn { Width = width.ToString() });
                }
                table.Append(grid);
            }
            var headerRow = new W.TableRow();
            foreach (var column in columns)
            {
                headerRow.Append(new W.TableCell(new W.Paragraph(new W.Run(
                    new W.RunProperties(new W.Bold()),
                    new W.Text(column) { Space = SpaceProcessingModeValues.Preserve }))));
            }
            table.Append(headerRow);
            foreach (var row in rows)
            {
                var tr = new W.TableRow();
                for (var c = 0; c < columns.Count; c++)
                {
                    var value = c < row.Count ? row[c] : null;
                    tr.Append(new W.TableCell(new W.Paragraph(new W.Run(
                        new W.Text(ValueText(value)) { Space = SpaceProcessingModeValues.Preserve }))));
                }
                table.Append(tr);
            }
            body.Append(table);
            main.Document = new W.Document(body);
            main.Document.Save();
        }
        return output.ToArray();
    }
}
