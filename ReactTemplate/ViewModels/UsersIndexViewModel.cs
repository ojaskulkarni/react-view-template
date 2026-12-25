using ReactTemplate.Models;

namespace ReactTemplate.ViewModels;

/// <summary>
/// The users master view's model: the lookup text, the users it
/// matched, the contact names for the Represents-contact column
/// (id → name, resolved by the controller), and the related-entity
/// create link data from the panel manifest — the label and the
/// contacts createUrl a row with an empty Represents-contact cell
/// renders. A null RelatedCreateUrl renders no link.
/// </summary>
public class UsersIndexViewModel
{
    public string? Query { get; set; }
    public IReadOnlyList<User> Users { get; set; } = Array.Empty<User>();
    public IReadOnlyDictionary<int, string> ContactNames { get; set; } =
        new Dictionary<int, string>();
    public string? RelatedCreateLabel { get; set; }
    public string? RelatedCreateUrl { get; set; }
    public string RelatedEntityKey { get; set; } = "";
}
