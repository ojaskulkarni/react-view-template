using ReactTemplate.Support;

namespace ReactTemplate.Agent;

/// <summary>One field of an entity, as the contract declares it.</summary>
public sealed record AgentField(
    string Name,
    string Label,
    string Type,
    bool Required,
    bool Writable,
    string? Relation = null,
    string[]? Values = null);

/// <summary>
/// One entity of the agent contract: the manifest key/title, the
/// singular name used in result shapes, its fields, the roles that
/// may update it (entity-level access for the Ask gate), and its
/// manifest relations.
/// </summary>
public sealed record AgentEntity(
    string Key,
    string Title,
    string Singular,
    string Plural,
    AgentField[] Fields,
    string[] UpdatableBy,
    PanelRelation[] Relations);

/// <summary>One contract operation (search/open/save/delete of one entity).</summary>
public sealed record AgentOperation(
    string Name,
    string EntityKey,
    string Kind,
    bool Write,
    string Description,
    (string Name, string Type, bool Required)[] Parameters,
    object Example);

/// <summary>
/// The agent contract declaration — the operations and entities the
/// Ask tools, the system prompt, and GET /Agent/Contract are ALL
/// built from, so the three can never drift apart. Entities derive
/// from <see cref="PanelManifest"/> (the same declaration that
/// drives the launcher's dynamic section): add an entity to the
/// manifest + this table and it appears in the contract, the Ask
/// tool surface, and the menu together.
///
/// Field metadata is declared here (not in the manifest) because
/// the manifest stays lean by design — it carries URLs and
/// relations only, never field lists (100-field entities must not
/// inflate it). This mirrors the Dashboard Template's contract
/// approach: the declaration IS the documentation.
/// </summary>
public static class AgentContract
{
    public static IReadOnlyList<AgentEntity> Entities { get; } = BuildEntities();

    public static IReadOnlyList<AgentOperation> Operations { get; } = BuildOperations();

    public static AgentEntity? FindEntity(string key) =>
        Entities.FirstOrDefault(e => e.Key == key);

    public static AgentOperation? FindOperation(string name) =>
        Operations.FirstOrDefault(o => string.Equals(o.Name, name, StringComparison.OrdinalIgnoreCase));

    private static PanelEntity Manifest(string key) =>
        PanelManifest.Find(key) ?? throw new InvalidOperationException($"Manifest entity '{key}' is missing.");

    private static IReadOnlyList<AgentEntity> BuildEntities()
    {
        // updatableBy follows the shell's agent rules (src/agent/
        // contract.ts): only the admin role may write.
        string[] adminOnly = { "admin" };
        return new[]
        {
            new AgentEntity("contacts", Manifest("contacts").Title, "contact", "contacts",
                new[]
                {
                    new AgentField("id", "Id", "number", false, false),
                    new AgentField("name", "Name", "string", true, true),
                    new AgentField("email", "Email", "string", true, true),
                    new AgentField("phone", "Phone", "string", false, true),
                    new AgentField("company", "Company", "string", false, true),
                },
                adminOnly, Manifest("contacts").Relations),
            new AgentEntity("businesses", Manifest("businesses").Title, "business", "businesses",
                new[]
                {
                    new AgentField("id", "Id", "number", false, false),
                    new AgentField("name", "Name", "string", true, true),
                },
                adminOnly, Manifest("businesses").Relations),
            new AgentEntity("users", Manifest("users").Title, "user", "users",
                new[]
                {
                    new AgentField("id", "Id", "number", false, false),
                    new AgentField("name", "Name", "string", true, true),
                    new AgentField("role", "Role", "string", true, true, Values: new[] { "admin", "regular", "contact" }),
                    new AgentField("contactId", "Represents contact", "number", false, true, Relation: "contacts"),
                },
                adminOnly, Manifest("users").Relations),
            new AgentEntity("periods", Manifest("periods").Title, "period", "periods",
                new[]
                {
                    new AgentField("id", "Id", "number", false, false),
                    new AgentField("businessId", "Business", "number", true, true, Relation: "businesses"),
                    new AgentField("label", "Label", "string", true, true),
                    new AgentField("status", "Status", "string", true, true, Values: new[] { "pending", "upcoming", "complete" }),
                    new AgentField("startsOn", "Starts", "date", false, true),
                    new AgentField("endsOn", "Ends", "date", false, true),
                },
                adminOnly, Manifest("periods").Relations),
            // Phase 3 (Dec 24, 2026) — NEW entities: the
            // schema-forms over public.entries /
            // public.payment_records. Fields mirror the form
            // view models (the slim forms); the records' other
            // columns are read-only through the dispatcher
            // shapes, never writable here.
            new AgentEntity("entries", Manifest("entries").Title, "entry", "entries",
                new[]
                {
                    new AgentField("id", "Id", "number", false, false),
                    new AgentField("periodId", "Period", "string", true, true),
                    new AgentField("accountId", "Account", "string", false, true),
                    new AgentField("entryDate", "Date", "string", true, true),
                    new AgentField("item", "Item", "string", true, true),
                    new AgentField("forecast", "Forecast", "number", true, true),
                    new AgentField("adjustment", "Adjustment", "number", true, true),
                    new AgentField("status", "Status", "string", true, true),
                    new AgentField("paidDate", "Paid", "date", false, true),
                    new AgentField("note", "Note", "string", false, true),
                },
                adminOnly, Manifest("entries").Relations),
            new AgentEntity("paymentRecords", Manifest("paymentRecords").Title, "payment record", "payment records",
                new[]
                {
                    new AgentField("id", "Id", "number", false, false),
                    new AgentField("kind", "Kind", "string", true, true),
                    new AgentField("part", "Part", "string", true, true),
                    new AgentField("periodId", "Period", "string", false, true),
                    new AgentField("item", "Item", "string", true, true),
                    new AgentField("accountId", "Account", "string", false, true),
                    new AgentField("amount", "Amount", "number", true, true),
                    new AgentField("paidDate", "Paid", "date", true, true),
                },
                adminOnly, Manifest("paymentRecords").Relations),
        };
    }

