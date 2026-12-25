namespace ReactTemplate.Agent;

/// <summary>
/// The Ask image attachment (Dec 24, 2026) — NEW file. The Ask
/// panel accepts an image (paste or attach); the image travels
/// WITH the prompt as image content through IChatClient
/// (a DataContent beside the prompt's TextContent), available
/// to whatever mapped action the prompt resolves to — e.g. an
/// upload action that stores the file. Acceptance and
/// pass-through are the library's part; whether the model can
/// SEE the image depends on the host's configured provider.
///
/// The shell sends the image as a data URL
/// (data:image/png;base64,…) — the shape a browser paste /
/// file read produces. Parsing is strict: image/* media types
/// only, base64 only, at most 10 MB decoded (a transport
/// sanity limit, not a data cap). A malformed attachment is a
/// clear error, never a silent drop.
/// </summary>
public static class AskImage
{
    /// <summary>The decoded-size limit for one attachment. */
    public const int MaxBytes = 10 * 1024 * 1024;

    /// <summary>Parse a data URL into (media type, bytes).
    /// Returns null on success; on failure, problem says why.</summary>
    public static (string MediaType, byte[] Bytes)? ParseDataUrl(string? dataUrl, out string? problem)
    {
        problem = null;
        if (string.IsNullOrWhiteSpace(dataUrl))
        {
            problem = "the image attachment is empty.";
            return null;
        }
        var trimmed = dataUrl.Trim();
        if (!trimmed.StartsWith("data:", StringComparison.OrdinalIgnoreCase))
        {
            problem = "the image attachment is not a data URL.";
            return null;
        }
        var comma = trimmed.IndexOf(',');
        if (comma < 0)
        {
            problem = "the image attachment is malformed (no data separator).";
            return null;
        }
        var header = trimmed[5..comma];
        var payload = trimmed[(comma + 1)..];
        var parts = header.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var mediaType = parts.Length > 0 ? parts[0].ToLowerInvariant() : "";
        if (!mediaType.StartsWith("image/", StringComparison.Ordinal))
        {
            problem = $"only image attachments are accepted (got \"{mediaType}\").";
            return null;
        }
        if (!parts.Any(p => string.Equals(p, "base64", StringComparison.OrdinalIgnoreCase)))
        {
            problem = "the image attachment is not base64-encoded.";
            return null;
        }
        byte[] bytes;
        try
        {
            bytes = Convert.FromBase64String(payload);
        }
        catch (FormatException)
        {
            problem = "the image attachment is not valid base64.";
            return null;
        }
        if (bytes.Length == 0)
        {
            problem = "the image attachment decodes to nothing.";
            return null;
        }
        if (bytes.Length > MaxBytes)
        {
            problem = $"the image attachment is too large ({bytes.Length} bytes; the limit is {MaxBytes}).";
            return null;
        }
        return (mediaType, bytes);
    }
}

/// <summary>An image attached to an Ask prompt (data-URL form,
/// as the shell sends it).</summary>
public sealed class AskImageAttachment
{
    public string? DataUrl { get; set; }
    public string? Name { get; set; }
}
