using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using ReactTemplate.Agent;

namespace ReactTemplate.Controllers;

/// <summary>
/// The agentic interface (Dec 24, 2026): a declared JSON contract
/// plus a dispatch endpoint, in the same style as the React View
/// Template / PayLedger agent contracts. GET /Agent/Contract
/// describes the one entity and its operations — parameters,
/// which operations are writes, a worked example per operation.
/// POST /Agent/Dispatch executes one call.
///
/// Dispatch calls the SAME IContactRepository the two MVC
/// controllers use — the agent surface is a third driver over one
/// service layer, never a second implementation. Read operations
/// run directly; the contract marks the writes (contacts.save,
/// contacts.delete) so a hosting agent can confirm them with the
/// user before dispatching — the confirmation itself is the
/// agent host's job, as in the templates' bridges.
///
/// Scope note: this controller covers the SERVER-side operations.
/// Opening a panel in the user's shell is a browser-side tool
/// (it needs a live agent-to-UI session — the AG-UI pattern); it
/// is the documented next step, not part of this surface.
///
/// EXTENDED Dec 24, 2026 (Ask layer): the contract now declares
/// all four manifest entities and their operations, built from
/// <see cref="AgentContract"/> (which derives from the panel
/// manifest), and dispatch delegates to
/// <see cref="AgentDispatcher"/> — the same execution path the Ask
/// endpoint's tools use. The original contacts surface (entity,
/// the four contacts operations, result shapes, refusal texts) is
/// unchanged. Panel opening is served by the Ask layer
/// (POST /Agent/Ask): its panel directives are executed by the
/// shell through the manifest openers.
/// </summary>
[Route("Agent")]
public class AgentController(AgentDispatcher dispatcher) : Controller
{
    // ---------------------------------------------------- contract

    [HttpGet("Contract")]
    public IActionResult Contract() => Json(new
    {
        name = "ReactTemplate agent contract",
        version = 1,
        app = "ReactTemplate",
        dispatch = new
        {
            method = "POST",
            url = "/Agent/Dispatch",
            body = "One call: { \"operation\": \"<name>\", \"parameters\": { ... } }. The result is { ok, operation, result } on success or { ok: false, operation, error } on a refusal.",
        },
        entity = new
        {
            name = "contact",
            fields = new[]
            {
                new { name = "id", label = "Id", type = "number", required = false, writable = false },
                new { name = "name", label = "Name", type = "string", required = true, writable = true },
                new { name = "email", label = "Email", type = "string", required = true, writable = true },
                new { name = "phone", label = "Phone", type = "string", required = false, writable = true },
                new { name = "company", label = "Company", type = "string", required = false, writable = true },
            },
        },
        // All manifest entities (Dec 24, 2026): the original
        // single-entity shape above stays for compatibility; this
        // array is the full surface the Ask tools are built from.
        entities = AgentContract.EntitiesJson(),
        operations = new object[]
        {
            new
            {
                name = "contacts.search",
                write = false,
                description = "Find contacts by lookup text (name, email, phone, or company, case-insensitive substring). An omitted or blank q returns every contact, in name order.",
                parameters = new
                {
                    q = new { type = "string", required = false },
                },
                example = new { operation = "contacts.search", parameters = new { q = "harbor" } },
            },
            new
            {
                name = "contacts.open",
                write = false,
                description = "Read one contact as the edit form would show it. Omit id (or pass null) for the blank form a new contact starts from.",
                parameters = new
                {
                    id = new { type = "number", required = false },
                },
                example = new { operation = "contacts.open", parameters = new { id = 3 } },
            },
            new
            {
                name = "contacts.save",
                write = true,
                description = "Add a contact (no id, or id 0) or modify the contact with the given id. The same validation the edit form applies. Returns the saved record.",
                parameters = new
                {
                    id = new { type = "number", required = false },
                    name = new { type = "string", required = true },
                    email = new { type = "string", required = true },
                    phone = new { type = "string", required = false },
                    company = new { type = "string", required = false },
                },
                example = new { operation = "contacts.save", parameters = new { name = "Robin Fox", email = "robin.fox@example.com", phone = "(555) 010-1111", company = "Bluefin Labs" } },
            },
            new
            {
                name = "contacts.delete",
                write = true,
                description = "Delete the contact with the given id.",
                parameters = new
                {
                    id = new { type = "number", required = true },
                },
                example = new { operation = "contacts.delete", parameters = new { id = 7 } },
            },
        }.Concat(AgentContract.Operations.Skip(4).Select(AgentContract.OperationJson)).ToArray(),
        ask = new
        {
            method = "POST",
            url = "/Agent/Ask",
            body = "One call: { \"prompt\": \"<english>\", \"role\": \"<role>\", \"confirmed\": false }. The result carries reply, calls, directives (panel actions for the shell to execute), pendingConfirmation, validationErrors, and the gate settings snapshot.",
            settings = "Gate settings are pulled at startup from the Ask configuration section: RequireConfirmationForUpdates (default true), ConfirmerRole (default supervisor), SaveConfirmationDialog (default true).",
        },
        rules = new[]
        {
            "Reads (search, open) run directly; writes are marked write: true — under the Ask gate an update is held until confirmed by the confirmer role or entity-level access (see the ask section).",
            "Dispatch executes through the same repositories the MVC controllers use (AgentDispatcher); there is no second implementation of any operation.",
            "An unknown operation is refused whole-call, naming the declared operations; a refused call changes nothing.",
            "Panel opening is served by the Ask layer (POST /Agent/Ask): its panel directives are executed by the shell through the manifest openers (AG-UI pattern).",
        },
    });

    // ---------------------------------------------------- dispatch

    public sealed class AgentCall
    {
        public string? Operation { get; set; }
        public JsonElement Parameters { get; set; }
    }

    [HttpPost("Dispatch")]
    public IActionResult Dispatch([FromBody] AgentCall? call)
    {
        if (call is null || string.IsNullOrWhiteSpace(call.Operation))
            return Refusal(null, "A call names an operation: { \"operation\": \"contacts.search\", \"parameters\": { ... } }.");

        // Delegates to AgentDispatcher — the one execution path,
        // shared with the Ask layer's tools (Dec 24, 2026). The
        // response shapes are the dispatcher's, unchanged from the
        // original inline implementation for contacts.
        var result = dispatcher.Execute(call.Operation, call.Parameters);
        return result.Ok
            ? Ok(result.Operation, result.Result!)
            : Refusal(result.Operation, result.Error!, result.Details);
    }

    private IActionResult Ok(string operation, object result) =>
        Json(new { ok = true, operation, result });

    private IActionResult Refusal(string? operation, string error, object? details = null) =>
        Json(new { ok = false, operation, error, details });
}
