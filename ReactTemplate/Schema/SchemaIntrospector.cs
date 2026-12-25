using Microsoft.EntityFrameworkCore;
using Npgsql;
using ReactTemplate.Data;

namespace ReactTemplate.Schema;

/// <summary>One information_schema.columns row, as the builder
/// consumes it (Dec 24, 2026) — NEW, Phase 3.</summary>
public sealed record SchemaColumnRow(
    string Schema, string Table, string Column, string DataType, string? UdtName, bool IsNullable, int Ordinal,
    bool HasDefault = false);

/// <summary>One primary-key column row.</summary>
public sealed record SchemaKeyRow(string Schema, string Table, string Column);

/// <summary>One foreign-key column row: the column, and the
/// table/column it references.</summary>
public sealed record SchemaForeignKeyRow(
    string Schema, string Table, string Column,
    string ReferencedSchema, string ReferencedTable, string ReferencedColumn);

/// <summary>
/// The pure row→document builder (Dec 24, 2026) — NEW, Phase
/// 3. SchemaIntrospector feeds it the live information_schema
/// rows; tests-ef feeds it fixtures. All of the naming policy
/// lives here and nowhere else:
///
///   entity keys — rvt tables keep the template's keys
///   (contacts, businesses, users, periods, employees,
///   business_contacts → businessContacts, workflow_steps →
///   workflowSteps, workflow_history → workflowHistory);
///   public tables map entries → entry, payment_records →
///   paymentRecord, accounts → account, periods → payPeriod.
///   An unlisted table falls back to a camelCase key from its
///   snake_case name.
///
///   mvcEntity — contacts / businesses / users / periods map
///   to their same-named manifest keys, entry → "entries",
///   paymentRecord → "paymentRecords"; everything else null
///   (table-driven, no MVC form in this host).
///
///   required — seeded from nullability (NOT NULL ⇒ required);
///   the mapping layer may override it afterwards. DefinedBy
///   is null for every table-driven entity.
/// </summary>
public static class SchemaDocumentBuilder
{
    private static readonly Dictionary<string, string> RvtKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        ["contacts"] = "contacts",
        ["businesses"] = "businesses",
        ["users"] = "users",
        ["periods"] = "periods",
        ["employees"] = "employees",
        ["business_contacts"] = "businessContacts",
        ["workflow_steps"] = "workflowSteps",
        ["workflow_history"] = "workflowHistory",
    };

    private static readonly Dictionary<string, string> PublicKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        ["entries"] = "entry",
        ["payment_records"] = "paymentRecord",
        ["accounts"] = "account",
        ["periods"] = "payPeriod",
    };

    // The canonical entity order of the checked-in document:
    // rvt entities first (in template order), then public.
    private static readonly string[] CanonicalOrder =
    {
        "contacts", "businesses", "users", "periods", "employees",
        "businessContacts", "workflowSteps", "workflowHistory",
        "entry", "paymentRecord", "account", "payPeriod",
    };

    public static string EntityKey(string schema, string table)
    {
        var map = string.Equals(schema, "public", StringComparison.OrdinalIgnoreCase) ? PublicKeys : RvtKeys;
        return map.TryGetValue(table, out var key) ? key : CamelCase(table);
    }

    public static string? MvcEntity(string entityKey) => entityKey switch
    {
        "contacts" => "contacts",
        "businesses" => "businesses",
        "users" => "users",
        "periods" => "periods",
        "entry" => "entries",
        "paymentRecord" => "paymentRecords",
        _ => null,
    };

    public static EntitySchemaDocument Build(
        IReadOnlyList<SchemaColumnRow> columns,
        IReadOnlyList<SchemaKeyRow> primaryKeys,
        IReadOnlyList<SchemaForeignKeyRow> foreignKeys)
    {
        var keySet = primaryKeys
            .Select(k => (k.Schema, k.Table, k.Column))
            .ToHashSet();

        var entities = new List<SchemaEntity>();
        foreach (var tableGroup in columns.GroupBy(c => (c.Schema, c.Table)))
        {
            var (schema, table) = tableGroup.Key;
            var key = EntityKey(schema, table);
            var tableKeys = primaryKeys
                .Where(k => k.Schema == schema && k.Table == table)
                .Select(k => k.Column)
                .ToList();
            var entity = new SchemaEntity
            {
                Key = key,
                Title = TitleFromKey(key),
                Schema = schema,
                Table = table,
                MasterKey = tableKeys.FirstOrDefault(),
                MvcEntity = MvcEntity(key),
                DefinedBy = null,
            };
            foreach (var column in tableGroup.OrderBy(c => c.Ordinal))
            {
                entity.Fields.Add(new SchemaField
                {
                    Name = column.Column,
                    Type = ColumnType(column),
                    Required = !column.IsNullable,
                    IsKey = keySet.Contains((schema, table, column.Column)),
                    HasDefault = column.HasDefault,
                });
            }
            foreach (var fk in foreignKeys.Where(f => f.Schema == schema && f.Table == table))
            {
                entity.Relations.Add(new SchemaRelation
                {
                    Field = fk.Column,
                    ReferencesEntity = EntityKey(fk.ReferencedSchema, fk.ReferencedTable),
                    ReferencesField = fk.ReferencedColumn,
                });
            }
            entities.Add(entity);
        }

        entities.Sort((a, b) =>
        {
            var byOrder = OrderOf(a.Key).CompareTo(OrderOf(b.Key));
            return byOrder != 0 ? byOrder : string.Compare(a.Key, b.Key, StringComparison.Ordinal);
        });
        return new EntitySchemaDocument { Version = 1, Source = "ef-introspection", Entities = entities };
    }

    private static int OrderOf(string key)
    {
        var index = Array.IndexOf(CanonicalOrder, key);
        return index >= 0 ? index : CanonicalOrder.Length;
    }

    /// <summary>information_schema reports array columns as
    /// data_type "ARRAY" with the element type in udt_name
    /// ("_text"); the document's convention is "text[]".</summary>
    private static string ColumnType(SchemaColumnRow column)
    {
        if (string.Equals(column.DataType, "ARRAY", StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrEmpty(column.UdtName))
        {
            var element = column.UdtName.TrimStart('_');
            return element + "[]";
        }
        return column.DataType;
    }

    private static string CamelCase(string snake)
    {
        var parts = snake.Split('_', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 0) return snake;
        return parts[0] + string.Concat(parts.Skip(1).Select(p =>
            char.ToUpperInvariant(p[0]) + p[1..]));
    }

    private static string TitleFromKey(string key)
    {
        // businessContacts → "Business Contacts"; payPeriod →
        // "Pay Period"; entry → "Entry".
        var words = new List<string>();
        var word = "";
        foreach (var ch in key)
        {
            if (char.IsUpper(ch) && word.Length > 0)
            {
                words.Add(word);
                word = "";
            }
            word += ch;
        }
        if (word.Length > 0) words.Add(word);
        return string.Join(" ", words.Select(w =>
            w.Length == 0 ? w : char.ToUpperInvariant(w[0]) + w[1..]));
    }
}

