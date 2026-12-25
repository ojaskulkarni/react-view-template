using ReactTemplate.Models;

namespace ReactTemplate.ViewModels;

/// <summary>The payment-records master view's model (Dec 24,
/// 2026) — NEW, Phase 3: the lookup text and the payment
/// records it matched.</summary>
public class PaymentRecordsIndexViewModel
{
    public string? Query { get; set; }
    public IReadOnlyList<PaymentRecord> PaymentRecords { get; set; } = Array.Empty<PaymentRecord>();
}
