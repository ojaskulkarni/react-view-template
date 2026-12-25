using Microsoft.AspNetCore.Mvc;
using ReactTemplate.Services;
using ReactTemplate.Support;
using ReactTemplate.ViewModels;

namespace ReactTemplate.Controllers;

/// <summary>
/// The businesses EDIT form: Open, Create, Save, Delete. Dual-mode
/// like the master: standalone keeps Post-Redirect-Get; panel mode
/// returns fragments — the re-rendered form on a validation
/// failure, the updated results list plus the HX-Trigger change
/// signal on success — and never a bare redirect. Mirrors
/// ContactsEditController.
/// </summary>
public class BusinessesEditController(IBusinessRepository businesses) : Controller
{
    /// <summary>Open the edit form loaded with an existing record.
    /// A missing record is a 404 in both modes.</summary>
    public IActionResult Open(int id)
    {
        var business = businesses.GetById(id);
        if (business is null) return NotFound();
        var model = BusinessFormViewModel.FromBusiness(business);
        return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
    }

    /// <summary>The empty edit form (a brand-new business).</summary>
    public IActionResult Create()
    {
        var model = new BusinessFormViewModel();
        return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
    }

    /// <summary>Add (Id 0) or modify (real Id) a business.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public IActionResult Save(BusinessFormViewModel model)
    {
        if (!ModelState.IsValid)
        {
            return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
        }

        var saved = model.Id == 0
            ? businesses.Add(model.ToBusiness())
            : businesses.Update(model.ToBusiness());
        if (saved is null) return NotFound();

        if (!PanelRequest.IsPanel(Request))
            return RedirectToAction("Index", "Businesses");

        Response.Headers[PanelRequest.ChangedHeader] = PanelRequest.BusinessesChangedEvent;
        var list = new BusinessesIndexViewModel { Businesses = businesses.Search(null) };
        return PartialView("~/Views/Businesses/_Results.cshtml", list);
    }

    /// <summary>Delete the opened record. Same dual-mode result
    /// split as Save.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public IActionResult Delete(int id)
    {
        businesses.Delete(id);

        if (!PanelRequest.IsPanel(Request))
            return RedirectToAction("Index", "Businesses");

        Response.Headers[PanelRequest.ChangedHeader] = PanelRequest.BusinessesChangedEvent;
        var list = new BusinessesIndexViewModel { Businesses = businesses.Search(null) };
        return PartialView("~/Views/Businesses/_Results.cshtml", list);
    }
}
