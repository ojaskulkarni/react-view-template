using ReactTemplate.Models;

namespace ReactTemplate.Services;

/// <summary>
/// Shell users, the same service-layer shape as IContactRepository:
/// the master + edit controllers call this; no business logic lives
/// in a controller.
/// </summary>
public interface IUserRepository
{
    /// <summary>Users matching the lookup text (name or role,
    /// case-insensitive substring). A null or blank query returns
    /// every user, in name order.</summary>
    IReadOnlyList<User> Search(string? query);

    /// <summary>The user with this id, or null.</summary>
    User? GetById(int id);

    /// <summary>Add a new user; the repository assigns its id.
    /// Returns the stored record.</summary>
    User Add(User user);

    /// <summary>Replace the stored record with the same id.
    /// Returns the stored record, or null when no such id.</summary>
    User? Update(User user);

    /// <summary>Remove the user with this id. Returns true when a
    /// record was removed.</summary>
    bool Delete(int id);
}
