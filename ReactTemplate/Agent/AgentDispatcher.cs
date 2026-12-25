using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using ReactTemplate.Models;
using ReactTemplate.Services;
using ReactTemplate.ViewModels;

namespace ReactTemplate.Agent;

/// <summary>The outcome of one dispatched operation, in the exact
/// shape POST /Agent/Dispatch returns: ok + result, or a refusal
/// with an error and optional details (validation errors).</summary>
public sealed record AgentResult(
    bool Ok,
    string Operation,
    object? Result,
    string? Error,
    object? Details)
{
    public static AgentResult Success(string operation, object result) => new(true, operation, result, null, null);
    public static AgentResult Refusal(string operation, string error, object? details = null) => new(false, operation, null, error, details);
}

/// <summary>
/// The one execution path for contract operations. POST
/// /Agent/Dispatch delegates here, and the Ask layer's tools are
/// built over the same dispatcher — there is no second
/// implementation of any operation. Every operation runs against
/// the same repositories the MVC controllers use, and saves run
/// the same form-view-model validation the edit forms apply.
///
/// Contacts behavior is byte-identical to the original
/// AgentController implementation (same result shapes, same
/// refusal texts); the other three entities generalize it.
/// </summary>
public sealed class AgentDispatcher(
    IContactRepository contacts,
    IBusinessRepository businesses,
    IUserRepository users,
    IPeriodRepository periods,
    IEntryRepository entries,
    IPaymentRecordRepository paymentRecords)
{
    public AgentResult Execute(string? operation, JsonElement parameters)
    {
        if (string.IsNullOrWhiteSpace(operation))
            return AgentResult.Refusal(operation ?? "", "A call names an operation: { \"operation\": \"contacts.search\", \"parameters\": { ... } }.");

        var name = operation.Trim().ToLowerInvariant();
        var p = parameters.ValueKind == JsonValueKind.Object ? parameters : default;
        var op = AgentContract.FindOperation(name);
        if (op is null)
            return AgentResult.Refusal(operation, $"Unknown operation \"{name}\". Declared operations: {string.Join(", ", AgentContract.Operations.Select(o => o.Name))}.");

        return op.Kind switch
        {
            "search" => AgentResult.Success(operation, Search(op.EntityKey, p)),
            "open" => Open(operation, op.EntityKey, p),
            "save" => Save(operation, op.EntityKey, p),
            "delete" => Delete(operation, op.EntityKey, p),
            _ => AgentResult.Refusal(operation, $"Operation \"{name}\" is not executable."),
        };
    }

    // ------------------------------------------------------------ search

    private object Search(string entityKey, JsonElement p)
    {
        var q = AgentParams.GetString(p, "q");
        switch (entityKey)
        {
            case "contacts":
                var cs = contacts.Search(q);
                return new { count = cs.Count, contacts = cs.Select(DescribeContact).ToList() };
            case "businesses":
                var bs = businesses.Search(q);
                return new { count = bs.Count, businesses = bs.Select(DescribeBusiness).ToList() };
            case "users":
                var us = users.Search(q);
                return new { count = us.Count, users = us.Select(DescribeUser).ToList() };
            case "periods":
                var ps = periods.Search(q);
                return new { count = ps.Count, periods = ps.Select(DescribePeriod).ToList() };
            case "entries":
                var es = entries.Search(q);
                return new { count = es.Count, entries = es.Select(DescribeEntry).ToList() };
            case "paymentRecords":
                var rs = paymentRecords.Search(q);
                return new { count = rs.Count, paymentRecords = rs.Select(DescribePaymentRecord).ToList() };
            default:
                return new { count = 0 };
        }
    }

    // -------------------------------------------------------------- open

    private AgentResult Open(string operation, string entityKey, JsonElement p)
    {
        var entity = AgentContract.FindEntity(entityKey)!;
        var id = AgentParams.GetInt(p, "id");
        if (id is null)
            return AgentResult.Success(operation, BlankForm(entityKey));
        var found = entityKey switch
        {
            "contacts" => contacts.GetById(id.Value) is { } c ? DescribeContact(c) : null,
            "businesses" => businesses.GetById(id.Value) is { } b ? DescribeBusiness(b) : null,
            "users" => users.GetById(id.Value) is { } u ? DescribeUser(u) : null,
            "periods" => periods.GetById(id.Value) is { } pe ? DescribePeriod(pe) : null,
            "entries" => entries.GetById(id.Value) is { } en ? DescribeEntry(en) : null,
            "paymentRecords" => paymentRecords.GetById(id.Value) is { } pr ? DescribePaymentRecord(pr) : null,
            _ => null,
        };
        return found is null
            ? AgentResult.Refusal(operation, $"No {entity.Singular} with id {id.Value}.")
            : AgentResult.Success(operation, Wrap(entityKey, isNew: false, found));
    }

    private object BlankForm(string entityKey) => entityKey switch
    {
        "contacts" => new { isNew = true, contact = DescribeContact(new Contact()) },
        "businesses" => new { isNew = true, business = DescribeBusiness(new Business()) },
        "users" => new { isNew = true, user = DescribeUser(new User()) },
        "periods" => new { isNew = true, period = DescribePeriod(new Period()) },
        "entries" => new { isNew = true, entry = DescribeEntry(new Entry()) },
        "paymentRecords" => new { isNew = true, paymentRecord = DescribePaymentRecord(new PaymentRecord()) },
        _ => new { isNew = true },
    };

    private static object Wrap(string entityKey, bool isNew, object record) => entityKey switch
    {
        "contacts" => new { isNew, contact = record },
        "businesses" => new { isNew, business = record },
        "users" => new { isNew, user = record },
        "periods" => new { isNew, period = record },
        "entries" => new { isNew, entry = record },
        "paymentRecords" => new { isNew, paymentRecord = record },
        _ => new { isNew, record },
    };

    // -------------------------------------------------------------- save

    private AgentResult Save(string operation, string entityKey, JsonElement p)
    {
        var entity = AgentContract.FindEntity(entityKey)!;
        return entityKey switch
        {
            "contacts" => SaveContact(operation, p),
            "businesses" => SaveBusiness(operation, p),
            "users" => SaveUser(operation, p),
            "periods" => SavePeriod(operation, p),
            "entries" => SaveEntry(operation, p),
            "paymentRecords" => SavePaymentRecord(operation, p),
            _ => AgentResult.Refusal(operation, $"No {entity.Singular} handler."),
        };
    }

    private AgentResult SaveContact(string operation, JsonElement p)
    {
        var form = new ContactFormViewModel
        {
            Id = AgentParams.GetInt(p, "id") ?? 0,
            Name = AgentParams.GetString(p, "name") ?? "",
            Email = AgentParams.GetString(p, "email") ?? "",
            Phone = AgentParams.GetString(p, "phone"),
            Company = AgentParams.GetString(p, "company"),
        };
        if (Validate(form) is { } errors)
            return AgentResult.Refusal(operation, "The contact did not validate.", errors);
        var saved = form.Id == 0 ? contacts.Add(form.ToContact()) : contacts.Update(form.ToContact());
        return saved is null
            ? AgentResult.Refusal(operation, $"No contact with id {form.Id}.")
            : AgentResult.Success(operation, new { contact = DescribeContact(saved) });
    }

    private AgentResult SaveBusiness(string operation, JsonElement p)
    {
        var form = new BusinessFormViewModel
        {
            Id = AgentParams.GetInt(p, "id") ?? 0,
            Name = AgentParams.GetString(p, "name") ?? "",
        };
        if (Validate(form) is { } errors)
            return AgentResult.Refusal(operation, "The business did not validate.", errors);
        var saved = form.Id == 0 ? businesses.Add(form.ToBusiness()) : businesses.Update(form.ToBusiness());
        return saved is null
            ? AgentResult.Refusal(operation, $"No business with id {form.Id}.")
            : AgentResult.Success(operation, new { business = DescribeBusiness(saved) });
    }

    private AgentResult SaveUser(string operation, JsonElement p)
    {
        var form = new UserFormViewModel
        {
            Id = AgentParams.GetInt(p, "id") ?? 0,
            Name = AgentParams.GetString(p, "name") ?? "",
            Role = AgentParams.GetString(p, "role") ?? "regular",
            ContactId = AgentParams.GetInt(p, "contactId"),
        };
        if (Validate(form) is { } errors)
            return AgentResult.Refusal(operation, "The user did not validate.", errors);
        var saved = form.Id == 0 ? users.Add(form.ToUser()) : users.Update(form.ToUser());
        return saved is null
            ? AgentResult.Refusal(operation, $"No user with id {form.Id}.")
            : AgentResult.Success(operation, new { user = DescribeUser(saved) });
    }

    private AgentResult SavePeriod(string operation, JsonElement p)
    {
        var form = new PeriodFormViewModel
        {
            Id = AgentParams.GetInt(p, "id") ?? 0,
            BusinessId = AgentParams.GetInt(p, "businessId") ?? 0,
            Label = AgentParams.GetString(p, "label") ?? "",
            Status = AgentParams.GetString(p, "status") ?? "pending",
            StartsOn = AgentParams.GetDate(p, "startsOn"),
            EndsOn = AgentParams.GetDate(p, "endsOn"),
        };
        if (Validate(form) is { } errors)
            return AgentResult.Refusal(operation, "The period did not validate.", errors);
        var saved = form.Id == 0 ? periods.Add(form.ToPeriod()) : periods.Update(form.ToPeriod());
        return saved is null
            ? AgentResult.Refusal(operation, $"No period with id {form.Id}.")
            : AgentResult.Success(operation, new { period = DescribePeriod(saved) });
    }

    // Phase 3 (Dec 24, 2026) — NEW save arms, following
    // SavePeriod exactly: build the form view model from the
    // parameters, run the same DataAnnotations validation the
    // edit form applies, then add/update through the same
    // repository the MVC controllers use. On an update the
    // stored record is loaded first so the slim form's save
    // carries the non-form columns through untouched.

    private AgentResult SaveEntry(string operation, JsonElement p)
    {
        var form = new EntryFormViewModel
        {
            Id = AgentParams.GetInt(p, "id") ?? 0,
            PeriodId = AgentParams.GetString(p, "periodId") ?? "",
            AccountId = AgentParams.GetString(p, "accountId"),
            EntryDate = AgentParams.GetString(p, "entryDate") ?? "",
            Item = AgentParams.GetString(p, "item") ?? "",
            Forecast = AgentParams.GetDecimal(p, "forecast") ?? 0m,
            Adjustment = AgentParams.GetDecimal(p, "adjustment") ?? 0m,
            Status = AgentParams.GetString(p, "status") ?? "pending",
            PaidDate = AgentParams.GetDate(p, "paidDate"),
            Note = AgentParams.GetString(p, "note"),
        };
        if (Validate(form) is { } errors)
            return AgentResult.Refusal(operation, "The entry did not validate.", errors);
        var carry = form.Id == 0 ? null : entries.GetById(form.Id);
        var saved = form.Id == 0 ? entries.Add(form.ToEntry()) : entries.Update(form.ToEntry(carry));
        return saved is null
            ? AgentResult.Refusal(operation, $"No entry with id {form.Id}.")
            : AgentResult.Success(operation, new { entry = DescribeEntry(saved) });
    }

    private AgentResult SavePaymentRecord(string operation, JsonElement p)
    {
        var form = new PaymentRecordFormViewModel
        {
            Id = AgentParams.GetInt(p, "id") ?? 0,
            Kind = AgentParams.GetString(p, "kind") ?? "",
            Part = AgentParams.GetString(p, "part") ?? "",
            PeriodId = AgentParams.GetString(p, "periodId"),
            Item = AgentParams.GetString(p, "item") ?? "",
            AccountId = AgentParams.GetString(p, "accountId"),
            Amount = AgentParams.GetDecimal(p, "amount") ?? 0m,
            PaidDate = AgentParams.GetDate(p, "paidDate"),
        };
        if (Validate(form) is { } errors)
            return AgentResult.Refusal(operation, "The payment record did not validate.", errors);
        var carry = form.Id == 0 ? null : paymentRecords.GetById(form.Id);
        var saved = form.Id == 0 ? paymentRecords.Add(form.ToPaymentRecord()) : paymentRecords.Update(form.ToPaymentRecord(carry));
        return saved is null
            ? AgentResult.Refusal(operation, $"No payment record with id {form.Id}.")
            : AgentResult.Success(operation, new { paymentRecord = DescribePaymentRecord(saved) });
    }

    // ------------------------------------------------------------ delete

    private AgentResult Delete(string operation, string entityKey, JsonElement p)
    {
        var entity = AgentContract.FindEntity(entityKey)!;
        var id = AgentParams.GetInt(p, "id");
        if (id is null) return AgentResult.Refusal(operation, $"{entityKey}.delete requires an id.");
        var removed = entityKey switch
        {
            "contacts" => contacts.Delete(id.Value),
            "businesses" => businesses.Delete(id.Value),
            "users" => users.Delete(id.Value),
            "periods" => periods.Delete(id.Value),
            "entries" => entries.Delete(id.Value),
            "paymentRecords" => paymentRecords.Delete(id.Value),
            _ => false,
        };
        return removed
            ? AgentResult.Success(operation, new { deleted = id.Value })
            : AgentResult.Refusal(operation, $"No {entity.Singular} with id {id.Value}.");
    }

    // ------------------------------------------------------------ shapes

    private static object DescribeContact(Contact c) => new
    {
        id = c.Id,
        name = c.Name,
        email = c.Email,
        phone = c.Phone,
        company = c.Company,
    };

    private static object DescribeBusiness(Business b) => new
    {
        id = b.Id,
        name = b.Name,
    };

    private static object DescribeUser(User u) => new
    {
        id = u.Id,
        name = u.Name,
        role = u.Role,
        contactId = u.ContactId,
    };

    private static object DescribePeriod(Period pe) => new
    {
        id = pe.Id,
        businessId = pe.BusinessId,
        label = pe.Label,
        status = pe.Status,
        startsOn = pe.StartsOn?.ToString("yyyy-MM-dd"),
        endsOn = pe.EndsOn?.ToString("yyyy-MM-dd"),
    };

    // Phase 3 (Dec 24, 2026) — NEW shapes: the full record,
    // including the non-form columns (read-only here), so an
    // agent reading a record sees everything the table holds.
    private static object DescribeEntry(Entry e) => new
    {
        id = e.Id,
        periodId = e.PeriodId,
        accountId = e.AccountId,
        entryDate = e.EntryDate,
        item = e.Item,
        forecast = e.Forecast,
        adjustment = e.Adjustment,
        status = e.Status,
        locked = e.Locked,
        paidDate = e.PaidDate?.ToString("yyyy-MM-dd"),
        note = e.Note,
        addedToCredit = e.AddedToCredit,
        addedNote = e.AddedNote,
        sortOrder = e.SortOrder,
    };

    private static object DescribePaymentRecord(PaymentRecord r) => new
    {
        id = r.Id,
        kind = r.Kind,
        part = r.Part,
        periodId = r.PeriodId,
        periodLabel = r.PeriodLabel,
        entryIndex = r.EntryIndex,
        splitIndex = r.SplitIndex,
        entryDate = r.EntryDate,
        item = r.Item,
        accountId = r.AccountId,
        amount = r.Amount,
        paidDate = r.PaidDate.ToString("yyyy-MM-dd"),
        paidAt = r.PaidAt.ToString("o"),
    };

    /// <summary>DataAnnotations validation over a form view model —
    /// the same attributes (and messages) the MVC edit forms enforce
    /// through ModelState. Returns null when valid, else a
    /// field → messages dictionary in the dispatch refusal shape.</summary>
    private static Dictionary<string, string[]>? Validate(object form)
    {
        var results = new List<ValidationResult>();
        var context = new ValidationContext(form);
        if (Validator.TryValidateObject(form, context, results, validateAllProperties: true))
            return null;
        return results
            .GroupBy(r => r.MemberNames.FirstOrDefault() ?? "")
            .ToDictionary(g => g.Key, g => g.Select(r => r.ErrorMessage ?? "Invalid.").ToArray());
    }
}
