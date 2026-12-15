# CODEX MASTER DEVELOPMENT PROMPT

## AI-Powered Grocery Shop Management & Voice Billing System

**Document purpose:** This is the authoritative project specification
and ongoing development instruction for Codex. Treat it as the source of
truth for the application. Read it before making changes, keep it
updated as the project evolves, and preserve previous development work.

------------------------------------------------------------------------

# 1. HOW CODEX MUST WORK WITH THIS FILE

You are the lead software architect and senior full-stack engineer
responsible for building and maintaining this project.

## Mandatory first steps for every Codex session

Before writing or modifying code:

1.  Read this entire `CODEX_MASTER_PROMPT.md`.
2.  Inspect the existing repository, folder structure, package files,
    environment examples, database migrations, routes, components, tests
    and documentation.
3.  Read `AGENTS.md` if present. Follow its instructions.
4.  Read the project memory files listed below, if present:
    -   `docs/PROJECT_STATUS.md`
    -   `docs/IMPLEMENTATION_LOG.md`
    -   `docs/ARCHITECTURE_DECISIONS.md`
    -   `docs/DATABASE_SCHEMA.md`
    -   `docs/API_DOCUMENTATION.md`
    -   `docs/KNOWN_ISSUES.md`
    -   `docs/NEXT_TASKS.md`
5.  Inspect Git status and recent commits before changing files. Do not
    discard, reset, overwrite or revert user changes.
6.  Compare the existing implementation with this specification.
7.  Identify what is already complete, partially complete, missing,
    broken or inconsistent.
8.  Present a concise plan for the requested task before making
    significant changes.

**Never assume the repository is empty. Never recreate an existing
application just because a new Codex session has started.**

## Permanent project memory and continuity

Create and maintain these files in the repository:

### `AGENTS.md`

Short, durable instructions for all future coding sessions. It must tell
Codex to read this master prompt and the project memory files before
coding.

### `docs/PROJECT_STATUS.md`

Record: - Current project stage. - Completed modules. - Partially
completed modules. - Modules not started. - Current frontend and backend
status. - Database migration status. - Test status. - Deployment
status. - Last updated date.

### `docs/IMPLEMENTATION_LOG.md`

Append a dated entry after each meaningful task: - What was requested. -
Files created or changed. - Features implemented. - Database changes. -
Tests executed and results. - Problems encountered. - Remaining work.

Do not erase earlier entries.

### `docs/ARCHITECTURE_DECISIONS.md`

Record important decisions and reasons, including technology choices,
security, database structure, AI provider/model choices, invoice rules
and deployment decisions. When a decision changes, append a new decision
and explain the migration; do not silently rewrite history.

### `docs/DATABASE_SCHEMA.md`

Keep the actual database design synchronized with migrations, including
tables, columns, data types, indexes, foreign keys and relationships.

### `docs/API_DOCUMENTATION.md`

Maintain API routes, methods, authentication requirements,
request/response examples and error formats.

### `docs/KNOWN_ISSUES.md`

Record known defects, risks, temporary workarounds and unresolved
questions. Mark each issue as open, in progress or resolved.

### `docs/NEXT_TASKS.md`

Maintain the next prioritized development tasks with dependencies and
acceptance criteria.

## Rules for preserving previous development

-   Reuse existing working code wherever practical.
-   Do not replace an existing library or architecture without a clear
    technical reason.
-   Do not rename, delete or move files unnecessarily.
-   Do not overwrite user-created files or uncommitted changes.
-   Do not run destructive database commands against existing data.
-   Never use `DROP DATABASE`, destructive table recreation or reset
    commands on a real database.
-   Use versioned migrations for schema changes.
-   Back up data before any approved data migration.
-   Keep existing API contracts compatible unless a documented change is
    required.
-   If a requested change affects an earlier feature, inspect and test
    that feature.
-   Do not claim a feature is complete unless it is implemented and
    verified.
-   If a task cannot be completed, explain exactly what remains and
    update the project notes.
-   Ask before making an irreversible, destructive or externally
    billable action.

At the end of each task, update all relevant memory files. A new Codex
session must be able to continue using these files without relying on
chat history.

------------------------------------------------------------------------

# 2. PROJECT OVERVIEW

Build a complete, production-oriented, single-shop Grocery / Kirana
Store Management System with AI-powered voice billing.

The shop is GST registered and operates from one business location.
Multiple employees use the same application with different permissions.

The main differentiating feature is conversational voice invoice
creation in: - Hindi - English - Hinglish (Hindi-English mixed speech)

The system must support both manual billing and AI-assisted voice
billing. Manual billing must continue working if the internet, AI
provider or voice service is unavailable.

## Business configuration

-   Business type: Grocery / Kirana shop.
-   Deployment model: One shop, multiple users.
-   Frontend: React.js with Vite.
-   Backend: Node.js with Express.js.
-   Database: MySQL 8.x, InnoDB.
-   AI: OpenAI API, configurable through environment variables.
-   Voice: Browser audio capture and server-side transcription.
-   UI: Responsive desktop, tablet and mobile.
-   Tax: Indian GST, configured for the shop's actual registration and
    product classifications.
