import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Plus,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import {
  apiFetch,
  formatCurrency,
  RO_STATUS_LABEL,
  RO_STATUS_LIST,
} from '../lib/api.ts';
import type {
  Bay,
  DviCondition,
  LineItemType,
  Part,
  RepairOrder,
  RoStatus,
  Shop,
  StaffUser,
} from '../types/gms.ts';
import { InvoicePrintModal } from './InvoicePrintModal.tsx';

interface RepairOrderDrawerProps {
  roId: number;
  shop: Shop;
  bays: Bay[];
  staff: StaffUser[];
  parts: Part[];
  currentUser: StaffUser;
  onClose: () => void;
  onChanged: () => Promise<void>;
  onAskCopilot: (roId: number) => void;
}

export const RepairOrderDrawer: React.FC<RepairOrderDrawerProps> = ({
  roId,
  shop,
  bays,
  staff,
  parts,
  currentUser,
  onClose,
  onChanged,
  onAskCopilot,
}) => {
  const [ro, setRo] = useState<RepairOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'estimate' | 'dvi' | 'labor'>('estimate');
  const [error, setError] = useState<string | null>(null);
  const [copiedPortal, setCopiedPortal] = useState(false);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);

  // Add Line Item State
  const [itemType, setItemType] = useState<LineItemType>('PART');
  const [selectedPartId, setSelectedPartId] = useState<number | ''>('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemQty, setItemQty] = useState('1');
  const [itemPrice, setItemPrice] = useState(shop.defaultLaborRate);

  // Add DVI State
  const [dviCategory, setDviCategory] = useState('Brakes');
  const [dviName, setDviName] = useState('');
  const [dviCondition, setDviCondition] = useState<DviCondition>('GREEN');
  const [dviNotes, setDviNotes] = useState('');
  const [dviPhotoUrl, setDviPhotoUrl] = useState('');

  // Add Labor Log State
  const [laborDesc, setLaborDesc] = useState('');
  const [laborHours, setLaborHours] = useState('1.0');

  const mechanics = staff.filter((s) => s.role === 'MECHANIC');
  const isAdvisorOrAdmin =
    currentUser.role === 'ADMIN' || currentUser.role === 'SERVICE_ADVISOR';

  const loadDetail = async () => {
    setLoading(true);
    try {
      const detail = await apiFetch<RepairOrder>(`/api/repair-orders/${roId}`);
      setRo(detail);
    } catch (err: any) {
      setError(err.message || 'Failed to load repair order.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [roId]);

  const handleStatusChange = async (nextStatus: RoStatus) => {
    if (!ro) return;
    setError(null);
    try {
      await apiFetch(`/api/repair-orders/${ro.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadDetail();
      await onChanged();
    } catch (err: any) {
      setError(err.message || 'Failed to update status.');
    }
  };

  const handleAssignmentChange = async (
    mechanicId: number | null,
    bayId: number | null
  ) => {
    if (!ro) return;
    setError(null);
    try {
      await apiFetch(`/api/repair-orders/${ro.id}/assign`, {
        method: 'PATCH',
        body: JSON.stringify({ mechanicId, bayId }),
      });
      await loadDetail();
      await onChanged();
    } catch (err: any) {
      setError(err.message || 'Failed to update assignment.');
    }
  };

  const handleAddLineItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ro) return;
    setError(null);
    try {
      await apiFetch(`/api/repair-orders/${ro.id}/line-items`, {
        method: 'POST',
        body: JSON.stringify({
          itemType,
          partId:
            itemType === 'PART' && selectedPartId ? Number(selectedPartId) : null,
          description: itemDesc,
          quantity: Number(itemQty),
          unitPrice: Number(itemPrice),
          taxable: itemType !== 'LABOR',
          approvalStatus: isAdvisorOrAdmin ? 'APPROVED' : 'PENDING',
        }),
      });
      setItemDesc('');
      setSelectedPartId('');
      setItemQty('1');
      await loadDetail();
      await onChanged();
    } catch (err: any) {
      setError(err.message || 'Failed to add line item.');
    }
  };

  const handleDeleteLineItem = async (lineId: number) => {
    setError(null);
    try {
      await apiFetch(`/api/line-items/${lineId}`, { method: 'DELETE' });
      await loadDetail();
      await onChanged();
    } catch (err: any) {
      setError(err.message || 'Could not remove line item.');
    }
  };

  const handleAddDvi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ro) return;
    setError(null);
    const trimmedPhoto = dviPhotoUrl.trim();
    try {
      await apiFetch(`/api/repair-orders/${ro.id}/dvi`, {
        method: 'POST',
        body: JSON.stringify({
          category: dviCategory,
          itemName: dviName,
          condition: dviCondition,
          technicianNotes: dviNotes,
          photoUrls: trimmedPhoto ? [trimmedPhoto] : [],
        }),
      });
      setDviName('');
      setDviNotes('');
      setDviPhotoUrl('');
      await loadDetail();
      await onChanged();
    } catch (err: any) {
      setError(err.message || 'Failed to add inspection item.');
    }
  };

  const handleAddLaborLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ro) return;
    setError(null);
    try {
      await apiFetch(`/api/repair-orders/${ro.id}/labor-logs`, {
        method: 'POST',
        body: JSON.stringify({
          description: laborDesc,
          hoursWorked: Number(laborHours),
        }),
      });
      setLaborDesc('');
      setLaborHours('1.0');
      await loadDetail();
    } catch (err: any) {
      setError(err.message || 'Failed to log labor.');
    }
  };

  const handleGenerateInvoice = async () => {
    if (!ro) return;
    setError(null);
    try {
      await apiFetch(`/api/repair-orders/${ro.id}/invoice`, {
        method: 'POST',
      });
      await loadDetail();
      await onChanged();
      setShowInvoiceModal(true);
    } catch (err: any) {
      setError(err.message || 'Failed to generate invoice.');
    }
  };

  const portalUrl = ro
    ? `${window.location.origin}/?portal=${ro.portalToken}`
    : '';

  const subtotal = (ro?.lineItems || [])
    .filter((i) => i.approvalStatus !== 'DECLINED')
    .reduce((acc, i) => acc + Number(i.lineTotal), 0);

  const taxableSubtotal = (ro?.lineItems || [])
    .filter((i) => i.approvalStatus !== 'DECLINED' && i.taxable)
    .reduce((acc, i) => acc + Number(i.lineTotal), 0);

  const estTax = taxableSubtotal * (Number(shop.defaultTaxRate) / 100);
  const estTotal = subtotal + estTax;

  return (
    <div className="fixed inset-0 z-40 bg-slate-900/40 flex justify-end">
      <div className="bg-white w-full max-w-4xl h-full overflow-y-auto border-l border-slate-200 flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 bg-white z-10">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-900">
                {ro?.roNumber || `RO #${roId}`}
              </span>
              {ro?.vehicle && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {ro.vehicle.year} {ro.vehicle.make} {ro.vehicle.model}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{ro.vehicle.licensePlate}</span>
                </>
              )}
            </div>
            <h2 className="text-lg font-bold text-slate-900 mt-0.5">
              {ro?.customer?.fullName || 'Repair Order Details'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onAskCopilot(roId)}
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
            >
              <Bot className="w-3.5 h-3.5" />
              Ask Copilot
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {loading || !ro ? (
          <div className="p-6 text-sm text-slate-600">
            Loading job card details...
          </div>
        ) : (
          <div className="p-6 space-y-6 flex-1">
            {error && (
              <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {error}
              </div>
            )}

            {/* Status & Assignment Bar */}
            <div className="grid sm:grid-cols-3 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Workflow Status
                </label>
                <select
                  value={ro.status}
                  onChange={(e) =>
                    handleStatusChange(e.target.value as RoStatus)
                  }
                  className="w-full h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg"
                >
                  {RO_STATUS_LIST.map((s) => (
                    <option key={s} value={s}>
                      {RO_STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Assigned Mechanic
                </label>
                <select
                  value={ro.mechanicId ?? ''}
                  disabled={!isAdvisorOrAdmin}
                  onChange={(e) =>
                    handleAssignmentChange(
                      e.target.value ? Number(e.target.value) : null,
                      ro.bayId
                    )
                  }
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                >
                  <option value="">Unassigned</option>
                  {mechanics.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Service Bay / Lift
                </label>
                <select
                  value={ro.bayId ?? ''}
                  disabled={!isAdvisorOrAdmin}
                  onChange={(e) =>
                    handleAssignmentChange(
                      ro.mechanicId,
                      e.target.value ? Number(e.target.value) : null
                    )
                  }
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                >
                  <option value="">No Bay Assigned</option>
                  {bays.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Concern & Customer Portal Link */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <div className="text-xs font-medium text-slate-500">
                  Customer Concern · Odometer{' '}
                  <span className="font-mono">
                    {ro.intakeMileage.toLocaleString()} mi
                  </span>
                </div>
                <p className="text-sm text-slate-900 mt-1">
                  {ro.customerConcern}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(portalUrl);
                    setCopiedPortal(true);
                    setTimeout(() => setCopiedPortal(false), 2000);
                  }}
                  className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedPortal ? 'Copied Link' : 'Copy Portal Link'}
                </button>
                <a
                  href={`/?portal=${ro.portalToken}`}
                  target="_blank"
                  rel="noreferrer"
                  className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Customer View
                </a>
              </div>
            </div>

            {/* Section Tabs */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setTab('estimate')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'estimate'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Estimate &amp; Parts ({ro.lineItems.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('dvi')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'dvi'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                DVI Checklist ({ro.dviInspections.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('labor')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'labor'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Labor &amp; Timeline ({(ro.laborLogs || []).length})
              </button>
            </div>

            {/* TAB 1: ESTIMATE & LINE ITEMS */}
            {tab === 'estimate' && (
              <div className="space-y-5">
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                        <th className="py-2.5 px-4 font-medium">Description</th>
                        <th className="py-2.5 px-3 font-medium">Type</th>
                        <th className="py-2.5 px-3 font-medium text-right">
                          Qty/Hrs
                        </th>
                        <th className="py-2.5 px-3 font-medium text-right">
                          Rate
                        </th>
                        <th className="py-2.5 px-3 font-medium text-right">
                          Total
                        </th>
                        <th className="py-2.5 px-3 font-medium">Status</th>
                        <th className="py-2.5 px-3 font-medium text-right">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {ro.lineItems.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 text-slate-900">
                            <div>{item.description}</div>
                            {item.deductedFromStock && (
                              <div className="text-[11px] text-emerald-700">
                                Stock deducted
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-600">
                            {item.itemType.replace('_', ' ')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            {Number(item.quantity).toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            {formatCurrency(item.unitPrice, shop.currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-medium">
                            {formatCurrency(item.lineTotal, shop.currency)}
                          </td>
                          <td className="py-2.5 px-3 text-xs font-medium text-slate-700">
                            {item.approvalStatus}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {isAdvisorOrAdmin && !item.deductedFromStock && (
                              <button
                                type="button"
                                onClick={() => handleDeleteLineItem(item.id)}
                                aria-label="Remove line item"
                                className="p-1 text-slate-400 hover:text-red-600"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                      {ro.lineItems.length === 0 && (
                        <tr>
                          <td
                            colSpan={7}
                            className="py-6 text-center text-xs text-slate-500"
                          >
                            No estimate line items yet. Add parts, labor, or fees
                            below.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Add Line Item Form */}
                <form
                  onSubmit={handleAddLineItem}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                >
                  <div className="text-xs font-semibold text-slate-700">
                    Add Line Item
                  </div>
                  <div className="grid sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-3">
                      <select
                        value={itemType}
                        onChange={(e) => {
                          const next = e.target.value as LineItemType;
                          setItemType(next);
                          if (next === 'LABOR') {
                            setItemPrice(shop.defaultLaborRate);
                            setSelectedPartId('');
                          }
                        }}
                        className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="PART">Inventory Part</option>
                        <option value="LABOR">Labor Hours</option>
                        <option value="SUBLET_FEE">Sublet / Misc Fee</option>
                      </select>
                    </div>

                    {itemType === 'PART' && (
                      <div className="sm:col-span-4">
                        <select
                          value={selectedPartId}
                          onChange={(e) => {
                            const id = e.target.value
                              ? Number(e.target.value)
                              : '';
                            setSelectedPartId(id);
                            const p = parts.find((x) => x.id === id);
                            if (p) {
                              setItemDesc(p.name);
                              setItemPrice(p.retailPrice);
                            }
                          }}
                          className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                        >
                          <option value="">Select Catalog Part...</option>
                          {parts.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.sku} · {p.name} ({p.stockQuantity} in stock)
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div
                      className={
                        itemType === 'PART' ? 'sm:col-span-5' : 'sm:col-span-5'
                      }
                    >
                      <input
                        type="text"
                        required
                        value={itemDesc}
                        onChange={(e) => setItemDesc(e.target.value)}
                        placeholder="Item or service description"
                        className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        required
                        value={itemQty}
                        onChange={(e) => setItemQty(e.target.value)}
                        placeholder="Qty/Hrs"
                        className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={itemPrice}
                        onChange={(e) => setItemPrice(e.target.value)}
                        placeholder="Unit $"
                        className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        className="w-full h-9 px-3 inline-flex items-center justify-center gap-1 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add
                      </button>
                    </div>
                  </div>
                </form>

                {/* Totals + Invoice CTA */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                  <div className="text-xs text-slate-600">
                    Subtotal:{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {formatCurrency(subtotal, shop.currency)}
                    </span>{' '}
                    · Est. Tax ({shop.defaultTaxRate}%):{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {formatCurrency(estTax, shop.currency)}
                    </span>{' '}
                    · Total:{' '}
                    <span className="font-mono text-sm font-bold text-slate-900">
                      {formatCurrency(estTotal, shop.currency)}
                    </span>
                  </div>

                  {isAdvisorOrAdmin && (
                    <div className="flex items-center gap-2">
                      {ro.invoice ? (
                        <button
                          type="button"
                          onClick={() => setShowInvoiceModal(true)}
                          className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          View Invoice ({ro.invoice.invoiceNumber})
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleGenerateInvoice}
                          disabled={ro.lineItems.length === 0}
                          className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Generate Invoice
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: DVI CHECKLIST */}
            {tab === 'dvi' && (
              <div className="space-y-4">
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                  {ro.dviInspections.map((item) => (
                    <div
                      key={item.id}
                      className="p-4 flex items-start justify-between gap-4"
                    >
                      <div>
                        <div className="text-xs text-slate-500">
                          {item.category}
                        </div>
                        <div className="text-sm font-medium text-slate-900">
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
                                  key={`${item.id}-photo-${idx}`}
                                  href={url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="block w-16 h-12 rounded-md overflow-hidden border border-slate-200 bg-slate-100"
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
                      <div className="text-xs font-semibold shrink-0">
                        {item.condition === 'GREEN' && (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="w-4 h-4" />
                            Green · Good
                          </span>
                        )}
                        {item.condition === 'YELLOW' && (
                          <span className="inline-flex items-center gap-1 text-amber-700">
                            <AlertTriangle className="w-4 h-4" />
                            Yellow · Monitor
                          </span>
                        )}
                        {item.condition === 'RED' && (
                          <span className="inline-flex items-center gap-1 text-red-700">
                            <XCircle className="w-4 h-4" />
                            Red · Urgent
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                  {ro.dviInspections.length === 0 && (
                    <div className="p-6 text-center text-xs text-slate-500">
                      No DVI checklist items recorded yet.
                    </div>
                  )}
                </div>

                <form
                  onSubmit={handleAddDvi}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid sm:grid-cols-12 gap-3"
                >
                  <div className="sm:col-span-3">
                    <select
                      value={dviCategory}
                      onChange={(e) => setDviCategory(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      <option>Brakes</option>
                      <option>Tires &amp; Wheels</option>
                      <option>Fluids &amp; Filters</option>
                      <option>Battery &amp; Electrical</option>
                      <option>Suspension &amp; Steering</option>
                      <option>HVAC &amp; Filters</option>
                    </select>
                  </div>
                  <div className="sm:col-span-4">
                    <input
                      type="text"
                      required
                      value={dviName}
                      onChange={(e) => setDviName(e.target.value)}
                      placeholder="Component inspected"
                      className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <select
                      value={dviCondition}
                      onChange={(e) =>
                        setDviCondition(e.target.value as DviCondition)
                      }
                      className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="GREEN">Green (Good)</option>
                      <option value="YELLOW">Yellow (Monitor)</option>
                      <option value="RED">Red (Immediate)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      className="w-full h-9 px-3 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                    >
                      Add Check
                    </button>
                  </div>
                  <div className="sm:col-span-7">
                    <input
                      type="text"
                      value={dviNotes}
                      onChange={(e) => setDviNotes(e.target.value)}
                      placeholder="Technician measurement / notes (e.g. Pad thickness 3mm)"
                      className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <input
                      type="url"
                      value={dviPhotoUrl}
                      onChange={(e) => setDviPhotoUrl(e.target.value)}
                      placeholder="Optional photo URL (https://...)"
                      className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </form>
              </div>
            )}

            {/* TAB 3: LABOR LOGS & STATUS HISTORY */}
            {tab === 'labor' && (
              <div className="grid sm:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-slate-600" />
                    Technician Labor Logs
                  </h3>

                  <form
                    onSubmit={handleAddLaborLog}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex gap-2"
                  >
                    <input
                      type="text"
                      required
                      value={laborDesc}
                      onChange={(e) => setLaborDesc(e.target.value)}
                      placeholder="Work performed..."
                      className="flex-1 h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                    <input
                      type="number"
                      step="0.25"
                      min="0.25"
                      required
                      value={laborHours}
                      onChange={(e) => setLaborHours(e.target.value)}
                      className="w-20 h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                    />
                    <button
                      type="submit"
                      className="h-9 px-3 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                    >
                      Log Hrs
                    </button>
                  </form>

                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                    {(ro.laborLogs || []).map((log) => (
                      <div
                        key={log.id}
                        className="p-3 flex items-center justify-between text-xs"
                      >
                        <div className="text-slate-800">{log.description}</div>
                        <div className="font-mono font-semibold text-slate-900 shrink-0 ml-3">
                          {Number(log.hoursWorked).toFixed(2)} hrs
                        </div>
                      </div>
                    ))}
                    {(ro.laborLogs || []).length === 0 && (
                      <div className="p-4 text-xs text-slate-500 text-center">
                        No labor hours logged yet.
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <Wrench className="w-4 h-4 text-slate-600" />
                    Status Audit Timeline
                  </h3>
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                    {(ro.statusHistory || []).map((h) => (
                      <div key={h.id} className="p-3 text-xs">
                        <div className="font-medium text-slate-900">
                          {h.fromStatus
                            ? `${RO_STATUS_LABEL[h.fromStatus]} → ${RO_STATUS_LABEL[h.toStatus]}`
                            : RO_STATUS_LABEL[h.toStatus]}
                        </div>
                        {h.notes && (
                          <div className="text-slate-600 mt-0.5">{h.notes}</div>
                        )}
                        <div className="font-mono text-[11px] text-slate-400 mt-1">
                          {new Date(h.createdAt).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {showInvoiceModal && ro?.invoice && (
        <InvoicePrintModal
          invoice={{
            ...ro.invoice,
            customer: ro.customer,
            repairOrder: ro,
            payments: ro.payments || [],
          }}
          shop={shop}
          lineItems={ro.lineItems}
          onClose={() => setShowInvoiceModal(false)}
          onUpdated={async () => {
            await loadDetail();
            await onChanged();
          }}
        />
      )}
    </div>
  );
};
