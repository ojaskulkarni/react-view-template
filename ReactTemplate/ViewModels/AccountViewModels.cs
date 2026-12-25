using System.ComponentModel.DataAnnotations;
using ReactTemplate.Auth;

namespace ReactTemplate.ViewModels;

/// <summary>Seeded-user sign-in (Dec 24, 2026, auth rework):
/// the picker carries the chosen seeded user's id; the user
/// list rides along so the view renders the library's seeded
/// directory (PanelHostAuth.SeededUsers). Replaces the
/// Identity-era register/login view models; the create-account
/// path is a documented fallback design, not an implementation
/// (§22 of the delivery note).</summary>
public class SignInViewModel
{
    [Required]
    public string EmployeeId { get; set; } = "";

    public string? ReturnUrl { get; set; }

    public IReadOnlyList<Employee> Users { get; set; } = Array.Empty<Employee>();

    /// <summary>Password mode (Dec 24, 2026): true when the
    /// host configured a password (LEDGER_PASS / the viewer
    /// pair) — the view renders the username + password form
    /// instead of the picker, and the POST validates the pair
    /// (PasswordSignIn). The presented password is never
    /// echoed back to the view.</summary>
    public bool PasswordMode { get; set; }

    public string? UserName { get; set; }

    public string? Password { get; set; }
}