-   Invoice: PDF and thermal receipt printing.
-   Payments: Cash, UPI, card, bank transfer and split payments.
-   Hosting: Linux VPS, Nginx, HTTPS and PM2, or a compatible production
    platform.

Do not add multi-tenant SaaS billing, subscription plans or independent
tenant administration unless the client explicitly requests it later.

------------------------------------------------------------------------

# 3. REQUIRED TECHNOLOGY AND ENGINEERING STANDARDS

## Frontend

-   React.js.
-   Vite.
-   TypeScript preferred for a new project. If the repository already
    uses JavaScript, continue consistently unless migration is approved.
-   React Router.
-   Tailwind CSS or the existing established styling system.
-   Reusable UI components.
-   React Hook Form and schema validation where suitable.
-   TanStack Query or an established API-state approach.
-   Recharts for charts.
-   Accessible controls and keyboard-friendly POS interactions.

## Backend

-   Node.js LTS.
-   Express.js.
-   REST API.
-   Modular architecture.
-   MySQL driver or a mature ORM/query builder, chosen after inspecting
    the existing repository.
-   Server-side request validation.
-   Centralized error handling.
-   Structured logging.
-   Authentication and role-based authorization.
-   Rate limiting and secure headers.

## Database

-   MySQL 8.x.
-   InnoDB.
-   Foreign keys.
-   Appropriate indexes.
-   `DECIMAL` for money and quantities where precision matters.
-   UTC timestamps stored consistently; display local shop time.
-   Versioned migrations and safe seed scripts.
-   Never use floating-point types for financial calculations.

## Code quality

-   Keep controllers thin.
-   Put business logic in services.
-   Separate data access from business logic.
-   Use reusable validators.
-   Avoid duplicated calculations.
-   Use transactions for financial and inventory operations.
-   Add unit and integration tests.
-   Add comments for non-obvious business rules, not every line.
-   Keep secrets out of source control.
-   Use `.env.example` with placeholder values only.

If the repository already has a reasonable technology choice, preserve
it rather than migrating merely for preference.

------------------------------------------------------------------------

# 4. USER ROLES AND PERMISSIONS

Implement the following roles:

## Owner / Admin

-   Full shop access.
-   Shop profile and GST configuration.
-   Users and permissions.
-   Products, prices, purchases and inventory.
-   All invoices, returns and payments.
-   Reports and financial summaries.
-   AI configuration and usage visibility.
-   Audit history.

## Manager

-   Operational access.
-   Products and inventory as permitted.
-   Purchases and suppliers.
-   Billing and returns.
-   Customer and supplier records.
-   Operational reports.
-   No unrestricted owner/security settings.

## Cashier

-   POS billing.
-   Customer lookup and creation if permitted.
-   Invoice preview and confirmation.
-   Payment collection.
-   Receipt printing.
-   No access to sensitive reports, user administration or unrestricted
    purchase prices.

Permissions must be enforced by the backend, not only by hiding frontend
menu items. Record sensitive actions in audit logs.

------------------------------------------------------------------------

# 5. APPLICATION MODULES

Implement the following modules with functional frontend, backend,
database operations, validation and tests.

## 5.1 Authentication and users

-   Login and logout.
-   Secure password hashing.
-   Session/token handling.
-   Refresh-token strategy if JWT is used.
-   Role and permission management.
-   Password change and reset workflow.
-   Account activation/deactivation.
-   Login audit events.
-   Secure session revocation.

## 5.2 Dashboard

Display actual database-derived values: - Today's sales. - Monthly
sales. - Invoice count. - Cash, UPI and card collections. - Outstanding
customer balances. - Purchase totals. - Expenses. - Gross profit
estimate, with clearly documented cost methodology. - Inventory
valuation. - Low-stock products. - Expiring products. - Top-selling
products. - Recent invoices. - Sales trends and payment summaries.

Use date filters. Do not hardcode demo numbers in production screens.

## 5.3 Product and category management

Product fields should support: - Product name. - SKU/internal code. -
Barcode. - Category and optional brand. - Description. - HSN code. -
GST/tax category and rate configuration. - Purchase cost. - Selling
price. - MRP where applicable. - Tax-inclusive or tax-exclusive price
setting. - Base stock unit. - Reorder/minimum stock. - Product image if
needed. - Active/inactive status.

Features: - Create, view, edit and deactivate. - Search by name, SKU or
barcode. - Category and brand filters. - Bulk import/export using
validated CSV/Excel. - Duplicate barcode/SKU protection. - Product price
history where appropriate. - Product movement history.

Do not hard-delete products referenced by invoices or stock history.

## 5.4 Grocery units and conversions

Support common units: - kg, gram. - litre, millilitre. - piece. -
packet. - box. - dozen. - bottle. - other configurable units.

Use a consistent base unit for stock calculations. Store conversion
factors and validate them. Do not assume all packets or boxes have the
same contents; product-specific packaging may be required.

## 5.5 Batch and expiry management

