using ReactTemplate.Models;

namespace ReactTemplate.ViewModels;

/// <summary>The master view's model: the lookup text and the
/// contacts it matched.</summary>
public class ContactsIndexViewModel
{
    public string? Query { get; set; }
    public IReadOnlyList<Contact> Contacts { get; set; } = Array.Empty<Contact>();
}
