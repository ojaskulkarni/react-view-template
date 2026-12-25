using SampleHost.Models;

namespace SampleHost.Services;

/// <summary>Widgets, the service-layer shape every PanelHost
/// entity follows: the master + edit controllers call this; no
/// business logic lives in a controller.</summary>
public interface IWidgetRepository
{
    /// <summary>Widgets matching the lookup text (name or
    /// category, case-insensitive substring). A null or blank
    /// query returns every widget, in name order.</summary>
    IReadOnlyList<Widget> Search(string? query);

    /// <summary>The widget with this id, or null.</summary>
    Widget? GetById(int id);

    /// <summary>Add a new widget; the repository assigns its id.</summary>
    Widget Add(Widget widget);

    /// <summary>Replace the stored record with the same id, or
    /// null when no such id.</summary>
    Widget? Update(Widget widget);

    /// <summary>Remove the widget with this id.</summary>
    bool Delete(int id);
}