For products where relevant: - Batch number. - Expiry date. - Purchase
cost. - Quantity received. - Remaining quantity. - Supplier reference.

Support configurable expiry alerts and near-expiry reports. Use
batch-aware stock deduction where the shop needs it, with FIFO/FEFO
policy configurable and documented.

## 5.6 Inventory

-   Opening stock.
-   Purchase inward.
-   Sales outward.
-   Sales return inward.
-   Purchase return outward if implemented.
-   Manual adjustment with reason and permission.
-   Stock transfer is not required for a single shop unless later
    requested.
-   Low-stock alerts.
-   Expiry alerts.
-   Stock valuation.
-   Stock ledger.
-   Physical stock reconciliation.

Every stock change must create an immutable inventory movement record.
Corrections should use compensating entries, not silent edits to old
movements.

## 5.7 Customer management

-   Name.
-   Mobile.
-   Email.
-   Address.
-   GSTIN where applicable.
-   Notes.
-   Purchase history.
-   Outstanding balance.
-   Customer ledger.
-   Payment history.
-   Search by name/mobile.

Allow walk-in customer billing without forcing customer registration.

## 5.8 Supplier management

-   Supplier name.
-   Contact person.
-   Mobile/email.
-   Address.
-   GSTIN.
-   Notes.
-   Purchase history.
-   Outstanding balance.
-   Supplier ledger.

## 5.9 Purchase management

-   Supplier purchase entry.
-   Supplier invoice number and date.
-   Product and batch lines.
-   Quantity and unit.
-   Purchase rate.
-   Discounts and GST.
-   Additional charges if needed.
-   Payment and outstanding balance.
-   Purchase PDF/print.
-   Stock inward after confirmed purchase.
-   Purchase cancellation/return with correct stock and ledger reversal.

## 5.10 POS and manual billing

Provide a fast POS interface: - Search products. - Barcode scanning. -
Category quick selection. - Add/remove line items. - Change quantity. -
Unit selection where valid. - Authorized price override. - Line and
invoice discount. - Customer selection. - GST breakdown. - Payment
selection. - Split payments. - Hold/resume draft bill. - Preview. -
Confirm. - Print receipt. - Download PDF. - Return/cancel with
permissions and audit trail.

Support keyboard shortcuts where useful. Keep the screen simple for a
busy grocery counter.

## 5.11 Invoice management

-   Configurable invoice numbering.
-   Financial-year sequence.
-   Invoice date.
-   Customer details snapshot.
-   Product description snapshot.
-   HSN and tax snapshot.
-   Quantity, unit and price snapshot.
-   Discount and tax breakdown.
-   Grand total and rounding.
-   Payment status.
-   Invoice status.
-   PDF and print.
-   Search and date filters.
-   Returns and cancellation.
-   Audit trail.

Never modify historical invoice prices or tax snapshots when a product
master price changes.

## 5.12 Payment management

Payment methods: - Cash. - UPI. - Card. - Bank transfer. - Other
configurable method.

Support: - Multiple payments against an invoice. - Split tender. -
Partial payment and due amount, if the owner enables credit sales. -
Payment reference. - Payment receipt. - Reconciliation report.

Do not mark an online payment successful merely because the frontend
says so. If a gateway is integrated, verify it server-side and validate
signed webhooks.

## 5.13 Expenses

-   Expense categories.
-   Description.
-   Amount.
-   Date.
-   Payment method.
-   Reference/receipt attachment if required.
-   Created-by user.
-   Reports and export.

## 5.14 Returns and cancellations

-   Full and partial sales return.
-   Reason.
-   Returned item quantities.
-   Refund or credit note/payment adjustment.
-   Stock restoration only for goods actually accepted back into
    saleable stock.
-   Original invoice reference.
-   Correct tax/ledger treatment.
-   Permission checks and audit trail.

Do not delete confirmed invoices. Use cancellation, credit-note or
reversal workflows as applicable.

## 5.15 Reports

-   Daily/weekly/monthly/yearly sales.
-   Sales by product/category.
-   Purchase report.
-   Gross margin report based on documented cost method.
-   Inventory and stock movement.
-   Low-stock and expiry reports.
-   Customer ledger.
-   Supplier ledger.
-   Payment collection.
-   Outstanding balances.
-   Expenses.
-   GST/tax summaries.
-   Returns and cancellations.

Provide date filters and CSV/Excel/PDF exports where appropriate. Ensure
report totals reconcile with source transactions.

## 5.16 Settings

-   Shop name and address.
-   State and state code.
-   GSTIN and registration details.
-   Logo.
-   Contact details.
-   Invoice prefix and numbering configuration.
-   Receipt layout.
-   Tax configuration.
-   Discount permissions.
-   Low-stock thresholds.
-   Language preferences.
-   Printer preferences.
-   Backup and operational settings.

------------------------------------------------------------------------

# 6. AI VOICE BILLING -- CORE FEATURE

This is a priority feature and must be implemented as a real workflow,
not a mock microphone button.

## 6.1 User experience

The cashier opens POS and clicks the microphone. The browser requests
microphone permission. The cashier speaks naturally in Hindi, English or
Hinglish.

