using System.Text.Json;
using Microsoft.Extensions.AI;

namespace ReactTemplate.Agent;

/// <summary>
/// One contract operation exposed to the chat model as a function
/// tool. The tool is BUILT FROM THE CONTRACT — name, description,
/// and parameter schema all come from the <see cref="AgentOperation"/>
/// declaration, and invocation dispatches through
/// <see cref="AgentDispatcher"/>, the same path POST
/// /Agent/Dispatch uses. There is no parallel implementation.
///
/// Write operations pass through the Ask confirmation gate first
/// (see <see cref="AskGate"/>): a held write is recorded on the
/// per-request sink and reported back to the model as held — the
/// dispatcher is never called for it.
///
/// NEW file (Dec 24, 2026, Ask layer). Nothing existing changed.
/// </summary>
public sealed class ContractTool : AIFunction
{
    private readonly AgentOperation _operation;
    private readonly AgentDispatcher _dispatcher;
    private readonly AskCallContext _context;

    public ContractTool(AgentOperation operation, AgentDispatcher dispatcher, AskCallContext context)
    {
        _operation = operation;
        _dispatcher = dispatcher;
        _context = context;
        JsonSchema = BuildSchema(operation);
    }

    /// <summary>Function names cannot contain '.', so the contract
    /// name contacts.search is exposed as contacts_search; the map
    /// back is <see cref="ContractNameFor"/>.</summary>
    public override string Name => _operation.Name.Replace('.', '_');

    public override string Description => _operation.Description;

    public override JsonElement JsonSchema { get; }

    public static string ContractNameFor(string toolName) => toolName.Replace('_', '.');

    private static JsonElement BuildSchema(AgentOperation operation)
    {
        var properties = new Dictionary<string, object>();
        var required = new List<string>();
        foreach (var (name, type, isRequired) in operation.Parameters)
        {
            properties[name] = new
            {
                type = type == "date" ? "string" : type,
                description = type == "date" ? "ISO date (yyyy-MM-dd)" : null,
            };
            if (isRequired) required.Add(name);
        }
        var schema = new
        {
            type = "object",
            properties,
            required = required.ToArray(),
        };
        return JsonSerializer.SerializeToElement(schema);
    }

    protected override ValueTask<object?> InvokeCoreAsync(AIFunctionArguments arguments, CancellationToken cancellationToken)
    {
        var parameters = ArgumentsToJson(arguments);

        if (_operation.Write)
        {
            var entity = AgentContract.FindEntity(_operation.EntityKey)!;
            var decision = AskGate.Evaluate(_context.Settings, _context.Role, entity.UpdatableBy, _context.Confirmed);
            if (!decision.Allowed)
            {
                _context.HeldWrites.Add(new HeldWrite(_operation.Name, parameters, decision.Reason));
                return ValueTask.FromResult<object?>(
                    $"HELD: {_operation.Name} was not executed. {decision.Reason} Ask the user to confirm, then resend with confirmation.");
            }
        }

        var result = _dispatcher.Execute(_operation.Name, parameters);
        _context.Calls.Add(new AskCallRecord(_operation.Name, _operation.Write, result));
        return ValueTask.FromResult<object?>(JsonSerializer.Serialize(new
        {
            ok = result.Ok,
            operation = result.Operation,
            result = result.Result,
            error = result.Error,
            details = result.Details,
        }));
    }

    private static JsonElement ArgumentsToJson(AIFunctionArguments arguments)
    {
        var dict = new Dictionary<string, object?>();
        foreach (var kv in arguments)
            dict[kv.Key] = kv.Value is JsonElement je ? je : JsonSerializer.SerializeToElement(kv.Value);
        return JsonSerializer.SerializeToElement(dict);
    }
}

/// <summary>Per-request state shared by the tools of one Ask call:
/// the gate inputs, the executed-call log, and the held writes.</summary>
public sealed class AskCallContext
{
    public required AskSettings Settings { get; init; }
    public string? Role { get; init; }
    public bool Confirmed { get; init; }
    public List<AskCallRecord> Calls { get; } = new();
    public List<HeldWrite> HeldWrites { get; } = new();
}

public sealed record AskCallRecord(string Operation, bool Write, AgentResult Result);

public sealed record HeldWrite(string Operation, JsonElement Parameters, string Reason);
