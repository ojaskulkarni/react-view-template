using System.Text.Json;
using Microsoft.Extensions.AI;

namespace ReactTemplate.Agent;

/// <summary>
/// A panel-directive tool: the server cannot move browser panels,
/// so invoking one RECORDS a directive on the per-request sink;
/// the Ask response carries the directives and the shell executes
/// them in the browser session through the same openers and panel
/// machinery the launcher uses. The tool's name, description, and
/// parameter schema are declared explicitly (no hardcoded entity
/// list — entity arguments are contract keys, resolved by the
/// shell against the manifest).
///
/// NEW file (Dec 24, 2026, Ask layer). Reintegration inventory:
/// DELIVERY-ask-layer.md, "For Copilot reintegration".
/// </summary>
public sealed class DirectiveTool : AIFunction
{
    private readonly string _verb;
    private readonly List<object> _sink;

    public DirectiveTool(string name, string verb, string description, List<object> sink,
        params (string Name, string Type, bool Required, string Description)[] parameters)
    {
        Name = name;
        Description = description;
        _verb = verb;
        _sink = sink;
        JsonSchema = BuildSchema(parameters);
    }

    public override string Name { get; }

    public override string Description { get; }

    public override JsonElement JsonSchema { get; }

    private static JsonElement BuildSchema((string Name, string Type, bool Required, string Description)[] parameters)
    {
        var properties = new Dictionary<string, object>();
        var required = new List<string>();
        foreach (var (name, type, isRequired, description) in parameters)
        {
            properties[name] = type == "object"
                ? new { type = "object", description, additionalProperties = new { type = "string" } }
                : (object)new { type, description };
            if (isRequired) required.Add(name);
        }
        return JsonSerializer.SerializeToElement(new
        {
            type = "object",
            properties,
            required = required.ToArray(),
        });
    }

    protected override ValueTask<object?> InvokeCoreAsync(AIFunctionArguments arguments, CancellationToken cancellationToken)
    {
        var directive = new Dictionary<string, object?> { ["verb"] = _verb };
        foreach (var kv in arguments)
        {
            directive[kv.Key] = kv.Value is JsonElement je
                ? JsonSerializer.Deserialize<object>(je.GetRawText())
                : kv.Value;
        }
        _sink.Add(directive);
        return ValueTask.FromResult<object?>(JsonSerializer.Serialize(new
        {
            directive = _verb,
            recorded = true,
            note = "The shell executes this directive in the browser session.",
        }));
    }
}