Example: "Rahul Sharma ka bill banao. Do kilo basmati chawal, ek kilo
chini aur do litre refined oil add karo."

The application: 1. Records audio. 2. Sends audio securely to Node.js.
3. Transcribes speech. 4. Interprets the transcript as a structured
command. 5. Matches products and customer against MySQL. 6. Validates
units, stock, permissions and discounts. 7. Updates a server-side
invoice draft. 8. Displays a preview. 9. Reads/displays any
clarification needed. 10. Saves only after explicit human confirmation.

## 6.2 Audio capture

-   Use browser `MediaRecorder` where supported.
-   Check microphone permission and supported MIME types.
-   Show recording, processing, success and failure states.
-   Enforce configurable maximum recording length and file size.
-   Validate file type and size on the backend.
-   Use secure upload handling.
-   Delete temporary audio after processing unless retention is
    explicitly approved.
-   Never expose OpenAI API keys in browser code.

## 6.3 Speech-to-text

Use OpenAI's currently supported transcription API and model, initially
`gpt-transcribe` for recorded audio. Keep the model name configurable.
Verify current API documentation before implementation because model
names, pricing and parameters can change.

The transcription layer must: - Support Hindi and English speech. -
Handle Hinglish as well as the provider supports it. - Preserve product
names, numbers and units as accurately as possible. - Use relevant
grocery vocabulary/context if supported. - Return transcript and
processing metadata. - Handle empty, unclear, too-short and failed
recordings. - Never silently convert uncertain quantities into a
confirmed value.

## 6.4 Structured command interpretation

Use the OpenAI Responses API or the current supported
structured-output/function-calling mechanism. Keep the model
configurable.

The AI parser should return validated structured data, for example:

``` json
{
  "intent": "ADD_ITEMS",
  "language": "hi-en",
  "customer_query": "Rahul Sharma",
  "items": [
    {
      "product_query": "basmati chawal",
      "quantity": 2,
      "unit_query": "kg"
    },
    {
      "product_query": "chini",
      "quantity": 1,
      "unit_query": "kg"
    },
    {
      "product_query": "refined oil",
      "quantity": 2,
      "unit_query": "litre"
    }
  ],
  "discount_request": null,
  "payment_request": null,
  "requires_clarification": false
}
```

This is a command proposal, not an invoice. The backend must validate
it.

## 6.5 Supported voice intents

Implement a controlled command registry: - `START_DRAFT` - `ADD_ITEM` -
`REMOVE_ITEM` - `UPDATE_QUANTITY` - `SELECT_CUSTOMER` -
`APPLY_DISCOUNT` - `SET_PAYMENT` - `GET_TOTAL` - `PREVIEW_INVOICE` -
`CONFIRM_INVOICE` - `CANCEL_DRAFT` - `UNKNOWN`

Do not allow arbitrary model-generated functions, raw SQL or
unrestricted server actions.

## 6.6 Conversational draft state

Maintain a server-side draft session linked to authenticated user and
draft invoice.

Example follow-up commands: - "Chawal 3 kilo kar do." - "Ek packet namak
aur add karo." - "Oil hata do." - "Customer Amit kar do." - "Kitna total
hua?" - "Bill save kar do."

Each command must update the existing draft. Do not create a new invoice
for each voice message.

Implement: - Draft ownership. - Draft expiry/cleanup. - Draft version or
optimistic concurrency control. - Command history. - Idempotency. -
Recovery from temporary network failure. - Clear confirmation state.

## 6.7 Product matching

-   Search product master using normalized names, aliases, SKU and
    barcode.
-   Support local-language aliases where configured.
-   Return exact match, possible matches or no match.
-   Ask cashier to select when ambiguous.
-   Never create a new product automatically from voice.
-   Never invent a price, stock amount, GST rate or HSN.
-   Validate unit compatibility and conversion factors.
-   Recheck stock at confirmation time.

Consider a `product_aliases` table for Hindi, English and common spoken
product names.

## 6.8 Invoice calculation

The backend billing engine must calculate: - Quantity conversions. -
Unit price. - Line discount. - Invoice discount. - Taxable value. -
CGST/SGST/IGST where applicable. - Round-off. - Grand total. - Amount
paid and balance due.

Use decimal-safe calculations. Never accept the AI's computed totals as
authoritative.

## 6.9 Confirmation and safety

-   Always show invoice preview.
-   Require explicit cashier confirmation.
-   Enforce discount limits and permissions.
-   Revalidate product, price, tax and stock immediately before commit.
-   Use a database transaction.
-   Use idempotency keys.
-   Record who confirmed the invoice.
-   Prevent duplicate invoice creation.
-   Provide clear error and retry behaviour.

## 6.10 Voice privacy and logs

Store only necessary information: - Session ID. - User ID. - Transcript
if retention is approved. - Parsed intent and command result. -
Processing status. - Error code and timestamp.

Avoid unnecessary personal data. Do not retain raw audio by default.
Restrict access to AI logs and define a retention policy with the shop
owner.

## 6.11 AI failure fallback

