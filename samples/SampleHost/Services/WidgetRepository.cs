using SampleHost.Models;

namespace SampleHost.Services;

/// <summary>In-memory IWidgetRepository (singleton): a
/// lock-guarded list with representative seed records. No
/// database — the sample's stance, matching the reference host.</summary>
public class WidgetRepository : IWidgetRepository
{
    private readonly object _gate = new();
    private readonly List<Widget> _widgets;
    private int _nextId;

    public WidgetRepository()
    {
        _widgets = new List<Widget>
        {
            new() { Id = 1, Name = "Alpha Widget", Category = "Tools" },
            new() { Id = 2, Name = "Beta Widget", Category = "Tools" },
            new() { Id = 3, Name = "Gamma Gadget", Category = "Gadgets" },
        };
        _nextId = _widgets.Max(w => w.Id) + 1;
    }

    public IReadOnlyList<Widget> Search(string? query)
    {
        lock (_gate)
        {
            var q = query?.Trim();
            IEnumerable<Widget> hits = _widgets;
            if (!string.IsNullOrEmpty(q))
            {
                hits = hits.Where(w =>
                    w.Name.Contains(q, StringComparison.OrdinalIgnoreCase) ||
                    w.Category.Contains(q, StringComparison.OrdinalIgnoreCase));
            }
            return hits.OrderBy(w => w.Name, StringComparer.OrdinalIgnoreCase).Select(Copy).ToList();
        }
    }

    public Widget? GetById(int id)
    {
        lock (_gate)
        {
            var found = _widgets.FirstOrDefault(w => w.Id == id);
            return found is null ? null : Copy(found);
        }
    }

    public Widget Add(Widget widget)
    {
        lock (_gate)
        {
            var stored = Copy(widget);
            stored.Id = _nextId++;
            _widgets.Add(stored);
            return Copy(stored);
        }
    }

    public Widget? Update(Widget widget)
    {
        lock (_gate)
        {
            var index = _widgets.FindIndex(w => w.Id == widget.Id);
            if (index < 0) return null;
            _widgets[index] = Copy(widget);
            return Copy(_widgets[index]);
        }
    }

    public bool Delete(int id)
    {
        lock (_gate)
        {
            return _widgets.RemoveAll(w => w.Id == id) > 0;
        }
    }

    private static Widget Copy(Widget w) => new() { Id = w.Id, Name = w.Name, Category = w.Category };
}
