using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;

namespace ReactTemplate.Support;

/// <summary>
/// The server→shell PUSH channel (Dec 24, 2026) — NEW file.
/// ASP.NET Core's NATIVE WebSocket support (no SignalR, per
/// Ojas's direction), following the pattern PayLedger adopted
/// the same day: the server pushes a lightweight change
/// NOTIFICATION only — which entity changed, named in the panel
/// manifest's changedEvent vocabulary ("entries:changed") —
/// never data. The shell answers a notification by enqueueing
/// refreshes for the affected panels through its refresh
/// queue, and the panels refetch over the normal HTTP path.
///
/// Who notifies: every write path funnels through the EF
/// repositories (panel form posts AND the Ask dispatcher's
/// writes call the same repositories), so the repositories call
/// <see cref="NotifyChanged"/> after a successful save/delete;
/// the direct-entity service does the same after an insert /
/// update. A notification with no connected shells is a no-op.
///
/// The endpoint is mapped in Program.cs at /Panels/Events,
/// behind the same authentication as the other data surfaces.
/// Sends are serialized per socket; a socket that fails a send
/// is dropped.
/// </summary>
public static class PanelChangeHub
{
    private static readonly ConcurrentDictionary<WebSocket, SemaphoreSlim> Sockets = new();

    /// <summary>Schema-document keys whose manifest key differs
    /// (the direct-entity service speaks schema keys; the shell
    /// resolves manifest keys).</summary>
    private static readonly Dictionary<string, string> ManifestAliases =
        new(StringComparer.OrdinalIgnoreCase)
        {
            ["entry"] = "entries",
            ["paymentRecord"] = "paymentRecords",
        };

    public static int ConnectionCount => Sockets.Count;

    public static void Register(WebSocket socket) =>
        Sockets.TryAdd(socket, new SemaphoreSlim(1, 1));

    public static void Unregister(WebSocket socket)
    {
        if (Sockets.TryRemove(socket, out var gate))
        {
            gate.Dispose();
        }
    }

    /// <summary>The changedEvent a key broadcasts under: the
    /// manifest's own vocabulary when the entity is hosted,
    /// "{key}:changed" for schema-only entities.</summary>
    public static string EventFor(string entityKey)
    {
        var manifestKey = ManifestAliases.TryGetValue(entityKey, out var alias) ? alias : entityKey;
        var entity = PanelManifest.Entities.FirstOrDefault(e =>
            string.Equals(e.Key, manifestKey, StringComparison.OrdinalIgnoreCase));
        return entity?.ChangedEvent ?? $"{manifestKey}:changed";
    }

    /// <summary>The manifest key a notification names.</summary>
    public static string ManifestKeyFor(string entityKey) =>
        ManifestAliases.TryGetValue(entityKey, out var alias) ? alias : entityKey;

    /// <summary>Broadcast one change notification for an entity.
    /// Fire-and-forget by design: a write never waits on (or
    /// fails because of) the push channel.</summary>
    public static void NotifyChanged(string entityKey)
    {
        if (Sockets.IsEmpty) return;
        var payload = JsonSerializer.Serialize(new
        {
            entity = ManifestKeyFor(entityKey),
            @event = EventFor(entityKey),
        });
        _ = BroadcastAsync(payload);
    }

    private static async Task BroadcastAsync(string payload)
    {
        var bytes = Encoding.UTF8.GetBytes(payload);
        foreach (var (socket, gate) in Sockets)
        {
            if (socket.State != WebSocketState.Open)
            {
                Unregister(socket);
                continue;
            }
            try
            {
                await gate.WaitAsync();
                try
                {
                    await socket.SendAsync(
                        new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true,
                        CancellationToken.None);
                }
                finally
                {
                    gate.Release();
                }
            }
            catch
            {
                // A dead socket must not take the broadcast (or
                // the write that triggered it) down with it.
                Unregister(socket);
            }
        }
    }
}
