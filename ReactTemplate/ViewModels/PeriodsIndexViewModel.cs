using ReactTemplate.Models;

namespace ReactTemplate.ViewModels;

/// <summary>
/// The periods master view's model: the lookup text, the periods it
/// matched, the business names for the Business column (id → name,
/// resolved by the controller), and the related-entity create link
/// data from the panel manifest — the label and the businesses
/// createUrl a row whose business no longer exists renders. A null
/// RelatedCreateUrl renders no link.
/// </summary>
public class PeriodsIndexViewModel
{
    public string? Query { get; set; }
    public IReadOnlyList<Period> Periods { get; set; } = Array.Empty<Period>();
    public IReadOnlyDictionary<int, string> BusinessNames { get; set; } =
        new Dictionary<int, string>();
    public string? RelatedCreateLabel { get; set; }
    public string? RelatedCreateUrl { get; set; }
    public string RelatedEntityKey { get; set; } = "";
}
