// The PanelHost sample host (Dec 24, 2026): what a host supplies
// is visible here in miniature — the repository registration,
// the MVC pipeline, and the dev CORS policy the React shell
// needs (a production host serves shell + app from one origin
// and drops the policy). The Ask layer is OPTIONAL for a host:
// add the Microsoft.Extensions.AI packages and the Agent folder
// from the reference host (ReactTemplate/Agent) when wanted —
// see LIBRARY.md, "Include the library in an existing project".
using SampleHost.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllersWithViews();
builder.Services.AddSingleton<IWidgetRepository, WidgetRepository>();

builder.Services.AddCors(options =>
{
    options.AddPolicy("ReactShell", policy => policy
        .WithOrigins("http://localhost:5173", "http://127.0.0.1:5173")
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials()
        .WithExposedHeaders("HX-Trigger"));
});

var app = builder.Build();

app.UseStaticFiles();
app.UseRouting();
app.UseCors("ReactShell");
app.UseAuthorization();

app.MapControllerRoute(
    name: "default",
    pattern: "{controller=Widgets}/{action=Index}/{id?}");

app.Run();
