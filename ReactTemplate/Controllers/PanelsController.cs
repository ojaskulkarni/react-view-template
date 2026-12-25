using Microsoft.AspNetCore.Mvc;
using ReactTemplate.Support;

namespace ReactTemplate.Controllers;

/// <summary>
/// The panel manifest (Dec 24, 2026): this app DECLARES the
/// panels it can host, and the React shell discovers them —
/// no entity route is hardcoded in the shell. GET
/// /Panels/Manifest returns one entry per hostable entity: the
/// fragment URLs (relative to this app's base, panel mode
/// baked in), the search parameter the master form posts, the
/// change event a panel-mode save or delete signals in its
/// HX-Trigger header, and the entity's related-entity create
/// links (relations: field, related entity key, link label).
///
/// The document is serialized from <see cref="PanelManifest"/>,
/// the one declaration the views also read, so the served
/// manifest and the rendered fragments never drift apart.
///
/// Adding an entity is a server-side act: a manifest entry in
/// PanelManifest plus that entity's controllers and views. The
/// shell picks the entry up on its next load with no code
/// change. The shell also keeps built-in copies of every entry
/// as a fallback, so the panels still work against an older
/// build of this app that has no manifest endpoint yet — the
/// two must stay in step.
/// </summary>
[Route("Panels")]
public class PanelsController : Controller
{
    [HttpGet("Manifest")]
    public IActionResult Manifest() => Json(new
    {
        version = 1,
        entities = PanelManifest.Entities.Select(e => new
        {
            key = e.Key,
            title = e.Title,
            masterUrl = e.MasterUrl,
            resultsUrl = e.ResultsUrl,
            openUrl = e.OpenUrl,
            createUrl = e.CreateUrl,
            searchParam = e.SearchParam,
            changedEvent = e.ChangedEvent,
            relations = e.Relations.Select(r => new
            {
                field = r.Field,
                entity = r.Entity,
                label = r.Label,
            }).ToArray(),
        }).ToArray(),
    });
}
