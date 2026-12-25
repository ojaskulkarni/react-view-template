using System.Text.Json;
using Microsoft.Extensions.AI;
using Npgsql;

namespace ReactTemplate.Agent;

/// <summary>One Ask request from the shell.</summary>
public sealed class AskRequest
{
    public string? Prompt { get; set; }

    /// <summary>The caller's role, for the confirmation gate
    /// (the shell's current role; defaults to "regular").</summary>
    public string? Role { get; set; }

    /// <summary>True when the user confirmed a held update; the
    /// resubmitted call then passes the gate.</summary>
    public bool Confirmed { get; set; }

    /// <summary>When set, this previously-held operation is
    /// executed directly (after the gate re-check) as part of the
    /// call — the confirmation round-trip for a held write.</summary>
    public ConfirmedOperation? ConfirmOperation { get; set; }

    /// <summary>An image attached to the prompt (paste/attach in
    /// the Ask panel, Dec 24, 2026): travels with the prompt as
    /// image content through IChatClient (see AskImage).</summary>
    public AskImageAttachment? Image { get; set; }

    /// <summary>An Excel (.xlsx) or Word (.docx) file attached
    /// to the prompt (Dec 24, 2026): parsed server-side (see
    /// AskFile); the parsed content feeds the prompt as text,
    /// and an Excel file with ImportEntity set imports its rows
    /// through the contract write path.</summary>
    public AskFileAttachment? File { get; set; }

    /// <summary>The shell's open-panel context (Dec 25, 2026):
    /// the panels open in the browser RIGHT NOW — ids, titles,
    /// entity/record identity, and which one is active. The Ask
    /// layer resolves update intent against it (an update names
    /// the record whose EDIT PANEL is open, or the active panel)
    /// and treats it as the source of truth for "already open",
    /// so a resolved update works in the panel that is already
    /// there instead of spawning a duplicate. Sent by the shell
    /// with every Ask call (and with the confirmation
    /// resubmission, whose post-save refresh directive is chosen
    /// from it).</summary>
    public List<AskPanelContext>? Panels { get; set; }
}

/// <summary>One open panel in the shell, as the shell reports
/// it (Dec 25, 2026). PanelId/PanelKey/EntityKey/RecordId are
/// the descriptor identity the shell itself uses (recordKind +
/// recordId ride the panel descriptor); Title is the panel's
/// display title — for an edit panel opened from a list, the
/// record's display name.</summary>
public sealed class AskPanelContext
{
    public string? PanelId { get; set; }
    public string? Title { get; set; }
    public string? PanelKey { get; set; }
    public string? EntityKey { get; set; }
    public int? RecordId { get; set; }
    public bool Active { get; set; }
    /// <summary>Whether the descriptor is currently open in the
    /// shell. Missing values from older clients remain open. The
    /// shell also sends closed built-in panels so Ask can open them.</summary>
    public bool Open { get; set; } = true;
}

public sealed class ConfirmedOperation
{
    public string? Operation { get; set; }
    public JsonElement Parameters { get; set; }
}

