using ReactTemplate.Models;

namespace ReactTemplate.Services;

/// <summary>
/// The one service layer every driver uses: the two MVC
/// controllers, the panel fragments they render, and the agent
/// contract all call this — no driver calls another driver, and
/// no business logic lives in a controller.
/// </summary>
public interface IContactRepository
{
    /// <summary>Contacts matching the lookup text (name, email,
    /// phone, or company, case-insensitive substring). A null or
    /// blank query returns every contact, in name order.</summary>
    IReadOnlyList<Contact> Search(string? query);

    /// <summary>The contact with this id, or null.</summary>
    Contact? GetById(int id);

    /// <summary>Add a new contact; the repository assigns its id.
    /// Returns the stored record.</summary>
    Contact Add(Contact contact);

    /// <summary>Replace the stored record with the same id.
    /// Returns the stored record, or null when no such id.</summary>
    Contact? Update(Contact contact);

    /// <summary>Remove the contact with this id. Returns true when
    /// a record was removed.</summary>
    bool Delete(int id);
}
