using ReactTemplate.Models;

namespace ReactTemplate.Services;

/// <summary>
/// Businesses, the same service-layer shape as IContactRepository:
/// the master + edit controllers call this; no business logic lives
/// in a controller.
/// </summary>
public interface IBusinessRepository
{
    /// <summary>Businesses matching the lookup text (name,
    /// case-insensitive substring). A null or blank query returns
    /// every business, in name order.</summary>
    IReadOnlyList<Business> Search(string? query);

    /// <summary>The business with this id, or null.</summary>
    Business? GetById(int id);

    /// <summary>Add a new business; the repository assigns its id.
    /// Returns the stored record.</summary>
    Business Add(Business business);

    /// <summary>Replace the stored record with the same id.
    /// Returns the stored record, or null when no such id.</summary>
    Business? Update(Business business);

    /// <summary>Remove the business with this id. Returns true when
    /// a record was removed.</summary>
    bool Delete(int id);
}
