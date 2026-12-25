using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ReactTemplate.Auth;
using ReactTemplate.ViewModels;

namespace ReactTemplate.Controllers;

/// <summary>
/// Sign-in (Dec 24, 2026, auth rework) — the SAME mechanism as
/// MVC network authentication: an HTTP sign-in cookie (the
/// standard ASP.NET Core cookie scheme) carrying the
/// identity/claims of an EMPLOYEE record.
///
/// The sign-in page offers the library's seeded users
/// (<see cref="PanelHostAuth.SeededUsers"/> — a supervisor and
/// a regular user); picking one issues the standard cookie with
/// that employee's name + role claims — no password, and NO
/// network identity is checked.
///
/// PASSWORD MODE (Dec 24, 2026): when the host configures a
/// password (the flat PayLedger setting names — LEDGER_PASS
/// for the supervisor, LEDGER_VIEW_USER / LEDGER_VIEW_PASS
/// for the regular user), the picker goes away — the page
/// takes a username + password instead (PasswordSignIn: the
/// passwords live only in host settings, set by the owner
/// himself), and a correct pair signs in as that user. The
/// cookie, the claims and everything downstream are
/// identical. Downstream is the production
/// pipeline: roles are read from the employee table after
/// sign-in (GET /Account/Me serves the signed-in employee,
/// panel set included), the signed-in role feeds the Ask gate
/// + updatableBy checks (AskController), and the fallback
/// authorization policy gates every surface (PanelHostAuth).
///
/// THE SWAP POINT: a production host with network sign-in
/// (Auth:Mode = "windows") authenticates the network identity
/// via Negotiate, maps the account through
/// EmployeeDirectory.FindByAccount, and issues this same cookie
/// with the same claims — this controller's test sign-in is the
/// only piece that goes away.
///
/// The local CREATE-ACCOUNT path (ASP.NET Core Identity) is the
/// documented fallback DESIGN only (DELIVERY-ask-layer.md §22) —
/// deliberately NOT a second implementation in this build.
/// </summary>
[AllowAnonymous]
public class AccountController : Controller
{
    [HttpGet]
    public IActionResult Login(string? returnUrl = null) =>
        // Password mode (Dec 24, 2026): when the host configured
        // a password (LEDGER_PASS, or the viewer pair), the page
        // is a username + password form and the seeded-user
        // picker is not offered at all.
        PasswordSignIn.FormMode
            ? View(new SignInViewModel { ReturnUrl = returnUrl, PasswordMode = true })
            : View(new SignInViewModel { ReturnUrl = returnUrl, Users = PanelHostAuth.SeededUsers });

    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Login(SignInViewModel model)
    {
        if (PasswordSignIn.FormMode)
        {
            // The picker is NOT reachable in password mode: an
            // EmployeeId post validates nothing here. A correct
            // supervisor pair signs in as the SUPERVISOR
            // employee; a correct viewer pair as the REGULAR
            // employee — the same cookie, claims and panel sets
            // the picker issued for each. Failure is the
            // generic PayLedger message and issues no cookie.
            if (PasswordSignIn.Validate(model.UserName, model.Password))
                return await SignInAndRedirect(PanelHostAuth.Supervisor, model.ReturnUrl);
            if (PasswordSignIn.ValidateView(model.UserName, model.Password))
                return await SignInAndRedirect(PanelHostAuth.RegularUser, model.ReturnUrl);
            ModelState.AddModelError("", "Wrong username or password");
            return View(new SignInViewModel { ReturnUrl = model.ReturnUrl, PasswordMode = true });
        }

        var employee = EmployeeDirectory.FindById(model.EmployeeId);
        if (employee is null)
        {
            ModelState.AddModelError("", "Pick a seeded user to sign in.");
            model.Users = PanelHostAuth.SeededUsers;
            return View(model);
        }
        return await SignInAndRedirect(employee, model.ReturnUrl);
    }

    /// <summary>Issue the standard sign-in cookie for an
    /// employee (name + role claims) and land where the flow
    /// was headed — shared by the picker sign-in and the
    /// password sign-in so both produce the identical session.</summary>
    private async Task<IActionResult> SignInAndRedirect(Employee employee, string? returnUrl)
    {
        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, employee.Id),
            new Claim(ClaimTypes.Name, employee.Name),
            new Claim(ClaimTypes.Role, employee.Role),
            new Claim("account", employee.Account),
        };
        var identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
        await HttpContext.SignInAsync(
            CookieAuthenticationDefaults.AuthenticationScheme,
            new ClaimsPrincipal(identity));

        if (!string.IsNullOrWhiteSpace(returnUrl) && Url.IsLocalUrl(returnUrl))
            return Redirect(returnUrl);
        // No return URL (the sign-in page was opened directly):
        // the default landing is the shell at "/" (Dec 24, 2026,
        // shell-default fix) — NOT the standalone Contacts page.
        return Redirect("/");
    }

    /// <summary>The signed-in employee, read from the employee
    /// table (Dec 24, 2026): name, account, role, and the user's
    /// DEFAULT PANEL SET — the shell calls this after sign-in
    /// and shapes its left panel / default layout from it.
    /// (Down the line the same shape can be served from claims;
    /// the flow is identical, only the source changes.)</summary>
    [Authorize]
    [HttpGet]
    public IActionResult Me()
    {
        var employee = EmployeeDirectory.FindById(User.FindFirst(ClaimTypes.NameIdentifier)?.Value);
        if (employee is null) return Unauthorized();
        return Json(new
        {
            id = employee.Id,
            account = employee.Account,
            name = employee.Name,
            role = employee.Role,
            panels = employee.Panels,
        });
    }

    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Logout()
    {
        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return RedirectToAction("Login");
    }
}
