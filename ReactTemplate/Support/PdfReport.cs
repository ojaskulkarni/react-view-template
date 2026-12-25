using System.Globalization;
using System.Text;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace ReactTemplate.Support;

/// <summary>
/// The PDF version of the panel/chart report (Dec 24, 2026) —
/// NEW file. Report-style layout: title, the chart RENDERED
/// from the grouped series (an SVG drawn from the same data —
/// bars for bar/pie, a polyline for line, dots for point —
/// embedded via QuestPDF's Svg element; the QuestPDF Canvas
/// API is deprecated since 2024.3, so the chart is composed
/// as SVG markup), the summary, then the FULL data list as a
/// table. Built with QuestPDF (the standard modern .NET PDF
/// library — approved by Ojas for this feature, listed in
/// DELIVERY-phase3.md; community license setting below).
/// </summary>
public static class PdfReport
{
    public const string PdfContentType = "application/pdf";

    static PdfReport()
    {
        QuestPDF.Settings.License = LicenseType.Community;
    }

    public static byte[] BuildChartReportPdf(
        string title,
        string chartType,
        IReadOnlyList<(string Label, double Value)> groups,
        IReadOnlyList<string> columns,
        IReadOnlyList<IReadOnlyList<object?>> rows)
    {
        var normalized = (chartType ?? "bar").Trim().ToLowerInvariant();
        var chartSvg = groups.Count > 0 ? BuildChartSvg(normalized, groups) : null;
        var document = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(36);
                page.DefaultTextStyle(x => x.FontSize(9));

                page.Header().Column(col =>
                {
                    col.Item().Text(title).FontSize(16).Bold();
                    col.Item().Text(
                        $"Chart type: {normalized} · Generated (UTC): {DateTime.UtcNow:yyyy-MM-dd HH:mm:ss}");
                });

                page.Content().Column(col =>
                {
                    col.Spacing(10);
                    if (chartSvg is not null)
                    {
                        col.Item().Height(180).Svg(chartSvg);
                        col.Item().Text(text =>
                        {
                            text.Span("Summary: ").Bold();
                            text.Span(string.Join("; ",
                                groups.Select(g => $"{g.Label}: {g.Value:0.##}")));
                            text.Span($" · Total: {groups.Sum(g => g.Value):0.##}");
                        });
                    }
                    col.Item().Text($"Data — {rows.Count} row(s), full set").Bold();
                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(cols =>
                        {
                            for (var i = 0; i < columns.Count; i++) cols.RelativeColumn();
                        });
                        table.Header(header =>
                        {
                            foreach (var column in columns)
                            {
                                header.Cell()
                                    .Background(Colors.Grey.Lighten3)
                                    .Padding(3)
                                    .Text(column).Bold();
                            }
                        });
                        foreach (var row in rows)
                        {
                            for (var c = 0; c < columns.Count; c++)
                            {
                                var value = c < row.Count ? row[c] : null;
                                table.Cell().Padding(3)
                                    .Text(OpenXmlExport.ValueText(value));
                            }
                        }
                    });
                });

                page.Footer().AlignCenter().Text(text =>
                {
                    text.Span("Page ");
                    text.CurrentPageNumber();
                    text.Span(" of ");
                    text.TotalPages();
                });
            });
        });
        return document.GeneratePdf();
    }

    /// <summary>The chart as SVG markup: scaled bars (bar/pie),
    /// a polyline (line), or dots (point), a baseline, value
    /// labels on top, group labels underneath.</summary>
    public static string BuildChartSvg(
        string chartType, IReadOnlyList<(string Label, double Value)> groups)
    {
        const int width = 520, height = 180, pad = 10, labelBand = 16;
        var plotHeight = height - 2 * pad - labelBand;
        var max = groups.Max(g => g.Value);
        if (max <= 0) max = 1;
        string F(double v) => v.ToString("0.##", CultureInfo.InvariantCulture);
        var sb = new StringBuilder();
        sb.Append($"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 {width} {height}\">");
        sb.Append($"<line x1=\"{pad}\" y1=\"{pad + plotHeight}\" x2=\"{width - pad}\" y2=\"{pad + plotHeight}\" stroke=\"#888\" stroke-width=\"1\"/>");
        if (chartType == "line" || chartType == "point")
        {
            var stepX = groups.Count > 1 ? (width - 2.0 * pad) / (groups.Count - 1) : 0;
            var points = new List<string>();
            for (var i = 0; i < groups.Count; i++)
            {
                var x = pad + stepX * i;
                var y = pad + plotHeight - groups[i].Value / max * plotHeight;
                points.Add($"{F(x)},{F(y)}");
                sb.Append($"<circle cx=\"{F(x)}\" cy=\"{F(y)}\" r=\"3\" fill=\"#2563eb\"/>");
                sb.Append($"<text x=\"{F(x)}\" y=\"{pad + plotHeight + 12}\" font-size=\"8\" text-anchor=\"middle\" fill=\"#555\">{Escape(groups[i].Label)}</text>");
            }
            if (chartType == "line" && points.Count > 1)
            {
                sb.Append($"<polyline points=\"{string.Join(" ", points)}\" fill=\"none\" stroke=\"#2563eb\" stroke-width=\"2\"/>");
            }
        }
        else
        {
            var slot = (width - 2.0 * pad) / Math.Max(1, groups.Count);
            for (var i = 0; i < groups.Count; i++)
            {
                var barHeight = groups[i].Value / max * plotHeight;
                var left = pad + slot * i + slot * 0.15;
                var barWidth = slot * 0.7;
                var top = pad + plotHeight - barHeight;
                sb.Append($"<rect x=\"{F(left)}\" y=\"{F(top)}\" width=\"{F(barWidth)}\" height=\"{F(barHeight)}\" fill=\"#2563eb\"/>");
                sb.Append($"<text x=\"{F(left + barWidth / 2)}\" y=\"{F(top - 3)}\" font-size=\"8\" text-anchor=\"middle\" fill=\"#333\">{F(groups[i].Value)}</text>");
                sb.Append($"<text x=\"{F(left + barWidth / 2)}\" y=\"{pad + plotHeight + 12}\" font-size=\"8\" text-anchor=\"middle\" fill=\"#555\">{Escape(groups[i].Label)}</text>");
            }
        }
        sb.Append("</svg>");
        return sb.ToString();
    }

    private static string Escape(string text) => text
        .Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;")
        .Replace("\"", "&quot;");
}
