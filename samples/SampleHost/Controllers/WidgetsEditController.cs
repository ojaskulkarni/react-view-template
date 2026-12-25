using Microsoft.AspNetCore.Mvc;
using SampleHost.Services;
using SampleHost.Support;
using SampleHost.ViewModels;

namespace SampleHost.Controllers;

/// <summary>The widgets EDIT form: Open, Create, Save, Delete.
/// Dual-mode: standalone keeps Post-Redirect-Get; panel mode
/// returns fragments (the form again on validation failure, the
/// updated results list + the HX-Trigger change signal on
/// success) and never a bare redirect.</summary>
public class WidgetsEditController(IWidgetRepository widgets) : Controller
{
    public IActionResult Open(int id)
    {
        var widget = widgets.GetById(id);
        if (widget is null) return NotFound();
        var model = WidgetFormViewModel.FromWidget(widget);
        return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
    }

    public IActionResult Create()
    {
        var model = new WidgetFormViewModel();
        return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
    }

    [HttpPost]
    [ValidateAntiForgeryToken]
    public IActionResult Save(WidgetFormViewModel model)
    {
        if (!ModelState.IsValid)
        {
            return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
        }

        var saved = model.Id == 0
            ? widgets.Add(model.ToWidget())
            : widgets.Update(model.ToWidget());
        if (saved is null) return NotFound();

        if (!PanelRequest.IsPanel(Request))
            return RedirectToAction("Index", "Widgets");

        Response.Headers[PanelRequest.ChangedHeader] = PanelRequest.WidgetsChangedEvent;
        var list = new WidgetsIndexViewModel { Widgets = widgets.Search(null) };
        return PartialView("~/Views/Widgets/_Results.cshtml", list);
    }

    [HttpPost]
    [ValidateAntiForgeryToken]
    public IActionResult Delete(int id)
    {
        widgets.Delete(id);

        if (!PanelRequest.IsPanel(Request))
            return RedirectToAction("Index", "Widgets");

        Response.Headers[PanelRequest.ChangedHeader] = PanelRequest.WidgetsChangedEvent;
        var list = new WidgetsIndexViewModel { Widgets = widgets.Search(null) };
        return PartialView("~/Views/Widgets/_Results.cshtml", list);
    }
}
