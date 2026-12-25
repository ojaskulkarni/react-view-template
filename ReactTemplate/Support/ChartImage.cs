using QuestPDF.Fluent;
using QuestPDF.Infrastructure;

namespace ReactTemplate.Support;

/// <summary>
/// The chart report's chart as a PNG (Dec 25, 2026) — NEW
/// file. The .docx chart report originally carried only the
/// summary text and the data table: no chart anywhere in the
/// document ("word doesn't show chart"). A native Word chart
/// part is not required — the chart is embedded as an IMAGE.
///
/// The image is the SAME chart the PDF report draws: the
/// shared SVG from PdfReport.BuildChartSvg (bars for bar/pie,
/// a polyline for line, dots for point), rasterized through
/// QuestPDF's own image generation (its Skia pipeline) on a
/// page of exactly the SVG's 520×180 aspect, so the raster is
/// the chart alone — no new dependency, one rendering source
/// for PDF and Word alike.
/// </summary>
public static class ChartImage
{
    public static byte[] BuildChartPng(
        string chartType, IReadOnlyList<(string Label, double Value)> groups)
    {
        var svg = PdfReport.BuildChartSvg(
            (chartType ?? "bar").Trim().ToLowerInvariant(), groups);
        var document = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(520, 180, Unit.Point);
                page.Margin(0);
                page.Content().Svg(svg);
            });
        });
        var images = document.GenerateImages(
            new ImageGenerationSettings { RasterDpi = 200 });
        return images.First();
    }

    /// <summary>PNG pixel size from the IHDR chunk (width at
    /// byte 16, height at byte 20, both big-endian).</summary>
    public static (int Width, int Height) PngSize(byte[] png)
    {
        if (png.Length < 24) return (0, 0);
        var width = (png[16] << 24) | (png[17] << 16) | (png[18] << 8) | png[19];
        var height = (png[20] << 24) | (png[21] << 16) | (png[22] << 8) | png[23];
        return (width, height);
    }
}
