namespace SampleHost.Support;

/// <summary>One related-entity column on a master list (the
/// sample declares none; the shape is the library's).</summary>
public sealed record PanelRelation(string Field, string Entity, string Label);

/// <summary>One entity the host declares for the React shell:
/// the dual-mode URLs of its master + edit form pair, the
/// search parameter, the change event, and its relations.</summary>
public sealed record PanelEntity(
    string Key,
    string Title,
    string MasterUrl,
    string ResultsUrl,
    string OpenUrl,
    string CreateUrl,
    string SearchParam,
    string ChangedEvent,
    PanelRelation[] Relations);

/// <summary>The manifest declaration — the single source of
/// truth for what GET /Panels/Manifest serves. Adding an entity
/// to a host is: an entry here + its controllers and views.</summary>
public static class PanelManifest
{
    public const string PanelSuffix = "?panel=1";

    public static IReadOnlyList<PanelEntity> Entities { get; } = new[]
    {
        new PanelEntity(
            Key: "widgets",
            Title: "Widgets",
            MasterUrl: "/Widgets" + PanelSuffix,
            ResultsUrl: "/Widgets/Results" + PanelSuffix,
            OpenUrl: "/WidgetsEdit/Open/{id}" + PanelSuffix,
            CreateUrl: "/WidgetsEdit/Create" + PanelSuffix,
            SearchParam: "q",
            ChangedEvent: "widgets:changed",
            Relations: Array.Empty<PanelRelation>()),
    };
}
