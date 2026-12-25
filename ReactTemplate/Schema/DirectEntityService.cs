using System.Globalization;
using System.Text.Json;
using Npgsql;
using ReactTemplate.Support;

namespace ReactTemplate.Schema;

/// <summary>
/// The direct entity data service (Dec 24, 2026) — NEW file,
/// Phase 3: the data surface behind SchemaController's
/// /Schema/Data endpoints. It reads and writes ANY entity of
/// the loaded entity document straight against its table —
/// the master-detail / direct-entity route for entities that
/// have no MVC form pair (and a uniform route for those that
/// do).
///
/// STRICT ALLOWLISTING, by construction: table and column
/// identifiers come ONLY from the loaded entity document
/// (SchemaStore) — a request can name an entity key and field
/// names, but the SQL is built from the document's own
/// spellings, never from request text — and every VALUE is
/// always a bound parameter, never interpolated. Identifiers
/// are double-quoted (with embedded quotes doubled). Result
/// rows are JSON-ready dictionaries keyed by column name:
/// numbers stay numbers, dates/timestamps become ISO strings.
///
/// The connection string is the configured PanelDb string,
/// handed in by Program.cs from configuration — the same rule
/// as the EF layer: the value lives only in configuration,
/// never in this repo or a log.
/// </summary>
public sealed class DirectEntityService(SchemaStore store, string connectionString)
{
    /// <summary>Rows of the entity, optionally filtered to
    /// masterField = masterValue. NO record cap (Dec 24, 2026
    /// correction): an absent take returns every matching row;
    /// an explicit positive take adds a LIMIT as given. Throws
    /// ArgumentException for an unknown entity or filter field.</summary>
    public async Task<List<Dictionary<string, object?>>> GetRowsAsync(
        string entityKey, string? masterField, string? masterValue, int? take,
        CancellationToken cancellationToken = default)
    {
        var entity = RequireEntity(entityKey);
        var sql = $"SELECT {ColumnList(entity)} FROM {TableName(entity)}";
        var parameters = new List<NpgsqlParameter>();
        if (!string.IsNullOrWhiteSpace(masterField))
        {
            var field = RequireField(entity, masterField);
            sql += $" WHERE {Quote(field.Name)} = @filter";
            parameters.Add(new NpgsqlParameter("filter", ConvertTextValue(field, masterValue ?? "")));
        }
        if (entity.MasterKey is not null && entity.FindField(entity.MasterKey) is { } keyField)
            sql += $" ORDER BY {Quote(keyField.Name)}";
        if (take is > 0)
        {
            sql += " LIMIT @take";
            parameters.Add(new NpgsqlParameter("take", take.Value));
        }

        var rows = new List<Dictionary<string, object?>>();
        await using var connection = await OpenAsync(cancellationToken);
        await using var command = new NpgsqlCommand(sql, connection);
        command.Parameters.AddRange(parameters.ToArray());
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
            rows.Add(ReadRow(reader));
        return rows;
    }

    /// <summary>Insert one row from the body's fields (writable
    /// = the document's non-key, non-generated columns present
    /// in the body; a single key named "id" is generated and
    /// returned via RETURNING; any other key must be in the
    /// body — SchemaController checks that before calling).
    /// Returns the inserted row including its key.</summary>
    public async Task<Dictionary<string, object?>?> InsertAsync(
        string entityKey, IReadOnlyDictionary<string, JsonElement> body,
        CancellationToken cancellationToken = default)
    {
        var entity = RequireEntity(entityKey);
        var generatedKey = GeneratedKey(entity);
        var columns = entity.Fields
            .Where(f => !ReferenceEquals(f, generatedKey) && FindInBody(body, f.Name) is not null)
            .ToList();

        string sql;
        var parameters = new List<NpgsqlParameter>();
        if (columns.Count == 0)
        {
            sql = $"INSERT INTO {TableName(entity)} DEFAULT VALUES RETURNING *";
        }
        else
        {
            var names = new List<string>();
            var slots = new List<string>();
            for (var i = 0; i < columns.Count; i++)
            {
                names.Add(Quote(columns[i].Name));
                slots.Add($"@p{i}");
                parameters.Add(new NpgsqlParameter($"p{i}", ConvertJsonValue(columns[i], FindInBody(body, columns[i].Name)!.Value)));
            }
            sql = $"INSERT INTO {TableName(entity)} ({string.Join(", ", names)}) VALUES ({string.Join(", ", slots)}) RETURNING *";
        }
        var inserted = await ExecuteSingleRowAsync(sql, parameters, cancellationToken);
        if (inserted is not null) PanelChangeHub.NotifyChanged(entityKey);
        return inserted;
    }

