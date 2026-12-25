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
/// network identity is checked. Downstream is the production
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
        View(new SignInViewModel { ReturnUrl = returnUrl, Users = PanelHostAuth.SeededUsers });

    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Login(SignInViewModel model)
    {
        var employee = EmployeeDirectory.FindById(model.EmployeeId);
        if (employee is null)
        {
            ModelState.AddModelError("", "Pick a seeded user to sign in.");
            model.Users = PanelHostAuth.SeededUsers;
            return View(model);
        }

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

        if (!string.IsNullOrWhiteSpace(model.ReturnUrl) && Url.IsLocalUrl(model.ReturnUrl))
            return Redirect(model.ReturnUrl);
        return RedirectToAction("Index", "Contacts");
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
