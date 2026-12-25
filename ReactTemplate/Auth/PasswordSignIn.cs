using System.Security.Cryptography;
using System.Text;

namespace ReactTemplate.Auth;

/// <summary>
/// Password sign-in for the cookie mode (Dec 24, 2026, Ojas's
/// direction) — NEW file, part of the PanelHost library. It
/// mirrors the PayLedger login EXACTLY (same setting names,
/// same behavior — payledger-build/server/index.js): a
/// username/password screen whose passwords live ONLY in host
/// configuration (.env / user secrets / App Service settings)
/// — never in code, never in the repo — and a generic "Wrong
/// username or password" failure that does not say which half
/// was wrong.
///
/// CONFIGURATION (host-supplied, FLAT keys — the PayLedger
/// names, so the same settings exist on both apps' hosts):
///   LEDGER_USER       — the supervisor's sign-in name
///                       (default "ojas", all lowercase).
///   LEDGER_PASS       — the supervisor's password, the SAME
///                       value the owner uses on PayLedger,
///                       set by the owner himself in the
///                       host's settings. NO default and NO
///                       entry in any committed file.
///   LEDGER_VIEW_USER  — the regular user's (Neeta's) sign-in
///   LEDGER_VIEW_PASS    name + password, the same pair as her
///                       PayLedger view-only login. Her
///                       password sign-in is active only when
///                       BOTH are set.
///
/// BEHAVIOR: when LEDGER_PASS is set (password mode), the
/// sign-in page shows a username + password form and the
/// seeded-user picker is NOT reachable — picking "supervisor"
/// from a list is not a sign-in. A correct supervisor pair
/// issues the standard cookie for the SUPERVISOR employee
/// (<see cref="PanelHostAuth.Supervisor"/>); a correct viewer
/// pair issues it for the REGULAR employee
/// (<see cref="PanelHostAuth.RegularUser"/>) — same claims and
/// panel sets the picker issued, and her Ask confirmations
/// stay held (her role is unchanged). When neither password
/// is configured, password mode is off and the picker
/// behavior is unchanged (local dev convenience).
///
/// COMPARISON: both halves compare with
/// CryptographicOperations.FixedTimeEquals over UTF-8 bytes —
/// exact, so the passwords are case-sensitive by construction
/// (and the usernames must match the configured names
/// exactly, as in PayLedger).
/// </summary>
public static class PasswordSignIn
{
    /// <summary>The configured supervisor sign-in name
    /// ("ojas" unless the host sets LEDGER_USER).</summary>
    public static string UserName { get; private set; } = "ojas";

    /// <summary>The configured regular-user (viewer) sign-in
    /// name, or null when the viewer login is not configured.</summary>
    public static string? ViewUserName { get; private set; }

    private static string? _password;
    private static string? _viewPassword;

    /// <summary>True when the supervisor password is
    /// configured — the sign-in page requires username +
    /// password and the seeded-user picker is disabled.</summary>
    public static bool Enabled => !string.IsNullOrEmpty(_password);

    /// <summary>True when BOTH viewer settings are configured
    /// — the regular user signs in with her own username +
    /// password instead of the picker.</summary>
    public static bool ViewEnabled =>
        !string.IsNullOrEmpty(ViewUserName) && !string.IsNullOrEmpty(_viewPassword);

    /// <summary>True when any credential is configured — the
    /// sign-in page is the username + password form, never
    /// the picker.</summary>
    public static bool FormMode => Enabled || ViewEnabled;

    /// <summary>Read the credentials from host configuration
    /// (the flat PayLedger key names — they map directly from
    /// environment variables, user secrets and App Service
    /// app settings). Called ONCE by the library's startup
    /// call (PanelHostAuth), never by host code.</summary>
    public static void Configure(IConfiguration configuration) =>
        Configure(
            configuration["LEDGER_USER"], configuration["LEDGER_PASS"],
            configuration["LEDGER_VIEW_USER"], configuration["LEDGER_VIEW_PASS"]);

    /// <summary>The value-level configure step (also the test
    /// entry point — EfCheck drives it with fake passwords).</summary>
    public static void Configure(string? userName, string? password,
        string? viewUserName, string? viewPassword)
    {
        UserName = string.IsNullOrWhiteSpace(userName) ? "ojas" : userName.Trim();
        _password = password;
        ViewUserName = string.IsNullOrWhiteSpace(viewUserName) ? null : viewUserName.Trim();
        _viewPassword = viewPassword;
    }

    /// <summary>Validate a presented pair against the
    /// SUPERVISOR credential. Always false when the supervisor
    /// password is not configured. Both halves must match
    /// exactly (constant-time comparison over UTF-8 bytes).</summary>
    public static bool Validate(string? userName, string? password)
    {
        if (!Enabled || userName is null || password is null) return false;
        return FixedTimeEquals(userName, UserName)
            & FixedTimeEquals(password, _password!);
    }

    /// <summary>Validate a presented pair against the VIEWER
    /// (regular user) credential. Always false unless both
    /// viewer settings are configured.</summary>
    public static bool ValidateView(string? userName, string? password)
    {
        if (!ViewEnabled || userName is null || password is null) return false;
        return FixedTimeEquals(userName, ViewUserName!)
            & FixedTimeEquals(password, _viewPassword!);
    }

    private static bool FixedTimeEquals(string presented, string expected)
    {
        var a = Encoding.UTF8.GetBytes(presented);
        var b = Encoding.UTF8.GetBytes(expected);
        return a.Length == b.Length && CryptographicOperations.FixedTimeEquals(a, b);
    }
}
