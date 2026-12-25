using System.Text.Json;
using System.Text.RegularExpressions;

namespace ReactTemplate.Agent;

/// <summary>Deterministic panel ids, mirrored server-side
/// (Dec 25, 2026): the shell builds edit/master panel ids by
/// rule — mvc-core's mvcEditPanelId / mvcMasterPanelId for the
/// generic entities, mvc-contacts-core's POC ids for contacts —
/// and a directive that addresses a panel BY ID must use the
/// same strings. Pinned to the client builders
/// (ClientApp/src/panels/mvc-core.ts + mvc-contacts-core.ts);
/// the client executor also resolves by title, so a drift here
/// degrades to a named refusal, never a wrong panel.</summary>
public static class AskPanelIds
{
    public static string MasterPanelId(string entityKey) => $"view-mvc-{entityKey}";

    public static string EditPanelId(string entityKey, int recordId) =>
        entityKey == "contacts" ? $"mvc-contact-edit-{recordId}" : $"mvc-edit-{entityKey}-{recordId}";
}

/// <summary>
/// The open-panel-context update resolver (Dec 25, 2026, Ojas's
/// spec): a field-update prompt — "add phone 6145566086 to
/// Elena Brooks", "add phone 6144556 in edit contact", "set
/// company Harbor Books for Alex Morgan" — is resolved HERE,
/// deterministically, against the shell's open-panel context
/// and the contract data, BEFORE the prompt reaches the chat
/// client. It exists because the model's grammar alone got
/// this family wrong twice in live use: "add …" routed to the
/// CREATE form (the update's record ignored), and a 10-digit
/// phone number crashed the stub's id parse.
///
/// Resolution rules (the spec, in order):
///   1. A named record is matched against the OPEN PANELS
///      first (an edit panel whose title is the record's name),
///      then against the entity's records through the existing
///      search path (exact display-name match preferred over
///      substring matches).
///   2. An "in edit &lt;entity&gt;" prompt, or a bare field
///      update, targets the ACTIVE open edit panel (or the only
///      one open for that entity) — the change lands in the
///      panel that is already open; no new panel is spawned
///      for a record whose edit panel exists (the shell's
///      openers are focus-or-create by deterministic id, and
///      the openRecord directive this resolution emits rides
///      that same path).
///   3. No match, several matches, or no targetable panel →
///      a CLARIFICATION reply. An update prompt NEVER falls
///      through to a create form: creation is claimed only by
///      prompts that name no known field (the stub's
///      direct-object rule keeps the same discipline).
///
/// A resolved update returns the FULL save parameter set (the
/// record's current values with the one field replaced — the
/// dispatcher's save validates the whole form, so a partial
/// parameter set would blank the other fields); AskService
/// runs it through the standing confirmation gate and the
/// flagged-write dispatch path, and emits the panel directives
/// (open/focus the edit panel, prefill the field) that make
/// the change visible before it is confirmed.
///
/// Grammar (case-insensitive; field = a writable contract
/// field name or label; value = a quoted string or text up to
/// the separator; multi-word values are fine unquoted in the
/// "to/for/on" form):
///   add|set|update|change &lt;field&gt; &lt;value&gt; to|for|on &lt;record name&gt;
///   add|set|update|change &lt;field&gt; &lt;value&gt; in [the] [edit] &lt;entity&gt; [edit] [panel]
///   add|set|update|change &lt;field&gt; &lt;value&gt;      (the active edit panel is the target)
/// </summary>
public sealed partial class AskUpdateResolver(AgentDispatcher dispatcher)
{
    public abstract record Outcome;

    /// <summary>The prompt is not a field update this resolver
    /// claims — the chat client plans it as before.</summary>
    public sealed record NotClaimed : Outcome;

    /// <summary>The prompt IS a field update, but the target
    /// cannot be resolved to exactly one record/panel: the
    /// reply asks. No directives, no write, no create.</summary>
    public sealed record Clarify(string Reply) : Outcome;

