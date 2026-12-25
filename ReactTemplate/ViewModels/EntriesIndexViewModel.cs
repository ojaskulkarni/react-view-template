using ReactTemplate.Models;

namespace ReactTemplate.ViewModels;

/// <summary>The entries master view's model (Dec 24, 2026) —
/// NEW, Phase 3: the lookup text and the entries it
/// matched.</summary>
public class EntriesIndexViewModel
{
    public string? Query { get; set; }
    public IReadOnlyList<Entry> Entries { get; set; } = Array.Empty<Entry>();
}
