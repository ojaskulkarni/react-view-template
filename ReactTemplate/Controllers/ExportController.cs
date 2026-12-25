using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using ReactTemplate.Schema;
using ReactTemplate.Support;

namespace ReactTemplate.Controllers;

/// <summary>
/// Downloads (Dec 24, 2026) — NEW file. Panels and Ask results
/// are downloadable, generated SERVER-SIDE:
///
///   GET  /Export/Entity/{key}?format=xlsx|docx|pdf
///        The entity's FULL data set (optionally master-
///        filtered), straight from the direct data path.
///   POST /Export/Table  { title, columns, rows, format }
///        An arbitrary table the shell holds (an Ask result
///        table) → .xlsx or report .docx.
///   POST /Export/Chart  { title, chartType, groups, columns,
///        rows, format }
///        The chart REPORT: xlsx = a workbook with the report
///        sheet (native Excel chart + summary) AND the data
///        sheet; pdf = the QuestPDF report (chart drawn +
///        summary + list); docx = report document (summary +
///        list).
///
/// Exports always carry the FULL data set — no record cap
/// (Dec 24, 2026 correction). The shell's control is a small
/// download icon with a tooltip in the panel toolbar — the
/// server side here is deliberately plain file results.
/// </summary>
[Route("Export")]
public sealed class ExportController(SchemaStore store, DirectEntityService data) : ControllerBase
{
    public sealed class TableExportRequest
    {
        public string? Title { get; set; }
        public List<string> Columns { get; set; } = [];
        public List<List<JsonElement>> Rows { get; set; } = [];
        public string? Format { get; set; }
    }

    public sealed class ChartExportRequest
    {
        public string? Title { get; set; }
        public string? ChartType { get; set; }
        public List<GroupDto> Groups { get; set; } = [];
        public List<string> Columns { get; set; } = [];
        public List<List<JsonElement>> Rows { get; set; } = [];
        public string? Format { get; set; }
    }

    public sealed class GroupDto
    {
        public string Label { get; set; } = "";
        public double Value { get; set; }
    }

    [HttpGet("Entity/{key}")]
    public async Task<IActionResult> Entity(
        string key, string? format, string? masterField, string? masterValue,
        CancellationToken cancellationToken)
    {
        var entity = store.CurrentDocument.Find(key);
        if (entity is null) return NotFound(new { error = $"Unknown entity \"{key}\"." });
        var rows = await data.GetRowsAsync(entity.Key, masterField, masterValue, null, cancellationToken);
        var columns = entity.Fields.Select(f => f.Name).ToList();
        var table = rows
            .Select(r => columns.Select(c => r.TryGetValue(c, out var v) ? v : null).ToList())
            .ToList<IReadOnlyList<object?>>();
        var title = entity.Title;
        return BuildFile((format ?? "xlsx").Trim().ToLowerInvariant(), title,
            [$"{rows.Count} row(s) — full data set, exported {DateTime.UtcNow:yyyy-MM-dd HH:mm:ss} UTC."],
            columns, table, groups: null, chartType: null, fileStem: entity.Key);
    }

    [HttpPost("Table")]
    public IActionResult Table([FromBody] TableExportRequest request)
    {
        var table = request.Rows
            .Select(r => r.Select(e => (object?)e).ToList())
            .ToList<IReadOnlyList<object?>>();
        var title = string.IsNullOrWhiteSpace(request.Title) ? "Export" : request.Title.Trim();
        return BuildFile((request.Format ?? "xlsx").Trim().ToLowerInvariant(), title,
            [$"{table.Count} row(s) — full set."],
            request.Columns, table, groups: null, chartType: null, fileStem: "export");
    }

    [HttpPost("Chart")]
    public IActionResult Chart([FromBody] ChartExportRequest request)
    {
        var table = request.Rows
            .Select(r => r.Select(e => (object?)e).ToList())
            .ToList<IReadOnlyList<object?>>();
        var groups = request.Groups.Select(g => (g.Label, g.Value)).ToList();
        var title = string.IsNullOrWhiteSpace(request.Title) ? "Chart" : request.Title.Trim();
        var summary = new List<string>
        {
            $"Chart type: {request.ChartType ?? "bar"}",
            string.Join("; ", groups.Select(g => $"{g.Label}: {g.Value:0.##}")),
            $"Total: {groups.Sum(g => g.Value):0.##}",
            $"{table.Count} data row(s) — full set.",
        };
        return BuildFile((request.Format ?? "xlsx").Trim().ToLowerInvariant(), title,
            summary, request.Columns, table, groups, request.ChartType ?? "bar", fileStem: "chart");
    }

    private IActionResult BuildFile(
        string format, string title, IReadOnlyList<string> summary,
        IReadOnlyList<string> columns, IReadOnlyList<IReadOnlyList<object?>> rows,
        IReadOnlyList<(string Label, double Value)>? groups, string? chartType, string fileStem)
    {
        switch (format)
        {
            case "xlsx" when groups is not null:
                return File(
                    OpenXmlExport.BuildChartReportXlsx(title, chartType ?? "bar", groups, columns, rows),
                    OpenXmlExport.XlsxContentType, $"{fileStem}-report.xlsx");
            case "xlsx":
                return File(
                    OpenXmlExport.BuildTableXlsx(columns, rows),
                    OpenXmlExport.XlsxContentType, $"{fileStem}.xlsx");
            case "docx":
                // Chart reports embed the chart itself as an
                // image with the summary (Dec 25, 2026) — the
                // document previously carried no chart at all.
                return File(
                    OpenXmlExport.BuildReportDocx(title, summary, columns, rows,
                        groups is { Count: > 0 }
                            ? ChartImage.BuildChartPng(chartType ?? "bar", groups)
                            : null),
                    OpenXmlExport.DocxContentType, $"{fileStem}.docx");
            case "pdf":
                return File(
                    PdfReport.BuildChartReportPdf(title, chartType ?? "bar",
                        groups ?? [], columns, rows),
                    PdfReport.PdfContentType, $"{fileStem}.pdf");
            default:
                return BadRequest(new { error = $"Unknown export format \"{format}\" (xlsx, docx, or pdf)." });
        }
    }
}
