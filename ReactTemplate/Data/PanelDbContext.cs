using Microsoft.EntityFrameworkCore;
using ReactTemplate.Auth;

namespace ReactTemplate.Data;

/// <summary>
/// The EF Core data layer (Dec 24, 2026) — NEW file. THE one
/// data path of this build: EF Core over the configured
/// connection string (Npgsql; host configuration only — see
/// Program.cs). There is NO in-memory runtime fallback: the
/// in-memory repositories were removed on Ojas's direction;
/// EF Core's in-memory provider appears only in the test-only
/// verification project (tests-ef/), never in shipped runtime
/// code.
///
/// Entities are modeled on the schema read at coding time from
/// the hosted database's information_schema (the `rvt` schema
/// of the PayLedger/Render database, read via the PayLedger
/// dev API — coding-time only; nothing shipped calls it):
///
///   rvt.contacts   — id bigint identity PK, name text NOT
///                    NULL, email text NULL, can_approve bool
///                    NOT NULL default true, created_at
///                    timestamptz NOT NULL default now().
///                    The domain Contact also carries phone +
///                    company: the EF model maps them as
///                    additional columns (a host migration adds
///                    them to the table; see the delivery note).
///   rvt.businesses — id, name NOT NULL, created_at.
///   rvt.users      — id, name NOT NULL, email NULL, role text
///                    NOT NULL default 'contact', contact_id
///                    bigint NULL (the users→contacts relation),
///                    created_at.
///   rvt.periods    — no pre-existing table in the read; the EF
///                    model defines it in the same schema and
///                    conventions (id, business_id NOT NULL,
///                    label/status NOT NULL, starts_on /
///                    ends_on dates NULL).
///   rvt.employees  — defined by this model (id text PK,
///                    account, name, role, panels text[]): the
///                    employee table behind the two-user
///                    scenario, seeded (HasData) from the SAME
///                    constants the library startup seeds the
///                    in-process directory with
///                    (PanelHostAuth) — one source, two homes.
///
///                    in-process directory with
///                    (PanelHostAuth) — one source, two homes.
///   public.entries — Phase 3 (Dec 24, 2026), NEW mapping: the
///                    live PayLedger ledger-entry table, read
///                    from the hosted database's
///                    information_schema on Dec 24, 2026: id
///                    bigint identity PK, period_id text NOT
///                    NULL (FK → public.periods), account_id
///                    text NULL (FK → public.accounts),
///                    entry_date text NOT NULL, item text NOT
///                    NULL, forecast / adjustment numeric NOT
///                    NULL default 0, status text NOT NULL
///                    default 'pending', locked boolean NOT
///                    NULL default false, paid_date date NULL,
///                    note text NULL, added_to_credit numeric
///                    NULL, added_note text NULL, sort_order
///                    integer NOT NULL default 0. It lives in
///                    the PUBLIC schema, so it is mapped with
///                    ToTable("entries", "public") — the one
///                    place this context leaves its "rvt"
///                    default.
///   public.payment_records — Phase 3 (Dec 24, 2026), NEW
///                    mapping: the live PayLedger payment log:
///                    id bigint identity PK, kind / part text
///                    NOT NULL, period_id text NULL (FK →
///                    public.periods), period_label text NULL,
///                    entry_index / split_index integer NULL,
///                    entry_date text NULL, item text NOT NULL,
///                    account_id text NULL, amount numeric NOT
///                    NULL, paid_date date NOT NULL, paid_at
///                    timestamptz NOT NULL default now(). Also
///                    PUBLIC schema: ToTable(..., "public").
///
/// Column names follow the schema's snake_case convention.
/// </summary>
public class PanelDbContext(DbContextOptions<PanelDbContext> options) : DbContext(options)
{
    public DbSet<ContactRow> Contacts => Set<ContactRow>();
    public DbSet<BusinessRow> Businesses => Set<BusinessRow>();
    public DbSet<UserRow> Users => Set<UserRow>();
    public DbSet<PeriodRow> Periods => Set<PeriodRow>();
    public DbSet<EmployeeRow> Employees => Set<EmployeeRow>();
    // Phase 3 (Dec 24, 2026): the two PUBLIC-schema PayLedger
    // tables — mapped with ToTable(name, "public") below because
    // the context default schema is "rvt".
    public DbSet<EntryRow> Entries => Set<EntryRow>();
    public DbSet<PaymentRecordRow> PaymentRecords => Set<PaymentRecordRow>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema("rvt");

