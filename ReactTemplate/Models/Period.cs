namespace ReactTemplate.Models;

/// <summary>
/// A compliance review period, mirroring the shell's domain record
/// (src/domain/types.ts: Period { id, businessId, label, status,
/// startsOn?, endsOn? }). <see cref="BusinessId"/> is the entity's
/// related-entity column.
/// </summary>
public class Period
{
    public int Id { get; set; }
    public int BusinessId { get; set; }
    public string Label { get; set; } = "";
    public string Status { get; set; } = "pending";
    public DateOnly? StartsOn { get; set; }
    public DateOnly? EndsOn { get; set; }
}
