import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  ShieldAlert,
  Wrench,
  XCircle,
} from 'lucide-react';
import { apiFetch, formatCurrency, RO_STATUS_LABEL } from '../lib/api.ts';
import type {
  Customer,
  DviInspection,
  Invoice,
  LineItem,
  Payment,
  RepairOrder,
  Shop,
  Vehicle,
} from '../types/gms.ts';

interface PortalPayload {
  shop: Shop;
  repairOrder: RepairOrder;
  customer: Customer;
  vehicle: Vehicle;
  dviInspections: DviInspection[];
  lineItems: LineItem[];
  invoice: Invoice | null;
  payments: Payment[];
}

export const CustomerPortalView: React.FC<{ token: string }> = ({ token }) => {
  const [data, setData] = useState<PortalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<
    Record<number, 'APPROVED' | 'DECLINED'>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [payMethod, setPayMethod] = useState<'CARD' | 'MOBILE_MONEY'>('CARD');
  const [payRef, setPayRef] = useState('');
  const [banner, setBanner] = useState<string | null>(null);

  const loadPortal = async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await apiFetch<PortalPayload>(`/api/portal/${token}`);
      setData(payload);
      const init: Record<number, 'APPROVED' | 'DECLINED'> = {};
      for (const item of payload.lineItems) {
        init[item.id] =
          item.approvalStatus === 'DECLINED' ? 'DECLINED' : 'APPROVED';
      }
      setDecisions(init);
    } catch (err: any) {
      setError(err.message || 'Unable to load inspection report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPortal();
  }, [token]);

  const handleSubmitApprovals = async () => {
    if (!data) return;
    setSubmitting(true);
    setBanner(null);
    try {
      await apiFetch(`/api/portal/${token}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          decisions: data.lineItems.map((item) => ({
            lineItemId: item.id,
            approvalStatus: decisions[item.id] || 'APPROVED',
          })),
        }),
      });
      setBanner('Your repair authorization has been sent to the service team.');
      await loadPortal();
    } catch (err: any) {
      setError(err.message || 'Failed to submit approvals.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePayOnline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.invoice) return;
    setSubmitting(true);
    setBanner(null);
    try {
      await apiFetch(`/api/portal/${token}/pay`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(data.invoice.balanceDue),
          method: payMethod,
          externalReference: payRef.trim() || undefined,
        }),
      });
      setPayRef('');
      setBanner('Payment recorded. Thank you for choosing us.');
      await loadPortal();
    } catch (err: any) {
      setError(err.message || 'Payment could not be completed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-600">
          Loading digital inspection &amp; estimate...
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center space-y-4">
          <ShieldAlert className="w-8 h-8 text-red-600 mx-auto" />
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              Portal Link Unavailable
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              {error || 'This repair order link is invalid or expired.'}
            </p>
          </div>
          <a
            href="/"
            className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to Home
          </a>
        </div>
      </div>
    );
  }

  const {
    shop,
    repairOrder,
    customer,
    vehicle,
    dviInspections,
    lineItems,
    invoice,
    payments,
  } = data;

  const greenCount = dviInspections.filter((d) => d.condition === 'GREEN').length;
  const yellowCount = dviInspections.filter(
    (d) => d.condition === 'YELLOW'
  ).length;
  const redCount = dviInspections.filter((d) => d.condition === 'RED').length;

  const approvedSubtotal = lineItems
    .filter((i) => (decisions[i.id] ?? i.approvalStatus) !== 'DECLINED')
    .reduce((acc, i) => acc + Number(i.lineTotal), 0);

  const taxableAmount = lineItems
    .filter(
      (i) => i.taxable && (decisions[i.id] ?? i.approvalStatus) !== 'DECLINED'
    )
    .reduce((acc, i) => acc + Number(i.lineTotal), 0);

  const estTax = taxableAmount * (Number(shop.defaultTaxRate) / 100);
  const estTotal = approvedSubtotal + estTax;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Clean 3-Zone Portal Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto h-16 px-4 sm:px-6 flex items-center justify-between gap-6">
          <span className="font-display text-base font-bold text-slate-900 whitespace-nowrap shrink-0">
            {shop.name}
          </span>
          <div className="hidden sm:flex items-center gap-4 text-xs text-slate-500">
            <a href="#inspection" className="hover:text-slate-900 whitespace-nowrap">
              Inspection Report
            </a>
            <a href="#estimate" className="hover:text-slate-900 whitespace-nowrap">
              Estimate &amp; Approval
            </a>
            {invoice && (
              <a href="#payment" className="hover:text-slate-900 whitespace-nowrap">
                Invoice Payment
              </a>
            )}
          </div>
          <a
            href="/"
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Shop Home
          </a>
        </div>
      </header>

      <div className="max-w-5xl mx-auto py-8 px-4 sm:px-6 space-y-6">
        {/* Vehicle & Repair Order Summary Card */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{shop.phone}</span>
              <span aria-hidden="true">·</span>
              <span>{shop.address}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
              Vehicle Service Portal —{' '}
              <span className="font-mono">{repairOrder.roNumber}</span>
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mt-1.5">
              <span className="font-medium text-slate-900">
                {customer.fullName}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {vehicle.year} {vehicle.make} {vehicle.model}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{vehicle.licensePlate}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                {repairOrder.intakeMileage.toLocaleString()} mi
              </span>
            </div>
          </div>

          <div className="text-left sm:text-right shrink-0">
            <div className="text-xs text-slate-500">Current Stage</div>
            <div className="text-sm font-semibold text-slate-900 mt-0.5">
              {RO_STATUS_LABEL[repairOrder.status] || repairOrder.status}
            </div>
          </div>
        </section>

        {banner && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl text-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{banner}</span>
          </div>
        )}

        {/* 3-Column Inspection Summary Strip */}
        <div className="grid grid-cols-3 border border-slate-200 rounded-xl bg-white divide-x divide-slate-200">
          <div className="p-4">
            <div className="text-xs text-red-700 font-medium">
              Immediate Action
            </div>
            <div className="font-mono text-2xl font-bold text-slate-900 mt-0.5">
              {redCount}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-amber-700 font-medium">
              Attention Soon
            </div>
            <div className="font-mono text-2xl font-bold text-slate-900 mt-0.5">
              {yellowCount}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-emerald-700 font-medium">
              Good Condition
            </div>
            <div className="font-mono text-2xl font-bold text-slate-900 mt-0.5">
              {greenCount}
            </div>
          </div>
        </div>

        {/* Digital Vehicle Inspection */}
        <section
          id="inspection"
          className="bg-white border border-slate-200 rounded-xl p-6"
        >
          <div className="flex items-center gap-2 mb-4">
            <Wrench className="w-4 h-4 text-slate-700" />
            <h2 className="text-base font-semibold text-slate-900">
              Digital Vehicle Inspection (DVI)
            </h2>
          </div>

          {dviInspections.length === 0 ? (
            <p className="text-sm text-slate-500">
              No inspection items recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-200">
              {dviInspections.map((item) => (
                <div
                  key={item.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div>
                    <div className="text-xs text-slate-500">{item.category}</div>
                    <div className="text-sm font-medium text-slate-900 mt-0.5">
                      {item.itemName}
                    </div>
                    {item.technicianNotes && (
                      <p className="text-xs text-slate-600 mt-1">
                        {item.technicianNotes}
                      </p>
                    )}
                    {item.photoUrls && item.photoUrls.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-2">
                        {item.photoUrls
                          .filter(
                            (u) =>
                              u.startsWith('https://') ||
                              u.startsWith('http://')
                          )
                          .map((url, idx) => (
                            <a
                              key={`${item.id}-portal-photo-${idx}`}
                              href={url}
                              target="_blank"
                              rel="noreferrer"
                              className="block w-20 h-14 rounded-md overflow-hidden border border-slate-200 bg-slate-100"
                            >
                              <img
                                src={url}
                                alt={`${item.itemName} inspection photo`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </a>
                          ))}
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 flex items-center gap-1.5 text-xs font-semibold">
                    {item.condition === 'GREEN' && (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="w-4 h-4" />
                        Good Condition
                      </span>
                    )}
                    {item.condition === 'YELLOW' && (
                      <span className="inline-flex items-center gap-1 text-amber-700">
                        <AlertTriangle className="w-4 h-4" />
                        Attention Soon
                      </span>
                    )}
                    {item.condition === 'RED' && (
                      <span className="inline-flex items-center gap-1 text-red-700">
                        <XCircle className="w-4 h-4" />
                        Immediate Action
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Estimate & Customer Approval */}
        <section
          id="estimate"
          className="bg-white border border-slate-200 rounded-xl p-6"
        >
          <h2 className="text-base font-semibold text-slate-900 mb-4">
            Recommended Services &amp; Estimate
          </h2>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Item</th>
                  <th className="py-2.5 px-3 font-medium">Type</th>
                  <th className="py-2.5 px-3 font-medium text-right">Qty/Hrs</th>
                  <th className="py-2.5 px-3 font-medium text-right">Total</th>
                  <th className="py-2.5 pl-4 font-medium text-right">
                    Authorization
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {lineItems.map((item) => {
                  const selected = decisions[item.id] ?? item.approvalStatus;
                  const canToggle = !invoice;
                  return (
                    <tr key={item.id}>
                      <td className="py-3 pr-4 text-slate-900">
                        {item.description}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600">
                        {item.itemType.replace('_', ' ')}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-700">
                        {Number(item.quantity).toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-medium text-slate-900">
                        {formatCurrency(item.lineTotal, shop.currency)}
                      </td>
                      <td className="py-3 pl-4 text-right">
                        {canToggle ? (
                          <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                            <button
                              type="button"
                              onClick={() =>
                                setDecisions((prev) => ({
                                  ...prev,
                                  [item.id]: 'APPROVED',
                                }))
                              }
                              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                                selected === 'APPROVED'
                                  ? 'bg-emerald-600 text-white'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDecisions((prev) => ({
                                  ...prev,
                                  [item.id]: 'DECLINED',
                                }))
                              }
                              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                                selected === 'DECLINED'
                                  ? 'bg-red-600 text-white'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              Decline
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs font-medium text-slate-700">
                            {item.approvalStatus}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="text-xs text-slate-500">
              Tax rate: <span className="font-mono">{shop.defaultTaxRate}%</span>{' '}
              applied to taxable parts &amp; fees.
            </div>
            <div className="space-y-1 text-right">
              <div className="text-xs text-slate-600">
                Approved Subtotal:{' '}
                <span className="font-mono font-medium text-slate-900">
                  {formatCurrency(approvedSubtotal, shop.currency)}
                </span>
              </div>
              <div className="text-xs text-slate-600">
                Estimated Tax:{' '}
                <span className="font-mono font-medium text-slate-900">
                  {formatCurrency(estTax, shop.currency)}
                </span>
              </div>
              <div className="text-base font-bold text-slate-900">
                Estimated Total:{' '}
                <span className="font-mono">
                  {formatCurrency(estTotal, shop.currency)}
                </span>
              </div>
            </div>
          </div>

          {!invoice && lineItems.length > 0 && (
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmitApprovals}
                className="px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {submitting ? 'Submitting...' : 'Confirm Repair Authorization'}
              </button>
            </div>
          )}
        </section>

        {/* Online Invoice Payment */}
        {invoice && (
          <section
            id="payment"
            className="bg-white border border-slate-200 rounded-xl p-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Invoice{' '}
                  <span className="font-mono">{invoice.invoiceNumber}</span>
                </h2>
                <div className="text-xs text-slate-600 mt-0.5">
                  Status: <span className="font-semibold">{invoice.status}</span>{' '}
                  · Total:{' '}
                  <span className="font-mono">
                    {formatCurrency(invoice.totalAmount, shop.currency)}
                  </span>{' '}
                  · Balance Due:{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    {formatCurrency(invoice.balanceDue, shop.currency)}
                  </span>
                </div>
              </div>
            </div>

            {Number(invoice.balanceDue) > 0 ? (
              <form
                onSubmit={handlePayOnline}
                className="grid sm:grid-cols-3 gap-3 items-end pt-3 border-t border-slate-200"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) =>
                      setPayMethod(e.target.value as 'CARD' | 'MOBILE_MONEY')
                    }
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="CARD">Credit / Debit Card</option>
                    <option value="MOBILE_MONEY">Mobile Money (M-Pesa)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Reference / Last 4 Digits (Optional)
                  </label>
                  <input
                    type="text"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="e.g. MPESA-9281 or 4242"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-10 px-4 inline-flex items-center justify-center gap-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                >
                  <CreditCard className="w-4 h-4" />
                  Pay {formatCurrency(invoice.balanceDue, shop.currency)}
                </button>
              </form>
            ) : (
              <div className="pt-3 border-t border-slate-200 text-sm text-emerald-700 font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                Paid in full. Receipts:{' '}
                <span className="font-mono">
                  {payments.map((p) => p.receiptNumber).join(', ')}
                </span>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
