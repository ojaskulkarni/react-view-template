using Microsoft.EntityFrameworkCore;
using ReactTemplate.Data;
using ReactTemplate.Services;
using System.ClientModel;
using System.Net.WebSockets;
using Microsoft.Extensions.AI;
using OpenAI;
using ReactTemplate.Agent;
using ReactTemplate.Auth;
using ReactTemplate.Schema;
using ReactTemplate.Support;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllersWithViews();

// ------------------------------------------------------------ auth
// Authentication is the library's startup call (Dec 24, 2026,
// Auth/PanelHostAuth.cs — part of PanelHost): ONE call registers
// the sign-in mechanism for the configured Auth:Mode ("cookie"
// default — the standard sign-in cookie carrying the employee
// record's claims, issued for the library's ONE seeded test
// user; "windows" — the preferred network sign-in via Negotiate,
// feeding the same mechanism; "none" — no auth, no gate) AND
// seeds the test user into the employee directory. It also
// installs the ACCESS GATE: a fallback authorization policy
// requiring an authenticated user for every endpoint — manifest,
// fragments, agent contract/dispatch, Ask; only the sign-in
// page is anonymous. The signed-in role feeds the Ask
// confirmation gate + entity updatableBy checks. Full design +
// the production swap point: DELIVERY-ask-layer.md §22.
builder.AddPanelHostAuth();
// --------------------------------------------------------- data layer
// THE one data path (Dec 24, 2026): EF Core over the configured
// connection string (Npgsql), repositories behind the existing
// interfaces (Services/EfRepositories.cs over
// Data/PanelDbContext.cs). The connection string is read through
// standard configuration — GetConnectionString("PanelDb"):
// locally that is user secrets / appsettings; hosted on Azure it
// comes from the App Service Configuration connection-strings
// setting, which overrides the file. The VALUE lives only in
// those configuration sources — never in this repo, the notes,
// or logs. There is NO in-memory runtime fallback (removed on
// Ojas's direction): without a configured connection string the
// app does not run its data layer and stops here with the
// reason, plainly.
var connectionString = builder.Configuration.GetConnectionString("PanelDb");
if (string.IsNullOrWhiteSpace(connectionString))
{
    throw new InvalidOperationException(
        "ConnectionStrings:PanelDb is not configured. The data layer is EF Core on the " +
        "configured connection string only (no in-memory fallback). Supply it via user " +
        "secrets / appsettings locally, or the App Service Configuration connection-" +
        "strings setting when hosted on Azure.");
}
builder.Services.AddDbContextFactory<PanelDbContext>(options =>
    options.UseNpgsql(connectionString));
builder.Services.AddSingleton<IContactRepository, EfContactRepository>();
builder.Services.AddSingleton<IBusinessRepository, EfBusinessRepository>();
builder.Services.AddSingleton<IUserRepository, EfUserRepository>();
builder.Services.AddSingleton<IPeriodRepository, EfPeriodRepository>();
// Phase 3 (Dec 24, 2026) — NEW: the two PUBLIC-schema
// repositories behind the entries / payment-records form pairs.
builder.Services.AddSingleton<IEntryRepository, EfEntryRepository>();
builder.Services.AddSingleton<IPaymentRecordRepository, EfPaymentRecordRepository>();

// ------------------------------------------------- schema pipeline
// Phase 3 (Dec 24, 2026) — NEW: the EF→entity-JSON pipeline
// (Schema/ folder). SchemaStore serves the entity document +
// mapping (paths from configuration: Schema:EntityJsonPath /
// Schema:MappingJsonPath, defaults under the Schema folder —
// the config-driven specifics mechanism for this round);
// SchemaIntrospector reads the live information_schema over
// the SAME configured connection string (its value is never
// logged or written anywhere); DirectEntityService is the
// allowlisted direct data surface behind /Schema/Data;
// SchemaStartup refreshes the document at startup ONLY when
// Schema:RefreshOnStartup is true (default false — the
// checked-in document is served otherwise).
builder.Services.AddSingleton(sp =>
    SchemaStore.FromConfiguration(builder.Configuration, builder.Environment.ContentRootPath));
builder.Services.AddSingleton(new SchemaIntrospector(connectionString));
builder.Services.AddSingleton(sp => new DirectEntityService(
    sp.GetRequiredService<SchemaStore>(), connectionString));
builder.Services.AddHostedService<SchemaStartup>();

