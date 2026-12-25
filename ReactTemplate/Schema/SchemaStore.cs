using System.Text.Json;

namespace ReactTemplate.Schema;

/// <summary>
/// The schema store (Dec 24, 2026) — NEW file, Phase 3: loads
/// and saves the entity-schema document + the entity-mapping
/// document from the Schema folder. Paths come from
/// configuration — Schema:EntityJsonPath /
/// Schema:MappingJsonPath, defaulting to
/// "Schema/entity-schema.json" / "Schema/entity-mapping.json"
/// relative to the content root (the config-driven specifics
/// mechanism for this round; see EntityMapping.cs).
///
/// The checked-in files are the fallback-for-shape: when
/// introspection is unavailable (no connection, refresh off),
/// the document the endpoints serve is the one on disk, so the
/// data surface always has the contract's shape. A missing or
/// unreadable file degrades to an empty document of the same
/// shape rather than an exception — the store never takes the
/// app down over a schema file.
/// </summary>
public sealed class SchemaStore
{
    private readonly string _entityPath;
    private readonly string _mappingPath;
    private EntitySchemaDocument? _document;
    private EntityMapping? _mapping;

    public SchemaStore(string entityPath, string mappingPath)
    {
        _entityPath = entityPath;
        _mappingPath = mappingPath;
    }

    /// <summary>Build the store from configuration: the two
    /// Schema:*JsonPath settings resolved against the content
    /// root (absolute paths pass through untouched).</summary>
    public static SchemaStore FromConfiguration(IConfiguration configuration, string contentRoot)
    {
        var entityPath = configuration["Schema:EntityJsonPath"] ?? "Schema/entity-schema.json";
        var mappingPath = configuration["Schema:MappingJsonPath"] ?? "Schema/entity-mapping.json";
        return new SchemaStore(
            Path.IsPathFullyQualified(entityPath) ? entityPath : Path.Combine(contentRoot, entityPath),
            Path.IsPathFullyQualified(mappingPath) ? mappingPath : Path.Combine(contentRoot, mappingPath));
    }

    /// <summary>The current entity document (loaded on first
    /// use, then cached; SaveDocument replaces the cache).</summary>
    public EntitySchemaDocument CurrentDocument => _document ??= LoadDocument();

    /// <summary>The current mapping layer (same caching).</summary>
    public EntityMapping CurrentMapping => _mapping ??= LoadMapping();

    public EntitySchemaDocument LoadDocument()
    {
        try
        {
            if (File.Exists(_entityPath))
            {
                var json = File.ReadAllText(_entityPath);
                var document = JsonSerializer.Deserialize<EntitySchemaDocument>(json, SchemaJson.Options);
                if (document is not null) return document;
            }
        }
        catch (JsonException)
        {
            // Fall through to the empty shape — see class remarks.
        }
        return new EntitySchemaDocument();
    }

    public EntityMapping LoadMapping()
    {
        try
        {
            if (File.Exists(_mappingPath))
            {
                var json = File.ReadAllText(_mappingPath);
                var document = JsonSerializer.Deserialize<EntityMappingDocument>(json, SchemaJson.Options);
                if (document is not null) return new EntityMapping(document);
            }
        }
        catch (JsonException)
        {
            // Fall through to no overrides — see class remarks.
        }
        return EntityMapping.Empty;
    }

    /// <summary>Persist a (merged) document and make it the
    /// current one.</summary>
    public void SaveDocument(EntitySchemaDocument document)
    {
        var directory = Path.GetDirectoryName(_entityPath);
        if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);
        File.WriteAllText(_entityPath, JsonSerializer.Serialize(document, SchemaJson.Options));
        _document = document;
    }
}
