namespace ReactTemplate.Support;

/// <summary>
/// Panel mode: the React shell asks for a fragment (no layout)
/// instead of a full page — with the <c>panel=1</c> query value on
/// the URLs it builds, or the <c>X-Panel: 1</c> header on its
/// fetches. One action serves both modes: standalone renders the
/// full view and keeps classic Post-Redirect-Get; panel mode
/// renders the partial and a panel-mode POST never answers with a
/// bare redirect (the shell's fetch would follow it silently and
/// lose the result) — it returns the updated list fragment plus
/// the HX-Trigger change signal instead.
/// </summary>
public static class PanelRequest
{
    public const string ChangedHeader = "HX-Trigger";
    public const string ContactsChangedEvent = "contacts:changed";
    public const string BusinessesChangedEvent = "businesses:changed";
    public const string UsersChangedEvent = "users:changed";
    public const string PeriodsChangedEvent = "periods:changed";
    // Phase 3 (Dec 24, 2026) — NEW: the two schema-form entities.
    public const string EntriesChangedEvent = "entries:changed";
    public const string PaymentRecordsChangedEvent = "paymentRecords:changed";

    /// <summary>How many records a list returns for a `take`
    /// query parameter (Dec 24, 2026, CORRECTED the same day by
    /// Ojas): there is NO record cap anywhere — an absent or
    /// non-positive take means ALL rows, and an explicit take is
    /// honored as given, with no ceiling. (The earlier
    /// 1,000-record default and 10,000 ceiling were removed by
    /// this correction; result sets are never truncated.
    /// Rendering may page large sets — the data is not cut.)</summary>
    public static int RecordLimit(int? take) =>
        take is > 0 ? take.Value : int.MaxValue;

    public static bool IsPanel(HttpRequest request) =>
        request.Query.TryGetValue("panel", out var fromQuery) && fromQuery == "1"
        || request.Headers.TryGetValue("X-Panel", out var fromHeader) && fromHeader == "1";
}
