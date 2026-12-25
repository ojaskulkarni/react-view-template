using Microsoft.AspNetCore.Mvc;
using ReactTemplate.Services;
using ReactTemplate.Support;
using ReactTemplate.ViewModels;

namespace ReactTemplate.Controllers;

/// <summary>
/// The EDIT form: Open an existing record (from a master row's
/// Open button), Create an empty one (from the master's New
/// button), Save (add or modify), Delete. Dual-mode like the
/// master: standalone keeps Post-Redirect-Get; panel mode returns
/// fragments — the re-rendered form on a validation failure, the
/// updated results list plus the HX-Trigger change signal on
/// success — and never a bare redirect.
/// </summary>
public class ContactsEditController(IContactRepository contacts) : Controller
{
    /// <summary>Open the edit form loaded with an existing record.
    /// A missing record is a 404 in both modes (a restored panel
    /// for a since-deleted contact renders the shell's "no longer
    /// exists" state from it).</summary>
    public IActionResult Open(int id)
    {
        var contact = contacts.GetById(id);
        if (contact is null) return NotFound();
        var model = ContactFormViewModel.FromContact(contact);
        return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
    }

    /// <summary>The empty edit form (a brand-new contact).</summary>
    public IActionResult Create()
    {
        var model = new ContactFormViewModel();
        return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
    }

    /// <summary>Add (Id 0) or modify (real Id) a contact.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public IActionResult Save(ContactFormViewModel model)
    {
        if (!ModelState.IsValid)
        {
            // The form re-renders with its validation errors — the
            // full page standalone, the fragment in a panel.
            return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
        }

        var saved = model.Id == 0
            ? contacts.Add(model.ToContact())
            : contacts.Update(model.ToContact());
        if (saved is null) return NotFound();

        if (!PanelRequest.IsPanel(Request))
            return RedirectToAction("Index", "Contacts");

        Response.Headers[PanelRequest.ChangedHeader] = PanelRequest.ContactsChangedEvent;
        var list = new ContactsIndexViewModel { Contacts = contacts.Search(null) };
        return PartialView("~/Views/Contacts/_Results.cshtml", list);
    }

    /// <summary>Delete the opened record. Same dual-mode result
    /// split as Save.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public IActionResult Delete(int id)
    {
        contacts.Delete(id);

        if (!PanelRequest.IsPanel(Request))
            return RedirectToAction("Index", "Contacts");

        Response.Headers[PanelRequest.ChangedHeader] = PanelRequest.ContactsChangedEvent;
        var list = new ContactsIndexViewModel { Contacts = contacts.Search(null) };
        return PartialView("~/Views/Contacts/_Results.cshtml", list);
    }
}
