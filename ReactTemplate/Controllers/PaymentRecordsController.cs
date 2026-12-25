using Microsoft.AspNetCore.Mvc;
using ReactTemplate.Services;
using ReactTemplate.Support;
using ReactTemplate.ViewModels;

namespace ReactTemplate.Controllers;

/// <summary>
/// The payment-records MASTER form (Dec 24, 2026) — NEW,
/// Phase 3: search/lookup, the results list, and New. One
/// action, two render modes — the standalone page, or the
/// panel fragment (search form + New + list, no layout) the
/// React shell hosts in a Dockview panel. Mirrors
/// ContactsController exactly; the records are
/// public.payment_records behind IPaymentRecordRepository.
/// </summary>
public class PaymentRecordsController(IPaymentRecordRepository paymentRecords) : Controller
{
    public IActionResult Index(string? q, int? take = null)
    {
        var model = new PaymentRecordsIndexViewModel
        {
            Query = q,
            PaymentRecords = paymentRecords.Search(q).Take(PanelRequest.RecordLimit(take)).ToList(),
        };
        return PanelRequest.IsPanel(Request) ? PartialView("_Master", model) : View(model);
    }

    /// <summary>The results list alone — what a panel-mode save or
    /// delete returns, so the shell can refresh the master panel's
    /// list from the response body as well as from the change
    /// signal.</summary>
    public IActionResult Results(string? q, int? take = null)
    {
        var model = new PaymentRecordsIndexViewModel
        {
            Query = q,
            PaymentRecords = paymentRecords.Search(q).Take(PanelRequest.RecordLimit(take)).ToList(),
        };
        return PartialView("_Results", model);
    }
}
