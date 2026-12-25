namespace SampleHost.Models;

/// <summary>The sample entity: a widget with a name and a
/// category. Deliberately tiny — the sample exists to show the
/// wiring, not a domain.</summary>
public class Widget
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Category { get; set; } = "";
}