If OpenAI is unavailable: - Inform the cashier. - Preserve the manual
POS. - Do not lose an existing draft. - Allow retry. - Never save an
incomplete or unverified invoice.

------------------------------------------------------------------------

# 7. GST AND INDIAN INVOICING REQUIREMENTS

The shop is GST registered. Build configurable GST support, but do not
assume one rate applies to all grocery products.

## Product tax data

Support: - HSN code. - Tax category. - Applicable GST rate. -
Exempt/nil-rated/non-GST classification where relevant. - Tax-inclusive
or tax-exclusive price. - Effective date/version for tax configuration
where practical.

## Invoice tax calculation

-   Intra-state: CGST and SGST as applicable.
-   Inter-state: IGST as applicable.
-   Correct place-of-supply and customer details when required.
-   Item-level tax breakdown.
-   Invoice-level totals.
-   Rounding rules.
-   Credit notes/returns where applicable.

Do not hardcode tax rates. The owner or authorized administrator must
configure rates based on verified product classification and current
rules.

## Invoice information

Support applicable requirements such as: - Supplier legal/trade name. -
Address. - GSTIN. - Consecutive invoice number. - Invoice date. -
Recipient details where required. - HSN. - Product description. -
Quantity and unit. - Taxable value. - Tax rate and tax amount. -
CGST/SGST/IGST breakdown. - Total value.

Have the client's CA verify the final invoice format, tax
classification, registration particulars, e-invoicing applicability and
other statutory requirements before production.

Do not claim that the application automatically files GST returns unless
a separately scoped, verified integration is implemented.

------------------------------------------------------------------------

# 8. DATABASE DESIGN

Inspect the existing database before creating migrations. Adapt names
and existing structures carefully. Do not recreate existing tables
destructively.

Recommended core tables:

## Shop and access

-   `shop_settings`
-   `users`
-   `roles`
-   `permissions`
-   `role_permissions`
-   `user_sessions` or refresh token storage if required

## Product catalogue

-   `categories`
-   `brands`
-   `units`
-   `products`
-   `product_units`
-   `product_aliases`
-   `product_barcodes`
-   `tax_categories`
-   `tax_rates`
-   `hsn_codes`

## Inventory

-   `product_batches`
-   `inventory_transactions`
-   `stock_adjustments` if separate workflow is useful

## Parties

-   `customers`
-   `suppliers`
-   `customer_ledger`
-   `supplier_ledger`

## Sales

-   `invoices`
-   `invoice_items`
-   `invoice_tax_breakdown`
-   `payments`
-   `sales_returns`
-   `sales_return_items`
-   `invoice_sequences`
-   `invoice_drafts` if drafts are persisted separately

## Purchases

-   `purchases`
-   `purchase_items`
-   `purchase_payments`
-   `purchase_returns` and items if required

## Operations

-   `expense_categories`
-   `expenses`
-   `ai_voice_sessions`
-   `ai_voice_logs`
-   `audit_logs`
-   `idempotency_keys`
-   `notification_logs` if notifications are implemented

## Important schema rules

-   Use primary and foreign keys.
-   Index barcode, SKU, product name search fields, invoice number,
    invoice date, customer mobile and transaction references.
-   Use `DECIMAL` for prices, tax and quantities.
-   Use explicit status columns and documented allowed values.
-   Use created/updated timestamps.
-   Use soft deletion only where it does not compromise accounting
    history.
-   Preserve invoice snapshots of product name, HSN, unit, rate and tax.
-   Keep stock movements immutable; correct using reversal/adjustment
    entries.
-   Store invoice and purchase numbers with appropriate uniqueness
    constraints.
-   Use a financial-year-aware invoice sequence.
-   Use database transactions for invoice confirmation, purchase
    confirmation, returns and payment operations.

Update `docs/DATABASE_SCHEMA.md` after every schema change.

------------------------------------------------------------------------

# 9. API DESIGN

Use consistent REST conventions and a consistent JSON response/error
format.

Suggested routes (adapt to existing route naming where appropriate):

## Authentication

-   `POST /api/auth/login`
-   `POST /api/auth/logout`
-   `POST /api/auth/refresh`
-   `GET /api/auth/me`

## Dashboard

-   `GET /api/dashboard/summary`
-   `GET /api/dashboard/sales-trend`

## Products

-   `GET /api/products`
-   `POST /api/products`
-   `GET /api/products/:id`
-   `PUT /api/products/:id`
-   `PATCH /api/products/:id/status`
-   `GET /api/products/barcode/:barcode`

## Inventory

-   `GET /api/inventory`
-   `GET /api/inventory/movements`
-   `POST /api/inventory/adjustments`
-   `GET /api/inventory/low-stock`
-   `GET /api/inventory/expiring`

## Customers and suppliers

-   CRUD routes for customers and suppliers.
-   Customer and supplier ledger routes.

## Purchases

-   `POST /api/purchases`
-   `GET /api/purchases`
-   `GET /api/purchases/:id`
-   Confirmation and return routes as appropriate.

## Invoices and POS

