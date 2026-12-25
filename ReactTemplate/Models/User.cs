namespace ReactTemplate.Models;

/// <summary>
/// A shell user, mirroring the shell's domain record
/// (src/domain/types.ts: AppUser { id, name, role, contactId? }).
/// <see cref="ContactId"/> is set only for role "contact": the domain
/// contact this user represents — the entity's related-entity column.
/// </summary>
public class User
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Role { get; set; } = "regular";
    public int? ContactId { get; set; }
}
