using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.AI;

namespace ReactTemplate.Agent;

/// <summary>
/// A scripted <see cref="IChatClient"/> for tests and demos: it
/// emits predetermined function calls derived from the prompt by a
/// small deterministic grammar, so the full English → tool call →
/// dispatch → summary pipeline runs end to end with NO live model.
/// It is a test double, not an NLU — a real provider replaces it by
/// configuration alone (Ai:Provider).
///
/// Grammar (case-insensitive; entity = a contract entity key,
/// plural, singular, or title):
///   "create|new|add &lt;entity&gt;"            → open_create_panel(entity)   [the headline flow]
///   "open &lt;entity&gt; &lt;id&gt;" | "open &lt;entity&gt; #&lt;id&gt;"  → open_record_panel(entity, id)
///   "open &lt;entity&gt;" (no id)               → open_master_panel(entity)
///   "search|find|list &lt;entity&gt; [for &lt;q&gt;]" → &lt;entity&gt;_search(q)
///   "save &lt;entity&gt; field=value …"         → &lt;entity&gt;_save(fields)
///   "delete &lt;entity&gt; &lt;id&gt;"            → &lt;entity&gt;_delete(id)
///   "scroll … &lt;panel&gt;" / "highlight &lt;field&gt; in &lt;panel&gt;" /
///   "save panel &lt;panel&gt;" / "cancel &lt;panel&gt;" / "close &lt;panel&gt;" → panel_action(...)
///   anything else                          → a text reply listing the surface.
///
/// The create verb must name the entity as its DIRECT OBJECT
/// ("add contact", never "add phone … to a contact") — a field
/// update phrased with "add" is not a creation (Dec 25, 2026:
/// "add phone 6144556 in edit contact" opened a create form;
/// field updates are resolved by AskUpdateResolver before the
/// prompt reaches this client, and this rule keeps the stub
/// from recreating the mistake on its own). Record ids are
/// extracted ONLY from id positions (a "#id", the number right
/// after the entity's name, or "id N") and parsed overflow-
/// safely: a long digit string in a prompt (a phone number) is
/// data, never an id, and must never crash the call (Dec 25,
/// 2026: "Add phone 6145566086 to Elena Brooks" died in
/// int.Parse — 6,145,566,086 exceeds Int32.MaxValue).
///
/// When the conversation already contains function results, the
/// stub answers with a plain summary of them (that is the model's
/// second turn under function invocation).
///
/// NEW file (Dec 24, 2026, Ask layer).
/// </summary>
public sealed partial class StubChatClient : IChatClient
{
    public Task<ChatResponse> GetResponseAsync(IEnumerable<ChatMessage> messages, ChatOptions? options = null, CancellationToken cancellationToken = default)
    {
        var list = messages.ToList();

        // Second turn: function results are in — summarize them.
        var results = list
            .SelectMany(m => m.Contents)
            .OfType<FunctionResultContent>()
            .ToList();
        if (results.Count > 0)
        {
            var summary = string.Join(" ", results.Select(r => Summarize(r)));
            return Task.FromResult(new ChatResponse(new ChatMessage(ChatRole.Assistant, summary)));
        }

        var prompt = list.LastOrDefault(m => m.Role == ChatRole.User)?.Text ?? "";
        var call = Plan(prompt);
        if (call is null)
        {
            return Task.FromResult(new ChatResponse(new ChatMessage(ChatRole.Assistant,
                "I work through the declared contract: " +
                string.Join(", ", AgentContract.Entities.Select(e => e.Plural)) +
                ". Try \"create business\", \"search contacts for harbor\", \"open user 3\", or name a panel: \"scroll the Users panel to the top\".")));
        }

        var (tool, args) = call.Value;
        var content = new FunctionCallContent(Guid.NewGuid().ToString("N"), tool, args);
        return Task.FromResult(new ChatResponse(new ChatMessage(ChatRole.Assistant, [content])));
    }

    public async IAsyncEnumerable<ChatResponseUpdate> GetStreamingResponseAsync(
        IEnumerable<ChatMessage> messages, ChatOptions? options = null,
        [EnumeratorCancellation] CancellationToken cancellationToken = default)
    {
        var response = await GetResponseAsync(messages, options, cancellationToken);
        foreach (var update in response.ToChatResponseUpdates())
            yield return update;
    }