    /// <summary>Update the row whose master key equals
    /// <paramref name="key"/>, setting the body's non-key
    /// fields. Returns the updated row, or null when no such
    /// row exists (the controller answers 404).</summary>
    public async Task<Dictionary<string, object?>?> UpdateAsync(
        string entityKey, string key, IReadOnlyDictionary<string, JsonElement> body,
        CancellationToken cancellationToken = default)
    {
        var entity = RequireEntity(entityKey);
        var keyField = entity.MasterKey is null ? null : entity.FindField(entity.MasterKey);
        if (keyField is null)
            throw new ArgumentException($"Entity '{entityKey}' has no master key.");
        var setFields = entity.Fields
            .Where(f => !f.IsKey && FindInBody(body, f.Name) is not null)
            .ToList();
        if (setFields.Count == 0)
        {
            var rows = await GetRowsAsync(entityKey, keyField.Name, key, 1, cancellationToken);
            return rows.FirstOrDefault();
        }

        var parameters = new List<NpgsqlParameter>();
        var sets = new List<string>();
        for (var i = 0; i < setFields.Count; i++)
        {
            sets.Add($"{Quote(setFields[i].Name)} = @p{i}");
            parameters.Add(new NpgsqlParameter($"p{i}", ConvertJsonValue(setFields[i], FindInBody(body, setFields[i].Name)!.Value)));
        }
        parameters.Add(new NpgsqlParameter("key", ConvertTextValue(keyField, key)));
        var sql = $"UPDATE {TableName(entity)} SET {string.Join(", ", sets)} WHERE {Quote(keyField.Name)} = @key RETURNING *";
        var updated = await ExecuteSingleRowAsync(sql, parameters, cancellationToken);
        if (updated is not null) PanelChangeHub.NotifyChanged(entityKey);
        return updated;
    }

    // ------------------------------------------------------------ helpers

    private async Task<Dictionary<string, object?>?> ExecuteSingleRowAsync(
        string sql, List<NpgsqlParameter> parameters, CancellationToken cancellationToken)
    {
        await using var connection = await OpenAsync(cancellationToken);
        await using var command = new NpgsqlCommand(sql, connection);
        command.Parameters.AddRange(parameters.ToArray());
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        return await reader.ReadAsync(cancellationToken) ? ReadRow(reader) : null;
    }

    private async Task<NpgsqlConnection> OpenAsync(CancellationToken cancellationToken)
    {
        var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(cancellationToken);
        return connection;
    }

    private SchemaEntity RequireEntity(string entityKey) =>
        store.CurrentDocument.Find(entityKey)
        ?? throw new ArgumentException($"Unknown entity '{entityKey}'.");

    private static SchemaField RequireField(SchemaEntity entity, string fieldName) =>
        entity.FindField(fieldName)
        ?? throw new ArgumentException($"Entity '{entity.Key}' has no field '{fieldName}'.");

    /// <summary>The generated key: a single key field named
    /// "id" of a numeric type — the identity columns. Text keys
    /// are NOT generated (the caller must supply them).</summary>
    public static SchemaField? GeneratedKey(SchemaEntity entity)
    {
        var keys = entity.Fields.Where(f => f.IsKey).ToList();
        if (keys.Count != 1) return null;
        var key = keys[0];
        return string.Equals(key.Name, "id", StringComparison.OrdinalIgnoreCase)
               && key.Type is "bigint" or "integer" or "smallint"
            ? key
            : null;
    }

