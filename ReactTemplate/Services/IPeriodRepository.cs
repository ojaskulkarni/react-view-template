using ReactTemplate.Models;

namespace ReactTemplate.Services;

/// <summary>
/// Compliance periods, the same service-layer shape as
/// IContactRepository: the master + edit controllers call this; no
/// business logic lives in a controller.
/// </summary>
public interface IPeriodRepository
{
    /// <summary>Periods matching the lookup text (label or status,
    /// case-insensitive substring). A null or blank query returns
    /// every period, in business then label order.</summary>
    IReadOnlyList<Period> Search(string? query);

    /// <summary>The period with this id, or null.</summary>
    Period? GetById(int id);

    /// <summary>Add a new period; the repository assigns its id.
    /// Returns the stored record.</summary>
    Period Add(Period period);

    /// <summary>Replace the stored record with the same id.
    /// Returns the stored record, or null when no such id.</summary>
    Period? Update(Period period);

    /// <summary>Remove the period with this id. Returns true when
    /// a record was removed.</summary>
    bool Delete(int id);
}
