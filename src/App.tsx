import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  AlertTriangle,
  Bot,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  Search,
  Settings,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { auth, googleAuthProvider } from './lib/firebase.ts';
import {
  apiFetch,
  formatCurrency,
  RO_STATUS_LABEL,
  RO_STATUS_LIST,
  setAuthToken,
} from './lib/api.ts';
import type {
  BootstrapResponse,
  Customer,
  Invoice,
  MonthlyPerformancePoint,
  Part,
  RepairOrder,
  RoPriority,
  RoStatus,
} from './types/gms.ts';
import { AdminSettingsView } from './components/AdminSettingsView.tsx';
import { CustomerDashboardView } from './components/CustomerDashboardView.tsx';
import { CustomerPortalView } from './components/CustomerPortalView.tsx';
import { CustomersPage } from './components/CustomersPage.tsx';
import { GeminiCopilotPanel } from './components/GeminiCopilotPanel.tsx';
import { InvoicePrintModal } from './components/InvoicePrintModal.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { MonthlyPerformanceChart } from './components/MonthlyPerformanceChart.tsx';
import { RepairOrderDrawer } from './components/RepairOrderDrawer.tsx';

type NavSection =
  | 'overview'
  | 'jobs'
  | 'crm'
  | 'inventory'
  | 'billing'
  | 'copilot'
  | 'settings';

export default function App() {
  const portalToken = useMemo(
    () => new URLSearchParams(window.location.search).get('portal'),
    []
  );

  if (portalToken) {
    return <CustomerPortalView token={portalToken} />;
  }

  return <GarageWorkspace />;
}

function GarageWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);
  const [repairOrders, setRepairOrders] = useState<RepairOrder[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [parts, setParts] = useState<Part[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [monthlyPerformance, setMonthlyPerformance] = useState<
    MonthlyPerformancePoint[]
  >([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [section, setSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [jobViewMode, setJobViewMode] = useState<'kanban' | 'list'>('kanban');
  const [searchQuery, setSearchQuery] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [activeRoId, setActiveRoId] = useState<number | null>(null);
  const [copilotRoId, setCopilotRoId] = useState<number | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<Invoice | null>(null);

  // Modals
  const [showNewRoModal, setShowNewRoModal] = useState(false);
  const [newRoPreselect, setNewRoPreselect] = useState<{
    customerId: number;
    vehicleId: number;
  } | null>(null);
  const [showNewCustomerModal, setShowNewCustomerModal] = useState(false);
  const [showNewVehicleModal, setShowNewVehicleModal] = useState<number | null>(
    null
  );
  const [showNewPartModal, setShowNewPartModal] = useState(false);
  const [adjustPartTarget, setAdjustPartTarget] = useState<Part | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingData(true);
    setDataError(null);
    try {
      const boot = await apiFetch<BootstrapResponse>('/api/bootstrap');
      setBootstrap(boot);

      const role = boot.user.role;
      const [ros, custs, partRows, invRows, perfRows] = await Promise.all([
        apiFetch<RepairOrder[]>('/api/repair-orders'),
        apiFetch<Customer[]>('/api/customers'),
        role === 'CUSTOMER'
          ? Promise.resolve<Part[]>([])
          : apiFetch<Part[]>('/api/parts'),
        role === 'MECHANIC'
          ? Promise.resolve<Invoice[]>([])
          : apiFetch<Invoice[]>('/api/invoices'),
        role === 'CUSTOMER'
          ? Promise.resolve<MonthlyPerformancePoint[]>([])
          : apiFetch<MonthlyPerformancePoint[]>(
              '/api/analytics/monthly-performance'
            ),
      ]);

      setRepairOrders(ros);
      setCustomers(custs);
      setParts(partRows);
      setInvoices(invRows);
      setMonthlyPerformance(perfRows);
    } catch (err: any) {
      setDataError(err.message || 'Failed to load garage workspace.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const token = await fbUser.getIdToken();
          setAuthToken(token);
          setIsSignedIn(true);
          setAuthReady(true);
          await loadWorkspaceData();
        } catch (err: any) {
          setAuthError(err.message || 'Failed to authenticate session.');
          setAuthReady(true);
        }
      } else {
        setAuthToken(null);
        setIsSignedIn(false);
        setBootstrap(null);
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [loadWorkspaceData]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const token = await cred.user.getIdToken();
      setAuthToken(token);
      setIsSignedIn(true);
      await loadWorkspaceData();
    } catch (err: any) {
      setAuthError(err.message || 'Google sign-in was cancelled or failed.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setAuthToken(null);
    setIsSignedIn(false);
    setBootstrap(null);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
        Initializing ApexGMS...
      </div>
    );
  }

  if (!isSignedIn || !bootstrap) {
    return (
      <LandingPage
        onSignIn={handleSignIn}
        loading={loadingData}
        error={authError || dataError}
      />
    );
  }

  const { user, shop, bays, staff, suppliers, copilotRoles } = bootstrap;
  const isAdvisorOrAdmin =
    user.role === 'ADMIN' || user.role === 'SERVICE_ADVISOR';
  const isAdmin = user.role === 'ADMIN';

  const lowStockParts = parts.filter(
    (p) => p.stockQuantity <= p.lowStockThreshold
  );
  const openOrders = repairOrders.filter((r) => r.status !== 'INVOICED');
  const unpaidBalance = invoices.reduce(
    (acc, inv) => acc + Number(inv.balanceDue),
    0
  );
  const busyBayIds = new Set(
    repairOrders
      .filter((r) => r.status === 'IN_PROGRESS' && r.bayId)
      .map((r) => r.bayId)
  );

  const filteredRos = repairOrders.filter((ro) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      ro.roNumber.toLowerCase().includes(q) ||
      ro.customer?.fullName.toLowerCase().includes(q) ||
      ro.vehicle?.make.toLowerCase().includes(q) ||
      ro.vehicle?.model.toLowerCase().includes(q) ||
      ro.vehicle?.licensePlate.toLowerCase().includes(q) ||
      ro.customerConcern.toLowerCase().includes(q)
    );
  });

  const filteredParts = parts.filter((p) => {
    if (lowStockOnly && p.stockQuantity > p.lowStockThreshold) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      p.sku.toLowerCase().includes(q) ||
      p.name.toLowerCase().includes(q) ||
      (p.oemPartNumber || '').toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q)
    );
  });

  const isCustomer = user.role === 'CUSTOMER';
  const isMechanic = user.role === 'MECHANIC';

  const navItems: {
    id: NavSection;
    label: string;
    icon: React.ReactNode;
    hidden?: boolean;
  }[] = [
    {
      id: 'overview',
      label: isCustomer ? 'My Vehicles & Service' : 'Overview',
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
      id: 'jobs',
      label: isMechanic ? 'My Assigned Jobs' : 'Job Board',
      icon: <ClipboardList className="w-4 h-4" />,
      hidden: isCustomer,
    },
    {
      id: 'crm',
      label: 'Customers & Vehicles',
      icon: <Users className="w-4 h-4" />,
      hidden: isCustomer,
    },
    {
      id: 'inventory',
      label: 'Parts Inventory',
      icon: <Package className="w-4 h-4" />,
      hidden: isCustomer,
    },
    {
      id: 'billing',
      label: isCustomer ? 'My Invoices' : 'Invoices & Billing',
      icon: <CreditCard className="w-4 h-4" />,
      hidden: isMechanic,
    },
    {
      id: 'copilot',
      label: isCustomer ? 'Service Assistant' : 'Shop Copilot',
      icon: <Bot className="w-4 h-4" />,
    },
    {
      id: 'settings',
      label: 'Shop Settings',
      icon: <Settings className="w-4 h-4" />,
      hidden: !isAdmin,
    },
  ];

  const sectionTitle =
    navItems.find((n) => n.id === section)?.label || 'Workspace';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar (Desktop) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 no-print">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Wrench className="w-4 h-4" />
          </div>
          <span className="font-display font-bold text-base text-slate-900 truncate">
            {shop.name}
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems
            .filter((n) => !n.hidden)
            .map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full h-10 px-3 flex items-center gap-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  section === item.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
        </nav>

        <div className="p-4 border-t border-slate-200">
          <div className="text-xs font-semibold text-slate-900 truncate">
            {user.fullName}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 truncate">
            {user.role.replace('_', ' ')} · {user.email}
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-3 w-full h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-slate-900/40 flex">
          <aside className="w-64 bg-white h-full flex flex-col border-r border-slate-200">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display font-bold text-base text-slate-900 truncate">
                {shop.name}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="p-1.5 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems
                .filter((n) => !n.hidden)
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full h-11 px-3 flex items-center gap-2.5 text-sm font-medium rounded-lg ${
                      section === item.id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full h-10 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action on right */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden h-10 w-10 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span>{shop.name}</span>
              <span className="mx-2" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900">
                {sectionTitle}
              </span>
            </div>
          </div>

          <div className="shrink-0">
            {isAdvisorOrAdmin ? (
              <button
                type="button"
                onClick={() => setShowNewRoModal(true)}
                className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                New Repair Order
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSection('copilot')}
                className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Bot className="w-3.5 h-3.5" />
                Open Copilot
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {dataError && (
            <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {dataError}
            </div>
          )}

          {/* CUSTOMER PORTAL WORKSPACE (Signed-in CUSTOMER Role) */}
          {isCustomer && section !== 'copilot' && (
            <CustomerDashboardView
              user={user}
              shop={shop}
              customers={customers}
              repairOrders={repairOrders}
              invoices={invoices}
              activeTab={section === 'billing' ? 'billing' : 'overview'}
              onRefresh={loadWorkspaceData}
              onOpenInvoice={(inv) => setActiveInvoice(inv)}
            />
          )}

          {/* SECTION 1: OVERVIEW (STAFF) */}
          {!isCustomer && section === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs text-slate-500">Active Job Cards</div>
                  <div className="font-mono text-2xl font-bold text-slate-900 mt-1">
                    {openOrders.length}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {repairOrders.filter((r) => r.status === 'IN_PROGRESS').length}{' '}
                    in bay ·{' '}
                    {
                      repairOrders.filter(
                        (r) => r.status === 'PENDING_APPROVAL'
                      ).length
                    }{' '}
                    awaiting approval
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs text-slate-500">Bay Utilization</div>
                  <div className="font-mono text-2xl font-bold text-slate-900 mt-1">
                    {busyBayIds.size} / {bays.length}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    Active lifts &amp; diagnostic bays
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs text-slate-500">Low-Stock Alerts</div>
                  <div className="font-mono text-2xl font-bold text-amber-700 mt-1">
                    {lowStockParts.length}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    SKUs at or below reorder threshold
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs text-slate-500">
                    Open Invoice Balance
                  </div>
                  <div className="font-mono text-2xl font-bold text-slate-900 mt-1">
                    {formatCurrency(unpaidBalance, shop.currency)}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {invoices.length} total invoices issued
                  </div>
                </div>
              </div>

              <MonthlyPerformanceChart
                data={monthlyPerformance}
                currency={shop.currency}
                loading={loadingData}
              />

              <div className="grid lg:grid-cols-3 gap-6">
                {/* Active Repair Orders Queue */}
                <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Active Repair Orders
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSection('jobs')}
                      className="text-xs font-medium text-slate-700 hover:text-slate-900"
                    >
                      View Job Board
                    </button>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {repairOrders.slice(0, 6).map((ro) => (
                      <button
                        key={ro.id}
                        type="button"
                        onClick={() => setActiveRoId(ro.id)}
                        className="w-full text-left px-5 py-3.5 hover:bg-slate-50 flex items-center justify-between gap-4 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono font-semibold text-slate-900">
                              {ro.roNumber}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">
                              {ro.vehicle?.year} {ro.vehicle?.make}{' '}
                              {ro.vehicle?.model}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">
                              {ro.vehicle?.licensePlate}
                            </span>
                          </div>
                          <div className="text-sm text-slate-800 truncate mt-0.5">
                            {ro.customer?.fullName} — {ro.customerConcern}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-semibold text-slate-900">
                            {RO_STATUS_LABEL[ro.status]}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {staff.find((s) => s.id === ro.mechanicId)
                              ?.fullName || 'Unassigned'}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Low Stock Alerts */}
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      Low-Stock Parts
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setLowStockOnly(true);
                        setSection('inventory');
                      }}
                      className="text-xs font-medium text-slate-700 hover:text-slate-900"
                    >
                      Manage Stock
                    </button>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {lowStockParts.map((part) => (
                      <div
                        key={part.id}
                        className="px-5 py-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 truncate">
                            {part.name}
                          </div>
                          <div className="text-xs text-slate-500 font-mono">
                            {part.sku} · Bin {part.binLocation || 'N/A'}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono text-sm font-bold text-red-700">
                            {part.stockQuantity} left
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            Min {part.lowStockThreshold}
                          </div>
                        </div>
                      </div>
                    ))}
                    {lowStockParts.length === 0 && (
                      <div className="p-6 text-center text-xs text-slate-500">
                        All parts are above minimum reorder thresholds.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 2: JOB BOARD (KANBAN + LIST) */}
          {!isCustomer && section === 'jobs' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search RO #, customer, plate, or concern..."
                    className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
                  <button
                    type="button"
                    onClick={() => setJobViewMode('kanban')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                      jobViewMode === 'kanban'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Kanban Board
                  </button>
                  <button
                    type="button"
                    onClick={() => setJobViewMode('list')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                      jobViewMode === 'list'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    List View
                  </button>
                </div>
              </div>

              {jobViewMode === 'kanban' ? (
                <div className="flex gap-4 overflow-x-auto pb-4">
                  {RO_STATUS_LIST.map((statusKey) => {
                    const columnItems = filteredRos.filter(
                      (r) => r.status === statusKey
                    );
                    return (
                      <div
                        key={statusKey}
                        className="w-72 shrink-0 bg-slate-100/80 border border-slate-200 rounded-xl p-3 flex flex-col gap-3"
                      >
                        <div className="flex items-center justify-between px-1">
                          <span className="text-xs font-semibold text-slate-800">
                            {RO_STATUS_LABEL[statusKey]}
                          </span>
                          <span className="font-mono text-xs text-slate-500">
                            {columnItems.length}
                          </span>
                        </div>

                        <div className="space-y-2.5">
                          {columnItems.map((ro) => {
                            const mech = staff.find(
                              (s) => s.id === ro.mechanicId
                            );
                            const bay = bays.find((b) => b.id === ro.bayId);
                            const total = ro.lineItems
                              .filter((i) => i.approvalStatus !== 'DECLINED')
                              .reduce((a, b) => a + Number(b.lineTotal), 0);

                            return (
                              <button
                                key={ro.id}
                                type="button"
                                onClick={() => setActiveRoId(ro.id)}
                                className="w-full text-left bg-white border border-slate-200 rounded-lg p-3.5 hover:border-slate-400 transition-colors space-y-2"
                              >
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-mono font-semibold text-slate-900">
                                    {ro.roNumber}
                                  </span>
                                  <span className="text-slate-500">
                                    {ro.priority}
                                  </span>
                                </div>
                                <div className="text-sm font-medium text-slate-900">
                                  {ro.vehicle?.year} {ro.vehicle?.make}{' '}
                                  {ro.vehicle?.model}
                                </div>
                                <div className="text-xs text-slate-600 line-clamp-2">
                                  {ro.customerConcern}
                                </div>
                                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                                  <span className="truncate">
                                    {mech?.fullName || 'Unassigned'}
                                    {bay ? ` · ${bay.name.split(' - ')[0]}` : ''}
                                  </span>
                                  <span className="font-mono font-semibold text-slate-900 shrink-0 ml-2">
                                    {formatCurrency(total, shop.currency)}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                          {columnItems.length === 0 && (
                            <div className="py-6 text-center text-xs text-slate-400">
                              Empty
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                        <th className="py-3 px-4 font-medium">RO #</th>
                        <th className="py-3 px-4 font-medium">Vehicle</th>
                        <th className="py-3 px-4 font-medium">Customer</th>
                        <th className="py-3 px-4 font-medium">Stage</th>
                        <th className="py-3 px-4 font-medium">Mechanic</th>
                        <th className="py-3 px-4 font-medium text-right">
                          Estimate
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredRos.map((ro) => {
                        const total = ro.lineItems
                          .filter((i) => i.approvalStatus !== 'DECLINED')
                          .reduce((a, b) => a + Number(b.lineTotal), 0);
                        return (
                          <tr
                            key={ro.id}
                            onClick={() => setActiveRoId(ro.id)}
                            className="hover:bg-slate-50 cursor-pointer"
                          >
                            <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                              {ro.roNumber}
                            </td>
                            <td className="py-3 px-4">
                              {ro.vehicle?.year} {ro.vehicle?.make}{' '}
                              {ro.vehicle?.model}{' '}
                              <span className="text-xs font-mono text-slate-500">
                                ({ro.vehicle?.licensePlate})
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-700">
                              {ro.customer?.fullName}
                            </td>
                            <td className="py-3 px-4 text-xs font-medium text-slate-800">
                              {RO_STATUS_LABEL[ro.status]}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-600">
                              {staff.find((s) => s.id === ro.mechanicId)
                                ?.fullName || 'Unassigned'}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-medium">
                              {formatCurrency(total, shop.currency)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SECTION 3: CUSTOMERS & VEHICLES CRM */}
          {!isCustomer && section === 'crm' && (
            <CustomersPage
              customers={customers}
              repairOrders={repairOrders}
              invoices={invoices}
              shop={shop}
              canEdit={isAdvisorOrAdmin}
              onAddCustomer={() => setShowNewCustomerModal(true)}
              onAddVehicle={(custId) => setShowNewVehicleModal(custId)}
              onStartRepairOrder={(custId, vehId) => {
                setNewRoPreselect({ customerId: custId, vehicleId: vehId });
                setShowNewRoModal(true);
              }}
              onOpenRepairOrder={(roId) => setActiveRoId(roId)}
              onOpenInvoice={(inv) => setActiveInvoice(inv)}
            />
          )}

          {/* SECTION 4: PARTS INVENTORY */}
          {!isCustomer && section === 'inventory' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-1">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search SKU, OEM #, or part name..."
                      className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setLowStockOnly((v) => !v)}
                    className={`h-9 px-3 text-xs font-medium rounded-lg border whitespace-nowrap ${
                      lowStockOnly
                        ? 'bg-amber-50 border-amber-300 text-amber-800'
                        : 'bg-white border-slate-300 text-slate-700'
                    }`}
                  >
                    Low Stock Only ({lowStockParts.length})
                  </button>
                </div>

                {isAdvisorOrAdmin && (
                  <button
                    type="button"
                    onClick={() => setShowNewPartModal(true)}
                    className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Part
                  </button>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                      <th className="py-3 px-4 font-medium">SKU / OEM</th>
                      <th className="py-3 px-4 font-medium">Part Name</th>
                      <th className="py-3 px-4 font-medium">Category</th>
                      <th className="py-3 px-4 font-medium text-right">Cost</th>
                      <th className="py-3 px-4 font-medium text-right">
                        Retail
                      </th>
                      <th className="py-3 px-4 font-medium text-right">
                        Stock
                      </th>
                      <th className="py-3 px-4 font-medium text-right">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredParts.map((part) => {
                      const isLow =
                        part.stockQuantity <= part.lowStockThreshold;
                      return (
                        <tr key={part.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <div className="font-mono text-xs font-semibold text-slate-900">
                              {part.sku}
                            </div>
                            {part.oemPartNumber && (
                              <div className="font-mono text-[11px] text-slate-500">
                                OEM: {part.oemPartNumber}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900">
                              {part.name}
                            </div>
                            <div className="text-xs text-slate-500">
                              {part.brand || 'Aftermarket'} · Bin{' '}
                              {part.binLocation || 'N/A'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">
                            {part.category}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-slate-600">
                            {formatCurrency(part.costPrice, shop.currency)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-medium text-slate-900">
                            {formatCurrency(part.retailPrice, shop.currency)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <span
                              className={`font-mono font-semibold ${
                                isLow ? 'text-red-700' : 'text-slate-900'
                              }`}
                            >
                              {part.stockQuantity}
                            </span>
                            <div className="text-[11px] text-slate-500 font-mono">
                              Min {part.lowStockThreshold}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {isAdvisorOrAdmin && (
                              <button
                                type="button"
                                onClick={() => setAdjustPartTarget(part)}
                                className="h-8 px-2.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-100"
                              >
                                Restock
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SECTION 5: INVOICES & BILLING */}
          {!isCustomer && !isMechanic && section === 'billing' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                    <th className="py-3 px-4 font-medium">Invoice #</th>
                    <th className="py-3 px-4 font-medium">Customer</th>
                    <th className="py-3 px-4 font-medium">RO #</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Total</th>
                    <th className="py-3 px-4 font-medium text-right">
                      Balance Due
                    </th>
                    <th className="py-3 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-3 px-4 text-slate-800">
                        {inv.customer?.fullName || `#${inv.customerId}`}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">
                        {inv.repairOrder?.roNumber || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-slate-800">
                        {inv.status}
                      </td>
                      <td className="py-3 px-4 text-right font-mono">
                        {formatCurrency(inv.totalAmount, shop.currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                        {formatCurrency(inv.balanceDue, shop.currency)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setActiveInvoice(inv)}
                          className="h-8 px-3 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-100"
                        >
                          Open / Pay
                        </button>
                      </td>
                    </tr>
                  ))}
                  {invoices.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-10 text-center text-sm text-slate-500"
                      >
                        No invoices generated yet. Open any Repair Order to
                        generate an invoice.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* SECTION 6: GEMINI SHOP COPILOT */}
          {section === 'copilot' && (
            <GeminiCopilotPanel
              roles={copilotRoles}
              repairOrders={repairOrders}
              initialRepairOrderId={copilotRoId}
            />
          )}

          {/* SECTION 7: ADMIN SHOP SETTINGS & RBAC */}
          {section === 'settings' && isAdmin && (
            <AdminSettingsView
              currentUserId={user.id}
              shop={shop}
              staff={staff}
              bays={bays}
              suppliers={suppliers}
              onSaved={loadWorkspaceData}
            />
          )}
        </main>
      </div>

      {/* Repair Order Drawer */}
      {activeRoId !== null && (
        <RepairOrderDrawer
          roId={activeRoId}
          shop={shop}
          bays={bays}
          staff={staff}
          parts={parts}
          currentUser={user}
          onClose={() => setActiveRoId(null)}
          onChanged={loadWorkspaceData}
          onAskCopilot={(id) => {
            setActiveRoId(null);
            setCopilotRoId(id);
            setSection('copilot');
          }}
        />
      )}

      {/* Invoice Modal */}
      {activeInvoice && (
        <InvoicePrintModal
          invoice={activeInvoice}
          shop={shop}
          lineItems={
            repairOrders.find((r) => r.id === activeInvoice.repairOrderId)
              ?.lineItems || []
          }
          canRecordPayment={isAdvisorOrAdmin}
          onClose={() => setActiveInvoice(null)}
          onUpdated={async () => {
            await loadWorkspaceData();
            setActiveInvoice(null);
          }}
        />
      )}

      {/* New Repair Order Modal */}
      {showNewRoModal && (
        <NewRepairOrderModal
          customers={customers}
          staff={staff}
          bays={bays}
          initialCustomerId={newRoPreselect?.customerId}
          initialVehicleId={newRoPreselect?.vehicleId}
          onClose={() => {
            setShowNewRoModal(false);
            setNewRoPreselect(null);
          }}
          onCreated={async (newRoId) => {
            setShowNewRoModal(false);
            setNewRoPreselect(null);
            await loadWorkspaceData();
            setActiveRoId(newRoId);
          }}
        />
      )}

      {/* New Customer Modal */}
      {showNewCustomerModal && (
        <NewCustomerModal
          onClose={() => setShowNewCustomerModal(false)}
          onCreated={async () => {
            setShowNewCustomerModal(false);
            await loadWorkspaceData();
          }}
        />
      )}

      {/* New Vehicle Modal */}
      {showNewVehicleModal !== null && (
        <NewVehicleModal
          customerId={showNewVehicleModal}
          onClose={() => setShowNewVehicleModal(null)}
          onCreated={async () => {
            setShowNewVehicleModal(null);
            await loadWorkspaceData();
          }}
        />
      )}

      {/* New Part Modal */}
      {showNewPartModal && (
        <NewPartModal
          suppliers={suppliers}
          onClose={() => setShowNewPartModal(false)}
          onCreated={async () => {
            setShowNewPartModal(false);
            await loadWorkspaceData();
          }}
        />
      )}

      {/* Restock / Adjust Part Modal */}
      {adjustPartTarget && (
        <AdjustStockModal
          part={adjustPartTarget}
          onClose={() => setAdjustPartTarget(null)}
          onAdjusted={async () => {
            setAdjustPartTarget(null);
            await loadWorkspaceData();
          }}
        />
      )}
    </div>
  );
}

// ============================================================================
// SUB-COMPONENTS & MODALS
// ============================================================================

function NewRepairOrderModal({
  customers,
  staff,
  bays,
  initialCustomerId,
  initialVehicleId,
  onClose,
  onCreated,
}: {
  customers: Customer[];
  staff: BootstrapResponse['staff'];
  bays: BootstrapResponse['bays'];
  initialCustomerId?: number;
  initialVehicleId?: number;
  onClose: () => void;
  onCreated: (roId: number) => Promise<void>;
}) {
  const [customerId, setCustomerId] = useState<number>(
    initialCustomerId ?? customers[0]?.id ?? 0
  );
  const selectedCustomer = customers.find((c) => c.id === customerId);
  const defaultVehicle =
    selectedCustomer?.vehicles.find((v) => v.id === initialVehicleId) ??
    selectedCustomer?.vehicles[0];
  const [vehicleId, setVehicleId] = useState<number>(defaultVehicle?.id ?? 0);
  const [mechanicId, setMechanicId] = useState<string>('');
  const [bayId, setBayId] = useState<string>('');
  const [priority, setPriority] = useState<RoPriority>('NORMAL');
  const [intakeMileage, setIntakeMileage] = useState<string>(
    String(defaultVehicle?.currentMileage ?? 0)
  );
  const [concern, setConcern] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleCustomerChange = (id: number) => {
    setCustomerId(id);
    const c = customers.find((x) => x.id === id);
    const firstVeh = c?.vehicles[0];
    setVehicleId(firstVeh?.id ?? 0);
    setIntakeMileage(String(firstVeh?.currentMileage ?? 0));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || !vehicleId) {
      setError('Select a customer and vehicle.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await apiFetch<{ id: number }>('/api/repair-orders', {
        method: 'POST',
        body: JSON.stringify({
          customerId,
          vehicleId,
          mechanicId: mechanicId ? Number(mechanicId) : null,
          bayId: bayId ? Number(bayId) : null,
          priority,
          intakeMileage: Number(intakeMileage),
          customerConcern: concern,
        }),
      });
      await onCreated(created.id);
    } catch (err: any) {
      setError(err.message || 'Failed to create repair order.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            Vehicle Intake · New Repair Order
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-500 hover:text-slate-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5 rounded-lg">
            {error}
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Customer
            </label>
            <select
              value={customerId}
              onChange={(e) => handleCustomerChange(Number(e.target.value))}
              className="w-full h-9 px-2.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Vehicle
            </label>
            <select
              value={vehicleId}
              onChange={(e) => {
                const vid = Number(e.target.value);
                setVehicleId(vid);
                const v = selectedCustomer?.vehicles.find((x) => x.id === vid);
                if (v) setIntakeMileage(String(v.currentMileage));
              }}
              className="w-full h-9 px-2.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {(selectedCustomer?.vehicles || []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.year} {v.make} {v.model} ({v.licensePlate})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Intake Odometer
            </label>
            <input
              type="number"
              min="0"
              required
              value={intakeMileage}
              onChange={(e) => setIntakeMileage(e.target.value)}
              className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Priority
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as RoPriority)}
              className="w-full h-9 px-2.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="LOW">Low</option>
              <option value="NORMAL">Normal</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Assign Mechanic
            </label>
            <select
              value={mechanicId}
              onChange={(e) => setMechanicId(e.target.value)}
              className="w-full h-9 px-2.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Unassigned</option>
              {staff
                .filter((s) => s.role === 'MECHANIC')
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Service Bay
            </label>
            <select
              value={bayId}
              onChange={(e) => setBayId(e.target.value)}
              className="w-full h-9 px-2.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Unassigned</option>
              {bays.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Customer Concern / Requested Work
          </label>
          <textarea
            required
            rows={3}
            value={concern}
            onChange={(e) => setConcern(e.target.value)}
            placeholder="Describe symptoms, noises, warning lights, or scheduled maintenance..."
            className="w-full p-3 text-sm border border-slate-300 rounded-lg"
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-4 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
          >
            {saving ? 'Creating...' : 'Create Job Card'}
          </button>
        </div>
      </form>
    </div>
  );
}

function NewCustomerModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => Promise<void>;
}) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/customers', {
        method: 'POST',
        body: JSON.stringify({ fullName, phone, email, address }),
      });
      await onCreated();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">New Customer</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>
        <input
          required
          placeholder="Full Name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
        />
        <input
          required
          placeholder="Phone Number"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
        />
        <input
          type="email"
          placeholder="Email Address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
        />
        <input
          placeholder="Street Address"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
        />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-4 text-xs font-medium text-white bg-slate-900 rounded-lg"
          >
            {saving ? 'Saving...' : 'Save Customer'}
          </button>
        </div>
      </form>
    </div>
  );
}

function NewVehicleModal({
  customerId,
  onClose,
  onCreated,
}: {
  customerId: number;
  onClose: () => void;
  onCreated: () => Promise<void>;
}) {
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('2022');
  const [licensePlate, setLicensePlate] = useState('');
  const [vin, setVin] = useState('');
  const [engineType, setEngineType] = useState('');
  const [currentMileage, setCurrentMileage] = useState('45000');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/vehicles', {
        method: 'POST',
        body: JSON.stringify({
          customerId,
          make,
          model,
          year: Number(year),
          licensePlate,
          vin,
          engineType,
          currentMileage: Number(currentMileage),
        }),
      });
      await onCreated();
    } catch (err: any) {
      setError(err.message || 'Failed to add vehicle.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Add Vehicle</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>
        {error && (
          <div className="text-xs text-red-700 bg-red-50 p-2 rounded-lg">
            {error}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <input
            required
            placeholder="Make (e.g. Toyota)"
            value={make}
            onChange={(e) => setMake(e.target.value)}
            className="h-9 px-3 text-sm border border-slate-300 rounded-lg"
          />
          <input
            required
            placeholder="Model (e.g. Camry)"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="h-9 px-3 text-sm border border-slate-300 rounded-lg"
          />
          <input
            required
            type="number"
            placeholder="Year"
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
          />
          <input
            required
            placeholder="License Plate"
            value={licensePlate}
            onChange={(e) => setLicensePlate(e.target.value)}
            className="h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
          />
        </div>
        <input
          required
          placeholder="VIN (17 characters)"
          value={vin}
          onChange={(e) => setVin(e.target.value)}
          className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
        />
        <div className="grid grid-cols-2 gap-3">
          <input
            placeholder="Engine (e.g. 2.5L I4)"
            value={engineType}
            onChange={(e) => setEngineType(e.target.value)}
            className="h-9 px-3 text-sm border border-slate-300 rounded-lg"
          />
          <input
            required
            type="number"
            placeholder="Mileage"
            value={currentMileage}
            onChange={(e) => setCurrentMileage(e.target.value)}
            className="h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-4 text-xs font-medium text-white bg-slate-900 rounded-lg"
          >
            {saving ? 'Saving...' : 'Save Vehicle'}
          </button>
        </div>
      </form>
    </div>
  );
}

function NewPartModal({
  suppliers,
  onClose,
  onCreated,
}: {
  suppliers: BootstrapResponse['suppliers'];
  onClose: () => void;
  onCreated: () => Promise<void>;
}) {
  const [sku, setSku] = useState('');
  const [oemPartNumber, setOemPartNumber] = useState('');
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState('Brakes');
  const [supplierId, setSupplierId] = useState<string>(
    suppliers[0] ? String(suppliers[0].id) : ''
  );
  const [costPrice, setCostPrice] = useState('25.00');
  const [retailPrice, setRetailPrice] = useState('55.00');
  const [stockQuantity, setStockQuantity] = useState('10');
  const [lowStockThreshold, setLowStockThreshold] = useState('4');
  const [binLocation, setBinLocation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/parts', {
        method: 'POST',
        body: JSON.stringify({
          sku,
          oemPartNumber,
          name,
          brand,
          category,
          supplierId: supplierId ? Number(supplierId) : null,
          costPrice: Number(costPrice),
          retailPrice: Number(retailPrice),
          stockQuantity: Number(stockQuantity),
          lowStockThreshold: Number(lowStockThreshold),
          binLocation,
        }),
      });
      await onCreated();
    } catch (err: any) {
      setError(err.message || 'Failed to add part.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            Add Inventory Part
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>
        {error && (
          <div className="text-xs text-red-700 bg-red-50 p-2 rounded-lg">
            {error}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <input
            required
            placeholder="SKU (e.g. FLT-AIR-102)"
            value={sku}
            onChange={(e) => setSku(e.target.value)}
            className="h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
          />
          <input
            placeholder="OEM Part #"
            value={oemPartNumber}
            onChange={(e) => setOemPartNumber(e.target.value)}
            className="h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
          />
          <input
            required
            placeholder="Part Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="col-span-2 h-9 px-3 text-sm border border-slate-300 rounded-lg"
          />
          <input
            placeholder="Brand"
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            className="h-9 px-3 text-sm border border-slate-300 rounded-lg"
          />
          <input
            required
            placeholder="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-9 px-3 text-sm border border-slate-300 rounded-lg"
          />
          <select
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
            className="h-9 px-2.5 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">No Supplier</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <input
            placeholder="Bin Location (e.g. A-04)"
            value={binLocation}
            onChange={(e) => setBinLocation(e.target.value)}
            className="h-9 px-3 text-sm border border-slate-300 rounded-lg"
          />
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">
              Cost Price
            </label>
            <input
              required
              type="number"
              step="0.01"
              value={costPrice}
              onChange={(e) => setCostPrice(e.target.value)}
              className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">
              Retail Price
            </label>
            <input
              required
              type="number"
              step="0.01"
              value={retailPrice}
              onChange={(e) => setRetailPrice(e.target.value)}
              className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">
              Initial Stock
            </label>
            <input
              required
              type="number"
              value={stockQuantity}
              onChange={(e) => setStockQuantity(e.target.value)}
              className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">
              Low-Stock Alert Threshold
            </label>
            <input
              required
              type="number"
              value={lowStockThreshold}
              onChange={(e) => setLowStockThreshold(e.target.value)}
              className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-4 text-xs font-medium text-white bg-slate-900 rounded-lg"
          >
            {saving ? 'Adding...' : 'Save Part'}
          </button>
        </div>
      </form>
    </div>
  );
}

function AdjustStockModal({
  part,
  onClose,
  onAdjusted,
}: {
  part: Part;
  onClose: () => void;
  onAdjusted: () => Promise<void>;
}) {
  const [delta, setDelta] = useState('10');
  const [notes, setNotes] = useState('Supplier restock shipment');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/parts/${part.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          quantityDelta: Number(delta),
          type: Number(delta) > 0 ? 'PURCHASE_RESTOCK' : 'ADJUSTMENT',
          notes,
        }),
      });
      await onAdjusted();
    } catch (err: any) {
      setError(err.message || 'Stock adjustment failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Adjust Stock</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="text-xs text-slate-600">
          {part.name} (<span className="font-mono">{part.sku}</span>) · Current:{' '}
          <span className="font-mono font-semibold">{part.stockQuantity}</span>
        </div>
        {error && (
          <div className="text-xs text-red-700 bg-red-50 p-2 rounded-lg">
            {error}
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Quantity Change (positive to restock, negative to deduct)
          </label>
          <input
            type="number"
            required
            value={delta}
            onChange={(e) => setDelta(e.target.value)}
            className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Notes
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-4 text-xs font-medium text-white bg-slate-900 rounded-lg"
          >
            {saving ? 'Updating...' : 'Apply'}
          </button>
        </div>
      </form>
    </div>
  );
}
