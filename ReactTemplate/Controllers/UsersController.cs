using Microsoft.AspNetCore.Mvc;
using ReactTemplate.Services;
using ReactTemplate.Support;
using ReactTemplate.ViewModels;

namespace ReactTemplate.Controllers;

/// <summary>
/// The users MASTER form: search/lookup, the results list, and
/// New. One action, two render modes — the standalone page, or
/// the panel fragment the React shell hosts in a Dockview panel.
/// Mirrors ContactsController. The Represents-contact column is
/// the entity's related-entity column: the controller resolves
/// contact names and the manifest's create-link data for rows
/// whose contact is empty.
/// </summary>
public class UsersController(IUserRepository users, IContactRepository contacts) : Controller
{
    public IActionResult Index(string? q, int? take = null)
    {
        var model = BuildModel(q, take);
        return PanelRequest.IsPanel(Request) ? PartialView("_Master", model) : View(model);
    }

    /// <summary>The results list alone — what a panel-mode save or
    /// delete returns, so the shell can refresh the master panel's
    /// list from the response body as well as from the change
    /// signal.</summary>
    public IActionResult Results(string? q, int? take = null) => PartialView("_Results", BuildModel(q, take));

    private UsersIndexViewModel BuildModel(string? q, int? take)
    {
        var relation = PanelManifest.Relation("users", "contactId");
        return new UsersIndexViewModel
        {
            Query = q,
            Users = users.Search(q).Take(PanelRequest.RecordLimit(take)).ToList(),
            ContactNames = contacts.Search(null).ToDictionary(c => c.Id, c => c.Name),
            RelatedCreateLabel = relation?.Label,
            RelatedCreateUrl = relation is null ? null : PanelManifest.CreateUrl(relation.Entity),
            RelatedEntityKey = relation?.Entity ?? "",
        };
    }
}
