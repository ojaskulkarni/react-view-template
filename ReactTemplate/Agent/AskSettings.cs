namespace ReactTemplate.Agent;

/// <summary>
/// Provider configuration for the Ask layer, bound from the "Ai"
/// configuration section. The provider is OpenAI-compatible:
/// Endpoint + Model (+ ApiKey) select a real model; Provider =
/// "stub" selects the scripted <see cref="StubChatClient"/> used by
/// tests and demos. When neither is set the Ask endpoint answers
/// "AI provider not configured" — it never crashes.
/// </summary>
public sealed class AiSettings
{
    /// <summary>"stub" for the scripted client; anything else (or
    /// empty) means a real OpenAI-compatible provider when Endpoint
    /// and Model are set.</summary>
    public string Provider { get; set; } = "";

    /// <summary>Base URL of an OpenAI-compatible endpoint.</summary>
    public string Endpoint { get; set; } = "";

    /// <summary>Model id at that endpoint.</summary>
    public string Model { get; set; } = "";

    /// <summary>API key for the endpoint (may stay empty for local
    /// servers that do not authenticate).</summary>
    public string ApiKey { get; set; } = "";

    public bool UseStub => string.Equals(Provider, "stub", StringComparison.OrdinalIgnoreCase);

    public bool HasProvider =>
        UseStub || (!string.IsNullOrWhiteSpace(Endpoint) && !string.IsNullOrWhiteSpace(Model));
}

/// <summary>
/// The Ask confirmation-gate settings, bound from the "Ask"
/// configuration section and pulled once at startup. The gate is a
/// SETTING, not a hardcoded policy (Ojas, Dec 24, 2026): the final
/// confirmation rule is still to be decided, so it lives here.
///
/// Defaults: updates require confirmation; the confirmer is the
/// supervisor role, OR any role the entity declares in its
/// updatableBy list (entity-level access); the save confirmation
/// dialog is shown when the gate applies.
/// </summary>
public sealed class AskSettings
{
    /// <summary>When true (the default), an Ask-driven update (a
    /// contract write operation, or a panel save) is HELD until
    /// confirmed. When false, updates run immediately.</summary>
    public bool RequireConfirmationForUpdates { get; set; } = true;

    /// <summary>The role that may confirm a held update.</summary>
    public string ConfirmerRole { get; set; } = "supervisor";

    /// <summary>Whether the save confirmation dialog appears (when
    /// the gate applies) before an Ask-driven save proceeds. The
    /// dialog is part of the same settings surface as the gate
    /// itself; on confirmation the save proceeds.</summary>
    public bool SaveConfirmationDialog { get; set; } = true;

    /// <summary>The Ask surface's VISIBILITY in the shell (Dec 24,
    /// 2026): "shown" (the default — present), "deemphasized" (a
    /// compact Ask toggle the user expands), or "hidden" (not
    /// rendered). The Ask surface is designed in from the
    /// beginning — retrofitting it after the panels are designed
    /// is the known failure — but it stays behind this startup
    /// setting so it can be kept quiet until the prompt
    /// engineering is finalized. Unknown values read as "shown".</summary>
    public string Surface { get; set; } = "shown";
}

/// <summary>
/// The gate decision for one update, as a pure function of the
/// settings + the caller's role + the entity's declared access —
/// unit-testable without a host. The shell mirrors the same rule
/// for panel saves (src/agent/ask-core.ts).
/// </summary>
public static class AskGate
{
    public sealed record Decision(bool Allowed, bool NeedsDialog, string Reason);

    /// <param name="settings">The startup-pulled settings.</param>
    /// <param name="role">The caller's role (null/blank = the
    /// shell's default role).</param>
    /// <param name="entityUpdatableBy">Roles the entity declares as
    /// updatable (entity-level access), from the contract.</param>
    /// <param name="confirmed">True when this call carries an
    /// explicit confirmation. A confirmation only satisfies the
    /// gate when it comes from a caller who could confirm — the
    /// confirmer role or entity-level access (Dec 24, 2026: a
    /// regular user's sign-in cannot satisfy the supervisor
    /// confirmation gate; their confirmation attempt stays
    /// held).</param>
    public static Decision Evaluate(AskSettings settings, string? role, IReadOnlyList<string> entityUpdatableBy, bool confirmed)
    {
        if (!settings.RequireConfirmationForUpdates)
            return new Decision(true, false, "The gate is off: updates do not require confirmation (Ask:RequireConfirmationForUpdates = false).");
        var isConfirmer = !string.IsNullOrWhiteSpace(role) && string.Equals(role.Trim(), settings.ConfirmerRole, StringComparison.OrdinalIgnoreCase);
        var hasEntityAccess = !string.IsNullOrWhiteSpace(role) && entityUpdatableBy.Any(r => string.Equals(r, role.Trim(), StringComparison.OrdinalIgnoreCase));
        if (isConfirmer || hasEntityAccess)
        {
            if (confirmed)
                return new Decision(true, false, "Confirmed: the update was explicitly confirmed.");
            return isConfirmer
                ? new Decision(true, settings.SaveConfirmationDialog, $"The caller has the confirmer role ({settings.ConfirmerRole}).")
                : new Decision(true, settings.SaveConfirmationDialog, "Entity-level access: this entity is updatable for the caller's role.");
        }
        return new Decision(false, settings.SaveConfirmationDialog,
            $"Updates require confirmation by the {settings.ConfirmerRole} role or entity-level access; neither applies, so the update is held.");
    }
}
