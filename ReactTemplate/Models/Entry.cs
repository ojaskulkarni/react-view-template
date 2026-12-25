namespace ReactTemplate.Models;

/// <summary>
/// One ledger entry (Dec 24, 2026) — NEW domain model for
/// Phase 3, mirroring the live PayLedger table public.entries
/// (schema verified Dec 24, 2026 via information_schema; see
/// Data/PanelDbContext.cs, EntryRow). Unlike the rvt entities,
/// this table lives in the PUBLIC schema of the hosted
/// database and predates this template: period_id / account_id
/// are TEXT keys into public.periods / public.accounts, and
/// entry_date is stored as text. The domain Id is int, like
/// every other domain model here; the row's bigint id is cast
/// at the repository boundary (Services/EfRepositories.cs).
/// The edit form is deliberately slim (the slim-forms
/// principle): the form view model edits period, date, item,
/// forecast, adjustment, status, paid date, note and the
/// optional account; locked / added_to_credit / added_note /
/// sort_order ride on the record but are not form fields.
/// </summary>
public class Entry
{
    public int Id { get; set; }
    public string PeriodId { get; set; } = "";
    public string? AccountId { get; set; }
    public string EntryDate { get; set; } = "";
    public string Item { get; set; } = "";
    public decimal Forecast { get; set; }
    public decimal Adjustment { get; set; }
    public string Status { get; set; } = "pending";
    public bool Locked { get; set; }
    public DateOnly? PaidDate { get; set; }
    public string? Note { get; set; }
    public decimal? AddedToCredit { get; set; }
    public string? AddedNote { get; set; }
    public int SortOrder { get; set; }
}
