namespace ReactTemplate.Support;

/// <summary>
/// The shell VISIBILITY settings, bound from the "Shell"
/// configuration section (Dec 25, 2026, PanelHost 0.5.0) and
/// pulled once at startup — the same settings pattern as the
/// Ask gate's <see cref="Agent.AskSettings"/>: a SETTING, not a
/// hardcoded policy.
///
/// Each flag is the STARTUP visibility of one of the shell's
/// five surfaces — the Ask panel, the predefined panels, the
/// MVC panels, the direct entity panels, and the chart panels.
/// All default to true (shown). The values travel to the shell
/// on the panel manifest document (PanelsController's "shell"
/// member), where they seed the shell's visibility state; the
/// user's runtime toggles in the launcher's layout menu then
/// override them and persist, so a flag here governs only until
/// the user changes it in the shell.
///
/// This is a VISIBILITY layer only — NOT an authorization
/// change: the seeded per-user panel sets
/// (<see cref="Auth.PanelHostAuth"/>) remain the authority for
/// what a user may open. A hidden category's panels are not
/// offered or opened by the shell; nothing about who may sign
/// in, or what a signed-in role may do, changes.
/// </summary>
public sealed class ShellSettings
{
    /// <summary>Show the Ask surface (the floating Ask panel and
    /// its button) at startup. Default true.</summary>
    public bool ShowAsk { get; set; } = true;

    /// <summary>Show the predefined (built-in) panels in the
    /// launcher at startup. Default true.</summary>
    public bool ShowPredefined { get; set; } = true;

    /// <summary>Show the MVC panels (the manifest's dynamic
    /// section) at startup. Default true.</summary>
    public bool ShowMvcPanels { get; set; } = true;

    /// <summary>Show the direct entity panels at startup: the
    /// Entity Diagram stays, its direct-panel open action is
    /// disabled while this is off. Default true.</summary>
    public bool ShowDirectEntity { get; set; } = true;

    /// <summary>Show the two schema chart panels (Ledger Chart,
    /// Monthly Expenses) at startup — their own switch, separate
    /// from the predefined panels they otherwise belong to.
    /// Default true.</summary>
    public bool ShowCharts { get; set; } = true;
}
