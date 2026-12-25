using Microsoft.AspNetCore.Mvc;
using SampleHost.Support;

namespace SampleHost.Controllers;

/// <summary>The panel manifest: this app DECLARES the panels it
/// can host; the React shell discovers them — no entity route is
/// hardcoded in the shell. Serialized from PanelManifest, the one
/// declaration, so the served document and the views never drift.</summary>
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