        modelBuilder.Entity<ContactRow>(e =>
        {
            e.ToTable("contacts");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id").ValueGeneratedOnAdd();
            e.Property(x => x.Name).HasColumnName("name").IsRequired();
            e.Property(x => x.Email).HasColumnName("email");
            e.Property(x => x.Phone).HasColumnName("phone");
            e.Property(x => x.Company).HasColumnName("company");
            e.Property(x => x.CanApprove).HasColumnName("can_approve").HasDefaultValue(true);
            e.Property(x => x.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("now()");
        });
        modelBuilder.Entity<BusinessRow>(e =>
        {
            e.ToTable("businesses");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id").ValueGeneratedOnAdd();
            e.Property(x => x.Name).HasColumnName("name").IsRequired();
            e.Property(x => x.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("now()");
        });
        modelBuilder.Entity<UserRow>(e =>
        {
            e.ToTable("users");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id").ValueGeneratedOnAdd();
            e.Property(x => x.Name).HasColumnName("name").IsRequired();
            e.Property(x => x.Email).HasColumnName("email");
            e.Property(x => x.Role).HasColumnName("role").IsRequired().HasDefaultValue("contact");
            e.Property(x => x.ContactId).HasColumnName("contact_id");
            e.Property(x => x.CreatedAt).HasColumnName("created_at").HasDefaultValueSql("now()");
        });
        modelBuilder.Entity<PeriodRow>(e =>
        {
            e.ToTable("periods");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id").ValueGeneratedOnAdd();
            e.Property(x => x.BusinessId).HasColumnName("business_id").IsRequired();
            e.Property(x => x.Label).HasColumnName("label").IsRequired();
            e.Property(x => x.Status).HasColumnName("status").IsRequired();
            e.Property(x => x.StartsOn).HasColumnName("starts_on");
            e.Property(x => x.EndsOn).HasColumnName("ends_on");
        });
        modelBuilder.Entity<EmployeeRow>(e =>
        {
            e.ToTable("employees");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.Account).HasColumnName("account").IsRequired();
            e.Property(x => x.Name).HasColumnName("name").IsRequired();
            e.Property(x => x.Role).HasColumnName("role").IsRequired();
            e.Property(x => x.Panels).HasColumnName("panels").IsRequired();
            // Seeded from the library's own constants — the same
            // source that seeds the in-process directory at
            // startup (PanelHostAuth.AddPanelHostAuth).
            e.HasData(
                new EmployeeRow
                {
                    Id = PanelHostAuth.Supervisor.Id,
                    Account = PanelHostAuth.Supervisor.Account,
                    Name = PanelHostAuth.Supervisor.Name,
                    Role = PanelHostAuth.Supervisor.Role,
                    Panels = PanelHostAuth.Supervisor.Panels.ToArray(),
                },
                new EmployeeRow
                {
                    Id = PanelHostAuth.RegularUser.Id,
                    Account = PanelHostAuth.RegularUser.Account,
                    Name = PanelHostAuth.RegularUser.Name,
                    Role = PanelHostAuth.RegularUser.Role,
                    Panels = PanelHostAuth.RegularUser.Panels.ToArray(),
                });
        });
        // Phase 3 (Dec 24, 2026) — NEW: public.entries (see the
        // class remarks). The FK targets (public.periods,
        // public.accounts) have no EF entity in this host —
        // period_id / account_id are plain mapped columns here;
        // the relations live in the entity JSON
        // (Schema/entity-schema.json), not in this model.
        modelBuilder.Entity<EntryRow>(e =>
        {
            e.ToTable("entries", "public");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id").ValueGeneratedOnAdd();
            e.Property(x => x.PeriodId).HasColumnName("period_id").IsRequired();
            e.Property(x => x.AccountId).HasColumnName("account_id");
            e.Property(x => x.EntryDate).HasColumnName("entry_date").IsRequired();
            e.Property(x => x.Item).HasColumnName("item").IsRequired();
            e.Property(x => x.Forecast).HasColumnName("forecast").IsRequired().HasDefaultValue(0m);
            e.Property(x => x.Adjustment).HasColumnName("adjustment").IsRequired().HasDefaultValue(0m);
            e.Property(x => x.Status).HasColumnName("status").IsRequired().HasDefaultValue("pending");
            e.Property(x => x.Locked).HasColumnName("locked").IsRequired().HasDefaultValue(false);
            e.Property(x => x.PaidDate).HasColumnName("paid_date");
            e.Property(x => x.Note).HasColumnName("note");
            e.Property(x => x.AddedToCredit).HasColumnName("added_to_credit");
            e.Property(x => x.AddedNote).HasColumnName("added_note");
            e.Property(x => x.SortOrder).HasColumnName("sort_order").IsRequired().HasDefaultValue(0);
        });
        // Phase 3 (Dec 24, 2026) — NEW: public.payment_records.
        modelBuilder.Entity<PaymentRecordRow>(e =>
        {
            e.ToTable("payment_records", "public");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id").ValueGeneratedOnAdd();
            e.Property(x => x.Kind).HasColumnName("kind").IsRequired();
            e.Property(x => x.Part).HasColumnName("part").IsRequired();
            e.Property(x => x.PeriodId).HasColumnName("period_id");
            e.Property(x => x.PeriodLabel).HasColumnName("period_label");
            e.Property(x => x.EntryIndex).HasColumnName("entry_index");
            e.Property(x => x.SplitIndex).HasColumnName("split_index");
            e.Property(x => x.EntryDate).HasColumnName("entry_date");
            e.Property(x => x.Item).HasColumnName("item").IsRequired();
            e.Property(x => x.AccountId).HasColumnName("account_id");
            e.Property(x => x.Amount).HasColumnName("amount").IsRequired();
            e.Property(x => x.PaidDate).HasColumnName("paid_date").IsRequired();
            e.Property(x => x.PaidAt).HasColumnName("paid_at").HasDefaultValueSql("now()");
        });
    }
}

