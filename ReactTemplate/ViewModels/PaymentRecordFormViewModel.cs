using System.ComponentModel.DataAnnotations;
using ReactTemplate.Models;

namespace ReactTemplate.ViewModels;

/// <summary>
/// The payment-record edit form's model (Dec 24, 2026) — NEW,
/// Phase 3. Id 0 means "new payment record"; a real id means
/// the form edits that record. The form is deliberately SLIM
/// (the slim-forms principle): kind, part, period, item,
/// account, amount, paid date. The record's split locators
/// (period label, entry/split index, entry date) and paid_at
/// are NOT form fields; the repository carries them through
/// untouched.
/// </summary>
public class PaymentRecordFormViewModel
{
    public int Id { get; set; }

    [Required, StringLength(80)]
    public string Kind { get; set; } = "";

    [Required, StringLength(80)]
    public string Part { get; set; } = "";

    [StringLength(80)]
    [Display(Name = "Period")]
    public string? PeriodId { get; set; }

    [Required, StringLength(200)]
    public string Item { get; set; } = "";

    [StringLength(80)]
    [Display(Name = "Account")]
    public string? AccountId { get; set; }

    [Required]
    public decimal Amount { get; set; }

    [Required, DataType(DataType.Date)]
    [Display(Name = "Paid")]
    public DateOnly? PaidDate { get; set; }

    public static PaymentRecordFormViewModel FromPaymentRecord(PaymentRecord record) => new()
    {
        Id = record.Id,
        Kind = record.Kind,
        Part = record.Part,
        PeriodId = record.PeriodId,
        Item = record.Item,
        AccountId = record.AccountId,
        Amount = record.Amount,
        PaidDate = record.PaidDate,
    };

    /// <summary>The record this form describes. The non-form
    /// columns start from <paramref name="carry"/> (the stored
    /// record on an update; a fresh record on an add) so a save
    /// never silently clears them. PaidDate is required by the
    /// form; the fallback only guards a hand-built model.</summary>
    public PaymentRecord ToPaymentRecord(PaymentRecord? carry = null) => new()
    {
        Id = Id,
        Kind = Kind.Trim(),
        Part = Part.Trim(),
        PeriodId = string.IsNullOrWhiteSpace(PeriodId) ? null : PeriodId.Trim(),
        PeriodLabel = carry?.PeriodLabel,
        EntryIndex = carry?.EntryIndex,
        SplitIndex = carry?.SplitIndex,
        EntryDate = carry?.EntryDate,
        Item = Item.Trim(),
        AccountId = string.IsNullOrWhiteSpace(AccountId) ? null : AccountId.Trim(),
        Amount = Amount,
        PaidDate = PaidDate ?? carry?.PaidDate ?? default,
        PaidAt = carry?.PaidAt ?? default,
    };
}
