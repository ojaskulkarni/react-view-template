using System.ComponentModel.DataAnnotations;
using ReactTemplate.Models;

namespace ReactTemplate.ViewModels;

/// <summary>
/// The period edit form's model. Id 0 means "new period"; a real id
/// means the form edits that record. BusinessOptions feeds the
/// business select and is populated by the controller, never posted.
/// </summary>
public class PeriodFormViewModel
{
    public int Id { get; set; }

    [Required, Range(1, int.MaxValue, ErrorMessage = "Pick a business.")]
    [Display(Name = "Business")]
    public int BusinessId { get; set; }

    [Required, StringLength(120)]
    public string Label { get; set; } = "";

    [Required, RegularExpression("pending|upcoming|complete",
        ErrorMessage = "Status must be pending, upcoming, or complete.")]
    public string Status { get; set; } = "pending";

    [DataType(DataType.Date)]
    [Display(Name = "Starts")]
    public DateOnly? StartsOn { get; set; }

    [DataType(DataType.Date)]
    [Display(Name = "Ends")]
    public DateOnly? EndsOn { get; set; }

    public IReadOnlyList<Business> BusinessOptions { get; set; } = Array.Empty<Business>();

    // The related-entities structure data (the manifest's
    // periods.businessId relation), populated by the controller:
    // the resolved business name (null when the business no longer
    // exists) + the manifest-resolved open/create URLs the edit
    // form's Related section renders. Never posted.
    public string? RelatedBusinessName { get; set; }
    public string? RelatedOpenUrl { get; set; }
    public string? RelatedCreateLabel { get; set; }
    public string? RelatedCreateUrl { get; set; }
    public string RelatedEntityKey { get; set; } = "";

    public static PeriodFormViewModel FromPeriod(Period period) => new()
    {
        Id = period.Id,
        BusinessId = period.BusinessId,
        Label = period.Label,
        Status = period.Status,
        StartsOn = period.StartsOn,
        EndsOn = period.EndsOn,
    };

    public Period ToPeriod() => new()
    {
        Id = Id,
        BusinessId = BusinessId,
        Label = Label.Trim(),
        Status = Status,
        StartsOn = StartsOn,
        EndsOn = EndsOn,
    };
}
