# ApexGMS — Garage & Auto Repair Management System

ApexGMS is a full-stack Garage & Auto Repair Management System built for independent repair shops and multi-bay service centers. It unifies vehicle intake, technician dispatching, Digital Vehicle Inspections (DVI), transactional parts inventory, invoicing, payments, customer self-service portals, and a Gemini-powered Shop Copilot.

---

## Core Modules & Role-Based Access Control (RBAC)

- **Public Landing Page & Tokenized Customer Portal (`/?portal=<token>`)**
  - Service workflow overview, portal token lookup, and a persisted service appointment request form (`POST /api/public/service-inquiries`).
  - Passwordless repair order review link where customers inspect Green/Yellow/Red DVI findings (with optional technician photo links), approve or decline estimate line items, and pay invoices online via Card or Mobile Money.
- **Customer Account View (`CUSTOMER`)**
  - Role-scoped view showing only the signed-in customer's linked vehicles, odometer history, repair orders, DVI reports, estimate approvals, invoices, and appointment booking requests.
- **Technician / Shop Floor View (`MECHANIC`)**
  - Scoped to repair orders assigned to the signed-in mechanic.
  - Supports workflow status transitions, Green/Yellow/Red DVI logging with inspection photo URLs, labor hour logging, and diagnostic assistance via Shop Copilot.
- **Service Advisor Operations (`SERVICE_ADVISOR`)**
  - Customer & Vehicle CRM dossier with VIN/license-plate search and odometer timeline.
  - Kanban and List Job Board across 8 lifecycle stages (`DRAFT_ESTIMATE` through `INVOICED`) with bay/mechanic assignment and estimate builder (Parts, Labor, Sublet Fees).
  - Transactional inventory deduction when Repair Orders move to `IN_PROGRESS` or `INVOICED`.
  - Invoice generation, split/partial payment recording (Cash, Card, Mobile Money, Bank Transfer), and printable PDF receipts.
  - Recharts **Monthly Revenue vs Labor Hours** analytics chart.
- **Admin Control Center (`ADMIN`)**
  - Shop profile, currency, default VAT/sales tax rate, and default labor rate configuration.
  - Team RBAC management: pre-register/invite staff by Google email, assign roles/specialties/cost rates, and activate/deactivate accounts.
  - Service Bays & Lifts management, Parts Suppliers directory, and Customer Notification & Web Lead logs.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Recharts
- **Backend:** Node.js, Express 4, Zod validation, `@google/genai` (server-side Gemini Copilot)
- **Database:** PostgreSQL with Drizzle ORM (`src/db/schema.ts`) and `drizzle-kit` (plus a reference Prisma schema in `prisma/schema.prisma`)
- **Authentication:** Firebase Authentication (Google Sign-In) verified server-side with `firebase-admin`

---

## Prerequisites

- **Node.js** `20+` (or `22+`) and **npm**
- **PostgreSQL** `15+` database instance
- **Firebase project** with Google Sign-In enabled (`firebase-applet-config.json`)
- **Gemini API key** (`GEMINI_API_KEY`) for the Shop Copilot assistant

---

## Environment Configuration

Copy `.env.example` to `.env` and fill in your local/cloud database and API credentials:

```bash
cp .env.example .env
```

Required environment variables in `.env`:

```env
# Gemini AI API key (server-side only)
GEMINI_API_KEY="your-gemini-api-key"

# Public URL of your running app
APP_URL="http://localhost:3000"

# PostgreSQL connection (used by src/db/index.ts)
SQL_HOST="127.0.0.1"
SQL_USER="postgres"
SQL_PASSWORD="your-db-password"
SQL_DB_NAME="apexgms"

# PostgreSQL admin credentials (used by drizzle-kit in src/db/drizzle.config.ts)
SQL_ADMIN_USER="postgres"
SQL_ADMIN_PASSWORD="your-db-password"
```

Also ensure `firebase-applet-config.json` in the project root contains your Firebase web configuration (`apiKey`, `authDomain`, `projectId`, `appId`, etc.).

---

## How to Run Locally

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Push the PostgreSQL schema**

   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```

   > The server automatically seeds realistic initial data (shop defaults, service bays, sample mechanics, suppliers, parts catalog, customers, vehicles, active repair orders, and invoices) lazily on the first request if the `shops` table is empty (`src/db/seed.ts`).

3. **Start the development server (Express API + Vite SPA on port `3000`)**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

4. **Typecheck & Production Build**

   ```bash
   npm run lint
   npm run build
   NODE_ENV=production npm start
   ```

### First-Time Sign-In & Roles

- The first Google account that signs in (not matching a seeded demo user) is automatically provisioned as **`ADMIN`**.
- Subsequent new sign-ins default to `SERVICE_ADVISOR` unless an `ADMIN` pre-registers their email under **Shop Settings → Team & RBAC** (or changes their role afterwards).
- To test the passwordless **Customer Portal**, open any Repair Order drawer in the Job Board and click **Customer View** (or navigate to `/?portal=<portalToken>`).

---

## Project Structure

```text
├── server.ts                        # Express + Vite entry point (port 3000)
├── firebase-applet-config.json      # Firebase client + admin project config
├── prisma/
│   └── schema.prisma                # Reference Prisma data model
└── src/
    ├── App.tsx                      # Main RBAC workspace shell & modals
    ├── db/
    │   ├── schema.ts                # Drizzle PostgreSQL schema (17 tables, 11 enums)
    │   ├── drizzle.config.ts        # Drizzle Kit configuration
    │   ├── index.ts                 # pg.Pool + Drizzle instance
    │   ├── seed.ts                  # Idempotent realistic demo dataset
    │   └── users.ts                 # Lazy seed guard & user/role provisioning
    ├── middleware/
    │   └── auth.ts                  # Firebase ID token verification
    ├── server/
    │   ├── gemini.ts                # Multi-turn Gemini Copilot service
    │   └── routes/gms.ts            # Zod-validated REST API & RBAC enforcement
    └── components/
        ├── LandingPage.tsx          # Public landing page, portal lookup & booking form
        ├── CustomerPortalView.tsx   # Public tokenized DVI & online payment portal
        ├── CustomerDashboardView.tsx# Signed-in CUSTOMER account workspace
        ├── CustomersPage.tsx        # Master-detail Customer & Vehicle CRM
        ├── RepairOrderDrawer.tsx    # Job card details, line items, DVI & labor logs
        ├── InvoicePrintModal.tsx    # Printable invoice/PDF & payment recording
        ├── MonthlyPerformanceChart.tsx # Recharts revenue vs labor hours bar chart
        ├── GeminiCopilotPanel.tsx   # Multi-turn Gemini assistant UI
        └── AdminSettingsView.tsx    # Admin shop config, team, bays, suppliers & logs
```

---

## Pushing to GitHub

To push this project from a local terminal to a new GitHub repository:

```bash
git init -b main
git add .
git commit -m "Initial commit: ApexGMS Garage Management System"
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

> `.gitignore` already excludes `node_modules/`, `dist/`, and `.env*` (while preserving `.env.example`).