/// <summary>
/// The EF→entity-JSON introspector (Dec 24, 2026) — NEW file,
/// Phase 3: the PRIMARY schema route. It reads the live
/// database's information_schema (columns + primary keys +
/// foreign keys, schemas "rvt" and "public") over Npgsql —
/// the assembly arrives with the existing EF provider package;
/// no package was added — and builds the entity document
/// through the pure SchemaDocumentBuilder. The connection
/// string comes only from configuration (the caller passes
/// the configured PanelDb string, or a context factory to
/// read it from); the value is never written to any file or
/// log by this code.
///
/// One gap is structural, not a read failure: rvt.periods is
/// defined by the EF model and may not exist as a live table.
/// When the live read has no rvt periods entity, the EF-model
/// definition (the same fields the EF model declares in
/// Data/PanelDbContext.cs) is appended with DefinedBy
/// "ef-model" — exactly as the checked-in entity-schema.json
/// carries it.
/// </summary>
public sealed class SchemaIntrospector
{
    private readonly string _connectionString;

    public SchemaIntrospector(string connectionString) => _connectionString = connectionString;

    public SchemaIntrospector(IDbContextFactory<PanelDbContext> factory)
        : this(factory.CreateDbContext().Database.GetConnectionString()
               ?? throw new InvalidOperationException("The PanelDbContext has no connection string."))
    {
    }