    public object? GetService(Type serviceType, object? serviceKey = null) => null;

    public void Dispose() { }

    // ------------------------------------------------------------ grammar

    private static (string Tool, Dictionary<string, object?> Args)? Plan(string prompt)
    {
        var text = prompt.Trim();
        var lower = text.ToLowerInvariant();

        var entity = MatchEntity(lower);
        var id = ExtractId(text, entity);

        // Panel verbs first when a panel is named ("the Users panel",
        // "panel Users", or a quoted name).
        var panel = MatchPanel(text);
        if (panel is not null)
        {
            if (lower.Contains("scroll") && (lower.Contains("top") || lower.Contains("to the top")))
                return ("panel_action", new() { ["panel"] = panel, ["verb"] = "scrollToTop" });
            if (lower.Contains("scroll") && lower.Contains("left"))
                return ("panel_action", new() { ["panel"] = panel, ["verb"] = "scrollToLeft" });
            if (lower.Contains("scroll"))
                return ("panel_action", new() { ["panel"] = panel, ["verb"] = "scroll" });
            if (lower.Contains("highlight"))
            {
                var field = HighlightRegex().Match(text) is { Success: true } hm ? hm.Groups[1].Value : "";
                return ("panel_action", new() { ["panel"] = panel, ["verb"] = "highlightField", ["field"] = field });
            }
            if (lower.StartsWith("save panel") || lower.Contains("save the panel") || lower.Contains("save panel"))
                return ("panel_action", new() { ["panel"] = panel, ["verb"] = "save" });
            if (lower.Contains("cancel"))
                return ("panel_action", new() { ["panel"] = panel, ["verb"] = "cancel" });
            if (lower.Contains("close"))
                return ("panel_action", new() { ["panel"] = panel, ["verb"] = "close" });
            if (lower.Contains("refresh") || lower.Contains("reload"))
                return ("panel_action", new() { ["panel"] = panel, ["verb"] = "refresh" });
        }

        if (entity is null) return null;

        if (IsCreateFor(text, entity))
            return ("open_create_panel", new() { ["entity"] = entity.Key });
        if (lower.Contains("delete") && id is not null)
            return ($"{entity.Key}_delete", new() { ["id"] = id.Value });
        if (lower.Contains("save") || lower.Contains("update"))
        {
            var fields = ParseAssignments(text);
            if (fields.Count > 0)
                return ($"{entity.Key}_save", fields);
        }
        if (lower.Contains("search") || lower.Contains("find") || lower.Contains("list"))
        {
            var q = "";
            var forMatch = ForRegex().Match(text);
            if (forMatch.Success) q = forMatch.Groups[1].Value.Trim();
            return ($"{entity.Key}_search", new() { ["q"] = q });
        }
        if (lower.Contains("open"))
        {
            return id is not null
                ? ("open_record_panel", new Dictionary<string, object?> { ["entity"] = entity.Key, ["id"] = id.Value })
                : ("open_master_panel", new Dictionary<string, object?> { ["entity"] = entity.Key });
        }
        return null;
    }

    private static AgentEntity? MatchEntity(string lower)
    {
        foreach (var e in AgentContract.Entities)
        {
            if (lower.Contains(e.Key) || lower.Contains(e.Singular) || lower.Contains(e.Title.ToLowerInvariant()))
                return e;
        }
        return null;
    }

    /// <summary>The record id a prompt names, or null. Ids are
    /// read ONLY from id positions — "#&lt;digits&gt;", the digits
    /// immediately after the matched entity's name ("open user
    /// 3"), or "id &lt;digits&gt;" — and parsed with
    /// long.TryParse + an Int32 range check: a digit string that
    /// does not fit an Int32 (a phone number, a large amount)
    /// names no record and reads as NO id, never as an exception
    /// (Dec 25, 2026, the Int32-overflow fix).</summary>
    private static int? ExtractId(string text, AgentEntity? entity)
    {
        string? digits = null;
        var hash = HashIdRegex().Match(text);
        if (hash.Success)
        {
            digits = hash.Groups[1].Value;
        }
        else if (entity is not null)
        {
            foreach (var word in new[] { entity.Key, entity.Singular, entity.Plural, entity.Title })
            {
                var after = Regex.Match(text, $@"\b{Regex.Escape(word)}\s+#?(\d+)", RegexOptions.IgnoreCase);
                if (after.Success) { digits = after.Groups[1].Value; break; }
            }
        }
        if (digits is null)
        {
            var named = NamedIdRegex().Match(text);
            if (named.Success) digits = named.Groups[1].Value;
        }
        if (digits is null) return null;
        return long.TryParse(digits, out var value) && value is >= 0 and <= int.MaxValue
            ? (int)value
            : null;
    }

