using System.ComponentModel.DataAnnotations;
using ReactTemplate.Models;

namespace ReactTemplate.ViewModels;

/// <summary>
/// The entry edit form's model (Dec 24, 2026) — NEW, Phase 3.
/// Id 0 means "new entry" (the form opened from the master's
/// New button); a real id means the form edits that record.
/// The form is deliberately SLIM (the slim-forms principle):
/// it edits the fields a person types — period, date, item,
/// forecast, adjustment, status, paid date, note, and the
/// optional account. The record's locked / added-to-credit /
/// sort-order columns are NOT form fields; the repository
/// carries them through untouched (the dispatcher rebuilds
/// them from the stored record on an agent save, the same way
/// a form post does).
/// </summary>
public class EntryFormViewModel
{
    public int Id { get; set; }

    [Required, StringLength(80)]
    [Display(Name = "Period")]
    public string PeriodId { get; set; } = "";

    [StringLength(80)]
    [Display(Name = "Account")]
    public string? AccountId { get; set; }

    [Required, StringLength(40)]
    [Display(Name = "Date")]
    public string EntryDate { get; set; } = "";

    [Required, StringLength(200)]
    public string Item { get; set; } = "";

    public decimal Forecast { get; set; }

    public decimal Adjustment { get; set; }

    [Required, StringLength(40)]
    public string Status { get; set; } = "pending";

    [DataType(DataType.Date)]
    [Display(Name = "Paid")]
    public DateOnly? PaidDate { get; set; }

    [StringLength(500)]
    public string? Note { get; set; }

    public static EntryFormViewModel FromEntry(Entry entry) => new()
    {
        Id = entry.Id,
        PeriodId = entry.PeriodId,
        AccountId = entry.AccountId,
        EntryDate = entry.EntryDate,
        Item = entry.Item,
        Forecast = entry.Forecast,
        Adjustment = entry.Adjustment,
        Status = entry.Status,
        PaidDate = entry.PaidDate,
        Note = entry.Note,
    };

    /// <summary>The record this form describes. The non-form
    /// columns start from <paramref name="carry"/> (the stored
    /// record on an update; a fresh record on an add) so a save
    /// never silently clears them.</summary>
    public Entry ToEntry(Entry? carry = null) => new()
    {
        Id = Id,
        PeriodId = PeriodId.Trim(),
        AccountId = string.IsNullOrWhiteSpace(AccountId) ? null : AccountId.Trim(),
        EntryDate = EntryDate.Trim(),
        Item = Item.Trim(),
        Forecast = Forecast,
        Adjustment = Adjustment,
        Status = Status.Trim(),
        Locked = carry?.Locked ?? false,
        PaidDate = PaidDate,
        Note = string.IsNullOrWhiteSpace(Note) ? null : Note.Trim(),
        AddedToCredit = carry?.AddedToCredit,
        AddedNote = carry?.AddedNote,
        SortOrder = carry?.SortOrder ?? 0,
    };
}
