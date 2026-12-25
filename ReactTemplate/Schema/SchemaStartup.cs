namespace ReactTemplate.Schema;

/// <summary>
/// The schema refresh startup service (Dec 24, 2026) — NEW
/// file, Phase 3. A hosted service that refreshes the entity
/// document from the live database ONCE at startup — but ONLY
/// when configuration Schema:RefreshOnStartup is true. The
/// default is FALSE (safe default): with it off, this service
/// does nothing and the checked-in Schema/entity-schema.json
/// on disk is the served document.
///
/// When on: introspect (SchemaIntrospector), merge over the
/// stored document (SchemaRefresh — structure wins, mapping
/// overrides preserved and flagged, never dropped), write the
/// merged document back through SchemaStore, and log COUNTS
/// ONLY to the console (entities / fields changed, overrides
/// flagged) — never the connection string, never row data. A
/// failed refresh (database unreachable, …) is logged and
/// swallowed: the app keeps serving the on-disk document
/// rather than failing to start over a schema file.
///
/// This on/off switch + the Schema:EntityJsonPath /
/// Schema:MappingJsonPath paths are the config-driven
/// specifics mechanism for this round (SPEC rule — implemented
/// fresh, noted in EntityMapping.cs as directed).
/// </summary>
public sealed class SchemaStartup(
    IConfiguration configuration,
    SchemaStore store,
    SchemaIntrospector introspector) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        var enabled = configuration.GetValue("Schema:RefreshOnStartup", false);
        if (!enabled)
        {
            Console.WriteLine("Schema refresh on startup: disabled (Schema:RefreshOnStartup is not true); serving the stored entity document.");
            return;
        }

        try
        {
            var structure = await introspector.IntrospectAsync(cancellationToken);
            var (merged, report) = SchemaRefresh.Merge(structure, store.CurrentDocument, store.CurrentMapping);
            store.SaveDocument(merged);
            Console.WriteLine(
                "Schema refresh on startup: " +
                $"{merged.Entities.Count} entities; " +
                $"+{report.AddedEntities.Count} entities, -{report.RemovedEntities.Count} entities, " +
                $"+{report.AddedFields.Count} fields, -{report.RemovedFields.Count} fields, " +
                $"~{report.ChangedFields.Count} fields, {report.FlaggedOverrides.Count} override(s) flagged.");
            foreach (var line in report.Lines())
                Console.WriteLine($"  schema: {line}");
        }
        catch (Exception ex)
        {
            Console.WriteLine($"Schema refresh on startup failed ({ex.GetType().Name}); serving the stored entity document.");
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
