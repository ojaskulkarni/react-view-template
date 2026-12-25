using System.Text.Json;

namespace ReactTemplate.Agent;

/// <summary>
/// JSON parameter reading for agent calls, shared by the dispatch
/// endpoint and the Ask tools: parameter names match
/// case-insensitively; a parameter of the wrong JSON kind reads as
/// absent. (The same rules the original AgentController used.)
/// </summary>
public static class AgentParams
{
    public static JsonElement? Find(JsonElement p, string name)
    {
        if (p.ValueKind != JsonValueKind.Object) return null;
        foreach (var property in p.EnumerateObject())
            if (string.Equals(property.Name, name, StringComparison.OrdinalIgnoreCase))
                return property.Value;
        return null;
    }

    public static string? GetString(JsonElement p, string name)
    {
        var value = Find(p, name);
        return value is { ValueKind: JsonValueKind.String } ? value.Value.GetString() : null;
    }

    public static int? GetInt(JsonElement p, string name)
    {
        var value = Find(p, name);
        if (value is { ValueKind: JsonValueKind.Number } && value.Value.TryGetInt32(out var n)) return n;
        if (value is { ValueKind: JsonValueKind.String } && int.TryParse(value.Value.GetString(), out var s)) return s;
        return null;
    }

    public static DateOnly? GetDate(JsonElement p, string name)
    {
        var value = Find(p, name);
        return value is { ValueKind: JsonValueKind.String } &&
               DateOnly.TryParse(value.Value.GetString(), out var d)
            ? d
            : null;
    }

    /// <summary>A decimal parameter (Dec 24, 2026) — NEW, added
    /// for the Phase 3 money fields (entry forecast/adjustment,
    /// payment-record amount): a JSON number, or a string that
    /// parses as one; anything else reads as absent.</summary>
    public static decimal? GetDecimal(JsonElement p, string name)
    {
        var value = Find(p, name);
        if (value is { ValueKind: JsonValueKind.Number } && value.Value.TryGetDecimal(out var n)) return n;
        if (value is { ValueKind: JsonValueKind.String } && decimal.TryParse(value.Value.GetString(), out var s)) return s;
        return null;
    }
}
