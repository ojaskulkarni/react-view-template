using ReactTemplate.Models;

namespace ReactTemplate.ViewModels;

/// <summary>The businesses master view's model: the lookup text and
/// the businesses it matched.</summary>
public class BusinessesIndexViewModel
{
    public string? Query { get; set; }
    public IReadOnlyList<Business> Businesses { get; set; } = Array.Empty<Business>();
}