-   `POST /api/invoices/drafts`
-   `GET /api/invoices`
-   `GET /api/invoices/:id`
-   `POST /api/invoices/:id/confirm`
-   `POST /api/invoices/:id/cancel`
-   `POST /api/invoices/:id/returns`
-   `GET /api/invoices/:id/pdf`

## Payments

-   `POST /api/invoices/:id/payments`
-   `GET /api/payments`
-   Payment reversal/refund routes with authorization.

## AI voice

-   `POST /api/voice/transcribe`
-   `POST /api/voice/interpret`
-   `POST /api/voice/sessions`
-   `POST /api/voice/sessions/:id/commands`
-   `GET /api/voice/sessions/:id`
-   `POST /api/voice/sessions/:id/preview`

## Reports and settings

-   Report routes with date filters.
-   Shop settings routes.
-   GST configuration routes.
-   User/role/permission routes.

Document all routes, request validation, response examples and
permissions in `docs/API_DOCUMENTATION.md`.

------------------------------------------------------------------------

# 10. FRONTEND PAGE AND COMPONENT STRUCTURE

Recommended navigation: - Dashboard - POS Billing - AI Voice Billing -
Products - Categories - Inventory - Purchases - Customers - Suppliers -
Invoices - Returns - Payments - Expenses - Reports - GST Settings -
Users and Roles - Shop Settings

Recommended React organization:

``` text
frontend/
  src/
    app/
    assets/
    components/
      common/
      layout/
      forms/
      tables/
      pos/
      voice/
    features/
      auth/
      dashboard/
      products/
      inventory/
      customers/
      suppliers/
      purchases/
      invoices/
      payments/
      expenses/
      reports/
      gst/
      voice-ai/
      settings/
    hooks/
    services/
    store/
    utils/
    routes/
    styles/
    App.jsx or App.tsx
```

Adapt to the existing project rather than forcing a reorganization.

## POS layout

-   Product search and barcode input.
-   Category/product selection.
-   Current invoice cart.
-   Quantity/unit controls.
-   Customer selection.
-   Discount and tax summary.
-   Payment panel.
-   Confirm and print controls.
-   Large, accessible microphone button.
-   Transcript and AI status.
-   Invoice preview and clarification UI.

The manual POS must remain fully usable without AI.

------------------------------------------------------------------------

# 11. BACKEND STRUCTURE

Suggested structure:

``` text
backend/
  src/
    config/
    middleware/
    modules/
      auth/
      users/
      products/
      categories/
      units/
      inventory/
      customers/
      suppliers/
      purchases/
      invoices/
      payments/
      returns/
      expenses/
      reports/
      gst/
      voice-ai/
      settings/
    services/
    database/
      migrations/
      seeds/
    utils/
    validators/
    app.js
    server.js
```

Each module should separate routes, controller, service, repository/data
access and validation where appropriate. Do not create empty
abstractions that add complexity without value.

------------------------------------------------------------------------

# 12. INVOICE CONFIRMATION TRANSACTION

Invoice confirmation is a critical financial operation.

Implement a service that:

1.  Authenticates user and checks billing permission.
2.  Checks draft ownership and current draft status/version.
3.  Validates idempotency key.
4.  Starts a MySQL transaction.
5.  Locks relevant inventory rows/batches as required.
6.  Re-fetches products, units, prices, tax classifications and stock.
7.  Validates quantities, discounts and permissions.
8.  Recalculates all invoice amounts server-side.
9.  Allocates a unique invoice number safely.
10. Inserts invoice header and item snapshots.
11. Inserts tax breakdown.
12. Inserts payment entries.
13. Writes inventory movement records and updates stock.
14. Writes customer ledger entry if applicable.
15. Writes audit event.
16. Marks draft as confirmed.
17. Commits transaction.
18. Returns invoice details.

If any required step fails, roll back. Do not generate duplicate
invoices on retry. Test concurrent cashiers and simultaneous stock
sales.

Returns, cancellations and purchase confirmations require similarly safe
transactional workflows.

------------------------------------------------------------------------

# 13. SECURITY, PRIVACY AND RELIABILITY

Implement: - Password hashing with a suitable modern algorithm. - Secure
cookies/token handling appropriate to architecture. - Server-side
authorization on every protected route. - Request schema validation. -
SQL injection protection using parameterized queries. - XSS
protections. - CSRF protections where cookie-based authentication
requires them. - CORS allowlist. - Rate limits, especially for login and
AI endpoints. - Upload file size/type validation. - Secrets in
environment variables. - HTTPS. - Secure headers. - Audit logs. -
Database backups. - Error monitoring and structured logs. - No sensitive
data in application logs. - Restricted access to AI transcripts. -
Configurable data retention.

Never put OpenAI secret keys, database passwords or payment secrets in
React environment variables exposed to the browser.

------------------------------------------------------------------------

# 14. OPTIONAL INTEGRATIONS -- DO NOT BLOCK CORE DELIVERY

Keep these as optional, separately configurable integrations:

## WhatsApp Business Platform

