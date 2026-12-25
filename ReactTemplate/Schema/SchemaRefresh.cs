namespace ReactTemplate.Schema;

/// <summary>What one refresh changed (Dec 24, 2026) — NEW,
/// Phase 3. Field entries are "entity.field" strings; a
/// flagged override is a human-readable line naming the
/// override and why it was flagged. Lines() renders the whole
/// report as diff-summary text lines.</summary>
public sealed record RefreshReport(
    IReadOnlyList<string> AddedEntities,
    IReadOnlyList<string> RemovedEntities,
    IReadOnlyList<string> AddedFields,
    IReadOnlyList<string> RemovedFields,
    IReadOnlyList<string> ChangedFields,
    IReadOnlyList<string> FlaggedOverrides)
{
    public IEnumerable<string> Lines()
    {
        foreach (var e in AddedEntities) yield return $"+ entity {e}";
        foreach (var e in RemovedEntities) yield return $"- entity {e}";
        foreach (var f in AddedFields) yield return $"+ field {f}";
        foreach (var f in RemovedFields) yield return $"- field {f}";
        foreach (var f in ChangedFields) yield return $"~ field {f}";
        foreach (var o in FlaggedOverrides) yield return $"! override {o}";
        if (!AddedEntities.Any() && !RemovedEntities.Any() && !AddedFields.Any()
            && !RemovedFields.Any() && !ChangedFields.Any() && !FlaggedOverrides.Any())
            yield return "no changes";
    }
}

/// <summary>
/// The pure schema refresh merge (Dec 24, 2026) — NEW file,
/// Phase 3. Merge(structureFromDb, existingDocument, mapping)
/// produces the document the store keeps after a refresh:
///
///   STRUCTURE WINS for fields, types, required flags and
///   relations — the merged document IS the freshly-read
///   structure (the mapping is a separate document and is not
///   folded into it; overrides keep applying at validation
///   time through EntityMapping).
///
///   OVERRIDES ARE NEVER SILENTLY DROPPED: the mapping
///   document passes through untouched. An override whose
///   field vanished from the new structure, or whose pinned
///   type no longer matches the field's type, is KEPT in the
///   mapping and FLAGGED in the report so a human decides.
///
/// The diff (added / removed / changed entities and fields)
/// is computed against the existing document and returned
/// alongside, as data and as text lines.
/// </summary>
public static class SchemaRefresh
{
    public static (EntitySchemaDocument Merged, RefreshReport Report) Merge(
        EntitySchemaDocument structureFromDb,
        EntitySchemaDocument existingDocument,
        EntityMapping mapping)
    {
        var addedEntities = new List<string>();
        var removedEntities = new List<string>();
        var addedFields = new List<string>();
        var removedFields = new List<string>();
        var changedFields = new List<string>();
        var flaggedOverrides = new List<string>();

        var existingByKey = existingDocument.Entities.ToDictionary(
            e => e.Key, StringComparer.OrdinalIgnoreCase);
        var structureKeys = new HashSet<string>(
            structureFromDb.Entities.Select(e => e.Key), StringComparer.OrdinalIgnoreCase);

        foreach (var entity in structureFromDb.Entities)
        {
            if (!existingByKey.TryGetValue(entity.Key, out var existing))
            {
                addedEntities.Add(entity.Key);
                continue;
            }
            var existingFields = existing.Fields.ToDictionary(
                f => f.Name, StringComparer.OrdinalIgnoreCase);
            var structureFieldNames = new HashSet<string>(
                entity.Fields.Select(f => f.Name), StringComparer.OrdinalIgnoreCase);
            foreach (var field in entity.Fields)
            {
                if (!existingFields.TryGetValue(field.Name, out var old))
                    addedFields.Add($"{entity.Key}.{field.Name}");
                else if (!string.Equals(old.Type, field.Type, StringComparison.OrdinalIgnoreCase)
                         || old.Required != field.Required
                         || old.IsKey != field.IsKey)
                    changedFields.Add(
                        $"{entity.Key}.{field.Name} ({old.Type}/{(old.Required ? "required" : "optional")}" +
                        $" -> {field.Type}/{(field.Required ? "required" : "optional")})");
            }
            foreach (var field in existing.Fields)
            {
                if (!structureFieldNames.Contains(field.Name))
                    removedFields.Add($"{entity.Key}.{field.Name}");
            }
        }
        foreach (var entity in existingDocument.Entities)
        {
            if (!structureKeys.Contains(entity.Key))
                removedEntities.Add(entity.Key);
        }

        // Overrides: kept always (the mapping document is not
        // modified here); flag the ones the new structure left
        // dangling or retyped.
        foreach (var over in mapping.Document.Overrides)
        {
            var entity = structureFromDb.Find(over.Entity);
            var field = entity?.FindField(over.Field);
            if (entity is null)
                flaggedOverrides.Add($"{over.Entity}.{over.Field}: entity no longer in the structure; override kept");
            else if (field is null)
                flaggedOverrides.Add($"{over.Entity}.{over.Field}: field no longer in the structure; override kept");
            else if (over.Type is not null
                     && !string.Equals(over.Type, field.Type, StringComparison.OrdinalIgnoreCase))
                flaggedOverrides.Add(
                    $"{over.Entity}.{over.Field}: override pins type '{over.Type}' but the structure now reads '{field.Type}'; override kept");
        }

        var report = new RefreshReport(
            addedEntities, removedEntities, addedFields,
            removedFields, changedFields, flaggedOverrides);
        return (structureFromDb, report);
    }
}
