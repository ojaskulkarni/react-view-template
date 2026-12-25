using System.Globalization;

namespace ReactTemplate.Schema;

/// <summary>
/// The mapping layer (Dec 24, 2026) — NEW file, Phase 3. The
/// entity-mapping document (Schema/entity-mapping.json) layers
/// per-field overrides over the schema document: an override
/// wins where it speaks, the schema document (whose required
/// flags are seeded from column nullability) stands everywhere
/// else. This type is the ONE place that rule is evaluated —
/// validation (here) and the refresh merge (SchemaRefresh.cs)
/// both go through it.
///
/// Per-controller specifics via CONFIG (SPEC rule, implemented
/// fresh for this round — noted here as directed): the
/// deployment-specific knobs of this schema surface are
/// configuration, not code — Schema:RefreshOnStartup and the
/// Schema:EntityJsonPath / Schema:MappingJsonPath paths
/// (SchemaStore.cs, SchemaStartup.cs). There are no
/// per-controller config sections this round; these three keys
/// ARE the config-driven specifics mechanism.
/// </summary>
public sealed class EntityMapping(EntityMappingDocument document)
{
    public EntityMappingDocument Document { get; } = document;

    public static EntityMapping Empty { get; } = new(new EntityMappingDocument());

    /// <summary>The override pinned on one field, or null.</summary>
    public MappingOverride? FindOverride(string entityKey, string fieldName) =>
        Document.Overrides.FirstOrDefault(o =>
            string.Equals(o.Entity, entityKey, StringComparison.OrdinalIgnoreCase)
            && string.Equals(o.Field, fieldName, StringComparison.OrdinalIgnoreCase));

    /// <summary>Whether the field is effectively required: the
    /// mapping override when it pins one, else the field's own
    /// required flag (seeded from nullability).</summary>
    public bool EffectiveRequired(SchemaEntity entity, SchemaField field) =>
        FindOverride(entity.Key, field.Name)?.Required ?? field.Required;

    /// <summary>Whether INPUT must supply the field: effectively
    /// required AND not database-filled. A NOT NULL column with
    /// a default / sequence / identity (SchemaField.HasDefault)
    /// may be omitted — the database fills it. Validation of new
    /// records uses this; EffectiveRequired stays the mapping
    /// concept (nullability + overrides) on its own.</summary>
    public bool EffectiveRequiredForInput(SchemaEntity entity, SchemaField field) =>
        EffectiveRequired(entity, field) && !field.HasDefault;

    /// <summary>The type validation expects for a field: the
    /// mapping override's pinned type when present, else the
    /// field's schema type.</summary>
    public string EffectiveType(SchemaEntity entity, SchemaField field) =>
        FindOverride(entity.Key, field.Name)?.Type ?? field.Type;

    /// <summary>
    /// Validate one record (field name → value, values as
    /// System.Text.Json elements or plain CLR values) against
    /// the entity: a missing / null / blank-string value for an
    /// effectively-required field is an error, and a present
    /// value is type-checked (numeric / date / boolean /
    /// timestamp / text) against the effective type. Returns a
    /// field → messages map; empty means valid. Unknown fields
    /// are not this layer's concern (the data service
    /// allowlists columns separately).
    /// </summary>
    public Dictionary<string, string[]> ValidateRecord(
        SchemaEntity entity, IReadOnlyDictionary<string, object?> values)
    {
        // Case-insensitive view of the supplied values.
        var supplied = new Dictionary<string, object?>(StringComparer.OrdinalIgnoreCase);
        foreach (var (name, value) in values) supplied[name] = value;

        var errors = new Dictionary<string, string[]>();
        foreach (var field in entity.Fields)
        {
            supplied.TryGetValue(field.Name, out var value);
            var present = value is not null
                && !(value is System.Text.Json.JsonElement { ValueKind: System.Text.Json.JsonValueKind.Null })
                && !(value is string s && string.IsNullOrWhiteSpace(s))
                && !(value is System.Text.Json.JsonElement { ValueKind: System.Text.Json.JsonValueKind.String } je
                     && string.IsNullOrWhiteSpace(je.GetString()));
            if (!present)
            {
                if (EffectiveRequiredForInput(entity, field))
                    errors[field.Name] = new[] { $"{field.Name} is required." };
                continue;
            }
            var problem = CheckType(field.Name, EffectiveType(entity, field), value!);
            if (problem is not null)
                errors[field.Name] = new[] { problem };
        }
        return errors;
    }

    private static string? CheckType(string name, string type, object value)
    {
        var t = type.Trim().ToLowerInvariant();
        if (value is System.Text.Json.JsonElement je)
        {
            return t switch
            {
                "bigint" or "integer" or "smallint" or "numeric" or "real" or "double precision"
                    => je.ValueKind == System.Text.Json.JsonValueKind.Number
                        ? null
                        : $"{name} must be a number.",
                "boolean"
                    => je.ValueKind is System.Text.Json.JsonValueKind.True or System.Text.Json.JsonValueKind.False
                        ? null
                        : $"{name} must be true or false.",
                "date"
                    => je.ValueKind == System.Text.Json.JsonValueKind.String
                       && DateOnly.TryParse(je.GetString(), CultureInfo.InvariantCulture, out _)
                        ? null
                        : $"{name} must be a date (yyyy-MM-dd).",
                "timestamp with time zone" or "timestamp without time zone"
                    => je.ValueKind == System.Text.Json.JsonValueKind.String
                       && DateTimeOffset.TryParse(je.GetString(), CultureInfo.InvariantCulture, DateTimeStyles.None, out _)
                        ? null
                        : $"{name} must be a timestamp.",
                _ => je.ValueKind == System.Text.Json.JsonValueKind.String
                        ? null
                        : $"{name} must be text.",
            };
        }

        return t switch
        {
            "bigint" or "integer" or "smallint" or "numeric" or "real" or "double precision"
                => value is byte or sbyte or short or ushort or int or uint or long or ulong or float or double or decimal
                   || (value is string ns && decimal.TryParse(ns, NumberStyles.Number, CultureInfo.InvariantCulture, out _))
                    ? null
                    : $"{name} must be a number.",
            "boolean"
                => value is bool || (value is string bs && bool.TryParse(bs, out _))
                    ? null
                    : $"{name} must be true or false.",
            "date"
                => value is DateOnly or DateTime
                   || (value is string ds && DateOnly.TryParse(ds, CultureInfo.InvariantCulture, out _))
                    ? null
                    : $"{name} must be a date (yyyy-MM-dd).",
            "timestamp with time zone" or "timestamp without time zone"
                => value is DateTime or DateTimeOffset
                   || (value is string ts && DateTimeOffset.TryParse(ts, CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
                    ? null
                    : $"{name} must be a timestamp.",
            _ => value is string ? null : $"{name} must be text.",
        };
    }
}
