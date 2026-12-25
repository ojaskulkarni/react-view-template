using Microsoft.AspNetCore.Mvc;
using ReactTemplate.Services;
using ReactTemplate.Support;
using ReactTemplate.ViewModels;

namespace ReactTemplate.Controllers;

/// <summary>
/// The entries EDIT form (Dec 24, 2026) — NEW, Phase 3: Open
/// an existing record (from a master row's Open button),
/// Create an empty one (from the master's New button), Save
/// (add or modify), Delete. Dual-mode like the master:
/// standalone keeps Post-Redirect-Get; panel mode returns
/// fragments — the re-rendered form on a validation failure,
/// the updated results list plus the HX-Trigger change signal
/// on success — and never a bare redirect. Mirrors
/// ContactsEditController exactly. On an update the stored
/// record is loaded first so the form's save carries the
/// non-form columns (locked, added-to-credit, sort order)
/// through untouched.
/// </summary>
public class EntriesEditController(IEntryRepository entries) : Controller
{
    /// <summary>Open the edit form loaded with an existing record.
    /// A missing record is a 404 in both modes.</summary>
    public IActionResult Open(int id)
    {
        var entry = entries.GetById(id);
        if (entry is null) return NotFound();
        var model = EntryFormViewModel.FromEntry(entry);
        return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
    }

    /// <summary>The empty edit form (a brand-new entry).</summary>
    public IActionResult Create()
    {
        var model = new EntryFormViewModel();
        return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
    }

    /// <summary>Add (Id 0) or modify (real Id) an entry.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public IActionResult Save(EntryFormViewModel model)
    {
        if (!ModelState.IsValid)
        {
            // The form re-renders with its validation errors — the
            // full page standalone, the fragment in a panel.
            return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
        }

        var carry = model.Id == 0 ? null : entries.GetById(model.Id);
        var saved = model.Id == 0
            ? entries.Add(model.ToEntry())
            : entries.Update(model.ToEntry(carry));
        if (saved is null) return NotFound();

        if (!PanelRequest.IsPanel(Request))
            return RedirectToAction("Index", "Entries");

        Response.Headers[PanelRequest.ChangedHeader] = PanelRequest.EntriesChangedEvent;
        var list = new EntriesIndexViewModel { Entries = entries.Search(null) };
        return PartialView("~/Views/Entries/_Results.cshtml", list);
    }

    /// <summary>Delete the opened record. Same dual-mode result
    /// split as Save.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public IActionResult Delete(int id)
    {
        entries.Delete(id);

        if (!PanelRequest.IsPanel(Request))
            return RedirectToAction("Index", "Entries");

        Response.Headers[PanelRequest.ChangedHeader] = PanelRequest.EntriesChangedEvent;
        var list = new EntriesIndexViewModel { Entries = entries.Search(null) };
        return PartialView("~/Views/Entries/_Results.cshtml", list);
    }
}
