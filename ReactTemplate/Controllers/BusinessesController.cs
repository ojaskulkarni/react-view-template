using Microsoft.AspNetCore.Mvc;
using ReactTemplate.Services;
using ReactTemplate.Support;
using ReactTemplate.ViewModels;

namespace ReactTemplate.Controllers;

/// <summary>
/// The businesses MASTER form: search/lookup, the results list,
/// and New. One action, two render modes — the standalone page,
/// or the panel fragment the React shell hosts in a Dockview
/// panel. Mirrors ContactsController.
/// </summary>
public class BusinessesController(IBusinessRepository businesses) : Controller
{
    public IActionResult Index(string? q, int? take = null)
    {
        var model = new BusinessesIndexViewModel
        {
            Query = q,
            Businesses = businesses.Search(q).Take(PanelRequest.RecordLimit(take)).ToList(),
        };
        return PanelRequest.IsPanel(Request) ? PartialView("_Master", model) : View(model);
    }

    /// <summary>The results list alone — what a panel-mode save or
    /// delete returns, so the shell can refresh the master panel's
    /// list from the response body as well as from the change
    /// signal.</summary>
    public IActionResult Results(string? q, int? take = null)
    {
        var model = new BusinessesIndexViewModel
        {
            Query = q,
            Businesses = businesses.Search(q).Take(PanelRequest.RecordLimit(take)).ToList(),
        };
        return PartialView("_Results", model);
    }
}