// Ask layer (Dec 24, 2026, additive): the gate settings and the AI
// provider settings are pulled ONCE at startup from configuration.
// The IChatClient exists only when a provider is configured —
// Ai:Provider = "stub" selects the scripted test client; Endpoint +
// Model select an OpenAI-compatible provider. With neither, the
// Ask endpoint answers "AI provider not configured" (never a crash)
// and nothing else changes.
var aiSettings = builder.Configuration.GetSection("Ai").Get<AiSettings>() ?? new AiSettings();
var askSettings = builder.Configuration.GetSection("Ask").Get<AskSettings>() ?? new AskSettings();
builder.Services.AddSingleton(aiSettings);
builder.Services.AddSingleton(askSettings);
// Shell visibility (Dec 25, 2026, PanelHost 0.5.0): the "Shell"
// section's startup visibility for the shell's five surfaces,
// bound once here like the Ask settings; PanelsController
// serves it on the manifest document. Defaults all shown.
var shellSettings = builder.Configuration.GetSection("Shell").Get<ShellSettings>() ?? new ShellSettings();
builder.Services.AddSingleton(shellSettings);
builder.Services.AddSingleton<AgentDispatcher>();
builder.Services.AddSingleton<AskService>(sp => new AskService(
    sp.GetService<IChatClient>(),
    sp.GetRequiredService<AgentDispatcher>(),
    askSettings,
    aiSettings,
    // The Ask raw-SELECT runner, on the same PanelDb connection
    // string the data layer uses (config only — never logged).
    new RawSelectRunner(connectionString),
    // The schema store, for the Ask Excel-import mapping.
    sp.GetRequiredService<SchemaStore>()));
if (aiSettings.UseStub)
{
    builder.Services.AddSingleton<IChatClient>(new StubChatClient());
}
else if (aiSettings.HasProvider)
{
    builder.Services.AddSingleton<IChatClient>(_ => new OpenAIClient(
        new ApiKeyCredential(string.IsNullOrWhiteSpace(aiSettings.ApiKey) ? "not-set" : aiSettings.ApiKey),
        new OpenAIClientOptions { Endpoint = new Uri(aiSettings.Endpoint) })
        .GetChatClient(aiSettings.Model)
        .AsIChatClient());
}

// Dev CORS for the React View Template shell (the Vite dev server):
// the shell fetches the MVC fragments cross-origin WITH credentials
// so the antiforgery cookie set by a fragment GET flows back on the
// form POST. POC setting — a production host serves the shell and
// this app from one origin and needs no CORS policy at all.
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
app.UseAuthentication();
app.UseAuthorization();

// ------------------------------------------------- push channel
// The server→shell change push (Dec 24, 2026): ASP.NET Core's
// NATIVE WebSockets (no SignalR). A connected shell receives
// lightweight change notifications only — { entity, event } in
// the manifest's changedEvent vocabulary, no data — and answers
// by enqueueing refreshes through its refresh queue; panels
// refetch over HTTP as usual. Same authentication as the other
// data surfaces: an unauthenticated handshake gets a flat 401,
// never a login redirect (PanelHostAuth's data-surface rule).
app.UseWebSockets();
app.Map("/Panels/Events", async context =>
{
    if (context.User.Identity?.IsAuthenticated != true)
    {
        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
        return;
    }
    if (!context.WebSockets.IsWebSocketRequest)
    {
        context.Response.StatusCode = StatusCodes.Status400BadRequest;
        return;
    }
    using var socket = await context.WebSockets.AcceptWebSocketAsync();
    PanelChangeHub.Register(socket);
    var buffer = new byte[1024];
    try
    {
        // The shell never sends application messages; the loop
        // exists to observe the close frame and keep the socket
        // registered until then.
        while (socket.State == WebSocketState.Open)
        {
            var result = await socket.ReceiveAsync(new ArraySegment<byte>(buffer), CancellationToken.None);
            if (result.MessageType == WebSocketMessageType.Close) break;
        }
    }
    catch (WebSocketException)
    {
        // An abrupt disconnect is a normal end for a push socket.
    }
    finally
    {
        PanelChangeHub.Unregister(socket);
        if (socket.State is WebSocketState.Open or WebSocketState.CloseReceived)
        {
            await socket.CloseAsync(
                WebSocketCloseStatus.NormalClosure, "bye", CancellationToken.None);
        }
    }
});

// Routing (Dec 24, 2026, shell-default fix): the controller route
// deliberately carries NO default controller. Standalone MVC pages
// live at their own routes (/Contacts, /Periods, /Account/Login,
// …) and panel fragments at those routes with ?panel=1. The root
// "/" matches NO controller route, so it falls through to the
// fallback below and serves the React shell (index.html) — the
// shell is the default landing, and the post-sign-in redirect
// (ReturnUrl=%2F) lands on it. The auth gate is unchanged: the
// fallback policy still challenges an anonymous hit on "/" to
// /Account/Login first, and /Account/* routes are controller
// routes matched before the fallback, so they are never
// swallowed by the shell.
app.MapControllerRoute(
    name: "default",
    pattern: "{controller}/{action=Index}/{id?}");
app.MapFallbackToFile("index.html");

app.Run();
