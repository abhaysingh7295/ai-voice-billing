# Grocery Shop Management & Voice Billing

A local-development foundation for a single-shop grocery billing application using React/Vite, Node.js/Express, and MySQL. Authentication, roles, users, sessions, draft ownership, and request audit events are implemented as a first security layer. The product catalog, inventory ledger, shop settings, server-owned POS drafts, and read-only voice proposals are available. GST calculation, sale-linked stock movements, bill confirmation, payments, receipts, and production hardening remain incomplete; do not use this system to issue real invoices.

## Requirements

- Node.js 20+
- MySQL 8 with the baseline schema applied

This workspace was prepared locally with Node.js 20.19.5 in `H:\laragon\node20`. The VS Code start tasks prepend that runtime to `PATH`.

## Local setup

1. Apply `server/sql/schema.sql` to create the baseline schema if this is a new local database. The reusable non-destructive command is `npm.cmd --prefix server run db:setup:local`. Never drop or reset an existing database.
2. Copy `server/.env.example` to `server/.env` and configure the MySQL connection. Set `AUTH_BOOTSTRAP_TOKEN` to a long random secret that is kept private. Do not commit `server/.env` or share the setup token.
3. Install dependencies with `npm run install:all`.
4. Apply additive, versioned migrations with `npm run db:migrate`.
5. Start the client and API with `npm run dev`, then open `http://localhost:5173`.
6. On first load, create the Owner/Admin account using the private setup token and a password of at least 12 characters. The bootstrap endpoint is permanently disabled after the first account exists. Owner/Admin users can create Manager and Cashier accounts in Users & roles.

Authentication uses opaque 8-hour server-side sessions in HttpOnly, SameSite=Lax cookies. Production automatically marks cookies Secure. Configure `AUTH_ALLOWED_ORIGINS` for the exact UI origin(s); its development example must not be reused unchanged for a different deployment. The first account setup secret is accepted only while the user table is empty.

For local development, the API defaults to origins on ports 5173 (`localhost` and `127.0.0.1`). If you open the UI on another port, add that exact origin to `AUTH_ALLOWED_ORIGINS` in `server/.env` and restart the API; for example, port 5174 requires both `http://localhost:5174` and/or `http://127.0.0.1:5174`, matching the address in your browser.

## Important safeguards and limits

- Product/catalog and inventory writes require Owner/Admin or Manager; shop profile writes require Owner/Admin. Cashiers can create and access their own POS drafts; Owner/Admin and Manager can access all drafts, including older unowned drafts.
- Successful authenticated API mutations and authentication events are recorded in `audit_events`. Audit insertion is transactionally coupled to implemented auth and business mutation routes; rejected auth attempts await audit persistence. Live database/browser validation and remaining production-grade review are still required.
- Voice transcription and interpretation use independent opt-ins and server-side OpenAI credentials. Interpretation returns a proposal only.
- POS invoice confirmation remains blocked. The app does not calculate verified GST, deduct stock for sales, or create final grocery invoices.
- Shop details, product tax classifications, and opening quantities must be supplied from verified owner/CA information and physical counts. No such values are invented or seeded.
- The historical invoice archive is read-only. The old invoice schema has no currency field, so verify its currency before using displayed INR amounts for accounting.

See `docs/NEXT_TASKS.md`, `docs/KNOWN_ISSUES.md`, and `docs/API_DOCUMENTATION.md` for current scope and limitations.

## Isolated demo data

`npm run db:seed:demo` creates or reuses a separate `voice_ledger_demo` database, applies the versioned migrations there, and inserts only clearly labeled synthetic products, stock movements, a partial demo-only shop name, and one idempotent open POS draft. It never seeds or writes to the configured `voice_ledger` database. All demo SKUs/product names and synthetic movement reasons are marked `DEMO ONLY`; GST/HSN remain null, shop verification remains incomplete, the seeder creates no users or final invoices, and the sample stock is not a real physical count. Existing demo accounts/drafts remain untouched.

To run a separate demo API in one terminal:

```powershell
$env:DB_NAME = 'voice_ledger_demo'
$env:PORT = '4001'
$env:AUTH_ALLOWED_ORIGINS = 'http://127.0.0.1:5174,http://localhost:5174'
npm.cmd --prefix server run dev
```

To run the demo UI in a second terminal:

```powershell
$env:VITE_API_PROXY_TARGET = 'http://localhost:4001'
npm.cmd --prefix client run dev -- --host 127.0.0.1 --port 5174
```

Open `http://127.0.0.1:5174`. The demo database includes these clearly non-production accounts:

- Owner/Admin: `demo.owner@example.test` / `DemoOwner123!`
- Manager: `demo.manager@example.test` / `DemoManager123!`
- Cashier: `demo.cashier@example.test` / `DemoCashier123!`

The demo also includes a fictional shop profile, synthetic HSN/GST labels, 4 products, 4 opening movements, and 1 open draft. These values are for UI/testing only and must not be used for real billing. The normal app/API remain on ports 5173/4000 and continue to use the existing configured database. Stop the two demo terminal processes when finished.

