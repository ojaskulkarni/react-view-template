using SampleHost.Models;

namespace SampleHost.ViewModels;

/// <summary>The widgets master's model: the lookup text and the
/// matching records.</summary>
public class WidgetsIndexViewModel
{
    public string? Query { get; set; }
    public IReadOnlyList<Widget> Widgets { get; set; } = Array.Empty<Widget>();
}
