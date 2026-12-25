using Microsoft.EntityFrameworkCore;
using ReactTemplate.Data;
using ReactTemplate.Models;
using ReactTemplate.Support;

namespace ReactTemplate.Services;

/// <summary>
/// The EF Core repositories (Dec 24, 2026) — NEW file. The one
/// data path behind the EXISTING repository interfaces: every
/// driver (MVC controllers, panel fragments, the agent
/// dispatcher) calls the same interfaces it always did; only
/// the implementation changed (the in-memory repositories were
/// removed — no runtime fallback). Each operation opens a
/// context from the registered factory, so the repositories
/// stay singletons exactly as before. Mapping between the EF
/// rows (Data/PanelDbContext.cs — modeled on the rvt schema)
/// and the domain models lives here and nowhere else.
/// </summary>
public sealed class EfContactRepository(IDbContextFactory<PanelDbContext> factory) : IContactRepository
{
    private static Contact ToModel(ContactRow r) => new()
    {
        Id = (int)r.Id,
        Name = r.Name,
        Email = r.Email ?? "",
        Phone = r.Phone ?? "",
        Company = r.Company ?? "",
    };

    public IReadOnlyList<Contact> Search(string? query)
    {
        using var db = factory.CreateDbContext();
        var rows = db.Contacts.AsNoTracking().AsEnumerable();
        if (!string.IsNullOrWhiteSpace(query))
        {
            var q = query.Trim();
            rows = rows.Where(c =>
                c.Name.Contains(q, StringComparison.OrdinalIgnoreCase)
                || (c.Email ?? "").Contains(q, StringComparison.OrdinalIgnoreCase)
                || (c.Phone ?? "").Contains(q, StringComparison.OrdinalIgnoreCase)
                || (c.Company ?? "").Contains(q, StringComparison.OrdinalIgnoreCase));
        }
        return rows.OrderBy(c => c.Name).Select(ToModel).ToList();
    }

    public Contact? GetById(int id)
    {
        using var db = factory.CreateDbContext();
        var row = db.Contacts.AsNoTracking().FirstOrDefault(c => c.Id == id);
        return row is null ? null : ToModel(row);
    }

    public Contact Add(Contact contact)
    {
        using var db = factory.CreateDbContext();
        var row = new ContactRow
        {
            Name = contact.Name,
            Email = contact.Email,
            Phone = contact.Phone,
            Company = contact.Company,
        };
        db.Contacts.Add(row);
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("contacts");
        return ToModel(row);
    }

    public Contact? Update(Contact contact)
    {
        using var db = factory.CreateDbContext();
        var row = db.Contacts.FirstOrDefault(c => c.Id == contact.Id);
        if (row is null) return null;
        row.Name = contact.Name;
        row.Email = contact.Email;
        row.Phone = contact.Phone;
        row.Company = contact.Company;
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("contacts");
        return ToModel(row);
    }

    public bool Delete(int id)
    {
        using var db = factory.CreateDbContext();
        var row = db.Contacts.FirstOrDefault(c => c.Id == id);
        if (row is null) return false;
        db.Contacts.Remove(row);
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("contacts");
        return true;
    }
}

/// <summary>EF Core businesses, behind IBusinessRepository.</summary>
public sealed class EfBusinessRepository(IDbContextFactory<PanelDbContext> factory) : IBusinessRepository
{
    private static Business ToModel(BusinessRow r) => new() { Id = (int)r.Id, Name = r.Name };

    public IReadOnlyList<Business> Search(string? query)
    {
        using var db = factory.CreateDbContext();
        var rows = db.Businesses.AsNoTracking().AsEnumerable();
        if (!string.IsNullOrWhiteSpace(query))
        {
            var q = query.Trim();
            rows = rows.Where(b => b.Name.Contains(q, StringComparison.OrdinalIgnoreCase));
        }
        return rows.OrderBy(b => b.Name).Select(ToModel).ToList();
    }

    public Business? GetById(int id)
    {
        using var db = factory.CreateDbContext();
        var row = db.Businesses.AsNoTracking().FirstOrDefault(b => b.Id == id);
        return row is null ? null : ToModel(row);
    }

