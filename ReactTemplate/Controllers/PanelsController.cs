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
/// manifest and the rendered fragments never drift apart. It
/// also carries the host's STARTUP shell visibility (the
/// "Shell" configuration section, as the document's additive
/// "shell" member — see the Manifest action).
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
    private readonly ShellSettings _shell;

    public PanelsController(ShellSettings shell) => _shell = shell;

    [HttpGet("Manifest")]
    public IActionResult Manifest() => Json(new
    {
        version = 1,
        // The STARTUP shell visibility (Dec 25, 2026, PanelHost
        // 0.5.0): the host's "Shell" configuration section,
        // served as an ADDITIVE member of the manifest document.
        // The manifest version stays 1 — the member is optional
        // and leniently parsed (only an explicit false hides),
        // and shells that do not know it ignore it, exactly as
        // they ignore any unknown field; the entity contract
        // above is unchanged. The shell seeds its visibility
        // state from it; runtime toggles override it from then
        // on. Visibility only — the per-user panel sets remain
        // the authorization authority (see ShellSettings).
        shell = new
        {
            showAsk = _shell.ShowAsk,
            showPredefined = _shell.ShowPredefined,
            showMvcPanels = _shell.ShowMvcPanels,
            showDirectEntity = _shell.ShowDirectEntity,
            showCharts = _shell.ShowCharts,
        },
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
