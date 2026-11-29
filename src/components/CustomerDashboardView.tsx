import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Car,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FileText,
  History,
  Search,
  Wrench,
  XCircle,
} from 'lucide-react';
import { apiFetch, formatCurrency, RO_STATUS_LABEL } from '../lib/api.ts';
import type {
  Customer,
  Invoice,
  RepairOrder,
  Shop,
  StaffUser,
  Vehicle,
} from '../types/gms.ts';

interface CustomerDashboardViewProps {
  user: StaffUser;
  shop: Shop;
  customers: Customer[];
  repairOrders: RepairOrder[];
  invoices: Invoice[];
  activeTab: 'overview' | 'billing';
  onRefresh: () => Promise<void>;
  onOpenInvoice: (invoice: Invoice) => void;
}

export const CustomerDashboardView: React.FC<CustomerDashboardViewProps> = ({
  user,
  shop,
  customers,
  repairOrders,
  invoices,
  activeTab,
  onRefresh,
  onOpenInvoice,
}) => {
  const [selectedRoId, setSelectedRoId] = useState<number | null>(
    repairOrders[0]?.id ?? null
  );
  const [portalCode, setPortalCode] = useState('');
  const [portalError, setPortalError] = useState<string | null>(null);

  const [vehicleHistory, setVehicleHistory] = useState<{
    vehicle: Vehicle;
    mileages: {
      id: number;
      mileage: number;
      notes: string | null;
      recordedAt: string;
    }[];
  } | null>(null);

  const [reqVehicle, setReqVehicle] = useState('');
  const [reqConcern, setReqConcern] = useState('');
  const [reqPhone, setReqPhone] = useState(
    customers[0]?.phone || user.phone || ''
  );
  const [reqSubmitting, setReqSubmitting] = useState(false);
  const [reqSuccess, setReqSuccess] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);

  const [actionBusy, setActionBusy] = useState(false);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const vehicles = customers.flatMap((c) => c.vehicles);
  const openOrders = repairOrders.filter((r) => r.status !== 'INVOICED');
  const outstandingBalance = invoices.reduce(
    (sum, inv) => sum + Number(inv.balanceDue),
    0
  );

  const activeRo =
    repairOrders.find((r) => r.id === selectedRoId) ?? repairOrders[0] ?? null;

  const handlePortalLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = portalCode.trim();
    if (trimmed.length < 6) {
      setPortalError('Enter the portal token shared by your service advisor.');
      return;
    }
    setPortalError(null);
    window.location.search = `?portal=${encodeURIComponent(trimmed)}`;
  };

  const handleLoadHistory = async (vehicle: Vehicle) => {
    setActionError(null);
    try {
      const data = await apiFetch<{
        mileageLogs: {
          id: number;
          mileage: number;
          notes: string | null;
          recordedAt: string;
        }[];
      }>(`/api/vehicles/${vehicle.id}/history`);
      setVehicleHistory({ vehicle, mileages: data.mileageLogs });
    } catch (err: any) {
      setActionError(err.message || 'Unable to load vehicle timeline.');
    }
  };

  const handleQuickDecision = async (
    ro: RepairOrder,
    lineItemId: number,
    approvalStatus: 'APPROVED' | 'DECLINED'
  ) => {
    setActionBusy(true);
    setActionBanner(null);
    setActionError(null);
    try {
      await apiFetch(`/api/portal/${ro.portalToken}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          decisions: [{ lineItemId, approvalStatus }],
        }),
      });
      setActionBanner(
        `Estimate item marked as ${approvalStatus.toLowerCase()}.`
      );
      await onRefresh();
    } catch (err: any) {
      setActionError(err.message || 'Failed to update line item authorization.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleQuickPay = async (
    inv: Invoice,
    method: 'CARD' | 'MOBILE_MONEY'
  ) => {
    const linkedRo = repairOrders.find((r) => r.id === inv.repairOrderId);
    if (!linkedRo?.portalToken) {
      onOpenInvoice(inv);
      return;
    }
    setActionBusy(true);
    setActionBanner(null);
    setActionError(null);
    try {
      await apiFetch(`/api/portal/${linkedRo.portalToken}/pay`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(inv.balanceDue),
          method,
        }),
      });
      setActionBanner(`Payment processed for ${inv.invoiceNumber}.`);
      await onRefresh();
    } catch (err: any) {
      setActionError(err.message || 'Payment could not be completed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleServiceRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqSubmitting(true);
    setReqError(null);
    setReqSuccess(false);
    try {
      await apiFetch('/api/public/service-inquiries', {
        method: 'POST',
        body: JSON.stringify({
          fullName: user.fullName,
          contact: reqPhone.trim() || user.email,
          vehicleInfo: reqVehicle.trim(),
          concern: reqConcern.trim(),
        }),
      });
      setReqSuccess(true);
      setReqVehicle('');
      setReqConcern('');
    } catch (err: any) {
      setReqError(err.message || 'Failed to submit service request.');
    } finally {
      setReqSubmitting(false);
    }
  };

  if (activeTab === 'billing') {
    return (
      <div className="space-y-6">
        {actionBanner && (
          <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionBanner}</span>
          </div>
        )}
        {actionError && (
          <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {actionError}
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              My Service Invoices ({invoices.length})
            </h2>
            <span className="text-xs text-slate-500">
              Outstanding Balance:{' '}
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {formatCurrency(outstandingBalance, shop.currency)}
              </span>
            </span>
          </div>

          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <th className="py-3 px-4 font-medium">Invoice #</th>
                <th className="py-3 px-4 font-medium">Repair Order</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Total</th>
                <th className="py-3 px-4 font-medium text-right">Balance Due</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {invoices.map((inv) => {
                const hasBalance = Number(inv.balanceDue) > 0;
                return (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-900">
                      {inv.invoiceNumber}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">
                      {inv.repairOrder?.roNumber || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold text-slate-800">
                      {inv.status}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(inv.totalAmount, shop.currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatCurrency(inv.balanceDue, shop.currency)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        {hasBalance && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleQuickPay(inv, 'CARD')}
                            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap disabled:opacity-50"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            Pay Now
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenInvoice(inv)}
                          className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Receipt / PDF
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {invoices.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 text-center text-sm text-slate-500"
                  >
                    No invoices have been issued to your account yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs text-slate-500">Registered Vehicles</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
            {vehicles.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Linked to {user.email}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Active Service Visits</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
            {openOrders.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {
              repairOrders.filter((r) => r.status === 'PENDING_APPROVAL')
                .length
            }{' '}
            awaiting your approval
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Total Repair Orders</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
            {repairOrders.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Complete service history
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Balance Due</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
            {formatCurrency(outstandingBalance, shop.currency)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {invoices.length} invoice{invoices.length === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {actionBanner && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{actionBanner}</span>
        </div>
      )}
      {actionError && (
        <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {actionError}
        </div>
      )}

      {/* Vehicles + Active RO Inspector */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-6">
          {/* My Vehicles */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                My Vehicles ({vehicles.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-200">
              {vehicles.map((v) => (
                <div
                  key={v.id}
                  className="p-4 flex items-start justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                      <Car className="w-4 h-4 text-slate-500" />
                      <span>
                        {v.year} {v.make} {v.model}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-slate-600 mt-1">
                      Plate {v.licensePlate} · VIN {v.vin}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Odometer:{' '}
                      <span className="font-mono tabular-nums font-medium text-slate-800">
                        {v.currentMileage.toLocaleString()} mi
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleLoadHistory(v)}
                    className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <History className="w-3.5 h-3.5" />
                    Mileage Log
                  </button>
                </div>
              ))}
              {vehicles.length === 0 && (
                <div className="p-6 text-xs text-slate-500">
                  No vehicles are currently linked to{' '}
                  <span className="font-mono text-slate-700">{user.email}</span>
                  . Use the portal token lookup or request an appointment below.
                </div>
              )}
            </div>

            {vehicleHistory && (
              <div className="p-4 bg-slate-50 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                  <span>
                    Odometer History · {vehicleHistory.vehicle.year}{' '}
                    {vehicleHistory.vehicle.make} {vehicleHistory.vehicle.model}
                  </span>
                  <button
                    type="button"
                    onClick={() => setVehicleHistory(null)}
                    className="text-slate-500 hover:text-slate-900"
                  >
                    Hide
                  </button>
                </div>
                {vehicleHistory.mileages.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between text-xs bg-white border border-slate-200 rounded-lg px-3 py-2"
                  >
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {m.mileage.toLocaleString()} mi
                    </span>
                    <span className="text-slate-600 truncate mx-2">
                      {m.notes || 'Service check'}
                    </span>
                    <span className="font-mono text-slate-400 shrink-0">
                      {new Date(m.recordedAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Repair Order Selector */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                My Repair Orders ({repairOrders.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-200">
              {repairOrders.map((ro) => {
                const selected = activeRo?.id === ro.id;
                return (
                  <button
                    key={ro.id}
                    type="button"
                    onClick={() => setSelectedRoId(ro.id)}
                    className={`w-full text-left px-5 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                      selected ? 'bg-slate-900 text-white' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-mono font-semibold">
                        {ro.roNumber}
                        {ro.vehicle
                          ? ` · ${ro.vehicle.year} ${ro.vehicle.make} ${ro.vehicle.model}`
                          : ''}
                      </div>
                      <div
                        className={`text-xs truncate mt-0.5 ${
                          selected ? 'text-slate-300' : 'text-slate-600'
                        }`}
                      >
                        {ro.customerConcern}
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        selected ? 'text-amber-300' : 'text-slate-800'
                      }`}
                    >
                      {RO_STATUS_LABEL[ro.status]}
                    </span>
                  </button>
                );
              })}
              {repairOrders.length === 0 && (
                <div className="p-6 text-xs text-slate-500">
                  No repair orders are linked to your account yet.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Detail: DVI + Estimate Approval + Portal Link */}
        <div className="lg:col-span-7 space-y-6">
          {activeRo ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <div className="text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900">
                      {activeRo.roNumber}
                    </span>{' '}
                    · {RO_STATUS_LABEL[activeRo.status]} ·{' '}
                    <span className="font-mono tabular-nums">
                      {activeRo.intakeMileage.toLocaleString()} mi
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 mt-1">
                    {activeRo.vehicle
                      ? `${activeRo.vehicle.year} ${activeRo.vehicle.make} ${activeRo.vehicle.model}`
                      : 'Service Inspection & Estimate'}
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">
                    {activeRo.customerConcern}
                  </p>
                </div>

                <a
                  href={`/?portal=${activeRo.portalToken}`}
                  target="_blank"
                  rel="noreferrer"
                  className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Full Inspection Portal
                </a>
              </div>

              {/* DVI Findings */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-slate-500" />
                  Digital Vehicle Inspection ({activeRo.dviInspections.length})
                </h3>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                  {activeRo.dviInspections.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 flex items-start justify-between gap-4"
                    >
                      <div>
                        <div className="text-[11px] text-slate-500">
                          {item.category}
                        </div>
                        <div className="text-sm font-medium text-slate-900">
                          {item.itemName}
                        </div>
                        {item.technicianNotes && (
                          <div className="text-xs text-slate-600 mt-0.5">
                            {item.technicianNotes}
                          </div>
                        )}
                      </div>
                      <div className="text-xs font-semibold shrink-0">
                        {item.condition === 'GREEN' && (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="w-4 h-4" />
                            Good
                          </span>
                        )}
                        {item.condition === 'YELLOW' && (
                          <span className="inline-flex items-center gap-1 text-amber-700">
                            <AlertTriangle className="w-4 h-4" />
                            Monitor
                          </span>
                        )}
                        {item.condition === 'RED' && (
                          <span className="inline-flex items-center gap-1 text-red-700">
                            <XCircle className="w-4 h-4" />
                            Urgent
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                  {activeRo.dviInspections.length === 0 && (
                    <div className="p-4 text-xs text-slate-500">
                      Technician has not posted inspection findings yet.
                    </div>
                  )}
                </div>
              </div>

              {/* Line Items & Approvals */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-700">
                  Estimate &amp; Repair Authorization (
                  {activeRo.lineItems.length})
                </h3>
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                        <th className="py-2.5 px-3 font-medium">Description</th>
                        <th className="py-2.5 px-3 font-medium text-right">
                          Qty/Hrs
                        </th>
                        <th className="py-2.5 px-3 font-medium text-right">
                          Line Total
                        </th>
                        <th className="py-2.5 px-3 font-medium text-right">
                          Authorization
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {activeRo.lineItems.map((item) => {
                        const canApprove = !activeRo.invoice;
                        return (
                          <tr key={item.id}>
                            <td className="py-2.5 px-3 text-slate-900">
                              {item.description}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                              {Number(item.quantity).toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                              {formatCurrency(item.lineTotal, shop.currency)}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {canApprove ? (
                                <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                                  <button
                                    type="button"
                                    disabled={actionBusy}
                                    onClick={() =>
                                      handleQuickDecision(
                                        activeRo,
                                        item.id,
                                        'APPROVED'
                                      )
                                    }
                                    className={`px-2 py-1 text-[11px] font-medium rounded-md whitespace-nowrap ${
                                      item.approvalStatus === 'APPROVED'
                                        ? 'bg-emerald-600 text-white'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    disabled={actionBusy}
                                    onClick={() =>
                                      handleQuickDecision(
                                        activeRo,
                                        item.id,
                                        'DECLINED'
                                      )
                                    }
                                    className={`px-2 py-1 text-[11px] font-medium rounded-md whitespace-nowrap ${
                                      item.approvalStatus === 'DECLINED'
                                        ? 'bg-red-600 text-white'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    Decline
                                  </button>
                                </div>
                              ) : (
                                <span className="font-semibold text-slate-700">
                                  {item.approvalStatus}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {activeRo.lineItems.length === 0 && (
                        <tr>
                          <td
                            colSpan={4}
                            className="py-5 text-center text-slate-500"
                          >
                            Estimate items will appear once the advisor builds
                            your quote.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {activeRo.invoice && (
                <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
                  <div className="text-xs text-slate-600">
                    Invoice{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {activeRo.invoice.invoiceNumber}
                    </span>{' '}
                    · Balance Due:{' '}
                    <span className="font-mono tabular-nums font-bold text-slate-900">
                      {formatCurrency(
                        activeRo.invoice.balanceDue,
                        shop.currency
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {Number(activeRo.invoice.balanceDue) > 0 && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleQuickPay(activeRo.invoice!, 'CARD')}
                        className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        Pay Online
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenInvoice(activeRo.invoice!)}
                      className="h-9 px-3.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                    >
                      View Invoice
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Have a Repair Order Portal Token?
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  If your service advisor texted or emailed you a repair order
                  token under a different email address, open it directly below.
                </p>
              </div>
              <form onSubmit={handlePortalLookup} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={portalCode}
                    onChange={(e) => setPortalCode(e.target.value)}
                    placeholder="Paste 32-character portal token..."
                    className="w-full h-9 pl-9 pr-3 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Open RO
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </form>
              {portalError && (
                <div className="text-xs text-red-700">{portalError}</div>
              )}
            </div>
          )}

          {/* Book Service Appointment Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Request a New Service Appointment
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Send a booking request directly to our service desk at{' '}
                {shop.name}.
              </p>
            </div>

            {reqSuccess && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                Appointment request sent to our service desk.
              </div>
            )}
            {reqError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {reqError}
              </div>
            )}

            <form
              onSubmit={handleServiceRequest}
              className="grid sm:grid-cols-2 gap-3"
            >
              <input
                type="text"
                required
                value={reqVehicle}
                onChange={(e) => setReqVehicle(e.target.value)}
                placeholder="Vehicle Year, Make & Model"
                className="h-9 px-3 text-xs border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                required
                value={reqPhone}
                onChange={(e) => setReqPhone(e.target.value)}
                placeholder="Best Phone or Email"
                className="h-9 px-3 text-xs border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                required
                value={reqConcern}
                onChange={(e) => setReqConcern(e.target.value)}
                placeholder="Describe requested maintenance or concern..."
                className="sm:col-span-2 h-9 px-3 text-xs border border-slate-300 rounded-lg"
              />
              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={reqSubmitting}
                  className="h-9 px-4 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap disabled:opacity-50"
                >
                  {reqSubmitting ? 'Sending...' : 'Submit Booking Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
