import React, { useEffect, useMemo, useState } from 'react';
import {
  Car,
  ClipboardPlus,
  FileText,
  History,
  Mail,
  MapPin,
  Phone,
  Plus,
  Search,
  User,
} from 'lucide-react';
import { apiFetch, formatCurrency, RO_STATUS_LABEL } from '../lib/api.ts';
import type {
  Customer,
  Invoice,
  RepairOrder,
  Shop,
  Vehicle,
} from '../types/gms.ts';

interface CustomersPageProps {
  customers: Customer[];
  repairOrders: RepairOrder[];
  invoices: Invoice[];
  shop: Shop;
  canEdit: boolean;
  onAddCustomer: () => void;
  onAddVehicle: (customerId: number) => void;
  onStartRepairOrder: (customerId: number, vehicleId: number) => void;
  onOpenRepairOrder: (roId: number) => void;
  onOpenInvoice: (invoice: Invoice) => void;
}

export const CustomersPage: React.FC<CustomersPageProps> = ({
  customers,
  repairOrders,
  invoices,
  shop,
  canEdit,
  onAddCustomer,
  onAddVehicle,
  onStartRepairOrder,
  onOpenRepairOrder,
  onOpenInvoice,
}) => {
  const [search, setSearch] = useState('');
  const [fleetOnly, setFleetOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(
    customers[0]?.id ?? null
  );
  const [historyVehicle, setHistoryVehicle] = useState<{
    vehicle: Vehicle;
    orders: RepairOrder[];
    mileages: {
      id: number;
      mileage: number;
      notes: string | null;
      recordedAt: string;
    }[];
  } | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (fleetOnly && !c.taxId && c.vehicles.length < 2) return false;
      if (!q) return true;
      const matchesCustomer =
        c.fullName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q);
      const matchesVehicle = c.vehicles.some(
        (v) =>
          v.make.toLowerCase().includes(q) ||
          v.model.toLowerCase().includes(q) ||
          v.licensePlate.toLowerCase().includes(q) ||
          v.vin.toLowerCase().includes(q)
      );
      return matchesCustomer || matchesVehicle;
    });
  }, [customers, search, fleetOnly]);

  useEffect(() => {
    if (
      filteredCustomers.length > 0 &&
      !filteredCustomers.some((c) => c.id === selectedId)
    ) {
      setSelectedId(filteredCustomers[0].id);
    }
  }, [filteredCustomers, selectedId]);

  const activeCustomer =
    customers.find((c) => c.id === selectedId) ?? filteredCustomers[0] ?? null;

  const totalVehicles = customers.reduce(
    (sum, c) => sum + c.vehicles.length,
    0
  );
  const fleetCount = customers.filter(
    (c) => Boolean(c.taxId) || c.vehicles.length >= 2
  ).length;

  const customerOrders = activeCustomer
    ? repairOrders.filter((r) => r.customerId === activeCustomer.id)
    : [];
  const customerInvoices = activeCustomer
    ? invoices.filter((inv) => inv.customerId === activeCustomer.id)
    : [];
  const customerTotalBilled = customerInvoices.reduce(
    (sum, inv) => sum + Number(inv.totalAmount),
    0
  );

  const handleLoadVehicleHistory = async (vehicle: Vehicle) => {
    setLoadingHistory(true);
    try {
      const hist = await apiFetch<{
        repairOrders: RepairOrder[];
        mileageLogs: {
          id: number;
          mileage: number;
          notes: string | null;
          recordedAt: string;
        }[];
      }>(`/api/vehicles/${vehicle.id}/history`);
      setHistoryVehicle({
        vehicle,
        orders: hist.repairOrders,
        mileages: hist.mileageLogs,
      });
    } finally {
      setLoadingHistory(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Customer Accounts</div>
          <div className="font-mono text-2xl font-bold text-slate-900 mt-1">
            {customers.length}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Registered Vehicles</div>
          <div className="font-mono text-2xl font-bold text-slate-900 mt-1">
            {totalVehicles}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Fleet / Multi-Vehicle</div>
          <div className="font-mono text-2xl font-bold text-slate-900 mt-1">
            {fleetCount}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Open Customer ROs</div>
          <div className="font-mono text-2xl font-bold text-slate-900 mt-1">
            {repairOrders.filter((r) => r.status !== 'INVOICED').length}
          </div>
        </div>
      </div>

      {/* Filter & Action Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, email, license plate, or VIN..."
              className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setFleetOnly(false)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                !fleetOnly
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Customers ({customers.length})
            </button>
            <button
              type="button"
              onClick={() => setFleetOnly(true)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                fleetOnly
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Fleet &amp; Multi-Car ({fleetCount})
            </button>
          </div>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={onAddCustomer}
            className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Customer
          </button>
        )}
      </div>

      {/* Master-Detail Dossier Workspace */}
      {filteredCustomers.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <User className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-900">
            No matching customer profiles
          </div>
          <p className="text-xs text-slate-500">
            Clear your search filter or register a new vehicle owner.
          </p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left Directory List */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200">
            {filteredCustomers.map((cust) => {
              const isSelected = activeCustomer?.id === cust.id;
              const activeCount = repairOrders.filter(
                (r) => r.customerId === cust.id && r.status !== 'INVOICED'
              ).length;

              return (
                <button
                  key={cust.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(cust.id);
                    setHistoryVehicle(null);
                  }}
                  className={`w-full text-left px-4 py-3.5 transition-colors flex items-start justify-between gap-3 ${
                    isSelected ? 'bg-slate-900 text-white' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">
                      {cust.fullName}
                    </div>
                    <div
                      className={`text-xs mt-0.5 truncate ${
                        isSelected ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {cust.phone}
                      {cust.email ? ` · ${cust.email}` : ''}
                    </div>
                    <div
                      className={`text-[11px] font-mono mt-1 ${
                        isSelected ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {cust.vehicles.length} vehicle
                      {cust.vehicles.length === 1 ? '' : 's'}
                      {cust.taxId ? ` · Tax ID ${cust.taxId}` : ''}
                    </div>
                  </div>
                  {activeCount > 0 && (
                    <span
                      className={`text-[11px] font-mono font-semibold shrink-0 ${
                        isSelected ? 'text-amber-300' : 'text-amber-700'
                      }`}
                    >
                      {activeCount} active RO
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right Customer Dossier */}
          {activeCustomer && (
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              {/* Profile Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono">
                      CUST-{String(activeCustomer.id).padStart(4, '0')}
                    </span>
                    {activeCustomer.taxId && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">
                          Tax ID: {activeCustomer.taxId}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>
                      Lifetime Billed:{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        {formatCurrency(customerTotalBilled, shop.currency)}
                      </span>
                    </span>
                  </div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {activeCustomer.fullName}
                  </h2>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 pt-1">
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      {activeCustomer.phone}
                    </span>
                    {activeCustomer.email && (
                      <span className="inline-flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-slate-400" />
                        {activeCustomer.email}
                      </span>
                    )}
                    {activeCustomer.address && (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        {activeCustomer.address}
                      </span>
                    )}
                  </div>
                  {activeCustomer.notes && (
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 mt-2">
                      {activeCustomer.notes}
                    </p>
                  )}
                </div>

                {canEdit && (
                  <button
                    type="button"
                    onClick={() => onAddVehicle(activeCustomer.id)}
                    className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Vehicle
                  </button>
                )}
              </div>

              {/* Linked Vehicles */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-700">
                  Registered Vehicles ({activeCustomer.vehicles.length})
                </h3>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                  {activeCustomer.vehicles.map((v) => (
                    <div
                      key={v.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                          <Car className="w-4 h-4 text-slate-500" />
                          <span>
                            {v.year} {v.make} {v.model}
                          </span>
                        </div>
                        <div className="text-xs font-mono text-slate-600 mt-1">
                          Plate: {v.licensePlate} · VIN: {v.vin}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {v.engineType || 'Standard Engine'}
                          {v.color ? ` · ${v.color}` : ''} · Odometer:{' '}
                          <span className="font-mono font-medium text-slate-800">
                            {v.currentMileage.toLocaleString()} mi
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleLoadVehicleHistory(v)}
                          className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                        >
                          <History className="w-3.5 h-3.5" />
                          Timeline
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() =>
                              onStartRepairOrder(activeCustomer.id, v.id)
                            }
                            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                          >
                            <ClipboardPlus className="w-3.5 h-3.5" />
                            New RO
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {activeCustomer.vehicles.length === 0 && (
                    <div className="p-5 text-center text-xs text-slate-500">
                      No vehicles registered to this customer yet.
                    </div>
                  )}
                </div>
              </div>

              {/* Inline Vehicle Odometer & Service Timeline (when requested) */}
              {loadingHistory && (
                <div className="text-xs text-slate-500">
                  Loading vehicle service timeline...
                </div>
              )}
              {historyVehicle && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-semibold text-slate-900">
                      Odometer &amp; Service Log — {historyVehicle.vehicle.year}{' '}
                      {historyVehicle.vehicle.make}{' '}
                      {historyVehicle.vehicle.model}
                    </div>
                    <button
                      type="button"
                      onClick={() => setHistoryVehicle(null)}
                      className="text-xs text-slate-500 hover:text-slate-900"
                    >
                      Hide
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {historyVehicle.mileages.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between text-xs bg-white border border-slate-200 rounded-lg px-3 py-2"
                      >
                        <span className="font-mono font-semibold text-slate-900">
                          {m.mileage.toLocaleString()} mi
                        </span>
                        <span className="text-slate-600">
                          {m.notes || 'Odometer check'}
                        </span>
                        <span className="font-mono text-slate-400">
                          {new Date(m.recordedAt).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                    {historyVehicle.mileages.length === 0 && (
                      <div className="text-xs text-slate-500">
                        No mileage logs recorded yet.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Recent Repair Orders & Invoices for this Customer */}
              <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-700">
                    Repair Orders ({customerOrders.length})
                  </h3>
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                    {customerOrders.map((ro) => (
                      <button
                        key={ro.id}
                        type="button"
                        onClick={() => onOpenRepairOrder(ro.id)}
                        className="w-full text-left p-3 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-semibold text-slate-900">
                            {ro.roNumber}
                          </div>
                          <div className="text-slate-600 truncate">
                            {ro.customerConcern}
                          </div>
                        </div>
                        <span className="font-medium text-slate-800 shrink-0">
                          {RO_STATUS_LABEL[ro.status]}
                        </span>
                      </button>
                    ))}
                    {customerOrders.length === 0 && (
                      <div className="p-4 text-xs text-slate-500 text-center">
                        No repair orders yet.
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-700">
                    Invoices ({customerInvoices.length})
                  </h3>
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                    {customerInvoices.map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => onOpenInvoice(inv)}
                        className="w-full text-left p-3 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-mono font-semibold text-slate-900 flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-slate-500" />
                            {inv.invoiceNumber}
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            {inv.status}
                          </div>
                        </div>
                        <div className="text-right font-mono">
                          <div className="font-semibold text-slate-900">
                            {formatCurrency(inv.totalAmount, shop.currency)}
                          </div>
                          {Number(inv.balanceDue) > 0 && (
                            <div className="text-amber-700">
                              Due {formatCurrency(inv.balanceDue, shop.currency)}
                            </div>
                          )}
                        </div>
                      </button>
                    ))}
                    {customerInvoices.length === 0 && (
                      <div className="p-4 text-xs text-slate-500 text-center">
                        No invoices issued yet.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
