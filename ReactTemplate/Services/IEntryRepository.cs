using ReactTemplate.Models;

namespace ReactTemplate.Services;

/// <summary>
/// Entries service layer (Dec 24, 2026) — NEW interface, Phase
/// 3. Same shape as IContactRepository: the two MVC controllers,
/// the panel fragments they render, and the agent contract all
/// call this — no driver calls another driver, and no business
/// logic lives in a controller.
/// </summary>
public interface IEntryRepository
{
    /// <summary>Entries matching the lookup text (period id,
    /// entry date, item, or status, case-insensitive substring).
    /// A null or blank query returns every entry, in entry-date
    /// then sort order.</summary>
    IReadOnlyList<Entry> Search(string? query);

    /// <summary>The entry with this id, or null.</summary>
    Entry? GetById(int id);

    /// <summary>Add a new entry; the repository assigns its id.
    /// Returns the stored record.</summary>
    Entry Add(Entry entry);

    /// <summary>Replace the stored record with the same id.
    /// Returns the stored record, or null when no such id.</summary>
    Entry? Update(Entry entry);

    /// <summary>Remove the entry with this id. Returns true when
    /// a record was removed.</summary>
    bool Delete(int id);
}