    /// <summary>One record, one field, one value — resolved.
    /// SaveParameters carries the record's full current field
    /// set with the target field replaced, plus its id.</summary>
    public sealed record Planned(
        AgentEntity Entity,
        int RecordId,
        string RecordName,
        AgentField Field,
        string Value,
        Dictionary<string, object?> SaveParameters) : Outcome;

    public Outcome Resolve(string prompt, IReadOnlyList<AskPanelContext> panels)
    {
        var text = (prompt ?? "").Trim();

        // ---- "… in edit <entity>": the open edit panel is the target.
        var inEdit = InEditRegex().Match(text);
        if (inEdit.Success)
        {
            var entity = FindEntityByWord(inEdit.Groups["entity"].Value);
            if (entity is not null)
            {
                var fieldToken = inEdit.Groups["field"].Value;
                var value = Unquote(inEdit.Groups["value"].Value);
                var field = FindField(entity, fieldToken);
                if (field is null)
                {
                    return new Clarify(
                        $"The {entity.Title} form has no writable field named \"{fieldToken}\". " +
                        $"Writable fields: {string.Join(", ", entity.Fields.Where(f => f.Writable).Select(f => f.Name))}.");
                }
                var edits = panels
                    .Where(p => IsEditPanel(p) && p.RecordId is not null &&
                                string.Equals(p.EntityKey, entity.Key, StringComparison.OrdinalIgnoreCase))
                    .ToList();
                var target = edits.FirstOrDefault(p => p.Active) ?? (edits.Count == 1 ? edits[0] : null);
                if (target is null)
                {
                    return new Clarify(edits.Count > 1
                        ? $"More than one {entity.Singular} edit panel is open. Focus the one you mean and ask again — I'll update the record in that panel."
                        : $"No {entity.Singular} edit panel is open, so I don't know which {entity.Singular} to update. Open the record's edit panel, or name the record — \"add {fieldToken} {value} to <name>\". I won't open a create form for an update.");
                }
                return PlanFromContext(entity, field, value, target.RecordId!.Value);
            }
        }

        // ---- natural record-first form: "update Elena Brooks's
        // phone number to 111". The model can vary its directive
        // plan; this deterministic path ensures the open MVC form
        // gets the value even when Ask is a separate floating panel.
        var recordFirst = RecordFirstRegex().Match(text);
        if (recordFirst.Success)
        {
            var subject = recordFirst.Groups["subject"].Value;
            var value = Unquote(recordFirst.Groups["value"].Value);
            var targets = ParseRecordFirstTargets(subject);
            if (targets.Count > 0)
            {
                var names = targets.Select(t => t.Name).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
                if (names.Count == 1)
                {
                    var candidates = targets
                        .Select(t => (t.Entity, t.Field))
                        .DistinctBy(t => (t.Entity.Key, t.Field.Name))
                        .ToList();
                    return ResolveNamedRecord(names[0], value, candidates, panels);
                }
            }
        }

        // ---- "… to/for/on <name>": the named record is the target.
        var toName = ToNameRegex().Match(text);
        if (toName.Success)
        {
            var fieldToken = toName.Groups["field"].Value;
            var value = Unquote(toName.Groups["value"].Value);
            var name = toName.Groups["name"].Value.Trim().TrimEnd('.').Trim();
            var candidates = AgentContract.Entities
                .Where(e => FindField(e, fieldToken) is not null)
                .ToList();
            if (candidates.Count == 0) return new NotClaimed();
            if (name.Length == 0) return new NotClaimed();

            return ResolveNamedRecord(
                name,
                value,
                candidates.Select(e => (Entity: e, Field: FindField(e, fieldToken)!)).ToList(),
                panels);
        }

        // ---- bare "<field> <value>": the ACTIVE edit panel is the target.
        var bare = FieldOnlyRegex().Match(text);
        if (bare.Success)
        {
            var fieldToken = bare.Groups["field"].Value;
            var value = Unquote(bare.Groups["value"].Value);
            var candidates = AgentContract.Entities
                .Where(e => FindField(e, fieldToken) is not null)
                .ToList();
            if (candidates.Count == 0) return new NotClaimed();
            var active = panels.FirstOrDefault(p => p.Active && IsEditPanel(p) && p.RecordId is not null &&
                p.EntityKey is not null &&
                candidates.Any(e => string.Equals(e.Key, p.EntityKey, StringComparison.OrdinalIgnoreCase)));
            if (active is not null)
            {
                var entity = AgentContract.FindEntity(active.EntityKey!)!;
                return PlanFromContext(entity, FindField(entity, fieldToken)!, value, active.RecordId!.Value);
            }
            return new Clarify(
                $"Which record should I update? Name it — \"add {fieldToken} {value} to <name>\" — or open its edit panel and ask again. I won't create a new record for an update.");
        }

        return new NotClaimed();
    }

