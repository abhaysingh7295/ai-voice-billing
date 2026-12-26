# Database schema (current implementation)

The current database is `voice_ledger`, using MySQL/InnoDB and UTF-8. The baseline is `server/sql/schema.sql`; additive changes are applied in order by `server/src/migrate.js` and tracked in `schema_migrations`. Never reset the database to apply changes.

| Table | Current fields | Relations / indexes |
| --- | --- | --- |
| `clients` | `id`, `name`, nullable `email`, mobile, GSTIN, address, notes, active flag, created/updated timestamps | Unique email; mobile/name indexes; referenced by invoices and drafts |
| `suppliers` | `id`, name, contact person, mobile/email, address, state/code, PIN, GSTIN, notes, active flag, created/updated timestamps | Name, mobile and GSTIN indexes; deactivation preserves history |
| `invoices` | `id`, unique `invoice_number`, `client_id`, issue/due dates, status enum, decimal subtotal/tax rate/tax amount/total, notes, timestamps | FK to clients; `(status, issue_date)` index |
| `invoice_items` | `id`, `invoice_id`, description, decimal quantity/unit price/line total | FK to invoices with cascade; invoice index |
| `schema_migrations` | `version` (file name), `applied_at` | PK on version; created by migration runner |
| `units` | `id`, unique code, label, dimension, active flag, created time | Catalog units; base product unit and draft line unit references |
| `product_categories` | `id`, unique name, active flag, timestamps | Referenced by products; deactivation is non-destructive |
| `products` | `id`, name, nullable unique SKU/barcode/category, brand/description, optional HSN/GST, tax-inclusive flag, decimal purchase/selling/MRP, base unit, reorder level, active flag, timestamps | Category `ON DELETE SET NULL`; base unit FK; name/category indexes |
| `product_unit_conversions` | `id`, product, unit, decimal factor-to-base (6 places), created time | Unique per product/unit; product cascade; unit FK |
| `invoice_drafts` | UUID public ID, unique idempotency key, request SHA-256, nullable customer and name snapshot, status (`open`/`confirmed`/`cancelled`), optimistic version, nullable confirmed invoice, timestamps | Customer `ON DELETE SET NULL`; confirmed invoice unique FK `RESTRICT`; status/update index |
| `invoice_draft_items` | `id`, draft UUID, line number, product/name snapshot, decimal quantity (3 places), unit/code/label snapshot, conversion factor snapshot, base price snapshot, optional HSN/GST snapshots, tax-inclusive snapshot, decimal line total | Draft cascade; product/unit restrictive FKs; unique draft line and product index |
| `shop_settings` | singleton `id=1`, nullable shop/legal name, address lines, city, state, state code, PIN, GSTIN, registration type (`regular`/`composition`), timestamps | Check constraint enforces the single-shop row; migration seeds one empty configuration row only |
| `inventory_movements` | `id`, product, movement type, entered quantity and unit snapshots, conversion factor, positive quantity in base unit, mandatory reason, optional source id, unique idempotency key and request hash, created time | Product/unit `ON DELETE RESTRICT`; product/date and type/date indexes; ledger entries are append-only through API (no update/delete routes) |
| `demo_sales` | Auto-increment ID, unique draft UUID, confirming user, unique idempotency key, SHA-256 request hash, JSON receipt, creation timestamp | Restrictive draft and user FKs, creation time index |
| `demo_sale_reversals` | Sale and actor IDs, revision, kind, reason, refund, cumulative refunded total, resulting status, JSON details, unique idempotency key, request hash and timestamp | Unique sale/revision pair, restrictive sale and actor FKs |
| `app_users` | `id`, unique normalized email, display name, scrypt password hash, role (`Owner/Admin`/`Manager`/`Cashier`), active flag, timestamps | Role/active index; passwords are never returned from the API |
| `user_sessions` | SHA-256 hash of opaque session token, user, expiry, revoked time, created time | User FK with cascade; user/expiry index; raw session token is only sent as an HttpOnly cookie |
| `audit_events` | nullable actor, event type, HTTP method/path/status, created time | Actor FK `ON DELETE SET NULL`; actor/time and event/time indexes; append-only through API surface |

