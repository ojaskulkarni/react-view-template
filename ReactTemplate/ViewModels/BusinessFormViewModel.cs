using System.ComponentModel.DataAnnotations;
using ReactTemplate.Models;

namespace ReactTemplate.ViewModels;

/// <summary>
/// The business edit form's model. Id 0 means "new business"; a real
/// id means the form edits that record.
/// </summary>
public class BusinessFormViewModel
{
    public int Id { get; set; }

    [Required, StringLength(120)]
    public string Name { get; set; } = "";

    public static BusinessFormViewModel FromBusiness(Business business) => new()
    {
        Id = business.Id,
        Name = business.Name,
    };

    public Business ToBusiness() => new()
    {
        Id = Id,
        Name = Name.Trim(),
    };
}
