namespace ReactTemplate.Auth;

/// <summary>
/// An employee record (Dec 24, 2026) — NEW file (auth rework,
/// library). The sign-in identity is MAPPED TO AN EMPLOYEE
/// record: it carries the display name, the role claim (which
/// feeds the Ask confirmation gate and the entity-level
/// updatableBy checks), and the user's DEFAULT PANEL SET —
/// the panels their daily workflow needs, as DATA on the
/// record, so the shell's left panel / default layout after
/// sign-in reflects it. The panel set names launcher entries
/// (descriptor ids: the certified panels, e.g.
/// "view-diagnostics", and the dynamic MVC masters, e.g.
/// "view-mvc-users").
///
/// Roles are read from this table after sign-in; down the line
/// the same flow runs on claims — the flow stays identical,
/// only the source changes.
/// </summary>
public sealed record Employee(
    string Id, string Account, string Name, string Role, IReadOnlyList<string> Panels);

/// <summary>
/// The employee directory — a seeded store, part of the library.
/// The library's startup call (<see cref="PanelHostAuth"/>)
/// seeds it; hosts do not seed it themselves. THE SWAP POINT
/// for production: a host with real network sign-in backs
/// <see cref="FindByAccount"/> with its employee store
/// (directory / HR system) — the record shape, the claims
/// issued from it, and everything downstream stay exactly as
/// they are here.
/// </summary>
public static class EmployeeDirectory
{
    private static IReadOnlyList<Employee> _employees = Array.Empty<Employee>();

    /// <summary>Seed the directory. Called ONCE by the library's
    /// startup call (PanelHostAuth), never by host code.</summary>
    public static void Seed(IEnumerable<Employee> employees) =>
        _employees = employees.ToArray();

    public static IReadOnlyList<Employee> All => _employees;

    public static Employee? FindById(string? id) =>
        id is null ? null : _employees.FirstOrDefault(e => e.Id == id);

    /// <summary>Resolve a network account name (e.g. DOMAIN\user
    /// from Windows authentication) to its employee record.</summary>
    public static Employee? FindByAccount(string? account) =>
        account is null
            ? null
            : _employees.FirstOrDefault(e =>
                string.Equals(e.Account, account, StringComparison.OrdinalIgnoreCase));
}