    private static IReadOnlyList<AgentOperation> BuildOperations()
    {
        // The contacts operations keep the ORIGINAL contract wording
        // and examples verbatim (they shipped with the POC); the
        // other entities use the generalized templates.
        var contactsText = new Dictionary<string, (string Description, object Example)>
        {
            ["search"] = ("Find contacts by lookup text (name, email, phone, or company, case-insensitive substring). An omitted or blank q returns every contact, in name order.",
                new { operation = "contacts.search", parameters = new { q = "harbor" } }),
            ["open"] = ("Read one contact as the edit form would show it. Omit id (or pass null) for the blank form a new contact starts from.",
                new { operation = "contacts.open", parameters = new { id = 3 } }),
            ["save"] = ("Add a contact (no id, or id 0) or modify the contact with the given id. The same validation the edit form applies. Returns the saved record.",
                new { operation = "contacts.save", parameters = new { name = "Robin Fox", email = "robin.fox@example.com", phone = "(555) 010-1111", company = "Bluefin Labs" } }),
            ["delete"] = ("Delete the contact with the given id.",
                new { operation = "contacts.delete", parameters = new { id = 7 } }),
        };

        var ops = new List<AgentOperation>();
        foreach (var e in Entities)
        {
            var writable = e.Fields.Where(f => f.Writable).ToArray();
            var exact = e.Key == "contacts" ? contactsText : null;
            (string Description, object Example)? Text(string kind) =>
                exact is not null && exact.TryGetValue(kind, out var v) ? v : null;
            ops.Add(new AgentOperation($"{e.Key}.search", e.Key, "search", false,
                Text("search")?.Description ?? $"Find {e.Plural} by lookup text (case-insensitive substring over the text fields). An omitted or blank q returns every {e.Singular}, in display order.",
                new[] { ("q", "string", false) },
                Text("search")?.Example ?? new { operation = $"{e.Key}.search", parameters = new { q = "" } }));
            ops.Add(new AgentOperation($"{e.Key}.open", e.Key, "open", false,
                Text("open")?.Description ?? $"Read one {e.Singular} as the edit form would show it. Omit id (or pass null) for the blank form a new {e.Singular} starts from.",
                new[] { ("id", "number", false) },
                Text("open")?.Example ?? new { operation = $"{e.Key}.open", parameters = new { id = 1 } }));
            var saveParams = new List<(string, string, bool)> { ("id", "number", false) };
            saveParams.AddRange(writable.Select(f => (f.Name, f.Type, f.Required)));
            ops.Add(new AgentOperation($"{e.Key}.save", e.Key, "save", true,
                Text("save")?.Description ?? $"Add a {e.Singular} (no id, or id 0) or modify the {e.Singular} with the given id. The same validation the edit form applies. Returns the saved record.",
                saveParams.ToArray(),
                Text("save")?.Example ?? new { operation = $"{e.Key}.save", parameters = new { } }));
            ops.Add(new AgentOperation($"{e.Key}.delete", e.Key, "delete", true,
                Text("delete")?.Description ?? $"Delete the {e.Singular} with the given id.",
                new[] { ("id", "number", true) },
                Text("delete")?.Example ?? new { operation = $"{e.Key}.delete", parameters = new { id = 1 } }));
        }
        return ops;
    }

    /// <summary>The entities array for GET /Agent/Contract (the
    /// original single-entity shape, generalized to all four).</summary>
    public static object EntitiesJson() => Entities.Select(e => new
    {
        key = e.Key,
        name = e.Singular,
        title = e.Title,
        updatableBy = e.UpdatableBy,
        fields = e.Fields.Select(f => new
        {
            name = f.Name,
            label = f.Label,
            type = f.Type,
            required = f.Required,
            writable = f.Writable,
            relation = f.Relation,
            values = f.Values,
        }).ToArray(),
        relations = e.Relations.Select(r => new { field = r.Field, entity = r.Entity, label = r.Label }).ToArray(),
    }).ToArray();

    /// <summary>One operation's contract JSON shape.</summary>
    public static object OperationJson(AgentOperation op) => new
    {
        name = op.Name,
        write = op.Write,
        description = op.Description,
        parameters = op.Parameters.ToDictionary(
            p => p.Name,
            p => (object)new { type = p.Type, required = p.Required }),
        example = op.Example,
    };
}
