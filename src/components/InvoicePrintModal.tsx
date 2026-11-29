import React, { useState } from 'react';
import { CreditCard, Printer, X } from 'lucide-react';
import { apiFetch, formatCurrency } from '../lib/api.ts';
import type {
  Invoice,
  LineItem,
  PaymentMethod,
  Shop,
} from '../types/gms.ts';

interface InvoicePrintModalProps {
  invoice: Invoice;
  shop: Shop;
  lineItems?: LineItem[];
  canRecordPayment?: boolean;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

export const InvoicePrintModal: React.FC<InvoicePrintModalProps> = ({
  invoice,
  shop,
  lineItems = [],
  canRecordPayment = true,
  onClose,
  onUpdated,
}) => {
  const [amount, setAmount] = useState(invoice.balanceDue);
  const [method, setMethod] = useState<PaymentMethod>('CARD');
  const [externalReference, setExternalReference] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiFetch(`/api/invoices/${invoice.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(amount),
          method,
          externalReference: externalReference.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });
      setExternalReference('');
      setNotes('');
      await onUpdated();
    } catch (err: any) {
      setError(err.message || 'Failed to record payment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full p-6 print-only-container">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <div className="text-xs text-slate-500">
              {shop.name} · {shop.taxId || 'Tax Registered'}
            </div>
            <h2 className="text-xl font-bold text-slate-900 mt-1">
              Invoice <span className="font-mono">{invoice.invoiceNumber}</span>
            </h2>
            <div className="text-xs text-slate-600 mt-1">
              {shop.address} · {shop.phone}
            </div>
          </div>

          <div className="flex items-center gap-2 no-print">
            <button
              type="button"
              onClick={() => window.print()}
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice modal"
              className="h-9 w-9 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg border border-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Customer & Status Summary */}
        <div className="grid sm:grid-cols-2 gap-4 py-4 border-b border-slate-200 text-sm">
          <div>
            <div className="text-xs text-slate-500">Billed To</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {invoice.customer?.fullName || `Customer #${invoice.customerId}`}
            </div>
            {invoice.customer?.phone && (
              <div className="text-xs text-slate-600">
                {invoice.customer.phone}
              </div>
            )}
            {invoice.customer?.email && (
              <div className="text-xs text-slate-600">
                {invoice.customer.email}
              </div>
            )}
          </div>

          <div className="sm:text-right">
            <div className="text-xs text-slate-500">Invoice Details</div>
            <div className="text-xs text-slate-700 mt-0.5">
              Issued:{' '}
              <span className="font-mono">
                {new Date(invoice.issuedAt).toLocaleDateString()}
              </span>
            </div>
            <div className="text-xs text-slate-700">
              Status: <span className="font-semibold">{invoice.status}</span>
            </div>
            {invoice.repairOrder && (
              <div className="text-xs text-slate-700">
                Repair Order:{' '}
                <span className="font-mono">{invoice.repairOrder.roNumber}</span>
              </div>
            )}
          </div>
        </div>

        {/* Line Items */}
        {lineItems.length > 0 && (
          <div className="py-4 border-b border-slate-200">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2 pr-3 font-medium">Description</th>
                  <th className="py-2 px-3 font-medium">Type</th>
                  <th className="py-2 px-3 font-medium text-right">Qty</th>
                  <th className="py-2 px-3 font-medium text-right">Rate</th>
                  <th className="py-2 pl-3 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lineItems
                  .filter((i) => i.approvalStatus !== 'DECLINED')
                  .map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 pr-3 text-slate-900">
                        {item.description}
                      </td>
                      <td className="py-2 px-3 text-xs text-slate-500">
                        {item.itemType.replace('_', ' ')}
                      </td>
                      <td className="py-2 px-3 text-right font-mono">
                        {Number(item.quantity).toFixed(2)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono">
                        {formatCurrency(item.unitPrice, shop.currency)}
                      </td>
                      <td className="py-2 pl-3 text-right font-mono font-medium">
                        {formatCurrency(item.lineTotal, shop.currency)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Totals */}
        <div className="py-4 flex justify-end border-b border-slate-200">
          <div className="w-full max-w-xs space-y-1.5 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono">
                {formatCurrency(invoice.subtotal, shop.currency)}
              </span>
            </div>
            {Number(invoice.discountTotal) > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Discount</span>
                <span className="font-mono">
                  -{formatCurrency(invoice.discountTotal, shop.currency)}
                </span>
              </div>
            )}
            <div className="flex justify-between text-slate-600">
              <span>Tax ({invoice.taxRate}%)</span>
              <span className="font-mono">
                {formatCurrency(invoice.taxAmount, shop.currency)}
              </span>
            </div>
            <div className="flex justify-between font-bold text-slate-900 pt-1.5 border-t border-slate-200">
              <span>Total Amount</span>
              <span className="font-mono">
                {formatCurrency(invoice.totalAmount, shop.currency)}
              </span>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>Amount Paid</span>
              <span className="font-mono">
                {formatCurrency(invoice.amountPaid, shop.currency)}
              </span>
            </div>
            <div className="flex justify-between font-bold text-slate-900">
              <span>Balance Due</span>
              <span className="font-mono">
                {formatCurrency(invoice.balanceDue, shop.currency)}
              </span>
            </div>
          </div>
        </div>

        {/* Payments History */}
        {invoice.payments && invoice.payments.length > 0 && (
          <div className="py-4 border-b border-slate-200">
            <h3 className="text-xs font-semibold text-slate-700 mb-2">
              Payment Receipts
            </h3>
            <div className="space-y-1.5">
              {invoice.payments.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between text-xs text-slate-700"
                >
                  <div>
                    <span className="font-mono font-medium">
                      {p.receiptNumber}
                    </span>{' '}
                    · {p.method.replace('_', ' ')}
                    {p.externalReference ? ` · Ref: ${p.externalReference}` : ''}
                  </div>
                  <div className="font-mono font-medium text-slate-900">
                    {formatCurrency(p.amount, shop.currency)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Record Payment Form */}
        {canRecordPayment && Number(invoice.balanceDue) > 0 && (
          <form onSubmit={handleRecordPayment} className="pt-4 space-y-3 no-print">
            <h3 className="text-sm font-semibold text-slate-900">
              Record Payment
            </h3>
            {error && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">
                {error}
              </div>
            )}
            <div className="grid sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Amount
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={Number(invoice.balanceDue)}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                  className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Method
                </label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="CARD">Card</option>
                  <option value="CASH">Cash</option>
                  <option value="MOBILE_MONEY">Mobile Money</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Reference
                </label>
                <input
                  type="text"
                  value={externalReference}
                  onChange={(e) => setExternalReference(e.target.value)}
                  placeholder="Txn ID / Last 4"
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  {saving ? 'Recording...' : 'Record Payment'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