    public Business Add(Business business)
    {
        using var db = factory.CreateDbContext();
        var row = new BusinessRow { Name = business.Name };
        db.Businesses.Add(row);
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("businesses");
        return ToModel(row);
    }

    public Business? Update(Business business)
    {
        using var db = factory.CreateDbContext();
        var row = db.Businesses.FirstOrDefault(b => b.Id == business.Id);
        if (row is null) return null;
        row.Name = business.Name;
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("businesses");
        return ToModel(row);
    }

    public bool Delete(int id)
    {
        using var db = factory.CreateDbContext();
        var row = db.Businesses.FirstOrDefault(b => b.Id == id);
        if (row is null) return false;
        db.Businesses.Remove(row);
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("businesses");
        return true;
    }
}

/// <summary>EF Core users, behind IUserRepository. The domain
/// User has no email field; the schema's email column is left
/// to the row (null on add).</summary>
public sealed class EfUserRepository(IDbContextFactory<PanelDbContext> factory) : IUserRepository
{
    private static User ToModel(UserRow r) => new()
    {
        Id = (int)r.Id,
        Name = r.Name,
        Role = r.Role,
        ContactId = r.ContactId is null ? null : (int)r.ContactId.Value,
    };

    public IReadOnlyList<User> Search(string? query)
    {
        using var db = factory.CreateDbContext();
        var rows = db.Users.AsNoTracking().AsEnumerable();
        if (!string.IsNullOrWhiteSpace(query))
        {
            var q = query.Trim();
            rows = rows.Where(u =>
                u.Name.Contains(q, StringComparison.OrdinalIgnoreCase)
                || u.Role.Contains(q, StringComparison.OrdinalIgnoreCase));
        }
        return rows.OrderBy(u => u.Name).Select(ToModel).ToList();
    }

    public User? GetById(int id)
    {
        using var db = factory.CreateDbContext();
        var row = db.Users.AsNoTracking().FirstOrDefault(u => u.Id == id);
        return row is null ? null : ToModel(row);
    }

    public User Add(User user)
    {
        using var db = factory.CreateDbContext();
        var row = new UserRow
        {
            Name = user.Name,
            Role = user.Role,
            ContactId = user.ContactId,
        };
        db.Users.Add(row);
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("users");
        return ToModel(row);
    }

    public User? Update(User user)
    {
        using var db = factory.CreateDbContext();
        var row = db.Users.FirstOrDefault(u => u.Id == user.Id);
        if (row is null) return null;
        row.Name = user.Name;
        row.Role = user.Role;
        row.ContactId = user.ContactId;
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("users");
        return ToModel(row);
    }

    public bool Delete(int id)
    {
        using var db = factory.CreateDbContext();
        var row = db.Users.FirstOrDefault(u => u.Id == id);
        if (row is null) return false;
        db.Users.Remove(row);
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("users");
        return true;
    }
}

/// <summary>EF Core periods, behind IPeriodRepository.</summary>
public sealed class EfPeriodRepository(IDbContextFactory<PanelDbContext> factory) : IPeriodRepository
{
    private static Period ToModel(PeriodRow r) => new()
    {
        Id = (int)r.Id,
        BusinessId = (int)r.BusinessId,
        Label = r.Label,
        Status = r.Status,
        StartsOn = r.StartsOn,
        EndsOn = r.EndsOn,
    };

    public IReadOnlyList<Period> Search(string? query)
    {
        using var db = factory.CreateDbContext();
        var rows = db.Periods.AsNoTracking().AsEnumerable();
        if (!string.IsNullOrWhiteSpace(query))
        {
            var q = query.Trim();
            rows = rows.Where(p =>
                p.Label.Contains(q, StringComparison.OrdinalIgnoreCase)
                || p.Status.Contains(q, StringComparison.OrdinalIgnoreCase));
        }
        return rows.OrderBy(p => p.BusinessId).ThenBy(p => p.Label).Select(ToModel).ToList();
    }

    public Period? GetById(int id)
    {
        using var db = factory.CreateDbContext();
        var row = db.Periods.AsNoTracking().FirstOrDefault(p => p.Id == id);
        return row is null ? null : ToModel(row);
    }

