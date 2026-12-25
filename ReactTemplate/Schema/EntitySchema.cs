using System.Text.Json;
using System.Text.Json.Serialization;

namespace ReactTemplate.Schema;

/// <summary>
/// The entity-schema document model (Dec 24, 2026) — NEW file,
/// Phase 3. These types mirror Schema/entity-schema.json
/// EXACTLY — the checked-in file is the canonical contract
/// (12 entities: the rvt contacts / businesses / users /
/// periods / employees / businessContacts / workflowSteps /
/// workflowHistory set plus the public entry / paymentRecord /
/// account / payPeriod set) — and serialize with
/// System.Text.Json camelCase so a document written by the
/// refresh pipeline reads the same as the checked-in one:
/// "isKey" is omitted when false and "definedBy" is omitted
/// when null, matching the checked-in file's shape.
///
/// The document is the EF→entity-JSON pipeline's product:
/// SchemaIntrospector builds one from the live database,
/// SchemaRefresh merges it over the stored document, and
/// SchemaStore persists it. The MVC manifest
/// (Support/PanelManifest.cs) stays the form-pair declaration;
/// this document is the wider data surface (every table,
/// including the ones with no MVC form).
/// </summary>
public sealed class EntitySchemaDocument
{
    public int Version { get; set; } = 1;
    public string Source { get; set; } = "ef-introspection";
    public List<SchemaEntity> Entities { get; set; } = new();

    public SchemaEntity? Find(string key) =>
        Entities.FirstOrDefault(e => string.Equals(e.Key, key, StringComparison.OrdinalIgnoreCase));
}

/// <summary>One entity (one table) of the document.</summary>
public sealed class SchemaEntity
{
    public string Key { get; set; } = "";
    public string Title { get; set; } = "";
    public string Schema { get; set; } = "";
    public string Table { get; set; } = "";

    /// <summary>The master (primary) key column — the first key
    /// column when the key is composite.</summary>
    public string? MasterKey { get; set; }

    /// <summary>The PanelManifest key of this entity's MVC form
    /// pair, or null when the entity has no MVC form in this
    /// host (table-driven only).</summary>
    public string? MvcEntity { get; set; }

    /// <summary>"ef-model" when the entity is defined by the EF
    /// model rather than read from a live table (rvt.periods);
    /// null for table-driven entities.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? DefinedBy { get; set; }

    public List<SchemaField> Fields { get; set; } = new();
    public List<SchemaRelation> Relations { get; set; } = new();

    public SchemaField? FindField(string name) =>
        Fields.FirstOrDefault(f => string.Equals(f.Name, name, StringComparison.OrdinalIgnoreCase));
}

/// <summary>One field (one column) of an entity. Required is
/// seeded from the column's nullability; the mapping layer
/// (EntityMapping.cs) may override it per field.</summary>
public sealed class SchemaField
{
    public string Name { get; set; } = "";
    public string Type { get; set; } = "";
    public bool Required { get; set; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool IsKey { get; set; }

    /// <summary>True when the database fills the column itself —
    /// a column default, a sequence, or an identity (Dec 24,
    /// 2026). A record may OMIT such a field even when the
    /// column is NOT NULL: input validation treats it as not
    /// required (EntityMapping.EffectiveRequiredForInput), and
    /// the direct panel does not demand it in the form. Added
    /// after the first live direct-entity POST round trip
    /// demanded sort_order / updated_at / paid_at — all
    /// database-defaulted — which made adds unusable.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool HasDefault { get; set; }
}

/// <summary>One foreign-key relation of an entity.</summary>
public sealed class SchemaRelation
{
    public string Field { get; set; } = "";
    public string ReferencesEntity { get; set; } = "";
    public string ReferencesField { get; set; } = "";
}

/// <summary>The mapping document (Schema/entity-mapping.json):
/// per-field overrides layered over the schema document. An
/// override may restate a field's required flag and/or its
/// expected type; an empty overrides list (the checked-in
/// default) means the schema document stands as read.</summary>
public sealed class EntityMappingDocument
{
    public int Version { get; set; } = 1;
    public List<MappingOverride> Overrides { get; set; } = new();
}

/// <summary>One mapping override: the entity key + field name
/// it applies to, and the values it pins (null = no override
/// for that aspect).</summary>
public sealed class MappingOverride
{
    public string Entity { get; set; } = "";
    public string Field { get; set; } = "";

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? Required { get; set; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Type { get; set; }
}

/// <summary>The shared JSON options for both documents:
/// camelCase names, indented output — the checked-in files'
/// format.</summary>
public static class SchemaJson
{
    public static readonly JsonSerializerOptions Options = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = true,
    };
}
