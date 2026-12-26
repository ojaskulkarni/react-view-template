using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.Negotiate;
using Microsoft.AspNetCore.Authorization;
using ReactTemplate.Support;

namespace ReactTemplate.Auth;

/// <summary>
/// The library's authentication startup (Dec 24, 2026) — NEW
/// file, part of the PanelHost library (see LIBRARY.md). ONE
/// call from the host's Program.cs —
///
///     builder.AddPanelHostAuth();
///
/// — registers the sign-in mechanism AND seeds the library's
/// test employees into <see cref="EmployeeDirectory"/>. Any host
/// that includes the library gets the seeded users
/// automatically; the host writes no seeding code of its own.
///
/// THE SEEDED USERS (a dev/test fixture, Dec 24, 2026): TWO
/// users mirroring the PayLedger logins — a SUPERVISOR (modeled
/// on the app's owner) and a REGULAR user (modeled on his
/// sister, the standard login). Each carries a DEFAULT PANEL
/// SET as data on the record: the regular user's set is the
/// standard defaults (a defined set, NOT empty); the
/// supervisor's set is the standard defaults PLUS the
/// management panels. The regular user has NO supervisor
/// actions: no management panels in her set, and her sign-in
/// cannot satisfy the Ask confirmation gate (the gate's
/// confirmer is the supervisor role — AskGate).
///
///     test-supervisor · TEST\supervisor · "Test Supervisor" ·
///         role supervisor · standard + management panels
///     test-user · TEST\user · "Test User" · role regular ·
///         standard panels only
///
/// A production host REPLACES the seeded users with its real
/// network identity source: Auth:Mode = "windows" (below) plus
/// its own employee store behind EmployeeDirectory.FindByAccount.
/// Roles are read from the employee table after sign-in; down
/// the line the same flow runs on claims — identical flow, only
/// the source changes.
///
/// Modes (Auth:Mode, host configuration):
///   "cookie"   — the default: the standard ASP.NET Core cookie
///                sign-in carrying the employee's claims; the
///                sign-in page issues it for a seeded user. No
///                network identity is checked in this build.
///   "windows"  — PREFERRED where the host supports it: network
///                sign-in via Windows authentication
///                (Negotiate); the authenticated account maps
///                through EmployeeDirectory.FindByAccount into
///                the same claims. Requires a Windows host (IIS
///                Windows Authentication, or Kestrel +
///                Negotiate; domain/SPN considerations) —
///                DELIVERY-ask-layer.md §22.
///   "none"     — no authentication, no access gate (pre-auth
///                POC behavior).
///
/// ACCESS GATE: in the cookie/windows modes this call also
/// installs the FALLBACK authorization policy — every endpoint
/// requires an authenticated user (manifest, fragments, agent
/// contract/dispatch, Ask); only the sign-in page is anonymous.
/// Challenges fit the surface: page requests redirect to the
/// sign-in page; data calls (/Agent, /Panels, panel-mode
/// fragments) answer 401 and the shell routes the user to
/// sign-in (mvc-core.ts, handleMvcUnauthorized).
/// </summary>
public static class PanelHostAuth
{
    /// <summary>The standard DEFAULT PANEL SET — every seeded
    /// user's daily-workflow panels (launcher entry ids: the
    /// certified panels + the dynamic MVC masters for contacts,
    /// businesses, periods). The regular user's set is exactly
    /// this — a defined standard set, not an empty one.</summary>
    public static readonly IReadOnlyList<string> StandardPanels = new[]
    {
        "view-periods", "view-workflow", "view-contacts", "view-businesses",
        "view-documents", "view-communication", "view-directory", "view-search",
        "view-mvc-contacts", "view-mvc-businesses", "view-mvc-periods",
        // Phase 3 (Dec 24, 2026): the schema-form masters for
        // entries + payment records join the standard set — the
        // launcher's dynamic section is filtered by this set, so
        // a form pair no seeded user can open would be dead code —
        // and the Entity Diagram (the business-user relationship
        // view) is a standard panel too.
        "view-mvc-entries", "view-mvc-paymentRecords", "view-er-diagram",
        // Ask-layout round follow-up (Dec 25, 2026, Ojas's
        // decision): the two chart panels from the default
        // layout join the standard set, so a hosted sign-in can
        // reopen them from the launcher after a close. Counts:
        // standard 14 → 16, supervisor 18 → 20.
        "view-ledger-chart", "view-expense-chart",
    };

