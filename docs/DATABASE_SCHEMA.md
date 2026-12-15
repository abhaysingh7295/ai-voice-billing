# Database schema (current implementation)

The current database is `voice_ledger`, using MySQL/InnoDB and UTF-8. The baseline is `server/sql/schema.sql`; additive changes are applied in order by `server/src/migrate.js` and tracked in `schema_migrations`. Never reset the database to apply changes.

| Table | Current fields | Relations / indexes |
| --- | --- | --- |
| `clients` | `id`, `name`, nullable `email`, `created_at` | Unique email; referenced by invoices |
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
| `app_users` | `id`, unique normalized email, display name, scrypt password hash, role (`Owner/Admin`/`Manager`/`Cashier`), active flag, timestamps | Role/active index; passwords are never returned from the API |
| `user_sessions` | SHA-256 hash of opaque session token, user, expiry, revoked time, created time | User FK with cascade; user/expiry index; raw session token is only sent as an HttpOnly cookie |
| `audit_events` | nullable actor, event type, HTTP method/path/status, created time | Actor FK `ON DELETE SET NULL`; actor/time and event/time indexes; append-only through API surface |

Migrations: the runner creates `schema_migrations`; migrations 001–003 add catalog, drafts, shop settings, and inventory; `004_auth_sessions_audit.sql` adds users, sessions, audit events, and nullable draft creator/updater references. Existing drafts remain unowned (`NULL`) and are preserved. Current business and successful authentication mutation audit rows are inserted in the same transaction as their state changes; rejected bootstrap/login events are awaited separately, and audit storage failures are surfaced to the caller. Tax amount/total remain uncalculated for draft previews. GST calculation/effective-date rules, inventory sale integration, payments, and GST-complete confirmed invoice snapshots are not implemented. Existing live shop details and opening stock were not inferred or seeded.
# Catalog migration 001

`server/sql/migrations/001_product_catalog.sql` adds `schema_migrations`, `units`, `product_categories`, `products`, and `product_unit_conversions`. Products refer to a base unit; conversions are product-specific because pack sizes vary by product. Monetary and tax fields use DECIMAL and remain nullable where business policy is unknown. The migration seeds only common unit definitions, uses idempotent inserts, and does not modify or remove baseline invoice tables/data. Run with `npm run db:migrate` from the repository root after configuring the server database environment.


## Baseline legacy tables

`server/sql/schema.sql` is the non-destructive initial schema for `clients`, `invoices`, and `invoice_items`. It uses `CREATE TABLE IF NOT EXISTS`; it must not be used to replace an existing database. Versioned migration files add later tables and columns.
