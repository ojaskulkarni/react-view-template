using System.Globalization;
using System.Text;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;
using ExcelDataReader;
using ReactTemplate.Schema;

namespace ReactTemplate.Agent;

/// <summary>
/// Ask file attachments — Excel (.xlsx) and Word (.docx)
/// (Dec 24, 2026) — NEW file. The Ask panel accepts these
/// files; they are PARSED SERVER-SIDE:
///
///   - Excel → rows/cells (ExcelDataReader, MIT — approved for
///     this feature, listed in DELIVERY-phase3.md);
///   - Word → text, tables flattened to pipe-joined lines
///     (DocumentFormat.OpenXml, the Microsoft OpenXML SDK —
///     also approved and listed).
///
/// Parsed content feeds the prompt AS TEXT. Excel data can
/// additionally drive DATA CREATION OR UPDATES: with an import
/// target named, rows are mapped onto the entity through the
/// schema-JSON mapping (AskImport below), validated, and
/// applied through the normal Ask write path (the contract
/// dispatcher) under the standing write-confirmation rules.
///
/// A malformed file fails with a clear error and NOTHING is
/// written (parsing and validation complete before any write).
/// </summary>
public sealed class AskFileException(string message) : Exception(message);

/// <summary>An Excel/Word file attached to an Ask prompt.</summary>
public sealed class AskFileAttachment
{
    public string? DataUrl { get; set; }
    public string? Name { get; set; }

    /// <summary>When set (Excel only): import the rows into
    /// this contract entity instead of only feeding the prompt.</summary>
    public string? ImportEntity { get; set; }
}

/// <summary>A parsed spreadsheet: header names + data rows of
/// cell text.</summary>
public sealed record ParsedTable(
    IReadOnlyList<string> Headers,
    IReadOnlyList<IReadOnlyList<string>> Rows);

public static class AskFile
{
    /// <summary>The decoded-size limit for one attachment
    /// (a transport sanity limit, not a data cap).</summary>
    public const int MaxBytes = 10 * 1024 * 1024;

    static AskFile()
    {
        // ExcelDataReader needs the code-pages provider for
        // legacy encodings; harmless for .xlsx.
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
    }

    public static bool IsExcel(string? name) =>
        name is not null && name.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase);

    public static bool IsWord(string? name) =>
        name is not null && name.EndsWith(".docx", StringComparison.OrdinalIgnoreCase);

    /// <summary>Decode the attachment's data URL to bytes.
    /// Throws AskFileException with a clear message.</summary>
    public static byte[] Decode(AskFileAttachment file)
    {
        if (string.IsNullOrWhiteSpace(file.DataUrl))
            throw new AskFileException("the file attachment is empty.");
        var trimmed = file.DataUrl.Trim();
        var comma = trimmed.StartsWith("data:", StringComparison.OrdinalIgnoreCase)
            ? trimmed.IndexOf(',')
            : -1;
        var payload = comma >= 0 ? trimmed[(comma + 1)..] : trimmed;
        byte[] bytes;
        try
        {
            bytes = Convert.FromBase64String(payload);
        }
        catch (FormatException)
        {
            throw new AskFileException("the file attachment is not valid base64.");
        }
        if (bytes.Length == 0) throw new AskFileException("the file attachment decodes to nothing.");
        if (bytes.Length > MaxBytes)
            throw new AskFileException($"the file attachment is too large ({bytes.Length} bytes; the limit is {MaxBytes}).");
        return bytes;
    }

    /// <summary>Parse an .xlsx workbook: first sheet, first row
    /// as headers, the rest as data rows of cell text.</summary>
    public static ParsedTable ParseExcel(byte[] bytes)
    {
        try
        {
            using var stream = new MemoryStream(bytes);
            using var reader = ExcelReaderFactory.CreateReader(stream);
            var headers = new List<string>();
            var rows = new List<IReadOnlyList<string>>();
            var first = true;
            while (reader.Read())
            {
                var cells = new List<string>(reader.FieldCount);
                for (var i = 0; i < reader.FieldCount; i++)
                    cells.Add(CellText(reader.GetValue(i)));
                if (first)
                {
                    headers = cells;
                    first = false;
                }
                else if (cells.Any(c => c.Length > 0))
                {
                    rows.Add(cells);
                }
            }
            if (first) throw new AskFileException("the workbook has no rows — not even a header row.");
            return new ParsedTable(headers, rows);
        }
        catch (AskFileException) { throw; }
        catch (Exception e)
        {
            throw new AskFileException($"the file could not be read as an Excel workbook: {e.Message}");
        }
    }

    /// <summary>Parse a .docx document to text: paragraphs in
    /// order; table rows as pipe-joined cell lines.</summary>
    public static string ParseWord(byte[] bytes)
    {
        try
        {
            using var stream = new MemoryStream(bytes);
            using var doc = WordprocessingDocument.Open(stream, false);
            var body = doc.MainDocumentPart?.Document?.Body
                ?? throw new AskFileException("the Word document has no body.");
            var lines = new List<string>();
            foreach (var element in body.ChildElements)
            {
                if (element is Paragraph paragraph)
                {
                    var text = paragraph.InnerText;
                    if (!string.IsNullOrWhiteSpace(text)) lines.Add(text);
                }
                else if (element is Table table)
                {
                    foreach (var row in table.Elements<TableRow>())
                    {
                        var cells = row.Elements<TableCell>().Select(c => c.InnerText.Trim());
                        lines.Add(string.Join(" | ", cells));
                    }
                }
            }
            return string.Join("\n", lines);
        }
        catch (AskFileException) { throw; }
        catch (Exception e)
        {
            throw new AskFileException($"the file could not be read as a Word document: {e.Message}");
        }
    }

    /// <summary>A parsed table as prompt text (TSV).</summary>
    public static string TableToText(ParsedTable table)
    {
        var sb = new StringBuilder();
        sb.AppendLine(string.Join("\t", table.Headers));
        foreach (var row in table.Rows) sb.AppendLine(string.Join("\t", row));
        return sb.ToString();
    }

    private static string CellText(object? value) => value switch
    {
        null => "",
        string s => s,
        DateTime dt => dt.ToString("yyyy-MM-ddTHH:mm:ss", CultureInfo.InvariantCulture),
        double d => d.ToString("G", CultureInfo.InvariantCulture),
        float f => f.ToString("G", CultureInfo.InvariantCulture),
        decimal m => m.ToString("G", CultureInfo.InvariantCulture),
        bool b => b ? "true" : "false",
        _ => Convert.ToString(value, CultureInfo.InvariantCulture) ?? "",
    };
}

