using Microsoft.AspNetCore.Mvc;
using ReactTemplate.Services;
using ReactTemplate.Support;
using ReactTemplate.ViewModels;

namespace ReactTemplate.Controllers;

/// <summary>
/// The users EDIT form: Open, Create, Save, Delete. Dual-mode like
/// the master: standalone keeps Post-Redirect-Get; panel mode
/// returns fragments and never a bare redirect. Mirrors
/// ContactsEditController; the Represents-contact select is fed
/// from the contacts repository. A panel-mode save/delete returns
/// the users results fragment (rebuilt through UsersController's
/// model shape) plus the HX-Trigger change signal.
/// </summary>
public class UsersEditController(IUserRepository users, IContactRepository contacts) : Controller
{
    /// <summary>Open the edit form loaded with an existing record.
    /// A missing record is a 404 in both modes.</summary>
    public IActionResult Open(int id)
    {
        var user = users.GetById(id);
        if (user is null) return NotFound();
        var model = WithOptions(UserFormViewModel.FromUser(user));
        return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
    }

    /// <summary>The empty edit form (a brand-new user).</summary>
    public IActionResult Create()
    {
        var model = WithOptions(new UserFormViewModel());
        return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
    }

    /// <summary>Add (Id 0) or modify (real Id) a user.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public IActionResult Save(UserFormViewModel model)
    {
        if (!ModelState.IsValid)
        {
            model = WithOptions(model);
            return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
        }

        var saved = model.Id == 0
            ? users.Add(model.ToUser())
            : users.Update(model.ToUser());
        if (saved is null) return NotFound();

        if (!PanelRequest.IsPanel(Request))
            return RedirectToAction("Index", "Users");

        Response.Headers[PanelRequest.ChangedHeader] = PanelRequest.UsersChangedEvent;
        return PartialView("~/Views/Users/_Results.cshtml", ResultsModel());
    }

    /// <summary>Delete the opened record. Same dual-mode result
    /// split as Save.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public IActionResult Delete(int id)
    {
        users.Delete(id);

        if (!PanelRequest.IsPanel(Request))
            return RedirectToAction("Index", "Users");

        Response.Headers[PanelRequest.ChangedHeader] = PanelRequest.UsersChangedEvent;
        return PartialView("~/Views/Users/_Results.cshtml", ResultsModel());
    }

    private UserFormViewModel WithOptions(UserFormViewModel model)
    {
        model.ContactOptions = contacts.Search(null);
        // The related-entities structure: resolve the manifest's
        // contactId relation for the Related section of the form.
        var relation = PanelManifest.Relation("users", "contactId");
        model.RelatedEntityKey = relation?.Entity ?? "";
        model.RelatedCreateLabel = relation?.Label;
        model.RelatedCreateUrl = relation is null ? null : PanelManifest.CreateUrl(relation.Entity);
        model.RelatedOpenUrl = relation is null || model.ContactId is null
            ? null
            : PanelManifest.OpenUrl(relation.Entity, model.ContactId.Value);
        model.RelatedContactName = model.ContactId is int contactId
            ? contacts.GetById(contactId)?.Name
            : null;
        return model;
    }

    /// <summary>The users results model, built the same way
    /// UsersController builds it (contact names + manifest
    /// create-link data included).</summary>
    private UsersIndexViewModel ResultsModel()
    {
        var relation = PanelManifest.Relation("users", "contactId");
        return new UsersIndexViewModel
        {
            Users = users.Search(null),
            ContactNames = contacts.Search(null).ToDictionary(c => c.Id, c => c.Name),
            RelatedCreateLabel = relation?.Label,
            RelatedCreateUrl = relation is null ? null : PanelManifest.CreateUrl(relation.Entity),
            RelatedEntityKey = relation?.Entity ?? "",
        };
    }
}
