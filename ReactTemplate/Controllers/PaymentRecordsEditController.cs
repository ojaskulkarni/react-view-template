using Microsoft.AspNetCore.Mvc;
using ReactTemplate.Services;
using ReactTemplate.Support;
using ReactTemplate.ViewModels;

namespace ReactTemplate.Controllers;

/// <summary>
/// The payment-records EDIT form (Dec 24, 2026) — NEW, Phase
/// 3: Open an existing record (from a master row's Open
/// button), Create an empty one (from the master's New
/// button), Save (add or modify), Delete. Dual-mode like the
/// master: standalone keeps Post-Redirect-Get; panel mode
/// returns fragments — the re-rendered form on a validation
/// failure, the updated results list plus the HX-Trigger
/// change signal on success — and never a bare redirect.
/// Mirrors ContactsEditController exactly. On an update the
/// stored record is loaded first so the form's save carries
/// the non-form columns (split locators, paid_at) through
/// untouched.
/// </summary>
public class PaymentRecordsEditController(IPaymentRecordRepository paymentRecords) : Controller
{
    /// <summary>Open the edit form loaded with an existing record.
    /// A missing record is a 404 in both modes.</summary>
    public IActionResult Open(int id)
    {
        var record = paymentRecords.GetById(id);
        if (record is null) return NotFound();
        var model = PaymentRecordFormViewModel.FromPaymentRecord(record);
        return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
    }

    /// <summary>The empty edit form (a brand-new payment
    /// record).</summary>
    public IActionResult Create()
    {
        var model = new PaymentRecordFormViewModel();
        return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
    }

    /// <summary>Add (Id 0) or modify (real Id) a payment
    /// record.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public IActionResult Save(PaymentRecordFormViewModel model)
    {
        if (!ModelState.IsValid)
        {
            // The form re-renders with its validation errors — the
            // full page standalone, the fragment in a panel.
            return PanelRequest.IsPanel(Request) ? PartialView("_EditForm", model) : View("Edit", model);
        }

        var carry = model.Id == 0 ? null : paymentRecords.GetById(model.Id);
        var saved = model.Id == 0
            ? paymentRecords.Add(model.ToPaymentRecord())
            : paymentRecords.Update(model.ToPaymentRecord(carry));
        if (saved is null) return NotFound();

        if (!PanelRequest.IsPanel(Request))
            return RedirectToAction("Index", "PaymentRecords");

        Response.Headers[PanelRequest.ChangedHeader] = PanelRequest.PaymentRecordsChangedEvent;
        var list = new PaymentRecordsIndexViewModel { PaymentRecords = paymentRecords.Search(null) };
        return PartialView("~/Views/PaymentRecords/_Results.cshtml", list);
    }

    /// <summary>Delete the opened record. Same dual-mode result
    /// split as Save.</summary>
    [HttpPost]
    [ValidateAntiForgeryToken]
    public IActionResult Delete(int id)
    {
        paymentRecords.Delete(id);

        if (!PanelRequest.IsPanel(Request))
            return RedirectToAction("Index", "PaymentRecords");

        Response.Headers[PanelRequest.ChangedHeader] = PanelRequest.PaymentRecordsChangedEvent;
        var list = new PaymentRecordsIndexViewModel { PaymentRecords = paymentRecords.Search(null) };
        return PartialView("~/Views/PaymentRecords/_Results.cshtml", list);
    }
}