    public Period Add(Period period)
    {
        using var db = factory.CreateDbContext();
        var row = new PeriodRow
        {
            BusinessId = period.BusinessId,
            Label = period.Label,
            Status = period.Status,
            StartsOn = period.StartsOn,
            EndsOn = period.EndsOn,
        };
        db.Periods.Add(row);
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("periods");
        return ToModel(row);
    }

    public Period? Update(Period period)
    {
        using var db = factory.CreateDbContext();
        var row = db.Periods.FirstOrDefault(p => p.Id == period.Id);
        if (row is null) return null;
        row.BusinessId = period.BusinessId;
        row.Label = period.Label;
        row.Status = period.Status;
        row.StartsOn = period.StartsOn;
        row.EndsOn = period.EndsOn;
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("periods");
        return ToModel(row);
    }

    public bool Delete(int id)
    {
        using var db = factory.CreateDbContext();
        var row = db.Periods.FirstOrDefault(p => p.Id == id);
        if (row is null) return false;
        db.Periods.Remove(row);
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("periods");
        return true;
    }
}

/// <summary>EF Core entries, behind IEntryRepository (Dec 24,
/// 2026) — NEW, Phase 3. The rows are public.entries; the
/// non-form columns (locked, added_to_credit, added_note,
/// sort_order) are carried through untouched on update and
/// take the table defaults on add.</summary>
public sealed class EfEntryRepository(IDbContextFactory<PanelDbContext> factory) : IEntryRepository
{
    private static Entry ToModel(EntryRow r) => new()
    {
        Id = (int)r.Id,
        PeriodId = r.PeriodId,
        AccountId = r.AccountId,
        EntryDate = r.EntryDate,
        Item = r.Item,
        Forecast = r.Forecast,
        Adjustment = r.Adjustment,
        Status = r.Status,
        Locked = r.Locked,
        PaidDate = r.PaidDate,
        Note = r.Note,
        AddedToCredit = r.AddedToCredit,
        AddedNote = r.AddedNote,
        SortOrder = r.SortOrder,
    };

    private static void Apply(Entry entry, EntryRow row)
    {
        row.PeriodId = entry.PeriodId;
        row.AccountId = entry.AccountId;
        row.EntryDate = entry.EntryDate;
        row.Item = entry.Item;
        row.Forecast = entry.Forecast;
        row.Adjustment = entry.Adjustment;
        row.Status = entry.Status;
        row.Locked = entry.Locked;
        row.PaidDate = entry.PaidDate;
        row.Note = entry.Note;
        row.AddedToCredit = entry.AddedToCredit;
        row.AddedNote = entry.AddedNote;
        row.SortOrder = entry.SortOrder;
    }

    public IReadOnlyList<Entry> Search(string? query)
    {
        using var db = factory.CreateDbContext();
        var rows = db.Entries.AsNoTracking().AsEnumerable();
        if (!string.IsNullOrWhiteSpace(query))
        {
            var q = query.Trim();
            rows = rows.Where(e =>
                e.PeriodId.Contains(q, StringComparison.OrdinalIgnoreCase)
                || e.EntryDate.Contains(q, StringComparison.OrdinalIgnoreCase)
                || e.Item.Contains(q, StringComparison.OrdinalIgnoreCase)
                || e.Status.Contains(q, StringComparison.OrdinalIgnoreCase));
        }
        return rows.OrderBy(e => e.EntryDate).ThenBy(e => e.SortOrder).ThenBy(e => e.Id).Select(ToModel).ToList();
    }

    public Entry? GetById(int id)
    {
        using var db = factory.CreateDbContext();
        var row = db.Entries.AsNoTracking().FirstOrDefault(e => e.Id == id);
        return row is null ? null : ToModel(row);
    }

    public Entry Add(Entry entry)
    {
        using var db = factory.CreateDbContext();
        var row = new EntryRow();
        Apply(entry, row);
        db.Entries.Add(row);
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("entries");
        return ToModel(row);
    }

