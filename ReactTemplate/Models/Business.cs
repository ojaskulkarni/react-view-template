namespace ReactTemplate.Models;

/// <summary>
/// A business, mirroring the shell's domain record
/// (src/domain/types.ts: Business { id, name }).
/// </summary>
public class Business
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
}
