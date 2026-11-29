import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Package,
  Search,
  Wrench,
} from 'lucide-react';

interface LandingPageProps {
  onSignIn: () => void;
  loading: boolean;
  error: string | null;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onSignIn,
  loading,
  error,
}) => {
  const [portalCode, setPortalCode] = useState('');
  const [portalError, setPortalError] = useState<string | null>(null);

  const [leadName, setLeadName] = useState('');
  const [leadContact, setLeadContact] = useState('');
  const [leadVehicle, setLeadVehicle] = useState('');
  const [leadConcern, setLeadConcern] = useState('');
  const [leadSubmitted, setLeadSubmitted] = useState(false);
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadError, setLeadError] = useState<string | null>(null);

  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [dviImgFailed, setDviImgFailed] = useState(false);

  const handlePortalLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = portalCode.trim();
    if (trimmed.length < 6) {
      setPortalError('Enter the portal token from your service advisor link.');
      return;
    }
    setPortalError(null);
    window.location.search = `?portal=${encodeURIComponent(trimmed)}`;
  };

  const handleLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (leadName.trim().length < 2 || leadContact.trim().length < 5) {
      setLeadError('Please provide your name and a valid phone or email.');
      return;
    }
    setLeadError(null);
    setLeadSubmitting(true);
    try {
      const res = await fetch('/api/public/service-inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: leadName.trim(),
          contact: leadContact.trim(),
          vehicleInfo: leadVehicle.trim(),
          concern: leadConcern.trim(),
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not submit service request.');
      }
      setLeadSubmitted(true);
    } catch (err: any) {
      setLeadError(err.message || 'Could not submit service request.');
    } finally {
      setLeadSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1200px] mx-auto h-16 px-6 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            ApexGMS
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#capabilities"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#workflow"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
            <a
              href="#customer-portal"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Customer Portal
            </a>
            <a
              href="#service-inquiry"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Book Service
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              disabled={loading}
              className="h-10 px-4 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {loading ? 'Signing In...' : 'Sign In to Shop'}
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {error && (
          <div className="max-w-[1200px] mx-auto px-6 pt-6">
            <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          </div>
        )}

        {/* Hero Split */}
        <section className="max-w-[1200px] mx-auto px-6 pt-12 pb-10">
          <div className="grid lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between py-2">
              <div>
                <div className="text-xs font-medium text-slate-500">
                  Apex Auto &amp; Diagnostics · Austin, TX Service Center
                </div>
                <h1
                  className="font-display font-bold tracking-tight text-slate-900 mt-4 leading-[1.08]"
                  style={{
                    fontSize: 'clamp(2.25rem, 4vw, 3.5rem)',
                    textWrap: 'balance',
                  }}
                >
                  Run every service bay, digital inspection, and repair order from
                  one ledger.
                </h1>
                <p className="text-base text-slate-600 mt-5 leading-relaxed max-w-xl">
                  Built for independent repair shops and multi-bay service
                  centers. Track vehicle intake, dispatch technicians, deduct
                  parts automatically, and send transparent digital approvals to
                  customers in minutes.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={onSignIn}
                    disabled={loading}
                    className="h-11 px-6 inline-flex items-center gap-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>
                      {loading ? 'Connecting...' : 'Sign In with Google'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <a
                    href="#customer-portal"
                    className="h-11 px-4 inline-flex items-center text-sm font-medium text-slate-700 hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
                  >
                    View Customer Portal
                  </a>
                </div>
              </div>

              <div className="mt-10 pt-6 border-t border-slate-200 text-xs text-slate-500 flex flex-wrap items-center gap-3">
                <span>Role-Based Access Control</span>
                <span aria-hidden="true">·</span>
                <span>Cloud SQL PostgreSQL</span>
                <span aria-hidden="true">·</span>
                <span>Shop Copilot Diagnostics</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[320px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_garage_workshop_1795920445448.jpg"
                    alt="Modern multi-bay auto repair workshop with hydraulic lift and organized service bays"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slate-100 to-slate-200">
                    <Wrench className="w-8 h-8 text-slate-700 mb-3" />
                    <div className="text-sm font-semibold text-slate-900">
                      Apex Auto &amp; Diagnostics Service Floor
                    </div>
                    <div className="text-xs text-slate-600 mt-1">
                      Multi-bay mechanical, alignment, and EV diagnostic bays
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full-width 4-Column Operational Metrics Strip */}
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="p-5">
              <div className="font-mono text-2xl font-bold text-slate-900">
                8 Stages
              </div>
              <div className="text-xs text-slate-600 mt-1">
                Draft Estimate through Final Invoice
              </div>
            </div>
            <div className="p-5">
              <div className="font-mono text-2xl font-bold text-slate-900">
                4 Roles
              </div>
              <div className="text-xs text-slate-600 mt-1">
                Admin, Advisor, Mechanic, Customer
              </div>
            </div>
            <div className="p-5">
              <div className="font-mono text-2xl font-bold text-slate-900">
                100% Sync
              </div>
              <div className="text-xs text-slate-600 mt-1">
                Parts deduct automatically on approval
              </div>
            </div>
            <div className="p-5">
              <div className="font-mono text-2xl font-bold text-slate-900">
                -42% Wait
              </div>
              <div className="text-xs text-slate-600 mt-1">
                Faster customer sign-off via tokenized DVI
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Bento Grid */}
        <section
          id="capabilities"
          className="max-w-[1200px] mx-auto px-6 py-16 border-t border-slate-200"
        >
          <div className="max-w-2xl mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Shop floor operations without paper clipboards
            </h2>
            <p className="text-sm sm:text-base text-slate-600 mt-2">
              Every service advisor, technician, and customer shares the same
              real-time repair order record.
            </p>
          </div>

          <div className="grid lg:grid-cols-3 gap-6">
            {/* 01 - Featured col-span-2 */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden grid sm:grid-cols-2">
              <div className="p-6 flex flex-col justify-between">
                <div>
                  <div className="text-xs font-mono text-slate-500">01</div>
                  <h3 className="text-lg font-semibold text-slate-900 mt-2">
                    01. Multi-Bay Dispatch &amp; Digital Inspections
                  </h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    Assign incoming vehicles to specific lifts and technicians.
                    Mechanics log Green, Yellow, and Red inspection findings
                    directly from tablets on the shop floor.
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-slate-200 text-xs text-slate-600 flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-slate-800 shrink-0" />
                  <span>Kanban &amp; List views with bay utilization tracking</span>
                </div>
              </div>
              <div className="min-h-[220px] bg-slate-100 border-t sm:border-t-0 sm:border-l border-slate-200">
                {!dviImgFailed ? (
                  <img
                    src="/src/assets/images/dvi_tablet_inspection_1795920444578.jpg"
                    alt="Technician performing digital vehicle inspection on a tablet beside an open hood"
                    referrerPolicy="no-referrer"
                    onError={() => setDviImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-6 text-center text-xs text-slate-600">
                    Tablet Digital Vehicle Inspection
                  </div>
                )}
              </div>
            </div>

            {/* 02 - col-span-1 */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="text-xs font-mono text-slate-500">02</div>
                <h3 className="text-lg font-semibold text-slate-900 mt-2">
                  02. Automated Parts &amp; Stock Ledger
                </h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  Track OEM part numbers, bin locations, cost vs. retail
                  markups, and low-stock alerts. Parts deduct transactionally
                  when work begins.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-200 text-xs text-slate-600 flex items-center gap-2">
                <Package className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Zero double-deduction safeguards</span>
              </div>
            </div>

            {/* 03 - col-span-1 */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="text-xs font-mono text-slate-500">03</div>
                <h3 className="text-lg font-semibold text-slate-900 mt-2">
                  03. Estimates, Tax &amp; Split Payments
                </h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  Combine catalog parts, flat-rate labor hours, and sublet fees
                  with configurable VAT/sales tax, printable PDFs, and partial or
                  full receipts.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-200 text-xs text-slate-600 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-slate-800 shrink-0" />
                <span>Card, Cash, Mobile Money &amp; Bank Transfer</span>
              </div>
            </div>

            {/* 04 - col-span-2 */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div className="grid sm:grid-cols-2 gap-6">
                <div>
                  <div className="text-xs font-mono text-slate-500">04</div>
                  <h3 className="text-lg font-semibold text-slate-900 mt-2">
                    04. Customer CRM, Vehicle History &amp; Shop Copilot
                  </h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    Maintain complete VIN-level service timelines and odometer
                    logs for personal and fleet accounts, backed by a role-aware
                    Gemini diagnostic and estimator assistant.
                  </p>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2.5 text-xs">
                  <div className="font-semibold text-slate-900">
                    Measured Shop Outcomes
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Estimate-to-Approval Cycle</span>
                    <span className="font-mono font-semibold text-slate-900">
                      Under 18 min
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>VIN &amp; Mileage Audit Accuracy</span>
                    <span className="font-mono font-semibold text-slate-900">
                      100% Logged
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Invoice Margin Visibility</span>
                    <span className="font-mono font-semibold text-slate-900">
                      Real-Time
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Workflow Sequence */}
        <section
          id="workflow"
          className="max-w-[1200px] mx-auto px-6 py-14 border-t border-slate-200"
        >
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 mb-8">
            Service drive workflow from check-in to release
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                step: '01. Vehicle Intake',
                text: 'Capture customer concern, verify VIN and license plate, log odometer reading, and assign bay + mechanic.',
              },
              {
                step: '02. Shop Inspection',
                text: 'Technician completes Green/Yellow/Red DVI checklist and builds parts + labor recommendations.',
              },
              {
                step: '03. Customer Sign-Off',
                text: 'Customer opens their tokenized portal link to review findings and approve or decline line items.',
              },
              {
                step: '04. Billing & Release',
                text: 'Parts deduct automatically, invoice calculates tax, and customer pays online or at the front desk.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="bg-white border border-slate-200 rounded-xl p-5"
              >
                <div className="text-sm font-semibold text-slate-900">
                  {item.step}
                </div>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                  {item.text}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Customer Portal Lookup & Service Inquiry */}
        <section
          id="customer-portal"
          className="max-w-[1200px] mx-auto px-6 py-16 border-t border-slate-200"
        >
          <div className="grid lg:grid-cols-2 gap-8">
            {/* Tokenized Customer Portal Lookup */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Customer Portal Access
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Already have a vehicle in our bays? Enter the portal token
                  shared by your service advisor to view your inspection report
                  and approve work.
                </p>
              </div>

              <form onSubmit={handlePortalLookup} className="space-y-3">
                <div>
                  <label
                    htmlFor="portal-token-input"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Repair Order Portal Token
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="portal-token-input"
                      type="text"
                      value={portalCode}
                      onChange={(e) => setPortalCode(e.target.value)}
                      placeholder="Paste 32-character token from advisor link"
                      className="w-full h-10 pl-9 pr-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                </div>
                {portalError && (
                  <div className="text-xs text-red-700">{portalError}</div>
                )}
                <button
                  type="submit"
                  className="h-10 px-5 inline-flex items-center gap-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                >
                  Open Inspection Report
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>

            {/* Service Booking / Lead Capture */}
            <div
              id="service-inquiry"
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Request a Service Appointment
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  New customer or fleet manager? Share your vehicle details and
                  our service desk will confirm bay availability.
                </p>
              </div>

              {leadSubmitted ? (
                <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-start gap-2.5">
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">
                      Service Request Received
                    </div>
                    <p className="text-xs mt-1">
                      Thank you, {leadName}. Our advisor team will follow up at{' '}
                      {leadContact} to schedule your {leadVehicle || 'vehicle'}.
                    </p>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleLeadSubmit} className="space-y-3">
                  {leadError && (
                    <div className="text-xs text-red-700">{leadError}</div>
                  )}
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={leadName}
                      onChange={(e) => setLeadName(e.target.value)}
                      placeholder="Full Name"
                      className="h-10 px-3 text-sm border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      required
                      value={leadContact}
                      onChange={(e) => setLeadContact(e.target.value)}
                      placeholder="Phone or Email"
                      className="h-10 px-3 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={leadVehicle}
                    onChange={(e) => setLeadVehicle(e.target.value)}
                    placeholder="Vehicle Year, Make & Model (e.g. 2021 Toyota Highlander)"
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    required
                    value={leadConcern}
                    onChange={(e) => setLeadConcern(e.target.value)}
                    placeholder="Requested service or symptom"
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={leadSubmitting}
                    className="h-10 px-5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                  >
                    {leadSubmitting ? 'Submitting...' : 'Request Service Slot'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1200px] mx-auto px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            <span className="font-display font-bold text-slate-900">
              ApexGMS
            </span>{' '}
            · 4120 Burnet Rd, Suite B, Austin, TX 78756 · +1 (512) 555-0194
          </div>
          <div className="flex items-center gap-5">
            <a href="#capabilities" className="hover:text-slate-900">
              Capabilities
            </a>
            <a href="#workflow" className="hover:text-slate-900">
              Workflow
            </a>
            <a href="#customer-portal" className="hover:text-slate-900">
              Customer Portal
            </a>
            <button
              type="button"
              onClick={onSignIn}
              className="font-medium text-slate-900 hover:underline"
            >
              Staff Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
