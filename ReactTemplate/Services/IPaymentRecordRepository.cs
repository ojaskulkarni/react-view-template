using ReactTemplate.Models;

namespace ReactTemplate.Services;

/// <summary>
/// Payment-records service layer (Dec 24, 2026) — NEW
/// interface, Phase 3. Same shape as IContactRepository: the
/// two MVC controllers, the panel fragments they render, and
/// the agent contract all call this — no driver calls another
/// driver, and no business logic lives in a controller.
/// </summary>
public interface IPaymentRecordRepository
{
    /// <summary>Payment records matching the lookup text (kind,
    /// part, period id, or item, case-insensitive substring). A
    /// null or blank query returns every record, in paid-date
    /// order.</summary>
    IReadOnlyList<PaymentRecord> Search(string? query);

    /// <summary>The payment record with this id, or null.</summary>
    PaymentRecord? GetById(int id);

    /// <summary>Add a new payment record; the repository assigns
    /// its id. Returns the stored record.</summary>
    PaymentRecord Add(PaymentRecord record);

    /// <summary>Replace the stored record with the same id.
    /// Returns the stored record, or null when no such id.</summary>
    PaymentRecord? Update(PaymentRecord record);

    /// <summary>Remove the payment record with this id. Returns
    /// true when a record was removed.</summary>
    bool Delete(int id);
}