/// <summary>rvt.contacts (see PanelDbContext remarks).</summary>
public class ContactRow
{
    public long Id { get; set; }
    public string Name { get; set; } = "";
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public string? Company { get; set; }
    public bool CanApprove { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>rvt.businesses.</summary>
public class BusinessRow
{
    public long Id { get; set; }
    public string Name { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>rvt.users — role defaults to 'contact' in the
/// schema; contact_id is the users→contacts relation.</summary>
public class UserRow
{
    public long Id { get; set; }
    public string Name { get; set; } = "";
    public string? Email { get; set; }
    public string Role { get; set; } = "contact";
    public long? ContactId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>rvt.periods — defined by this model (no
/// pre-existing table in the coding-time schema read).</summary>
public class PeriodRow
{
    public long Id { get; set; }
    public long BusinessId { get; set; }
    public string Label { get; set; } = "";
    public string Status { get; set; } = "pending";
    public DateOnly? StartsOn { get; set; }
    public DateOnly? EndsOn { get; set; }
}

/// <summary>rvt.employees — the two-user scenario's table:
/// the employee record (account, name, role, default panel
/// set) persisted. Panels is a text array on Npgsql.</summary>
public class EmployeeRow
{
    public string Id { get; set; } = "";
    public string Account { get; set; } = "";
    public string Name { get; set; } = "";
    public string Role { get; set; } = "";
    public string[] Panels { get; set; } = Array.Empty<string>();
}

/// <summary>public.entries (Dec 24, 2026) — NEW row, Phase 3:
/// the PayLedger ledger-entry table in the PUBLIC schema (see
/// PanelDbContext remarks). period_id / account_id are text
/// keys; entry_date is stored as text in the live table.</summary>
public class EntryRow
{
    public long Id { get; set; }
    public string PeriodId { get; set; } = "";
    public string? AccountId { get; set; }
    public string EntryDate { get; set; } = "";
    public string Item { get; set; } = "";
    public decimal Forecast { get; set; }
    public decimal Adjustment { get; set; }
    public string Status { get; set; } = "pending";
    public bool Locked { get; set; }
    public DateOnly? PaidDate { get; set; }
    public string? Note { get; set; }
    public decimal? AddedToCredit { get; set; }
    public string? AddedNote { get; set; }
    public int SortOrder { get; set; }
}

/// <summary>public.payment_records (Dec 24, 2026) — NEW row,
/// Phase 3: the PayLedger payment log in the PUBLIC schema
/// (see PanelDbContext remarks).</summary>
public class PaymentRecordRow
{
    public long Id { get; set; }
    public string Kind { get; set; } = "";
    public string Part { get; set; } = "";
    public string? PeriodId { get; set; }
    public string? PeriodLabel { get; set; }
    public int? EntryIndex { get; set; }
    public int? SplitIndex { get; set; }
    public string? EntryDate { get; set; }
    public string Item { get; set; } = "";
    public string? AccountId { get; set; }
    public decimal Amount { get; set; }
    public DateOnly PaidDate { get; set; }
    public DateTimeOffset PaidAt { get; set; }
}