    private static JsonElement? FindInBody(IReadOnlyDictionary<string, JsonElement> body, string fieldName)
    {
        foreach (var (name, value) in body)
            if (string.Equals(name, fieldName, StringComparison.OrdinalIgnoreCase))
                return value;
        return null;
    }

    private static string TableName(SchemaEntity entity) => $"{Quote(entity.Schema)}.{Quote(entity.Table)}";

    private static string ColumnList(SchemaEntity entity) =>
        string.Join(", ", entity.Fields.Select(f => Quote(f.Name)));

    private static string Quote(string identifier) => "\"" + identifier.Replace("\"", "\"\"") + "\"";

    /// <summary>A query-string / route value converted to the
    /// field's type for a parameter comparison.</summary>
    private static object ConvertTextValue(SchemaField field, string value) => field.Type switch
    {
        "bigint" or "integer" or "smallint" when long.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var l) => l,
        "numeric" or "real" or "double precision" when decimal.TryParse(value, NumberStyles.Number, CultureInfo.InvariantCulture, out var d) => d,
        "boolean" when bool.TryParse(value, out var b) => b,
        "date" when DateOnly.TryParse(value, CultureInfo.InvariantCulture, out var day) => day,
        _ => value,
    };

    /// <summary>A JSON body value converted to the field's
    /// column type for a parameter. Null stays SQL NULL.</summary>
    private static object ConvertJsonValue(SchemaField field, JsonElement value)
    {
        if (value.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
            return DBNull.Value;
        try
        {
            return field.Type switch
            {
                "bigint" or "integer" or "smallint" => value.ValueKind == JsonValueKind.Number
                    ? value.GetInt64()
                    : long.Parse(value.GetString() ?? "", CultureInfo.InvariantCulture),
                "numeric" or "real" or "double precision" => value.ValueKind == JsonValueKind.Number
                    ? value.GetDecimal()
                    : decimal.Parse(value.GetString() ?? "", CultureInfo.InvariantCulture),
                "boolean" => value.ValueKind is JsonValueKind.True or JsonValueKind.False
                    ? value.GetBoolean()
                    : bool.Parse(value.GetString() ?? ""),
                "date" => DateOnly.Parse(value.GetString() ?? "", CultureInfo.InvariantCulture),
                "timestamp with time zone" => DateTimeOffset.Parse(value.GetString() ?? "", CultureInfo.InvariantCulture),
                "timestamp without time zone" => DateTime.Parse(value.GetString() ?? "", CultureInfo.InvariantCulture),
                "text[]" when value.ValueKind == JsonValueKind.Array =>
                    value.EnumerateArray().Select(e => e.GetString() ?? "").ToArray(),
                _ => value.ValueKind == JsonValueKind.String ? value.GetString() ?? "" : value.GetRawText(),
            };
        }
        catch (Exception ex) when (ex is FormatException or InvalidOperationException)
        {
            throw new ArgumentException($"Value for '{field.Name}' does not fit type {field.Type}.");
        }
    }

    /// <summary>One reader row as a JSON-ready dictionary:
    /// numbers/booleans/text pass through as CLR values (the
    /// JSON serializer renders them natively); dates and
    /// timestamps become ISO strings.</summary>
    private static Dictionary<string, object?> ReadRow(NpgsqlDataReader reader)
    {
        var row = new Dictionary<string, object?>();
        for (var i = 0; i < reader.FieldCount; i++)
        {
            var value = reader.IsDBNull(i) ? null : reader.GetValue(i);
            row[reader.GetName(i)] = value switch
            {
                null => null,
                DateOnly d => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                DateTime dt => dt.ToString("o", CultureInfo.InvariantCulture),
                DateTimeOffset dto => dto.ToString("o", CultureInfo.InvariantCulture),
                byte[] bytes => Convert.ToBase64String(bytes),
                _ => value,
            };
        }
        return row;
    }
}