    // ------------------------------------------------------------ plans

    private sealed record RecordFirstTarget(AgentEntity Entity, AgentField Field, string Name);

    private static List<RecordFirstTarget> ParseRecordFirstTargets(string subject)
    {
        var targets = new List<RecordFirstTarget>();
        var trimmed = subject.Trim();
        foreach (var entity in AgentContract.Entities)
        foreach (var field in entity.Fields.Where(f => f.Writable))
        foreach (var alias in FieldAliases(field).Distinct(StringComparer.OrdinalIgnoreCase).OrderByDescending(a => a.Length))
        {
            if (!trimmed.EndsWith(alias, StringComparison.OrdinalIgnoreCase)) continue;
            var fieldStart = trimmed.Length - alias.Length;
            if (fieldStart <= 0 || !char.IsWhiteSpace(trimmed[fieldStart - 1])) continue;
            var name = trimmed[..fieldStart].Trim();
            if (name.EndsWith("'s", StringComparison.OrdinalIgnoreCase) || name.EndsWith("’s", StringComparison.OrdinalIgnoreCase))
                name = name[..^2].TrimEnd();
            else if (name.EndsWith("'", StringComparison.Ordinal) || name.EndsWith("’", StringComparison.Ordinal))
                name = name[..^1].TrimEnd();
            if (name.Length > 0) targets.Add(new RecordFirstTarget(entity, field, name));
        }
        return targets;
    }

