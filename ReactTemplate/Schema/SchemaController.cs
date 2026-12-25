using System.Text.Json;
using Microsoft.AspNetCore.Mvc;

namespace ReactTemplate.Schema;

/// <summary>
/// The schema data surface (Dec 24, 2026) — NEW controller,
/// Phase 3. Three routes over the entity document + the
/// direct entity service:
///
///   GET  /Schema/Entities — the current entity JSON
///        document (SchemaStore's: the refreshed document when
///        a startup refresh ran, else the checked-in file —
///        the fallback-for-shape).
///   GET  /Schema/Data/{entityKey}?masterField=&amp;masterValue=&amp;take=
///        — rows of that entity, optionally filtered to one
///        master field value (the master-detail route), limited
///        by PanelRequest.RecordLimit.
///   POST /Schema/Data/{entityKey} — validate a JSON record
///        through the mapping layer and insert it; the
///        inserted row (key included) comes back.
///   PUT  /Schema/Data/{entityKey}/{key} — validate and update
///        the row by its master key; 404 when absent.
///
/// Validation is EntityMapping.ValidateRecord (required flags
/// seeded from nullability, mapping overrides on top). One
/// adjustment, by construction: a GENERATED key (a single key
/// named "id" — the identity columns) is never required from
/// the caller; the database assigns it and RETURNING brings
/// it back. For text-key entities the key IS required in the
/// body, and ValidateRecord says so (key columns are NOT
/// NULL, so they seed as required).
///
/// Auth: this is a data surface like /Agent and /Panels — the
/// fallback policy already requires a signed-in user, and
/// PanelHostAuth's OnRedirectToLogin answers 401 for /Schema
/// instead of redirecting (see Auth/PanelHostAuth.cs).
/// </summary>
[Route("Schema")]
public class SchemaController(SchemaStore store, DirectEntityService data) : ControllerBase
{
    /// <summary>The current entity JSON document, serialized
    /// with the schema JSON options so its shape matches the
    /// checked-in file exactly.</summary>
    [HttpGet("Entities")]
    public IActionResult Entities() =>
        Content(JsonSerializer.Serialize(store.CurrentDocument, SchemaJson.Options), "application/json");

    [HttpGet("Data/{entityKey}")]
    public async Task<IActionResult> GetData(
        string entityKey, string? masterField, string? masterValue, int? take,
        CancellationToken cancellationToken)
    {
        if (store.CurrentDocument.Find(entityKey) is null) return NotFound();
        try
        {
            var rows = await data.GetRowsAsync(entityKey, masterField, masterValue, take, cancellationToken);
            return Ok(new { entity = entityKey, count = rows.Count, rows });
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    [HttpPost("Data/{entityKey}")]
    public async Task<IActionResult> InsertData(
        string entityKey, [FromBody] JsonElement body, CancellationToken cancellationToken)
    {
        var entity = store.CurrentDocument.Find(entityKey);
        if (entity is null) return NotFound();
        if (body.ValueKind != JsonValueKind.Object)
            return BadRequest(new { error = "The body must be a JSON object of field → value." });

        var fields = BodyFields(body);
        var errors = store.CurrentMapping.ValidateRecord(entity, AsValues(fields));
        // A generated key is assigned by the database, never
        // required from the caller (see class remarks).
        if (DirectEntityService.GeneratedKey(entity) is { } generated)
            errors.Remove(generated.Name);
        if (errors.Count > 0)
            return BadRequest(new { error = "The record did not validate.", errors });

        try
        {
            var row = await data.InsertAsync(entityKey, fields, cancellationToken);
            return row is null ? StatusCode(500) : Created($"/Schema/Data/{entityKey}", row);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    [HttpPut("Data/{entityKey}/{key}")]
    public async Task<IActionResult> UpdateData(
        string entityKey, string key, [FromBody] JsonElement body, CancellationToken cancellationToken)
    {
        var entity = store.CurrentDocument.Find(entityKey);
        if (entity is null) return NotFound();
        if (body.ValueKind != JsonValueKind.Object)
            return BadRequest(new { error = "The body must be a JSON object of field → value." });

        var fields = BodyFields(body);
        // An update names only the fields it changes: validate
        // the supplied fields (a supplied required field may
        // not be blanked; supplied values are type-checked) —
        // absent fields keep their stored values, so their
        // required flags do not apply here.
        var errors = store.CurrentMapping.ValidateRecord(entity, AsValues(fields))
            .Where(kv => fields.ContainsKey(kv.Key))
            .ToDictionary(kv => kv.Key, kv => kv.Value);
        if (errors.Count > 0)
            return BadRequest(new { error = "The record did not validate.", errors });

        try
        {
            var row = await data.UpdateAsync(entityKey, key, fields, cancellationToken);
            return row is null ? NotFound() : Ok(row);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    private static Dictionary<string, JsonElement> BodyFields(JsonElement body)
    {
        var fields = new Dictionary<string, JsonElement>(StringComparer.OrdinalIgnoreCase);
        foreach (var property in body.EnumerateObject())
            fields[property.Name] = property.Value;
        return fields;
    }

    private static IReadOnlyDictionary<string, object?> AsValues(Dictionary<string, JsonElement> fields) =>
        fields.ToDictionary(kv => kv.Key, kv => (object?)kv.Value);
}