Migrations: the runner creates `schema_migrations`; migrations 001–003 add catalog, drafts, shop settings, and inventory; `004_auth_sessions_audit.sql` adds users, sessions, audit events, and nullable draft creator/updater references. Existing drafts remain unowned (`NULL`) and are preserved. Current business and successful authentication mutation audit rows are inserted in the same transaction as their state changes; rejected bootstrap/login events are awaited separately, and audit storage failures are surfaced to the caller. Open drafts store line snapshots. Demo tax previews are transient until confirmation. Real tax rules, payments and final invoice snapshots remain pending.
# Catalog migration 001

`server/sql/migrations/001_product_catalog.sql` adds `schema_migrations`, `units`, `product_categories`, `products`, and `product_unit_conversions`. Products refer to a base unit; conversions are product-specific because pack sizes vary by product. Monetary and tax fields use DECIMAL and remain nullable where business policy is unknown. The migration seeds only common unit definitions, uses idempotent inserts, and does not modify or remove baseline invoice tables/data. Run with `npm run db:migrate` from the repository root after configuring the server database environment.


## Baseline legacy tables

`server/sql/schema.sql` is the non-destructive initial schema for `clients`, `invoices`, and `invoice_items`. It uses `CREATE TABLE IF NOT EXISTS`; it must not be used to replace an existing database. Versioned migration files add later tables and columns.

Migration `005_customer_supplier_records.sql` adds contact fields and a non-destructive active flag to existing `clients`, preserving invoice foreign keys and existing rows, and creates `suppliers`. It was applied to the configured local database on 2026-12-18. GSTIN is shape-checked only; registration and tax facts are not verified.

## Migration 006 for local demo receipts

`006_demo_sales.sql` adds one table without changing existing records. A confirmed demo draft increments its version, sets `confirmed_at` and leaves `confirmed_invoice_id` null. Join `demo_sales.draft_public_id` to `invoice_drafts.public_id`. The displayed number (e.g. `DEMO-000001`) derives from the sale ID and links to `inventory_movements.source_id` on each `sale_out`. The JSON snapshot includes the sample shop, customer name, destination, item quantities, prices, taxes, totals and simulated cash details. The server derives history from these snapshots. To disable checkout, turn off `DEMO_CHECKOUT_ENABLED` and restart the API. Preserve the records and migration.

## Migration 007 for sales adjustments

`007_demo_sale_reversals.sql` adds an append-only table. Each entry preserves quantities by original line, amounts, tax allocations and restocking decisions. Saleable goods generate `sale_return_in` movements referencing the bill number. The original confirmed draft, receipt and legacy invoices stay intact. The latest revision determines current status and cumulative refunds. To suspend demo sales and reversals, disable `DEMO_CHECKOUT_ENABLED` and restart the API. Preserve existing tables and migration records.

## Migrations 008 and 009

- `008_product_voice_aliases.sql` creates `product_voice_aliases`. The primary key is a lowercased, space-normalized phrase of up to 100 characters with binary comparison. Each row references a product. Only an explicit manager or owner update replaces that product’s aliases.
- `009_demo_purchases.sql` creates `demo_purchases` with a supplier, invoice date, unique invoice number per supplier, actor and immutable JSON snapshot. `demo_purchase_returns` stores a purchased invoice reference, actor, revision and adjustment snapshot. The revision is unique per purchase. Both tables track creation time, a unique request key and a request hash.
- Confirmations append `purchase_in` and reversals append `purchase_return_out` to the existing inventory ledger. The source identifies the purchase and, where applicable, revision. Money uses paise, quantities use thousandths and base stock uses millionths. Batch references are descriptive only. No stock or purchases are seeded by these migrations.

## Migration 010 for simulated payments

`010_demo_sale_collections.sql` adds `demo_sale_collections` for later payments. Each row references a demo sale and actor, and stores method, decimal amount, optional reference, UTC time, unique retry key and request hash. The initial split is part of the immutable `demo_sales.receipt.payment` snapshot. Older receipts without parts are read as cash. No backfill is required.

## 011_voice_settings.sql

The single row in `voice_settings` (id 1) stores provider, language_code, revision and credentials. Revision zero uses startup defaults. Each owner save locks the row, checks the revision and commits the increment with a mutation audit. Credential entries contain authenticated ciphertext or null to suppress a server environment key. Missing entries permit environment fallback. Back up the separate server key file securely.
