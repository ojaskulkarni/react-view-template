namespace SampleHost.Support;

/// <summary>How a request says "I am a panel" (the ?panel=1
/// query flag or the X-Panel header the shell sends), and the
/// header a panel-mode save/delete signals its change in.</summary>
public static class PanelRequest
{
    public const string ChangedHeader = "HX-Trigger";
    public const string WidgetsChangedEvent = "widgets:changed";

    public static bool IsPanel(HttpRequest request) =>
        request.Query["panel"] == "1" || request.Headers.ContainsKey("X-Panel");
}