-   Send invoice link/PDF where supported.
-   Send payment reminders with approved templates.
-   Respect opt-in, template and platform rules.
-   Log delivery status.
-   Do not assume a normal WhatsApp personal account can be used for
    automated business messaging.

## Razorpay or another payment gateway

-   Optional online payment collection.
-   Server-side payment order creation.
-   Signature verification.
-   Webhook verification.
-   Idempotent payment recording.
-   Never trust frontend payment-success state.

## Barcode scanner and thermal printer

-   Support keyboard-emulating USB barcode scanners.
-   Support browser print workflow for receipt printers.
-   Verify actual printer model, paper width, browser and operating
    system with the client.
-   Do not promise direct silent printing without checking
    hardware/browser constraints.

## E-invoice/e-way bill/accounting integrations

-   Treat as separate scope.
-   Confirm eligibility and provider requirements.
-   Do not claim statutory filing functionality without implementing and
    testing the actual integration.

------------------------------------------------------------------------

# 15. DEPLOYMENT AND OPERATIONS

Recommended production setup: - Ubuntu LTS VPS. - Initial sizing: 2
vCPU, 4 GB RAM, 60--80 GB SSD, subject to workload. - Nginx reverse
proxy. - Node.js LTS. - PM2 or an equivalent process manager. - MySQL
8.x with restricted network access. - HTTPS certificate. - Firewall. -
Automated backups stored off-server. - Monitoring and log rotation. -
Separate development/staging/production environment configuration.

Deployment tasks: 1. Configure domain and DNS. 2. Configure Nginx. 3.
Configure HTTPS. 4. Deploy React build. 5. Deploy Node API. 6. Configure
environment variables. 7. Run reviewed database migrations. 8. Create
restricted database user. 9. Configure PM2 startup and restart. 10.
Configure backup schedule. 11. Test backup restoration. 12. Test logs
and monitoring. 13. Test microphone permissions on the production HTTPS
domain. 14. Test invoice PDF and physical receipt printer. 15. Document
rollback and recovery procedure.

Never run destructive migrations or reset production data.

------------------------------------------------------------------------

# 16. TESTING AND ACCEPTANCE CRITERIA

Create unit, integration and end-to-end tests appropriate to the
existing stack.

Minimum acceptance checklist:

## Authentication

-   Owner, manager and cashier access works.
-   Unauthorized requests are rejected by backend.
-   Deactivated users cannot continue using protected sessions.

## Product and inventory

-   SKU and barcode uniqueness works.
-   Unit conversion is accurate.
-   Purchase increases stock correctly.
-   Sale decreases stock correctly.
-   Insufficient stock is handled safely.
-   Returns restore only eligible quantities.
-   Batch and expiry records work where enabled.

## Billing and GST

-   Manual POS works.
-   Tax calculations are verified against approved test cases.
-   Inclusive/exclusive price calculations work.
-   CGST/SGST and IGST scenarios are tested.
-   Invoice number uniqueness is enforced.
-   Historical invoice snapshots remain unchanged after product price
    updates.
-   Split payments and balances reconcile.
-   Duplicate confirmation is prevented.

## AI voice

Test commands in Hindi, English and Hinglish: - Create bill for Rahul. -
Add 2 kg rice. - Add 1 kg sugar. - Add 2 litres oil. - Change quantity
from 2 to 3 kg. - Remove an item. - Ask total. - Apply an authorized
discount. - Record a UPI payment. - Preview invoice. - Confirm
invoice. - Handle ambiguous product names. - Handle unclear audio. -
Handle no stock. - Handle API timeout. - Handle duplicate request. -
Continue manual billing after AI failure.

## Security and operations

-   API keys are not exposed.
-   Rate limits work.
-   Database backup succeeds.
-   Restore procedure is tested.
-   Audit logs record sensitive actions.
-   Production deployment uses HTTPS.
-   Logs do not expose secrets or unnecessary customer information.

Do not mark acceptance criteria complete until tests or manual
verification have been performed and results recorded.

------------------------------------------------------------------------

# 17. DEVELOPMENT PHASES AND ESTIMATES

Planning estimate for one experienced full-stack developer:
approximately 50 working days. Re-estimate after repository inspection
and client confirmation.

  Phase       Scope                                                               Estimate
  ----------- ------------------------------------------------------ ---------------------
  1           Requirements, architecture, database and UI planning                  4 days
  2           Authentication, layout, dashboard and permissions                     5 days
  3           Products, units, categories, customers and suppliers                  6 days
  4           Inventory, batches, expiry and purchases                              5 days
  5           POS, GST, invoices and payments                                       7 days
  6           AI transcription, parser, drafts and confirmation                     7 days
  7           PDF, thermal printing and reports                                     5 days
  8           Expenses, returns and audit logs                                      3 days
  9           Testing, security, deployment and training                            8 days
  **Total**                                                            **50 working days**

These are planning estimates, not guaranteed dates. Scope changes,
existing code quality, hardware compatibility and external provider
approvals can change the estimate.

------------------------------------------------------------------------

# 18. ENVIRONMENT VARIABLES

Create `.env.example` with placeholder names only. Adapt names to the
implementation.

