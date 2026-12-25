using System.ComponentModel.DataAnnotations;
using SampleHost.Models;

namespace SampleHost.ViewModels;

/// <summary>The widget edit form's model. Id 0 means "new
/// widget"; a real id edits that record.</summary>
public class WidgetFormViewModel
{
    public int Id { get; set; }

    [Required, StringLength(120)]
    public string Name { get; set; } = "";

    [Required, StringLength(60)]
    public string Category { get; set; } = "";

    public static WidgetFormViewModel FromWidget(Widget widget) => new()
    {
        Id = widget.Id,
        Name = widget.Name,
        Category = widget.Category,
    };

    public Widget ToWidget() => new() { Id = Id, Name = Name, Category = Category };
}
