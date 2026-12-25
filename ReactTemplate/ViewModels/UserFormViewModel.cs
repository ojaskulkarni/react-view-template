using System.ComponentModel.DataAnnotations;
using ReactTemplate.Models;

namespace ReactTemplate.ViewModels;

/// <summary>
/// The user edit form's model. Id 0 means "new user"; a real id means
/// the form edits that record. ContactId is the optional contact this
/// user represents (role "contact"); ContactOptions feeds the select
/// and is populated by the controller, never posted.
/// </summary>
public class UserFormViewModel
{
    public int Id { get; set; }

    [Required, StringLength(80)]
    public string Name { get; set; } = "";

    [Required, RegularExpression("admin|regular|contact",
        ErrorMessage = "Role must be admin, regular, or contact.")]
    public string Role { get; set; } = "regular";

    [Display(Name = "Represents contact")]
    public int? ContactId { get; set; }

    public IReadOnlyList<Contact> ContactOptions { get; set; } = Array.Empty<Contact>();

    // The related-entities structure data (the manifest's
    // users.contactId relation), populated by the controller: the
    // resolved contact name + the manifest-resolved open/create
    // URLs the edit form's Related section renders. Never posted.
    public string? RelatedContactName { get; set; }
    public string? RelatedOpenUrl { get; set; }
    public string? RelatedCreateLabel { get; set; }
    public string? RelatedCreateUrl { get; set; }
    public string RelatedEntityKey { get; set; } = "";

    public static UserFormViewModel FromUser(User user) => new()
    {
        Id = user.Id,
        Name = user.Name,
        Role = user.Role,
        ContactId = user.ContactId,
    };

    public User ToUser() => new()
    {
        Id = Id,
        Name = Name.Trim(),
        Role = Role,
        ContactId = ContactId,
    };
}