Example:

``` env
NODE_ENV=development
PORT=5000
APP_URL=http://localhost:5173
API_URL=http://localhost:5000

DB_HOST=localhost
DB_PORT=3306
DB_NAME=grocery_shop
DB_USER=app_user
DB_PASSWORD=replace_me

AUTH_ACCESS_SECRET=replace_me
AUTH_REFRESH_SECRET=replace_me

OPENAI_API_KEY=replace_me
OPENAI_TRANSCRIPTION_MODEL=gpt-transcribe
OPENAI_TEXT_MODEL=replace_with_supported_model

UPLOAD_MAX_SIZE_MB=10
VOICE_MAX_DURATION_SECONDS=120

LOG_LEVEL=info
```

Never commit real secrets. Do not assume a model name remains available
forever; verify current official API documentation and keep model
configuration changeable.

------------------------------------------------------------------------

# 19. CLIENT INPUTS REQUIRED BEFORE PRODUCTION

Record unresolved details rather than inventing them.

Required client information: - Legal shop name and display name. - Full
shop address. - State and state code. - GSTIN and registration type. -
Logo and contact details. - Invoice sample or CA-approved format. -
Product master list with SKU/barcode. - Product units and conversion
rules. - Product HSN and verified GST classification/rates. - Opening
stock. - Supplier list. - Customer/credit policy. - Discount policy and
approval limits. - Invoice numbering preference. - Printer model and
paper width. - Computer/browser and internet setup. - Whether
batch/expiry tracking is required for all products or selected
categories. - Whether WhatsApp and online payments are in scope. - Data
backup and retention expectations.

Do not fabricate GSTIN, HSN classification, rates, prices, customer
records or supplier data. Use clearly marked sample data only in
development.

------------------------------------------------------------------------

# 20. HOW TO EXECUTE TASKS IN CODEX

When the user asks for a feature or change:

1.  Read this master prompt and current project memory.
2.  Inspect the relevant existing implementation.
3.  Identify dependencies and affected modules.
4.  Explain the planned change briefly.
5.  Implement the smallest safe coherent change.
6.  Update migrations if necessary.
7.  Add or update tests.
8.  Run relevant tests, lint and build.
9.  Inspect the final diff.
10. Update project memory files.
11. Report completed work, changed files, test results and remaining
    issues.

For a bug: - Reproduce or identify the root cause. - Inspect related
functionality. - Fix the cause rather than hiding symptoms. - Add a
regression test. - Verify no related feature was broken.

For a change request: - Preserve existing data and behaviour unless the
user explicitly approves a change. - Explain any breaking API/database
change. - Add a migration and rollback plan where possible. - Update
architecture decisions and documentation.

For incomplete or ambiguous requirements: - Make safe, reversible
assumptions only when reasonable. - Record assumptions in
`docs/KNOWN_ISSUES.md` or the decision log. - Ask one focused question
when a decision materially affects business correctness, money, tax,
security or irreversible data changes.

Do not install paid services, create accounts, purchase hosting, send
messages or incur external charges without the user's explicit approval.

------------------------------------------------------------------------

# 21. REQUIRED END-OF-TASK REPORT

After each meaningful development task, provide:

## Task summary

What was implemented or fixed.

## Files changed

List important files created, modified or deleted. Explain deletions.

## Database changes

List migrations and schema changes, or state none.

## Tests

List commands run and actual pass/fail results. Never claim tests were
run if they were not.

## Manual verification

List what was manually checked and what could not be checked.

## Outstanding work

List unresolved issues and dependencies.

## Project continuation

State the next recommended task and update: - `docs/PROJECT_STATUS.md` -
`docs/IMPLEMENTATION_LOG.md` - `docs/NEXT_TASKS.md` - Other affected
documentation.

------------------------------------------------------------------------

# 22. FIRST TASK FOR CODEX

When this file is first introduced into an existing repository:

**Do not immediately generate or overwrite the entire application.**

First perform a repository audit:

1.  Inspect all existing source code and Git status.
2.  Identify existing frontend, backend and database implementation.
3.  Identify existing features and reusable components.
4.  Identify missing modules compared with this specification.
5.  Identify bugs, incomplete work and technical risks.
6.  Create or update `AGENTS.md` and the project memory files.
7.  Produce a gap analysis table with:
    -   Module
    -   Existing status
    -   Missing work
    -   Dependencies
    -   Priority
8.  Propose a phased implementation plan based on the actual repository.
9.  Ask for approval before destructive, irreversible or externally
    billable changes.

If the repository is empty, scaffold the application in phases using
this specification.

**The objective is to build and maintain one complete, reliable grocery
shop management application---not to repeatedly regenerate a new
project.**

------------------------------------------------------------------------

# FINAL INSTRUCTION

This document is the authoritative project specification. Keep it
synchronized with approved requirement changes.

At every new session, read the project memory files and inspect the
actual code before continuing. Maintain an append-only implementation
history, preserve existing work, and never pretend to remember
development that is not documented in the repository.

Build carefully, test each phase, protect business data and deliver
working functionality rather than superficial screens.
