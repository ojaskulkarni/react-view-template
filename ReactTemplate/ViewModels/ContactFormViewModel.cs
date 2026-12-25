using System.ComponentModel.DataAnnotations;
using ReactTemplate.Models;

namespace ReactTemplate.ViewModels;

/// <summary>
/// The edit form's model: the contact fields plus validation. Id 0
/// means "new contact" (the form opened from the master's New
/// button); a real id means the form edits that record.
/// </summary>
public class ContactFormViewModel
{
    public int Id { get; set; }

    [Required, StringLength(80)]
    public string Name { get; set; } = "";

    [Required, EmailAddress, StringLength(120)]
    public string Email { get; set; } = "";

    [Phone, StringLength(40)]
    public string? Phone { get; set; }

    [StringLength(80)]
    public string? Company { get; set; }

    public static ContactFormViewModel FromContact(Contact contact) => new()
    {
        Id = contact.Id,
        Name = contact.Name,
        Email = contact.Email,
        Phone = contact.Phone,
        Company = contact.Company,
    };

    public Contact ToContact() => new()
    {
        Id = Id,
        Name = Name.Trim(),
        Email = Email.Trim(),
        Phone = Phone?.Trim() ?? "",
        Company = Company?.Trim() ?? "",
    };
}