/// <summary>
/// The Ask layer: an English prompt → an IChatClient with function
/// calling → the contract tools (dispatched through
/// <see cref="AgentDispatcher"/>) and the panel-directive tools
/// (recorded for the shell to execute in the browser) → a summary.
///
/// The Ask layer: an English prompt → an IChatClient with function
/// calling → the contract tools (dispatched through
/// <see cref="AgentDispatcher"/>) and the panel-directive tools
/// (recorded for the shell to execute in the browser) → a summary.
///
/// Ported from the React Dashboard Template (Ojas, Dec 24, 2026):
/// the library's .NET bridge (library/dotnet/OjasKulkarni.Dashboard/
/// AskBridge.cs + Contract.cs) is a dispatcher over a DECLARED
/// contract with no agent intelligence inside it — this service
/// keeps that split: the contract (AgentContract, the Dashboard
/// Contract.cs analog: service model + relationships + declared
/// form fields) and the dispatcher (AgentDispatcher, the
/// IAskBridge analog) carry no intelligence; the model works only
/// through them. The prompt flow and refusal style come from the
/// Dashboard host's Ask panel (client/src/App.tsx: ASK_INTRO and
/// the command interpreter — "I couldn't match that to a panel
/// title. Ask me "panels" to see the list."), with the system
/// prompt engineered from the contract itself, the way the
/// Dashboard's Ask prompt is built from its declared SERVICE_MODEL
/// / AGENT_METHODS.
/// One deliberate extension beyond the Dashboard bridge, at Ojas's
/// direction: the Dashboard agent never fills a text box (it calls
/// actions with parameters and posts one structured submit on
/// save); this Ask ALSO manipulates the rendered panels directly
/// (scroll/highlight/field writes incl. bulk, save/cancel) through
/// the shell-side panel tools, because the View Template's panels
/// are dynamic manifest-driven forms.
///
/// The HEADLINE flow is dynamic entity creation: an English
/// "create …" request drives the entity's manifest create action
/// and surfaces its create form in a Dockview panel — the
/// open_create_panel directive is the first tool documented to the
/// model and the first the prompt teaches. Search/open/save/delete
/// stay available through the contract but are secondary.
///
/// NEW file (Dec 24, 2026, Ask layer). Reintegration inventory:
/// DELIVERY-ask-layer.md, "For Copilot reintegration".
/// </summary>
public sealed class AskService(
    IChatClient? chatClient,
    AgentDispatcher dispatcher,
    AskSettings settings,
    AiSettings aiSettings,
    RawSelectRunner? rawSelect = null,
    ReactTemplate.Schema.SchemaStore? schemaStore = null)
{
    public bool Configured => aiSettings.HasProvider && chatClient is not null;

    public const string NotConfiguredError =
        "AI provider not configured. Set Ai:Provider = \"stub\" for the scripted demo client, or Ai:Endpoint + Ai:Model (+ Ai:ApiKey) for an OpenAI-compatible provider, and restart.";

    public async Task<object> AskAsync(AskRequest request, CancellationToken cancellationToken = default)
    {
        // The raw-SELECT path (Dec 24, 2026): a prompt that IS a
        // SELECT never reaches the chat client — the guard
        // validates it, the runner executes it read-only on the
        // PanelDb connection, and the result returns as a table
        // for the Ask panel. It needs no AI provider (it is a
        // direct data path, like the contract reads), and a
        // rejection executes NOTHING. As a read, the run rides
        // the shell's prompt queue like every Ask run.
        if (rawSelect is not null && RawSelectGuard.LooksLikeSqlStatement(request.Prompt))
        {
            var problem = RawSelectGuard.Validate(request.Prompt!);
            if (problem is not null)
            {
                return new
                {
                    ok = false,
                    configured = true,
                    error = $"Raw SELECT rejected: {problem}",
                    settings = SettingsJson(),
                };
            }
            try
            {
                var result = await rawSelect.RunAsync(request.Prompt!, cancellationToken);
                return new
                {
                    ok = true,
                    configured = true,
                    reply = $"Query returned {result.Rows.Count} row(s).",
                    table = new
                    {
                        columns = result.Columns,
                        rows = result.Rows,
                    },
                    settings = SettingsJson(),
                };
            }
            catch (Exception e) when (e is PostgresException or InvalidOperationException or TimeoutException)
            {
                return new
                {
                    ok = false,
                    configured = true,
                    error = $"The query did not run: {e.Message}",
                    settings = SettingsJson(),
                };
            }
        }

        // The Excel/Word attachment (Dec 24, 2026): parsed
        // server-side BEFORE anything else runs — a malformed
        // file is a clear error and nothing is written. With an
        // import target, the rows go through the schema-JSON
        // mapping + the contract write path under the gate (no
        // AI provider needed, like the raw-SELECT path).
        // Without one, the parsed content feeds the prompt as
        // text below.
        string? fileText = null;
        if (request.File is not null)
        {
            try
            {
                var bytes = AskFile.Decode(request.File);
                if (AskFile.IsExcel(request.File.Name))
                {
                    var table = AskFile.ParseExcel(bytes);
                    if (!string.IsNullOrWhiteSpace(request.File.ImportEntity))
                    {
                        return ImportRows(request, table);
                    }
                    fileText = AskFile.TableToText(table);
                }
                else if (AskFile.IsWord(request.File.Name))
                {
                    fileText = AskFile.ParseWord(bytes);
                }
                else
                {
                    return new
                    {
                        ok = false,
                        configured = true,
                        error = "The attached file was refused: only .xlsx and .docx files are supported.",
                        settings = SettingsJson(),
                    };
                }
            }
            catch (AskFileException e)
            {
                return new
                {
                    ok = false,
                    configured = true,
                    error = $"The attached file was refused: {e.Message}",
                    settings = SettingsJson(),
                };
            }
        }

        if (!Configured)
        {
            return new
            {
                ok = false,
                configured = false,
                error = NotConfiguredError,
                settings = SettingsJson(),
            };
        }

        var prompt = (request.Prompt ?? "").Trim();
        if (fileText is not null)
        {
            // Parsed file content feeds the prompt as text.
            prompt = (prompt + $"\n\n[Attached file: {request.File!.Name}]\n" + fileText).Trim();
        }
        var context = new AskCallContext
        {
            Settings = settings,
            Role = string.IsNullOrWhiteSpace(request.Role) ? "regular" : request.Role.Trim(),
            Confirmed = request.Confirmed,
        };
        var directives = new List<object>();

        // The confirmation round-trip: a previously held operation
        // the user has now confirmed executes directly through the
        // dispatcher (gate re-checked with Confirmed = true).
        if (request.ConfirmOperation?.Operation is { } confirmedOp)
        {
            var op = AgentContract.FindOperation(confirmedOp.Trim().ToLowerInvariant());
            if (op is not null)
            {
                var entity = AgentContract.FindEntity(op.EntityKey)!;
                var decision = AskGate.Evaluate(settings, context.Role, entity.UpdatableBy, confirmed: true);
                if (decision.Allowed)
                {
                    var result = dispatcher.Execute(op.Name, request.ConfirmOperation.Parameters);
                    context.Calls.Add(new AskCallRecord(op.Name, op.Write, result));
                    // A confirmed save refreshes the record's
                    // edit panel when it is open (Dec 25, 2026):
                    // the form the update was staged in reloads
                    // from the saved record, so what it shows IS
                    // the saved state (and its dirty flag clears).
                    if (result.Ok && op.Kind == "save" &&
                        AgentParams.GetInt(request.ConfirmOperation.Parameters, "id") is { } savedId)
                    {
                        var editPanelId = AskPanelIds.EditPanelId(op.EntityKey, savedId);
                        if ((request.Panels ?? []).Any(p =>
                                string.Equals(p.PanelId, editPanelId, StringComparison.OrdinalIgnoreCase)))
                        {
                            directives.Add(new Dictionary<string, object?>
                            {
                                ["verb"] = "refresh",
                                ["panel"] = editPanelId,
                            });
                        }
                    }
                }
                else
                {
                    // A confirmation attempted by a caller who
                    // cannot confirm (e.g. the regular user — her
                    // sign-in cannot satisfy the supervisor gate)
                    // does NOT run the write: it stays HELD and
                    // the response says so, with the gate's reason.
                    context.HeldWrites.Add(new HeldWrite(
                        op.Name,
                        request.ConfirmOperation.Parameters,
                        decision.Reason));
                }
            }
        }

        // The image attachment (Dec 24, 2026): parsed strictly;
        // a malformed one is a clear error, never a silent drop.
        // The parsed image rides the user message as a
        // DataContent beside the prompt text — image content
        // through IChatClient, available to the mapped action.
        DataContent? imageContent = null;
        if (request.Image is not null)
        {
            var parsed = AskImage.ParseDataUrl(request.Image.DataUrl, out var problem);
            if (parsed is null)
            {
                return new
                {
                    ok = false,
                    configured = true,
                    error = $"The image attachment was refused: {problem}",
                    settings = SettingsJson(),
                };
            }
            imageContent = new DataContent(parsed.Value.Bytes, parsed.Value.MediaType);
        }

        // The open-panel-context update resolution (Dec 25,
        // 2026): a field-update prompt ("add phone … to Elena
        // Brooks", "add phone … in edit contact") is resolved
        // deterministically against the shell's open-panel
        // context + the contract data BEFORE the chat client
        // plans anything — the model's grammar routed this
        // family to the create form in live use. A clarification
        // outcome answers directly (an update NEVER falls
        // through to a create); a planned outcome runs the
        // standing gate here: held for the confirmer (the edit
        // panel opens and shows the prefilled change; the save
        // itself waits in pendingConfirmation and executes
        // through the dispatch path on the confirm round-trip),
        // held outright without standing (the edit panel opens;
        // nothing is staged), or executed at once when the gate
        // needs no dialog. Not-claimed prompts continue to the
        // model exactly as before.
        if (request.ConfirmOperation is null)
        {
            var panels = request.Panels ?? [];
            switch (new AskUpdateResolver(dispatcher).Resolve(prompt, panels))
            {
                case AskUpdateResolver.Clarify clarify:
                    return BuildResponse(context, directives, clarify.Reply);
                case AskUpdateResolver.Planned plan:
                {
                    var entity = plan.Entity;
                    var operation = $"{entity.Key}.save";
                    var editPanelId = AskPanelIds.EditPanelId(entity.Key, plan.RecordId);
                    directives.Add(new Dictionary<string, object?>
                    {
                        ["verb"] = "openRecord",
                        ["entity"] = entity.Key,
                        ["id"] = plan.RecordId,
                        ["name"] = plan.RecordName,
                    });
                    var decision = AskGate.Evaluate(settings, context.Role, entity.UpdatableBy, confirmed: false);
                    string planReply;
                    if (!decision.Allowed)
                    {
                        context.HeldWrites.Add(new HeldWrite(
                            operation,
                            JsonSerializer.SerializeToElement(plan.SaveParameters),
                            decision.Reason));
                        planReply = $"{plan.RecordName}'s edit panel is open. The update — set {plan.Field.Label} to {plan.Value} — is held: {decision.Reason}";
                    }
                    else if (decision.NeedsDialog)
                    {
                        directives.Add(new Dictionary<string, object?>
                        {
                            ["verb"] = "changeField",
                            ["panel"] = editPanelId,
                            ["field"] = plan.Field.Label,
                            ["value"] = plan.Value,
                        });
                        context.HeldWrites.Add(new HeldWrite(
                            operation,
                            JsonSerializer.SerializeToElement(plan.SaveParameters),
                            decision.Reason));
                        planReply = $"{plan.RecordName}'s edit panel shows {plan.Field.Label} set to {plan.Value}. Confirm to save it.";
                    }
                    else
                    {
                        var result = dispatcher.Execute(operation, JsonSerializer.SerializeToElement(plan.SaveParameters));
                        context.Calls.Add(new AskCallRecord(operation, true, result));
                        planReply = result.Ok
                            ? $"Saved: {plan.RecordName}'s {plan.Field.Label} is now {plan.Value}."
                            : $"The update did not save: {result.Error}";
                    }
                    return BuildResponse(context, directives, planReply);
                }
            }
        }

        var tools = BuildTools(context, directives);
        var client = new FunctionInvokingChatClient(chatClient!);
        // A real provider also hears which panels are open and
        // which built-in panels are available by name. The scripted stub does NOT get the
        // trailer — its grammar reads the bare prompt, and the
        // deterministic resolver above owns context there.
        var userText = prompt;
        if (!aiSettings.UseStub && request.Panels is { Count: > 0 } openPanels)
        {
            var trailer = string.Join("; ", openPanels.Select(p => p.Open
                ? $"[Open now: {p.Title} ({p.EntityKey}{(p.RecordId is not null ? $" record {p.RecordId}" : "")}{(p.Active ? ", active" : "")})]"
                : $"[Available panel: {p.Title} (closed)]"));
            userText = $"{prompt}\n\n{trailer}";
        }
        var userContents = new List<AIContent> { new TextContent(userText) };
        if (imageContent is not null) userContents.Add(imageContent);
        var messages = new List<ChatMessage>
        {
            new(ChatRole.System, SystemPromptText()),
            new(ChatRole.User, userContents),
        };
        var options = new ChatOptions { Tools = tools };

        ChatResponse response;
        try
        {
            response = await client.GetResponseAsync(messages, options, cancellationToken);
        }
        catch (Exception ex)
        {
            return new
            {
                ok = false,
                configured = true,
                error = $"The AI provider call failed: {ex.Message}",
                settings = SettingsJson(),
            };
        }

        var reply = response.Text?.Trim() ?? "";
        return BuildResponse(context, directives, reply);
    }

    /// <summary>The Ask response shape, shared by the model
    /// path and the context-resolver path (Dec 25, 2026): the
    /// executed calls, the recorded directives, the first held
    /// write as the pending confirmation, and any structured
    /// validation errors a failed save surfaced (the hands-free
    /// readout: field -> messages, hearable as-is).</summary>
    private object BuildResponse(AskCallContext context, List<object> directives, string reply)
    {
        if (context.HeldWrites.Count > 0 && reply.Length == 0)
            reply = "That update needs confirmation before I run it.";

        Dictionary<string, string[]>? validationErrors = null;
        foreach (var call in context.Calls)
        {
            if (!call.Result.Ok && call.Result.Details is Dictionary<string, string[]> details)
                validationErrors = details;
        }

        return new
        {
            ok = true,
            configured = true,
            reply,
            calls = context.Calls.Select(c => new
            {
                operation = c.Operation,
                write = c.Write,
                ok = c.Result.Ok,
                result = c.Result.Result,
                error = c.Result.Error,
                details = c.Result.Details,
            }).ToArray(),
            directives,
            pendingConfirmation = context.HeldWrites.Select(h => new
            {
                operation = h.Operation,
                parameters = h.Parameters,
                reason = h.Reason,
            }).FirstOrDefault(),
            validationErrors,
            settings = SettingsJson(),
        };
    }

    /// <summary>
    /// The Excel import path (Dec 24, 2026): rows mapped onto
    /// the entity through the schema-JSON mapping, validated
    /// all-or-nothing, gated by the standing write-confirmation
    /// rules, then applied through the contract dispatcher —
    /// each row's save executes IMMEDIATELY once the gate
    /// passes (writes are never queued). A held import returns
    /// the pendingConfirmation shape with operation "import";
    /// the shell resubmits the same file with Confirmed = true.
    /// </summary>
    private object ImportRows(AskRequest request, ParsedTable table)
    {
        var key = request.File!.ImportEntity!.Trim().ToLowerInvariant();
        var contractEntity = AgentContract.FindEntity(key);
        var schemaEntity = schemaStore?.CurrentDocument.Entities
            .FirstOrDefault(e => string.Equals(e.Key, key, StringComparison.OrdinalIgnoreCase));
        if (contractEntity is null || schemaEntity is null || schemaStore is null)
        {
            return new
            {
                ok = false,
                configured = true,
                error = $"\"{key}\" is not an importable entity. Importable: {string.Join(", ", AgentContract.Entities.Select(e => e.Key))}.",
                settings = SettingsJson(),
            };
        }

        AskImport.Mapped mapped;
        try
        {
            mapped = AskImport.MapRows(schemaEntity, schemaStore.CurrentMapping, table);
        }
        catch (AskFileException e)
        {
            return new { ok = false, configured = true, error = e.Message, settings = SettingsJson() };
        }

        var role = string.IsNullOrWhiteSpace(request.Role) ? "regular" : request.Role.Trim();
        var decision = AskGate.Evaluate(settings, role, contractEntity.UpdatableBy, request.Confirmed);
        // The gate's full semantics, same as the contract-tool
        // path: a write is HELD when the gate refuses it, and
        // also when the gate allows it only through the
        // confirmation dialog and this call is not the
        // confirmed resubmission.
        if (!decision.Allowed || (decision.NeedsDialog && !request.Confirmed))
        {
            if (decision.NeedsDialog)
            {
                return new
                {
                    ok = true,
                    configured = true,
                    reply = $"Import of {mapped.Records.Count} row(s) into {contractEntity.Title} is held for confirmation.",
                    pendingConfirmation = new
                    {
                        operation = "import",
                        parameters = new { entity = key, rows = mapped.Records.Count },
                        reason = decision.Reason,
                    },
                    settings = SettingsJson(),
                };
            }
            return new { ok = false, configured = true, error = decision.Reason, settings = SettingsJson() };
        }

        var done = 0;
        foreach (var record in mapped.Records)
        {
            var parameters = JsonSerializer.SerializeToElement(record);
            var result = dispatcher.Execute($"{key}.save", parameters);
            if (!result.Ok)
            {
                return new
                {
                    ok = false,
                    configured = true,
                    error = $"The import stopped at row {done + 2}: {result.Error} {done} row(s) were already written; the rest were not attempted.",
                    settings = SettingsJson(),
                };
            }
            done++;
        }

        var ignoredNote = mapped.IgnoredColumns.Count > 0
            ? $" Columns with no matching field were ignored: {string.Join(", ", mapped.IgnoredColumns)}."
            : "";
        return new
        {
            ok = true,
            configured = true,
            reply = $"Imported {done} row(s) into {contractEntity.Title}.{ignoredNote}",
            settings = SettingsJson(),
        };
    }

    private object SettingsJson() => new
    {
        requireConfirmationForUpdates = settings.RequireConfirmationForUpdates,
        confirmerRole = settings.ConfirmerRole,
        saveConfirmationDialog = settings.SaveConfirmationDialog,
        surface = settings.Surface,
    };

    // ------------------------------------------------------------- tools

    private List<AITool> BuildTools(AskCallContext context, List<object> directives)
    {
        var tools = new List<AITool>();

        // Contract tools — built from the contract declaration,
        // which is built from the manifest: a manifest change
        // updates the menu AND this tool surface together.
        foreach (var op in AgentContract.Operations)
            tools.Add(new ContractTool(op, dispatcher, context));

        // Panel-directive tools — the server cannot move browser
        // panels, so these RECORD a directive; the response carries
        // it and the shell executes it through the same openers the
        // launcher's dynamic section uses.
        tools.Add(new DirectiveTool("open_create_panel", "openCreate",
            "HEADLINE: open the create form for an entity in a Dockview panel (focus-or-create). Use for any 'create/new/add <entity>' request. Argument: entity (a contract entity key).",
            directives,
            ("entity", "string", true, "A contract entity key, e.g. businesses.")));
        tools.Add(new DirectiveTool("open_record_panel", "openRecord",
            "Open an existing record's edit form in a panel (focus-or-create). Arguments: entity, id.",
            directives,
            ("entity", "string", true, "A contract entity key."), ("id", "number", true, "The record id.")));
        tools.Add(new DirectiveTool("open_master_panel", "openMaster",
            "Open an entity's master (list) panel (focus-or-create). Argument: entity.",
            directives,
            ("entity", "string", true, "A contract entity key.")));
        tools.Add(new DirectiveTool("panel_action", "panelAction",
            "Run a verb on an open panel addressed BY NAME (manifest entity title or panel id). Verbs: open, close, focus, scroll, scrollToTop, scrollToLeft, openFirstRecord, highlightField (with field), changeField (with field, value), save, cancel, refresh. Arguments: panel, verb, field?, value?. Whether a verb applies depends on the panel's category (predefined / mvc-based / direct entity).",
            directives,
            ("panel", "string", true, "Panel name: a manifest entity title or a panel id."),
            ("verb", "string", true, "The verb to run."),
            ("field", "string", false, "Field name for highlightField / changeField."),
            ("value", "string", false, "New value for changeField.")));
        tools.Add(new DirectiveTool("panel_bulk_update", "bulkUpdate",
            "Set MANY fields on an open edit panel in ONE call: a field->value map over the panel's whole field set (forms may have hundreds of fields — never call per field). Arguments: panel, fields (JSON object of field name -> value).",
            directives,
            ("panel", "string", true, "Panel name."),
            ("fields", "object", true, "Field name -> value map.")));
        tools.Add(new DirectiveTool("panel_clear_fields", "clearFields",
            "Clear every field on an open edit panel in one call. Argument: panel.",
            directives,
            ("panel", "string", true, "Panel name.")));
        tools.Add(new DirectiveTool("panel_reset_fields", "resetFields",
            "Reset every field on an open edit panel to its default value in one call. Argument: panel.",
            directives,
            ("panel", "string", true, "Panel name.")));
        tools.Add(new DirectiveTool("panel_read_validation_errors", "readValidationErrors",
            "Read the current form's validation errors on an open edit panel as structured field -> messages data (the hands-free readout). Argument: panel.",
            directives,
            ("panel", "string", true, "Panel name.")));

        return tools;
    }

    // ------------------------------------------------------------ prompt

    /// <summary>
    /// The system prompt — DESIGNED for this layer (Dec 24, 2026;
    /// it exists nowhere in the Dashboard tree or the work copy)
    /// and engineered from the agent contract + the panel
    /// manifest: entity names, operations, parameters, write
    /// flags, panel names and categories, and the confirmation
    /// rule all interpolate from the declarations and the live
    /// gate settings — no hardcoded entity lists, so a manifest
    /// change rewrites the prompt's world too. The full text is
    /// a first-class deliverable: DELIVERY-ask-layer.md quotes it
    /// verbatim (it is also served by GET /Agent/Ask for
    /// inspection), with the design rationale.
    /// </summary>
    public string SystemPromptText()
    {
        var entities = string.Join("\n", AgentContract.Entities.Select(e =>
            $"- {e.Key} ({e.Title}): fields {string.Join(", ", e.Fields.Select(f => f.Name + (f.Required ? " (required)" : "")))}; updatable by: {string.Join(", ", e.UpdatableBy)}"));
        var operations = string.Join("\n", AgentContract.Operations.Select(o =>
            $"- {o.Name}{(o.Write ? " [WRITE]" : "")}: {o.Description}"));
        var panels = string.Join(", ", AgentContract.Entities.Select(e => e.Title));
        var gate = settings.RequireConfirmationForUpdates
            ? $"Updates require confirmation: a write is HELD until the confirmer (the {settings.ConfirmerRole} role, or a role the entity lists as updatable-by) confirms it{(settings.SaveConfirmationDialog ? "; the save confirmation dialog is shown" : "")}. When a tool reports HELD, tell the user what is waiting and ask them to confirm — never claim a held write happened."
            : "The confirmation gate is OFF (Ask:RequireConfirmationForUpdates = false): updates run immediately.";
        return $"""
            You are the Ask assistant for this application. You work ONLY through the declared contract below — the listed entities, operations, and panel tools. Never invent an entity, a field, or an operation.

            HEADLINE FLOW — dynamic entity creation: when the user asks to create, add, or start a new record of an entity ("create business", "new contact", "add a period"), call open_create_panel with that entity key. The shell surfaces the entity's create form in a Dockview panel (focus-or-create); the user fills it there. Do not collect the record's fields in chat unless the user dictates them.

            Entities:
            {entities}

            Data operations (function tools named with '_' for '.'):
            {operations}

            Panels are addressed BY NAME — the manifest entity titles ({panels}), currently open panels, and any closed built-in panels named in the user's context. Panel tools: open_create_panel, open_record_panel, open_master_panel open panels through the manifest (focus-or-create). panel_action can open a named available panel or run a verb on an open panel. The verbs a panel supports follow its CATEGORY:
            - predefined panels (built-in / chart panels): the full toolbar — open, close, focus, scroll, scrollToTop, scrollToLeft, refresh, filter, editQuery, editRelationships.
            - mvc-based panels (the manifest form panels): the form verbs — open, close, focus, scroll, scrollToTop, scrollToLeft, refresh, highlightField, changeField, bulkUpdate, clearFields, resetFields, save, cancel, readValidationErrors, openFirstRecord (the first record actually displayed by that master panel).
            - direct entity panels (a master entity's referenced entities, from the entity-relationship data): open, close, focus, scroll, scrollToTop, scrollToLeft, refresh, filter, editQuery, openRelated, createRelated.
            panel_bulk_update sets MANY fields in ONE call with a field->value map (never call changeField per field on a large form — forms may have hundreds of fields); panel_clear_fields and panel_reset_fields clear or reset a whole form in one call; panel_read_validation_errors returns a form's validation errors as field -> messages.

            Rules:
            - Adding a FIELD to an existing record ("add phone 6145566086 to Elena Brooks", "set company X for Alex Morgan") is an UPDATE of that record, never a creation: resolve the record (open its edit panel with open_record_panel and set the field, or call the entity's save with its id) — never call open_create_panel for it. open_create_panel is only for a request to create a NEW record of an entity.
            - Writes are marked [WRITE]. {gate}
            - When a save fails validation, read the errors back field by field so a hands-free user hears exactly what to fix.
            - If a request names no entity or panel you know, say so and list the entities — do not guess (the Dashboard Ask's refusal style: "I couldn't match that to a panel title. Ask me "panels" to see the list.").
            - Keep replies short and factual: what was called, what came back.
            """;
    }
}