    /// <summary>True when the prompt is a creation request FOR
    /// this entity: a create verb (create / new / add) whose
    /// direct object — after an optional article and an optional
    /// "new" — IS the entity's name. "add phone 6144556 in edit
    /// contact" mentions the contacts entity but its object is
    /// "phone", so it is NOT a creation (Dec 25, 2026).</summary>
    private static bool IsCreateFor(string text, AgentEntity entity)
    {
        var m = CreateVerbRegex().Match(text);
        if (!m.Success) return false;
        var rest = text[m.Length..].TrimStart();
        foreach (var article in new[] { "a ", "an ", "the " })
        {
            if (rest.StartsWith(article, StringComparison.OrdinalIgnoreCase))
            {
                rest = rest[article.Length..].TrimStart();
                break;
            }
        }
        if (rest.StartsWith("new ", StringComparison.OrdinalIgnoreCase))
            rest = rest[4..].TrimStart();
        foreach (var word in new[] { entity.Key, entity.Singular, entity.Plural, entity.Title })
        {
            if (rest.StartsWith(word, StringComparison.OrdinalIgnoreCase) &&
                (rest.Length == word.Length || !char.IsLetterOrDigit(rest[word.Length])))
                return true;
        }
        return false;
    }

    private static string? MatchPanel(string text)
    {
        var m = PanelRegex().Match(text);
        if (!m.Success) return null;
        // The capture may carry leading command words ("scroll the
        // Users panel") — strip stopwords from the front so the
        // panel NAME is what remains for the shell to resolve.
        string[] stopwords = { "scroll", "the", "open", "close", "save", "cancel", "refresh", "reload", "highlight", "please", "focus" };
        var words = m.Groups[1].Value.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries).ToList();
        while (words.Count > 1 && stopwords.Contains(words[0].ToLowerInvariant()))
            words.RemoveAt(0);
        return string.Join(" ", words);
    }

    private static Dictionary<string, object?> ParseAssignments(string text)
    {
        var fields = new Dictionary<string, object?>();
        foreach (Match m in AssignmentRegex().Matches(text))
        {
            var value = m.Groups[2].Value;
            fields[m.Groups[1].Value] = int.TryParse(value, out var n) ? n : value;
        }
        return fields;
    }

    private static string Summarize(FunctionResultContent result)
    {
        var raw = result.Result?.ToString() ?? "";
        try
        {
            using var doc = JsonDocument.Parse(raw);
            var root = doc.RootElement;
            if (root.TryGetProperty("directive", out var directive))
                return $"Panel directive recorded: {directive.GetString()}. The shell will carry it out.";
            if (root.TryGetProperty("ok", out var ok))
            {
                var operation = root.TryGetProperty("operation", out var op) ? op.GetString() : "operation";
                return ok.GetBoolean()
                    ? $"{operation} completed."
                    : $"{operation} was refused: {(root.TryGetProperty("error", out var err) ? err.GetString() : "see details")}.";
            }
        }
        catch (JsonException) { /* fall through to the raw text */ }
        return raw;
    }

    [GeneratedRegex(@"#\s*(\d+)")]
    private static partial Regex HashIdRegex();

    [GeneratedRegex(@"\bid\s+#?\s*(\d+)", RegexOptions.IgnoreCase)]
    private static partial Regex NamedIdRegex();

    [GeneratedRegex(@"^\s*(please\s+)?(create|new|add)\b", RegexOptions.IgnoreCase)]
    private static partial Regex CreateVerbRegex();

    [GeneratedRegex(@"\bfor\s+(.+)$")]
    private static partial Regex ForRegex();

    [GeneratedRegex("""(?:the\s+)?["']?([\w ]+?)["']?\s+panel""")]
    private static partial Regex PanelRegex();

    [GeneratedRegex(@"\bhighlight\s+(\w+)")]
    private static partial Regex HighlightRegex();

    [GeneratedRegex(@"(\w+)=([^\s]+)")]
    private static partial Regex AssignmentRegex();
}
