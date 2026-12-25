using Microsoft.AspNetCore.Mvc;
using ReactTemplate.Agent;

namespace ReactTemplate.Controllers;

/// <summary>
/// The Ask endpoint (Dec 24, 2026): POST /Agent/Ask takes an
/// English prompt and runs it through the Ask layer
/// (Microsoft.Extensions.AI function calling over the agent
/// contract + panel directives). GET /Agent/Ask is the discovery
/// shape: whether a provider is configured, the gate settings the
/// shell mirrors, and the entity/operation surface — derived from
/// the same contract (and manifest) as everything else.
///
/// When no provider is configured the POST answers
/// { ok: false, configured: false, error: "AI provider not
/// configured…" } — a clear response, never a crash.
///
/// NEW file (Dec 24, 2026, Ask layer).
/// </summary>
[Route("Agent")]
public class AskController(AskService ask, AiSettings aiSettings, AskSettings askSettings) : Controller
{
    [HttpGet("Ask")]
    public IActionResult Discovery() => Json(new
    {
        configured = ask.Configured,
        provider = aiSettings.UseStub ? "stub" : aiSettings.HasProvider ? "openai-compatible" : null,
        settings = new
        {
            requireConfirmationForUpdates = askSettings.RequireConfirmationForUpdates,
            confirmerRole = askSettings.ConfirmerRole,
            saveConfirmationDialog = askSettings.SaveConfirmationDialog,
            surface = askSettings.Surface,
        },
        entities = AgentContract.Entities.Select(e => new { key = e.Key, title = e.Title }).ToArray(),
        operations = AgentContract.Operations.Select(o => o.Name).ToArray(),
        ask = "/Agent/Ask",
        // The designed system prompt, served for inspection (it
        // is quoted verbatim in DELIVERY-ask-layer.md).
        systemPrompt = ask.SystemPromptText(),
    });

    [HttpPost("Ask")]
    public async Task<IActionResult> Ask([FromBody] AskRequest? request, CancellationToken cancellationToken)
    {
        if (request is null || string.IsNullOrWhiteSpace(request.Prompt))
        {
            return Json(new
            {
                ok = false,
                configured = ask.Configured,
                error = "An Ask call carries a prompt: { \"prompt\": \"create business\", \"role\": \"regular\" }.",
            });
        }
        // The signed-in role wins (Dec 24, 2026): when the host
        // authenticates the caller (Identity fallback or Windows
        // network sign-in), the role claim on the authenticated
        // user feeds the gate + updatableBy checks — the request's
        // role is only the unauthenticated demo path's input.
        var signedInRole = User.Identity?.IsAuthenticated == true
            ? User.FindFirst(System.Security.Claims.ClaimTypes.Role)?.Value
            : null;
        if (!string.IsNullOrWhiteSpace(signedInRole))
            request.Role = signedInRole;
        return Json(await ask.AskAsync(request, cancellationToken));
    }
}
