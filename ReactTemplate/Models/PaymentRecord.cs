namespace ReactTemplate.Models;

/// <summary>
/// One payment record (Dec 24, 2026) — NEW domain model for
/// Phase 3, mirroring the live PayLedger table
/// public.payment_records (schema verified Dec 24, 2026 via
/// information_schema; see Data/PanelDbContext.cs,
/// PaymentRecordRow). The table lives in the PUBLIC schema of
/// the hosted database and predates this template: it logs a
/// payment against a period/entry split (kind + part identify
/// the payment stream; period_id is a TEXT key into
/// public.periods, entry_index / split_index locate the entry
/// split it paid). The domain Id is int, like every other
/// domain model here; the row's bigint id is cast at the
/// repository boundary (Services/EfRepositories.cs). The edit
/// form is deliberately slim (the slim-forms principle): kind,
/// part, period, item, account, amount, paid date; the split
/// locators and paid_at ride on the record but are not form
/// fields.
/// </summary>
public class PaymentRecord
{
    public int Id { get; set; }
    public string Kind { get; set; } = "";
    public string Part { get; set; } = "";
    public string? PeriodId { get; set; }
    public string? PeriodLabel { get; set; }
    public int? EntryIndex { get; set; }
    public int? SplitIndex { get; set; }
    public string? EntryDate { get; set; }
    public string Item { get; set; } = "";
    public string? AccountId { get; set; }
    public decimal Amount { get; set; }
    public DateOnly PaidDate { get; set; }
    public DateTimeOffset PaidAt { get; set; }
}
