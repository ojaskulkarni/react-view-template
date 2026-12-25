using Microsoft.AspNetCore.Mvc;
using ReactTemplate.Services;
using ReactTemplate.Support;
using ReactTemplate.ViewModels;

namespace ReactTemplate.Controllers;

/// <summary>
/// The periods EDIT form: Open, Create, Save, Delete. Dual-mode
/// like the master: standalone keeps Post-Redirect-Get; panel
/// mode returns fragments and never a bare redirect. Mirrors
/// ContactsEditController; the Business select is fed from the
/// businesses repository. A panel-mode save/delete returns the
/// periods results fragment plus the HX-Trigger change signal.
/// </summary>
public class PeriodsEditController(IPeriodRepository periods, IBusinessRepository businesses) : Controller
{
    /// <summary>Open the edit form loaded with an existing record.
    /// A missing record is a 404 in both modes.</summary>
    public IActionResult Open(int id)
    {
        var period = periods.GetById(id);
        if (period is null) return NotFound();
        var model = WithOptions(PeriodFormViewModel.FromPeriod(period));
        return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
    }

    /// <summary>The empty edit form (a brand-new period).</summary>
    public IActionResult Create()
    {
        var model = WithOptions(new PeriodFormViewModel());
        return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
    }

    /// <summary>Add (Id 0) or modify (real Id) a period.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public IActionResult Save(PeriodFormViewModel model)
    {
        if (!ModelState.IsValid)
        {
            model = WithOptions(model);
            return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
        }

        var saved = model.Id == 0
            ? periods.Add(model.ToPeriod())
            : periods.Update(model.ToPeriod());
        if (saved is null) return NotFound();

        if (!PanelRequest.IsPanel(Request))
            return RedirectToAction("Index", "Periods");

        Response.Headers[PanelRequest.ChangedHeader] = PanelRequest.PeriodsChangedEvent;
        return PartialView("~/Views/Periods/_Results.cshtml", ResultsModel());
    }

    /// <summary>Delete the opened record. Same dual-mode result
    /// split as Save.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public IActionResult Delete(int id)
    {
        periods.Delete(id);

        if (!PanelRequest.IsPanel(Request))
            return RedirectToAction("Index", "Periods");

        Response.Headers[PanelRequest.ChangedHeader] = PanelRequest.PeriodsChangedEvent;
        return PartialView("~/Views/Periods/_Results.cshtml", ResultsModel());
    }

    private PeriodFormViewModel WithOptions(PeriodFormViewModel model)
    {
        model.BusinessOptions = businesses.Search(null);
        // The related-entities structure: resolve the manifest's
        // businessId relation for the Related section of the form.
        var relation = PanelManifest.Relation("periods", "businessId");
        model.RelatedEntityKey = relation?.Entity ?? "";
        model.RelatedCreateLabel = relation?.Label;
        model.RelatedCreateUrl = relation is null ? null : PanelManifest.CreateUrl(relation.Entity);
        model.RelatedOpenUrl = relation is null
            ? null
            : PanelManifest.OpenUrl(relation.Entity, model.BusinessId);
        model.RelatedBusinessName = businesses.GetById(model.BusinessId)?.Name;
        return model;
    }

    /// <summary>The periods results model, built the same way
    /// PeriodsController builds it (business names + manifest
    /// create-link data included).</summary>
    private PeriodsIndexViewModel ResultsModel()
    {
        var relation = PanelManifest.Relation("periods", "businessId");
        return new PeriodsIndexViewModel
        {
            Periods = periods.Search(null),
            BusinessNames = businesses.Search(null).ToDictionary(b => b.Id, b => b.Name),
            RelatedCreateLabel = relation?.Label,
            RelatedCreateUrl = relation is null ? null : PanelManifest.CreateUrl(relation.Entity),
            RelatedEntityKey = relation?.Entity ?? "",
        };
    }
}