    /// <summary>Read the live schema and build the document.</summary>
    public async Task<EntitySchemaDocument> IntrospectAsync(CancellationToken cancellationToken = default)
    {
        var columns = new List<SchemaColumnRow>();
        var primaryKeys = new List<SchemaKeyRow>();
        var foreignKeys = new List<SchemaForeignKeyRow>();

        await using var connection = new NpgsqlConnection(_connectionString);
        await connection.OpenAsync(cancellationToken);

        const string columnSql = """
            SELECT table_schema, table_name, column_name, data_type, udt_name,
                   (is_nullable = 'YES'), ordinal_position,
                   (column_default IS NOT NULL OR is_identity = 'YES' OR is_generated = 'ALWAYS')
            FROM information_schema.columns
            WHERE table_schema IN ('rvt', 'public')
            ORDER BY table_schema, table_name, ordinal_position
            """;
        await using (var command = new NpgsqlCommand(columnSql, connection))
        await using (var reader = await command.ExecuteReaderAsync(cancellationToken))
        {
            while (await reader.ReadAsync(cancellationToken))
            {
                columns.Add(new SchemaColumnRow(
                    reader.GetString(0), reader.GetString(1), reader.GetString(2),
                    reader.GetString(3), reader.IsDBNull(4) ? null : reader.GetString(4),
                    reader.GetBoolean(5), reader.GetInt32(6), reader.GetBoolean(7)));
            }
        }

        const string pkSql = """
            SELECT kcu.table_schema, kcu.table_name, kcu.column_name
            FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu
              ON kcu.constraint_schema = tc.constraint_schema
             AND kcu.constraint_name = tc.constraint_name
            WHERE tc.constraint_type = 'PRIMARY KEY'
              AND kcu.table_schema IN ('rvt', 'public')
            ORDER BY kcu.table_schema, kcu.table_name, kcu.ordinal_position
            """;
        await using (var command = new NpgsqlCommand(pkSql, connection))
        await using (var reader = await command.ExecuteReaderAsync(cancellationToken))
        {
            while (await reader.ReadAsync(cancellationToken))
                primaryKeys.Add(new SchemaKeyRow(reader.GetString(0), reader.GetString(1), reader.GetString(2)));
        }

        const string fkSql = """
            SELECT kcu.table_schema, kcu.table_name, kcu.column_name,
                   ccu.table_schema, ccu.table_name, ccu.column_name
            FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu
              ON kcu.constraint_schema = tc.constraint_schema
             AND kcu.constraint_name = tc.constraint_name
            JOIN information_schema.constraint_column_usage ccu
              ON ccu.constraint_schema = tc.constraint_schema
             AND ccu.constraint_name = tc.constraint_name
            WHERE tc.constraint_type = 'FOREIGN KEY'
              AND kcu.table_schema IN ('rvt', 'public')
            """;
        await using (var command = new NpgsqlCommand(fkSql, connection))
        await using (var reader = await command.ExecuteReaderAsync(cancellationToken))
        {
            while (await reader.ReadAsync(cancellationToken))
            {
                foreignKeys.Add(new SchemaForeignKeyRow(
                    reader.GetString(0), reader.GetString(1), reader.GetString(2),
                    reader.GetString(3), reader.GetString(4), reader.GetString(5)));
            }
        }

        var document = SchemaDocumentBuilder.Build(columns, primaryKeys, foreignKeys);
        if (document.Find("periods") is null)
            document.Entities.Insert(PeriodsInsertIndex(document), EfModelPeriods());
        return document;
    }

    private static int PeriodsInsertIndex(EntitySchemaDocument document)
    {
        // Keep the canonical order: periods sits after users.
        var users = document.Entities.FindIndex(e => e.Key == "users");
        return users >= 0 ? users + 1 : document.Entities.Count;
    }

    /// <summary>The EF-model definition of rvt.periods (the
    /// PeriodRow mapping in Data/PanelDbContext.cs), used when
    /// the table is absent from the live read — the same
    /// definition the checked-in entity-schema.json carries,
    /// with DefinedBy "ef-model".</summary>
    public static SchemaEntity EfModelPeriods() => new()
    {
        Key = "periods",
        Title = "Periods",
        Schema = "rvt",
        Table = "periods",
        MasterKey = "id",
        MvcEntity = "periods",
        DefinedBy = "ef-model",
        Fields = new List<SchemaField>
        {
            new() { Name = "id", Type = "bigint", Required = true, IsKey = true },
            new() { Name = "business_id", Type = "bigint", Required = true },
            new() { Name = "label", Type = "text", Required = true },
            new() { Name = "status", Type = "text", Required = true },
            new() { Name = "starts_on", Type = "date", Required = false },
            new() { Name = "ends_on", Type = "date", Required = false },
        },
        Relations = new List<SchemaRelation>
        {
            new() { Field = "business_id", ReferencesEntity = "businesses", ReferencesField = "id" },
        },
    };
}
