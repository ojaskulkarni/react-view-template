using Microsoft.AspNetCore.Mvc;
using SampleHost.Services;
using SampleHost.Support;
using SampleHost.ViewModels;

namespace SampleHost.Controllers;

/// <summary>The widgets MASTER form: search/lookup, the results
/// list, and New. One action, two render modes — the standalone
/// page, or the panel fragment the shell hosts in a Dockview
/// panel.</summary>
public class WidgetsController(IWidgetRepository widgets) : Controller
{
    public IActionResult Index(string? q)
    {
        var model = new WidgetsIndexViewModel { Query = q, Widgets = widgets.Search(q) };
        return PanelRequest.IsPanel(Request) ? PartialView("_Master", model) : View(model);
    }

    /// <summary>The results list alone — what a panel-mode save
    /// or delete returns.</summary>
    public IActionResult Results(string? q)
    {
        var model = new WidgetsIndexViewModel { Query = q, Widgets = widgets.Search(q) };
        return PartialView("_Results", model);
    }
}
