import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Building2,
  Plus,
  Trash2,
  Truck,
  Users,
  Wrench,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type {
  Bay,
  NotificationLog,
  Shop,
  StaffUser,
  Supplier,
  UserRole,
} from '../types/gms.ts';

interface AdminSettingsViewProps {
  currentUserId: number;
  shop: Shop;
  staff: StaffUser[];
  bays: Bay[];
  suppliers: Supplier[];
  onSaved: () => Promise<void>;
}

type AdminTab = 'shop' | 'team' | 'bays' | 'suppliers' | 'notifications';

export const AdminSettingsView: React.FC<AdminSettingsViewProps> = ({
  currentUserId,
  shop,
  staff,
  bays,
  suppliers,
  onSaved,
}) => {
  const [tab, setTab] = useState<AdminTab>('shop');
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Shop form
  const [name, setName] = useState(shop.name);
  const [phone, setPhone] = useState(shop.phone);
  const [email, setEmail] = useState(shop.email);
  const [address, setAddress] = useState(shop.address);
  const [taxId, setTaxId] = useState(shop.taxId || '');
  const [taxRate, setTaxRate] = useState(shop.defaultTaxRate);
  const [laborRate, setLaborRate] = useState(shop.defaultLaborRate);
  const [currency, setCurrency] = useState(shop.currency);
  const [savingShop, setSavingShop] = useState(false);

  // Invite Staff form
  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invPhone, setInvPhone] = useState('');
  const [invRole, setInvRole] = useState<UserRole>('MECHANIC');
  const [invSpecialty, setInvSpecialty] = useState('');
  const [invCostRate, setInvCostRate] = useState('38.00');
  const [inviting, setInviting] = useState(false);

  // New Bay form
  const [bayName, setBayName] = useState('');
  const [bayType, setBayType] = useState('General Service');
  const [addingBay, setAddingBay] = useState(false);

  // New Supplier form
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [addingSup, setAddingSup] = useState(false);

  // Notification Logs
  const [notifications, setNotifications] = useState<NotificationLog[]>([]);
  const [loadingNotifications, setLoadingNotifications] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoadingNotifications(true);
    try {
      const rows = await apiFetch<NotificationLog[]>('/api/notifications');
      setNotifications(rows);
    } catch (err: any) {
      setError(err.message || 'Failed to load notification logs.');
    } finally {
      setLoadingNotifications(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'notifications') {
      loadNotifications();
    }
  }, [tab, loadNotifications]);

  const handleSaveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingShop(true);
    setBanner(null);
    setError(null);
    try {
      await apiFetch('/api/shop', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          phone,
          email,
          address,
          taxId: taxId.trim() || null,
          defaultTaxRate: Number(taxRate),
          defaultLaborRate: Number(laborRate),
          currency,
        }),
      });
      setBanner('Shop profile and financial defaults saved.');
      await onSaved();
    } catch (err: any) {
      setError(err.message || 'Failed to save shop settings.');
    } finally {
      setSavingShop(false);
    }
  };

  const handleInviteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviting(true);
    setBanner(null);
    setError(null);
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName: invName,
          email: invEmail,
          phone: invPhone.trim() || null,
          role: invRole,
          specialty: invSpecialty.trim() || null,
          hourlyCostRate:
            invRole === 'MECHANIC' && invCostRate ? Number(invCostRate) : null,
        }),
      });
      setInvName('');
      setInvEmail('');
      setInvPhone('');
      setInvSpecialty('');
      setBanner('Staff profile pre-registered. Their Google login will claim this role.');
      await onSaved();
    } catch (err: any) {
      setError(err.message || 'Failed to add team member.');
    } finally {
      setInviting(false);
    }
  };

  const handleUpdateUser = async (
    member: StaffUser,
    patch: {
      role?: UserRole;
      specialty?: string | null;
      isActive?: boolean;
    }
  ) => {
    setBanner(null);
    setError(null);
    try {
      await apiFetch(`/api/users/${member.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          role: patch.role ?? member.role,
          specialty:
            patch.specialty !== undefined ? patch.specialty : member.specialty,
          isActive:
            patch.isActive !== undefined ? patch.isActive : member.isActive,
        }),
      });
      setBanner(`Updated access for ${member.fullName}.`);
      await onSaved();
    } catch (err: any) {
      setError(err.message || 'Failed to update user.');
    }
  };

  const handleCreateBay = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingBay(true);
    setBanner(null);
    setError(null);
    try {
      await apiFetch('/api/bays', {
        method: 'POST',
        body: JSON.stringify({ name: bayName, bayType, isActive: true }),
      });
      setBayName('');
      setBanner('Service bay added.');
      await onSaved();
    } catch (err: any) {
      setError(err.message || 'Failed to add service bay.');
    } finally {
      setAddingBay(false);
    }
  };

  const handleToggleBay = async (bay: Bay) => {
    setBanner(null);
    setError(null);
    try {
      await apiFetch(`/api/bays/${bay.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !bay.isActive }),
      });
      setBanner(
        `${bay.name} marked ${!bay.isActive ? 'active' : 'inactive'}.`
      );
      await onSaved();
    } catch (err: any) {
      setError(err.message || 'Failed to update service bay.');
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingSup(true);
    setBanner(null);
    setError(null);
    try {
      await apiFetch('/api/suppliers', {
        method: 'POST',
        body: JSON.stringify({
          name: supName,
          contactName: supContact.trim() || null,
          phone: supPhone.trim() || null,
          email: supEmail.trim() || null,
          address: supAddress.trim() || null,
        }),
      });
      setSupName('');
      setSupContact('');
      setSupPhone('');
      setSupEmail('');
      setSupAddress('');
      setBanner('Parts supplier added.');
      await onSaved();
    } catch (err: any) {
      setError(err.message || 'Failed to add supplier.');
    } finally {
      setAddingSup(false);
    }
  };

  const handleDeleteSupplier = async (id: number) => {
    setBanner(null);
    setError(null);
    try {
      await apiFetch(`/api/suppliers/${id}`, { method: 'DELETE' });
      setBanner('Supplier removed.');
      await onSaved();
    } catch (err: any) {
      setError(err.message || 'Failed to delete supplier.');
    }
  };

  const tabs: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    { id: 'shop', label: 'Shop & Tax', icon: <Building2 className="w-3.5 h-3.5" /> },
    {
      id: 'team',
      label: `Team & RBAC (${staff.length})`,
      icon: <Users className="w-3.5 h-3.5" />,
    },
    {
      id: 'bays',
      label: `Service Bays (${bays.length})`,
      icon: <Wrench className="w-3.5 h-3.5" />,
    },
    {
      id: 'suppliers',
      label: `Suppliers (${suppliers.length})`,
      icon: <Truck className="w-3.5 h-3.5" />,
    },
    {
      id: 'notifications',
      label: 'Notifications & Leads',
      icon: <Bell className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Segmented Admin Control Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              setBanner(null);
              setError(null);
            }}
            className={`px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
              tab === t.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {banner && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {banner}
        </div>
      )}
      {error && (
        <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* TAB 1: SHOP PROFILE, TAX & LABOR */}
      {tab === 'shop' && (
        <form
          onSubmit={handleSaveShop}
          className="bg-white border border-slate-200 rounded-xl p-6 max-w-3xl space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Shop Profile, Tax &amp; Labor Rates
          </h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Shop Name
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Phone
              </label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Tax ID / Registration
              </label>
              <input
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
                placeholder="Optional"
                className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Currency Code
              </label>
              <input
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Default VAT / Sales Tax (%)
              </label>
              <input
                type="number"
                step="0.01"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Default Labor Rate (/hr)
              </label>
              <input
                type="number"
                step="0.01"
                value={laborRate}
                onChange={(e) => setLaborRate(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Street Address
              </label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingShop}
            className="h-9 px-4 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
          >
            {savingShop ? 'Saving...' : 'Save Settings'}
          </button>
        </form>
      )}

      {/* TAB 2: TEAM & RBAC */}
      {tab === 'team' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Staff &amp; Role Access ({staff.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-200">
              {staff.map((member) => {
                const isSelf = member.id === currentUserId;
                return (
                  <div
                    key={member.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {member.fullName}
                        {!member.isActive && (
                          <span className="ml-2 text-xs text-red-700 font-normal">
                            · Deactivated
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {member.email}
                        {member.specialty ? ` · ${member.specialty}` : ''}
                        {member.hourlyCostRate
                          ? ` · $${member.hourlyCostRate}/hr cost`
                          : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={member.role}
                        onChange={(e) =>
                          handleUpdateUser(member, {
                            role: e.target.value as UserRole,
                          })
                        }
                        className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="ADMIN">ADMIN</option>
                        <option value="SERVICE_ADVISOR">SERVICE_ADVISOR</option>
                        <option value="MECHANIC">MECHANIC</option>
                        <option value="CUSTOMER">CUSTOMER</option>
                      </select>
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() =>
                          handleUpdateUser(member, {
                            isActive: !member.isActive,
                          })
                        }
                        className="h-8 px-2.5 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
                      >
                        {member.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={handleInviteUser}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <h3 className="text-sm font-semibold text-slate-900">
              Pre-Register / Invite Staff Member
            </h3>
            <p className="text-xs text-slate-500">
              Assign their role ahead of time. When they sign in with Google
              using this email, their permissions apply automatically.
            </p>
            <input
              required
              placeholder="Full Name"
              value={invName}
              onChange={(e) => setInvName(e.target.value)}
              className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
            />
            <input
              required
              type="email"
              placeholder="Google Email Address"
              value={invEmail}
              onChange={(e) => setInvEmail(e.target.value)}
              className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                placeholder="Phone (optional)"
                value={invPhone}
                onChange={(e) => setInvPhone(e.target.value)}
                className="h-9 px-3 text-sm border border-slate-300 rounded-lg"
              />
              <select
                value={invRole}
                onChange={(e) => setInvRole(e.target.value as UserRole)}
                className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="MECHANIC">MECHANIC</option>
                <option value="SERVICE_ADVISOR">SERVICE_ADVISOR</option>
                <option value="ADMIN">ADMIN</option>
                <option value="CUSTOMER">CUSTOMER</option>
              </select>
            </div>
            {invRole === 'MECHANIC' && (
              <div className="grid grid-cols-2 gap-3">
                <input
                  placeholder="Specialty (e.g. Brakes & EV)"
                  value={invSpecialty}
                  onChange={(e) => setInvSpecialty(e.target.value)}
                  className="h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Hourly Cost ($)"
                  value={invCostRate}
                  onChange={(e) => setInvCostRate(e.target.value)}
                  className="h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
            )}
            <button
              type="submit"
              disabled={inviting}
              className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {inviting ? 'Adding...' : 'Add Team Member'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: SERVICE BAYS */}
      {tab === 'bays' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Shop Service Bays &amp; Lifts ({bays.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-200">
              {bays.map((bay) => (
                <div
                  key={bay.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-900">
                      {bay.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      {bay.bayType} · {bay.isActive ? 'Active' : 'Inactive'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleBay(bay)}
                    className="h-8 px-3 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    {bay.isActive ? 'Disable Bay' : 'Enable Bay'}
                  </button>
                </div>
              ))}
              {bays.length === 0 && (
                <div className="p-6 text-xs text-slate-500">
                  No service bays configured yet.
                </div>
              )}
            </div>
          </div>

          <form
            onSubmit={handleCreateBay}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <h3 className="text-sm font-semibold text-slate-900">
              Add Service Bay / Lift
            </h3>
            <input
              required
              placeholder="Bay Name (e.g. Bay 5 - EV & Hybrid)"
              value={bayName}
              onChange={(e) => setBayName(e.target.value)}
              className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
            />
            <input
              required
              placeholder="Bay Type (e.g. Two-Post Lift, Alignment Rack)"
              value={bayType}
              onChange={(e) => setBayType(e.target.value)}
              className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              disabled={addingBay}
              className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {addingBay ? 'Saving...' : 'Create Bay'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: SUPPLIERS */}
      {tab === 'suppliers' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Parts Vendors &amp; Suppliers ({suppliers.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-200">
              {suppliers.map((sup) => (
                <div
                  key={sup.id}
                  className="px-5 py-3.5 flex items-start justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-900">
                      {sup.name}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {[sup.contactName, sup.phone, sup.email]
                        .filter(Boolean)
                        .join(' · ') || 'No contact info'}
                    </div>
                    {sup.address && (
                      <div className="text-xs text-slate-400 mt-0.5">
                        {sup.address}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteSupplier(sup.id)}
                    aria-label="Remove supplier"
                    className="p-1.5 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              {suppliers.length === 0 && (
                <div className="p-6 text-xs text-slate-500">
                  No suppliers added yet.
                </div>
              )}
            </div>
          </div>

          <form
            onSubmit={handleCreateSupplier}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <h3 className="text-sm font-semibold text-slate-900">
              Add Parts Supplier
            </h3>
            <input
              required
              placeholder="Supplier Company Name"
              value={supName}
              onChange={(e) => setSupName(e.target.value)}
              className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
            />
            <input
              placeholder="Account Rep / Contact Name"
              value={supContact}
              onChange={(e) => setSupContact(e.target.value)}
              className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                placeholder="Phone"
                value={supPhone}
                onChange={(e) => setSupPhone(e.target.value)}
                className="h-9 px-3 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="email"
                placeholder="Email"
                value={supEmail}
                onChange={(e) => setSupEmail(e.target.value)}
                className="h-9 px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <input
              placeholder="Warehouse Address"
              value={supAddress}
              onChange={(e) => setSupAddress(e.target.value)}
              className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              disabled={addingSup}
              className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {addingSup ? 'Saving...' : 'Save Supplier'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 5: NOTIFICATIONS & INQUIRIES */}
      {tab === 'notifications' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Customer Notifications &amp; Web Appointment Requests
            </h2>
            <button
              type="button"
              onClick={loadNotifications}
              className="h-8 px-3 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              Refresh
            </button>
          </div>
          {loadingNotifications ? (
            <div className="p-6 text-xs text-slate-500">
              Loading notification history...
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="py-3 px-4 font-medium">Channel</th>
                  <th className="py-3 px-4 font-medium">Recipient</th>
                  <th className="py-3 px-4 font-medium">Subject &amp; Message</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {notifications.map((n) => (
                  <tr key={n.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-800">
                      {n.channel}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{n.recipient}</td>
                    <td className="py-3 px-4">
                      {n.subject && (
                        <div className="font-semibold text-slate-900">
                          {n.subject}
                        </div>
                      )}
                      <div className="text-slate-600">{n.message}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-800">
                      {n.status}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(n.sentAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
                {notifications.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 text-center text-slate-500"
                    >
                      No notifications or web service inquiries logged yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};
