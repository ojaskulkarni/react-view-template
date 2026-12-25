namespace ReactTemplate.Support;

/// <summary>
/// One related-entity column on a master list: when the named field is
/// empty for a row, the results fragment renders a create link (the
/// relation's <see cref="Label"/>) that resolves to the related entity's
/// createUrl from this same manifest — no hardcoded routes.
/// </summary>
public sealed record PanelRelation(string Field, string Entity, string Label);

/// <summary>
/// One entity the MVC project declares for the React shell: the dual-mode
/// URLs of its master + edit form pair, the query-string search parameter,
/// the change event raised after a panel-mode save/delete, and its
/// related-entity create links (empty when the entity has none).
/// </summary>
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

/// <summary>
/// The panel manifest declaration — the single source of truth for what
/// <c>GET /Panels/Manifest</c> serves. The views also read it (the results
/// fragments resolve relation create links through it), so the served
/// document and the rendered fragments can never drift apart.
/// </summary>
public static class PanelManifest
{
    public const string PanelSuffix = "?panel=1";

    public static IReadOnlyList<PanelEntity> Entities { get; } = new[]
    {
        new PanelEntity(
            Key: "contacts",
            Title: "Contacts POC",
            MasterUrl: "/Contacts" + PanelSuffix,
            ResultsUrl: "/Contacts/Results" + PanelSuffix,
            OpenUrl: "/ContactsEdit/Open/{id}" + PanelSuffix,
            CreateUrl: "/ContactsEdit/Create" + PanelSuffix,
            SearchParam: "q",
            ChangedEvent: "contacts:changed",
            Relations: Array.Empty<PanelRelation>()),
        new PanelEntity(
            Key: "businesses",
            Title: "Businesses",
            MasterUrl: "/Businesses" + PanelSuffix,
            ResultsUrl: "/Businesses/Results" + PanelSuffix,
            OpenUrl: "/BusinessesEdit/Open/{id}" + PanelSuffix,
            CreateUrl: "/BusinessesEdit/Create" + PanelSuffix,
            SearchParam: "q",
            ChangedEvent: "businesses:changed",
            Relations: Array.Empty<PanelRelation>()),
        new PanelEntity(
            Key: "users",
            Title: "Users",
            MasterUrl: "/Users" + PanelSuffix,
            ResultsUrl: "/Users/Results" + PanelSuffix,
            OpenUrl: "/UsersEdit/Open/{id}" + PanelSuffix,
            CreateUrl: "/UsersEdit/Create" + PanelSuffix,
            SearchParam: "q",
            ChangedEvent: "users:changed",
            // User.ContactId is the domain's optional foreign key to a
            // contact (src/domain/types.ts, src/agent/contract.ts): an
            // empty Represents-contact cell links to the contacts create.
            Relations: new[]
            {
                new PanelRelation("contactId", "contacts", "+ Add contact"),
            }),
        new PanelEntity(
            Key: "periods",
            Title: "Periods",
            MasterUrl: "/Periods" + PanelSuffix,
            ResultsUrl: "/Periods/Results" + PanelSuffix,
            OpenUrl: "/PeriodsEdit/Open/{id}" + PanelSuffix,
            CreateUrl: "/PeriodsEdit/Create" + PanelSuffix,
            SearchParam: "q",
            ChangedEvent: "periods:changed",
            // Period.BusinessId is the domain's foreign key to a business:
            // a period whose business no longer exists shows the create
            // link in its Business cell.
            Relations: new[]
            {
                new PanelRelation("businessId", "businesses", "+ Add business"),
            }),
        // Phase 3 (Dec 24, 2026) — NEW entities: the schema-forms
        // for the PUBLIC-schema PayLedger tables (entry +
        // paymentRecord in the entity JSON). Relations are EMPTY
        // here on purpose: their FK targets (public.periods,
        // public.accounts) have no MVC form in this host, so
        // there is no create URL to resolve — the relations live
        // in the entity JSON (Schema/entity-schema.json).
        new PanelEntity(
            Key: "entries",
            Title: "Entries",
            MasterUrl: "/Entries" + PanelSuffix,
            ResultsUrl: "/Entries/Results" + PanelSuffix,
            OpenUrl: "/EntriesEdit/Open/{id}" + PanelSuffix,
            CreateUrl: "/EntriesEdit/Create" + PanelSuffix,
            SearchParam: "q",
            ChangedEvent: "entries:changed",
            Relations: Array.Empty<PanelRelation>()),
        new PanelEntity(
            Key: "paymentRecords",
            Title: "Payment Records",
            MasterUrl: "/PaymentRecords" + PanelSuffix,
            ResultsUrl: "/PaymentRecords/Results" + PanelSuffix,
            OpenUrl: "/PaymentRecordsEdit/Open/{id}" + PanelSuffix,
            CreateUrl: "/PaymentRecordsEdit/Create" + PanelSuffix,
            SearchParam: "q",
            ChangedEvent: "paymentRecords:changed",
            Relations: Array.Empty<PanelRelation>()),
    };

    public static PanelEntity? Find(string key) =>
        Entities.FirstOrDefault(e => e.Key == key);

    public static PanelRelation? Relation(string entityKey, string field) =>
        Find(entityKey)?.Relations.FirstOrDefault(r => r.Field == field);

    /// <summary>The declared createUrl of an entity, or null when the key is unknown.</summary>
    public static string? CreateUrl(string entityKey) => Find(entityKey)?.CreateUrl;

    /// <summary>The declared openUrl of an entity with the record id
    /// filled in, or null when the key is unknown.</summary>
    public static string? OpenUrl(string entityKey, int id) =>
        Find(entityKey)?.OpenUrl.Replace("{id}", id.ToString());

    /// <summary>The same URL without the panel-mode suffix, for standalone pages.</summary>
    public static string PlainUrl(string panelUrl) =>
        panelUrl.EndsWith(PanelSuffix, StringComparison.Ordinal)
            ? panelUrl[..^PanelSuffix.Length]
            : panelUrl;
}