/// <summary>
/// Maps parsed Excel rows onto an entity through the
/// schema-JSON mapping (Dec 24, 2026): headers match field
/// names (case-insensitive, trimmed); cell text converts per
/// the field's schema type; every row validates through
/// EntityMapping.ValidateRecord (the mapping's required flags
/// and type checks — including the hasDefault input rule).
/// The result is all-or-nothing at the VALIDATION step: any
/// problem aborts the import before a single write.
/// </summary>
public static class AskImport
{
    public sealed record Mapped(
        IReadOnlyList<Dictionary<string, object?>> Records,
        IReadOnlyList<string> IgnoredColumns);

    public static Mapped MapRows(SchemaEntity entity, EntityMapping mapping, ParsedTable table)
    {
        var columnField = new SchemaField?[table.Headers.Count];
        var ignored = new List<string>();
        for (var i = 0; i < table.Headers.Count; i++)
        {
            var header = table.Headers[i].Trim();
            var field = entity.Fields.FirstOrDefault(f =>
                string.Equals(f.Name, header, StringComparison.OrdinalIgnoreCase));
            columnField[i] = field;
            if (field is null && header.Length > 0) ignored.Add(header);
        }

        var records = new List<Dictionary<string, object?>>();
        var problems = new List<string>();
        for (var r = 0; r < table.Rows.Count; r++)
        {
            var row = table.Rows[r];
            var record = new Dictionary<string, object?>(StringComparer.OrdinalIgnoreCase);
            for (var i = 0; i < columnField.Length && i < row.Count; i++)
            {
                var field = columnField[i];
                if (field is null) continue;
                var cell = row[i].Trim();
                if (cell.Length == 0) continue;
                record[field.Name] = ConvertCell(field, cell);
            }
            var errors = mapping.ValidateRecord(entity, record);
            if (errors.Count > 0)
            {
                problems.Add($"row {r + 2}: " + string.Join("; ", errors.Select(kv => $"{kv.Key}: {string.Join(", ", kv.Value)}")));
            }
            else
            {
                records.Add(record);
            }
        }
        if (problems.Count > 0)
        {
            throw new AskFileException(
                $"the import was refused — {problems.Count} row(s) did not validate, and nothing was written. " +
                string.Join(" ", problems.Take(5)) +
                (problems.Count > 5 ? $" …and {problems.Count - 5} more." : ""));
        }
        return new Mapped(records, ignored);
    }

    private static object ConvertCell(SchemaField field, string cell)
    {
        var t = field.Type.Trim().ToLowerInvariant();
        return t switch
        {
            "bigint" or "integer" or "smallint" when long.TryParse(cell, NumberStyles.Integer, CultureInfo.InvariantCulture, out var l) => l,
            "numeric" or "real" or "double precision" when decimal.TryParse(cell, NumberStyles.Number, CultureInfo.InvariantCulture, out var d) => d,
            "boolean" when bool.TryParse(cell, out var b) => b,
            _ => cell,
        };
    }
}