    /// <summary>The MANAGEMENT panels — supervisors only, on top
    /// of the standard set: user administration (the certified
    /// Users panel + the Users MVC master), the Compliance
    /// Report, and the Library Diagnostics panel.</summary>
    public static readonly IReadOnlyList<string> ManagementPanels = new[]
    {
        "view-users", "view-compliance", "view-diagnostics", "view-mvc-users",
    };

    /// <summary>The seeded supervisor (modeled on the owner in
    /// the PayLedger login pattern): standard defaults PLUS the
    /// management panels; the Ask gate's confirmer role.</summary>
    public static readonly Employee Supervisor = new(
        "test-supervisor", "TEST\\supervisor", "Test Supervisor", "supervisor",
        StandardPanels.Concat(ManagementPanels).ToArray());

    /// <summary>The seeded regular user (modeled on the sister
    /// in the PayLedger login pattern): the standard default
    /// panel set only — no management panels, and her role
    /// cannot satisfy the supervisor confirmation gate.</summary>
    public static readonly Employee RegularUser = new(
        "test-user", "TEST\\user", "Test User", "regular",
        StandardPanels);

    /// <summary>Every seeded user, in sign-in page order.</summary>
    public static readonly IReadOnlyList<Employee> SeededUsers = new[] { Supervisor, RegularUser };

    /// <summary>The library startup call: registers auth for the
    /// configured mode and seeds the test users. Returns the
    /// resolved mode so the host can log/branch on it.</summary>
    public static string AddPanelHostAuth(this WebApplicationBuilder builder)
    {
        // Seeded by the library, not the host: any host that
        // makes this call gets the seeded users automatically.
        EmployeeDirectory.Seed(SeededUsers);

        // Password sign-in (Dec 24, 2026): read the optional
        // credentials (the flat PayLedger setting names —
        // LEDGER_USER / LEDGER_PASS for the supervisor,
        // LEDGER_VIEW_USER / LEDGER_VIEW_PASS for the regular
        // user) from host configuration. When a password is
        // configured, the sign-in page requires it and the
        // seeded-user picker is disabled — see PasswordSignIn.
        // The password values themselves live only in the
        // host's settings, never in code or the repo.
        PasswordSignIn.Configure(builder.Configuration);

        var mode = (builder.Configuration["Auth:Mode"] ?? "cookie").Trim().ToLowerInvariant();
        if (mode == "windows")
        {
            builder.Services.AddAuthentication(NegotiateDefaults.AuthenticationScheme)
                .AddNegotiate();
            builder.Services.AddAuthorization(options =>
                options.FallbackPolicy = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());
        }
        else if (mode == "cookie")
        {
            builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
                .AddCookie(options =>
                {
                    options.LoginPath = "/Account/Login";
                    // Two-origin dev fix (Dec 24, 2026, ClientApp
                    // restructure): the shell runs on the Vite
                    // origin (:5173) and fetches this app (:5180)
                    // cross-origin WITH credentials. The default
                    // SameSite=Lax cookie is withheld on those
                    // fetches, so every panel call answered 401 and
                    // the shell looped back to sign-in (the Dec 24
                    // evening smoke failure). SameSite=None +
                    // Secure lets the cookie ride the credentialed
                    // cross-origin fetch; localhost is a trustworthy
                    // origin in current browsers, so Secure cookies
                    // work over http://localhost. Hosted same-origin
                    // deployments are unaffected (None is a superset
                    // for same-site requests).
                    options.Cookie.SameSite = SameSiteMode.None;
                    options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
                    options.Events.OnRedirectToLogin = context =>
                    {
                        // Data surfaces answer 401 (the shell
                        // routes the user to sign-in); page
                        // requests redirect to the sign-in page.
                        var path = context.Request.Path;
                        var isDataSurface = path.StartsWithSegments("/Agent")
                            || path.StartsWithSegments("/Panels")
                            // Phase 3 (Dec 24, 2026): /Schema is a
                            // data surface too (entity document +
                            // direct entity data) — 401, not a
                            // redirect, like the others.
                            || path.StartsWithSegments("/Schema")
                            // Exports are fetch-backed data actions,
                            // so an expired cookie must not download a
                            // login page as if it were a generated file.
                            || path.StartsWithSegments("/Export")
                            || PanelRequest.IsPanel(context.Request);
                        if (isDataSurface)
                        {
                            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                            return Task.CompletedTask;
                        }
                        context.Response.Redirect(context.RedirectUri);
                        return Task.CompletedTask;
                    };
                });
            builder.Services.AddAuthorization(options =>
                options.FallbackPolicy = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());
        }
        return mode;
    }
}