    private static IEnumerable<string> FieldAliases(AgentField field)
    {
        yield return field.Name;
        yield return field.Label;
        if (string.Equals(field.Name, "phone", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(field.Label, "phone", StringComparison.OrdinalIgnoreCase))
            yield return "phone number";
        if (string.Equals(field.Name, "email", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(field.Label, "email", StringComparison.OrdinalIgnoreCase))
            yield return "email address";
    }

    private Outcome ResolveNamedRecord(
        string name,
        string value,
        IReadOnlyList<(AgentEntity Entity, AgentField Field)> candidates,
        IReadOnlyList<AskPanelContext> panels)
    {
        // Prefer the already-open edit form with the matching
        // record title. It remains the single write target even
        // when Ask is active in its separate floating window.
        var contextHits = panels
            .Where(p => IsEditPanel(p) && p.RecordId is not null && p.EntityKey is not null &&
                        candidates.Any(c => string.Equals(c.Entity.Key, p.EntityKey, StringComparison.OrdinalIgnoreCase)) &&
                        string.Equals((p.Title ?? "").Trim(), name, StringComparison.OrdinalIgnoreCase))
            .ToList();
        if (contextHits.Count == 1)
        {
            var panel = contextHits[0];
            var candidate = candidates.First(c => string.Equals(c.Entity.Key, panel.EntityKey, StringComparison.OrdinalIgnoreCase));
            return PlanFromContext(candidate.Entity, candidate.Field, value, panel.RecordId!.Value);
        }
        if (contextHits.Count > 1)
        {
            return new Clarify(
                $"\"{name}\" is open in more than one edit panel. Focus the one you mean and ask again — I'll update the record in that panel.");
        }

        var matches = new List<(AgentEntity Entity, AgentField Field, int Id, JsonElement Record)>();
        foreach (var candidate in candidates)
        {
            var records = SearchRecords(candidate.Entity, name);
            var exact = records.Where(r => string.Equals(DisplayName(r.Record), name, StringComparison.OrdinalIgnoreCase)).ToList();
            var pool = exact.Count > 0
                ? exact
                : records.Where(r => (DisplayName(r.Record) ?? "").Contains(name, StringComparison.OrdinalIgnoreCase)).ToList();
            matches.AddRange(pool.Select(r => (candidate.Entity, candidate.Field, r.Id, r.Record)));
        }
        var distinct = matches
            .GroupBy(m => (m.Entity.Key, m.Field.Name, m.Id))
            .Select(g => g.First())
            .ToList();
        if (distinct.Count == 0)
        {
            return new Clarify(
                $"I couldn't find a record named \"{name}\" to update. Name the record as it appears in its list, or open its edit panel and ask again — I won't create a new record for an update.");
        }
        if (distinct.Count > 1)
        {
            var list = string.Join("; ", distinct.Select(m => $"{DisplayName(m.Record)} ({Distinguisher(m.Entity, m.Record, m.Id)})"));
            return new Clarify(
                $"\"{name}\" matches more than one record: {list}. Open the right one's edit panel and ask again — I'll update the record in that panel.");
        }
        var match = distinct[0];
        return PlanFromRecord(match.Entity, match.Field, value, match.Record);
    }

    private Outcome PlanFromContext(AgentEntity entity, AgentField field, string value, int recordId)
    {
        var record = OpenRecord(entity, recordId);
        if (record is null)
        {
            return new Clarify(
                $"That {entity.Singular} (id {recordId}) no longer exists — its edit panel is open over a record that is gone. Close the panel and pick the record from the list.");
        }
        return PlanFromRecord(entity, field, value, record.Value);
    }

    private Outcome PlanFromRecord(AgentEntity entity, AgentField field, string value, JsonElement record)
    {
        var id = record.TryGetProperty("id", out var idEl) && idEl.TryGetInt32(out var n) ? n : 0;
        var parameters = new Dictionary<string, object?> { ["id"] = id };
        foreach (var f in entity.Fields.Where(f => f.Writable))
        {
            foreach (var property in record.EnumerateObject())
            {
                if (string.Equals(property.Name, f.Name, StringComparison.OrdinalIgnoreCase))
                {
                    parameters[f.Name] = ToParameterValue(property.Value);
                    break;
                }
            }
        }
        parameters[field.Name] = value;
        return new Planned(entity, id, DisplayName(record) ?? $"{entity.Singular} {id}", field, value, parameters);
    }

    // ------------------------------------------------------------ data

    private List<(int Id, JsonElement Record)> SearchRecords(AgentEntity entity, string q)
    {
        var result = dispatcher.Execute($"{entity.Key}.search",
            JsonSerializer.SerializeToElement(new Dictionary<string, object?> { ["q"] = q }));
        var records = new List<(int, JsonElement)>();
        if (!result.Ok || result.Result is null) return records;
        var root = JsonSerializer.SerializeToElement(result.Result);
        if (!root.TryGetProperty(entity.Key, out var list) || list.ValueKind != JsonValueKind.Array)
            return records;
        foreach (var item in list.EnumerateArray())
        {
            if (item.TryGetProperty("id", out var idEl) && idEl.TryGetInt32(out var id))
                records.Add((id, item.Clone()));
        }
        return records;
    }

    private JsonElement? OpenRecord(AgentEntity entity, int recordId)
    {
        var result = dispatcher.Execute($"{entity.Key}.open",
            JsonSerializer.SerializeToElement(new Dictionary<string, object?> { ["id"] = recordId }));
        if (!result.Ok || result.Result is null) return null;
        var root = JsonSerializer.SerializeToElement(result.Result);
        foreach (var property in root.EnumerateObject())
        {
            if (property.Value.ValueKind == JsonValueKind.Object &&
                property.Value.TryGetProperty("id", out _))
            {
                return property.Value.Clone();
            }
        }
        return null;
    }

    // ------------------------------------------------------------ helpers

    private static bool IsEditPanel(AskPanelContext panel) =>
        (panel.PanelKey?.Contains("edit", StringComparison.OrdinalIgnoreCase) ?? false) ||
        (panel.PanelId?.StartsWith("mvc-edit-", StringComparison.OrdinalIgnoreCase) ?? false) ||
        (panel.PanelId?.StartsWith("mvc-contact-edit-", StringComparison.OrdinalIgnoreCase) ?? false);

    private static AgentField? FindField(AgentEntity entity, string token) =>
        entity.Fields.FirstOrDefault(f => f.Writable &&
            (string.Equals(f.Name, token, StringComparison.OrdinalIgnoreCase) ||
             string.Equals(f.Label, token, StringComparison.OrdinalIgnoreCase)));

    private static AgentEntity? FindEntityByWord(string word)
    {
        var wanted = word.Trim().ToLowerInvariant();
        return AgentContract.Entities.FirstOrDefault(e =>
            e.Key.Equals(wanted, StringComparison.OrdinalIgnoreCase) ||
            e.Singular.Equals(wanted, StringComparison.OrdinalIgnoreCase) ||
            e.Plural.Equals(wanted, StringComparison.OrdinalIgnoreCase) ||
            e.Title.Equals(wanted, StringComparison.OrdinalIgnoreCase));
    }

    private static string? DisplayName(JsonElement record)
    {
        foreach (var key in new[] { "name", "label", "item", "title" })
        {
            if (record.TryGetProperty(key, out var value) &&
                value.ValueKind == JsonValueKind.String &&
                !string.IsNullOrWhiteSpace(value.GetString()))
            {
                return value.GetString();
            }
        }
        return null;
    }

    private static string Distinguisher(AgentEntity entity, JsonElement record, int id)
    {
        if (record.TryGetProperty("company", out var company) &&
            company.ValueKind == JsonValueKind.String &&
            !string.IsNullOrWhiteSpace(company.GetString()))
        {
            return company.GetString()!;
        }
        return $"{entity.Title} #{id}";
    }

    private static object? ToParameterValue(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.String => value.GetString(),
        JsonValueKind.Number => value.TryGetInt64(out var l) ? l : value.GetDecimal(),
        JsonValueKind.True => true,
        JsonValueKind.False => false,
        _ => null,
    };

    private static string Unquote(string value)
    {
        var trimmed = value.Trim();
        return trimmed.Length >= 2 && trimmed.StartsWith('"') && trimmed.EndsWith('"')
            ? trimmed[1..^1]
            : trimmed;
    }

    [GeneratedRegex(
        @"^(?:add|set|update|change)\s+(?<field>[a-zA-Z]+)\s+(?<value>""[^""]+""|.+?)\s+in\s+(?:the\s+)?(?:edit\s+)?(?<entity>[a-zA-Z ]+?)(?:\s+edit)?(?:\s+panel)?\s*\.?$",
        RegexOptions.IgnoreCase)]
    private static partial Regex InEditRegex();

    [GeneratedRegex(
        @"^(?:add|set|update|change)\s+(?<field>[a-zA-Z]+)\s+(?<value>""[^""]+""|.+?)\s+(?:to|for|on)\s+(?<name>.+?)\s*\.?$",
        RegexOptions.IgnoreCase)]
    private static partial Regex ToNameRegex();

    [GeneratedRegex(
        @"^(?:set|update|change)\s+(?<subject>.+?)\s+(?:to|as|=)\s+(?<value>.+?)\s*\.?$",
        RegexOptions.IgnoreCase)]
    private static partial Regex RecordFirstRegex();

    [GeneratedRegex(
        @"^(?:add|set|update|change)\s+(?<field>[a-zA-Z]+)\s+(?<value>""[^""]+""|.+)\s*\.?$",
        RegexOptions.IgnoreCase)]
    private static partial Regex FieldOnlyRegex();
}
