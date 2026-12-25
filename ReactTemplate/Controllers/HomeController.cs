using Microsoft.AspNetCore.Mvc;

namespace ReactTemplate.Controllers;

/// <summary>The site root lands on the contacts master.</summary>
public class HomeController : Controller
{
    public IActionResult Index() => RedirectToAction("Index", "Contacts");
}