    public Entry? Update(Entry entry)
    {
        using var db = factory.CreateDbContext();
        var row = db.Entries.FirstOrDefault(e => e.Id == entry.Id);
        if (row is null) return null;
        Apply(entry, row);
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("entries");
        return ToModel(row);
    }

    public bool Delete(int id)
    {
        using var db = factory.CreateDbContext();
        var row = db.Entries.FirstOrDefault(e => e.Id == id);
        if (row is null) return false;
        db.Entries.Remove(row);
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("entries");
        return true;
    }
}

/// <summary>EF Core payment records, behind
/// IPaymentRecordRepository (Dec 24, 2026) — NEW, Phase 3. The
/// rows are public.payment_records; the non-form columns
/// (period_label, entry_index, split_index, entry_date,
/// paid_at) are carried through untouched on update and take
/// the table defaults on add.</summary>
public sealed class EfPaymentRecordRepository(IDbContextFactory<PanelDbContext> factory) : IPaymentRecordRepository
{
    private static PaymentRecord ToModel(PaymentRecordRow r) => new()
    {
        Id = (int)r.Id,
        Kind = r.Kind,
        Part = r.Part,
        PeriodId = r.PeriodId,
        PeriodLabel = r.PeriodLabel,
        EntryIndex = r.EntryIndex,
        SplitIndex = r.SplitIndex,
        EntryDate = r.EntryDate,
        Item = r.Item,
        AccountId = r.AccountId,
        Amount = r.Amount,
        PaidDate = r.PaidDate,
        PaidAt = r.PaidAt,
    };

    private static void Apply(PaymentRecord record, PaymentRecordRow row)
    {
        row.Kind = record.Kind;
        row.Part = record.Part;
        row.PeriodId = record.PeriodId;
        row.PeriodLabel = record.PeriodLabel;
        row.EntryIndex = record.EntryIndex;
        row.SplitIndex = record.SplitIndex;
        row.EntryDate = record.EntryDate;
        row.Item = record.Item;
        row.AccountId = record.AccountId;
        row.Amount = record.Amount;
        row.PaidDate = record.PaidDate;
        row.PaidAt = record.PaidAt;
    }

    public IReadOnlyList<PaymentRecord> Search(string? query)
    {
        using var db = factory.CreateDbContext();
        var rows = db.PaymentRecords.AsNoTracking().AsEnumerable();
        if (!string.IsNullOrWhiteSpace(query))
        {
            var q = query.Trim();
            rows = rows.Where(r =>
                r.Kind.Contains(q, StringComparison.OrdinalIgnoreCase)
                || r.Part.Contains(q, StringComparison.OrdinalIgnoreCase)
                || (r.PeriodId ?? "").Contains(q, StringComparison.OrdinalIgnoreCase)
                || r.Item.Contains(q, StringComparison.OrdinalIgnoreCase));
        }
        return rows.OrderBy(r => r.PaidDate).ThenBy(r => r.Id).Select(ToModel).ToList();
    }

    public PaymentRecord? GetById(int id)
    {
        using var db = factory.CreateDbContext();
        var row = db.PaymentRecords.AsNoTracking().FirstOrDefault(r => r.Id == id);
        return row is null ? null : ToModel(row);
    }

    public PaymentRecord Add(PaymentRecord record)
    {
        using var db = factory.CreateDbContext();
        var row = new PaymentRecordRow();
        Apply(record, row);
        db.PaymentRecords.Add(row);
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("paymentRecords");
        return ToModel(row);
    }

    public PaymentRecord? Update(PaymentRecord record)
    {
        using var db = factory.CreateDbContext();
        var row = db.PaymentRecords.FirstOrDefault(r => r.Id == record.Id);
        if (row is null) return null;
        Apply(record, row);
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("paymentRecords");
        return ToModel(row);
    }

    public bool Delete(int id)
    {
        using var db = factory.CreateDbContext();
        var row = db.PaymentRecords.FirstOrDefault(r => r.Id == id);
        if (row is null) return false;
        db.PaymentRecords.Remove(row);
        db.SaveChanges();
        PanelChangeHub.NotifyChanged("paymentRecords");
        return true;
    }
}
