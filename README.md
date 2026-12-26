# Grocery Shop Management & Voice Billing

This single-shop grocery app uses React/Vite, Node.js/Express and MySQL. It supports role-based access, catalog and contact records, an inventory ledger, shop settings, POS drafts and read-only voice proposals. Local demo checkout adds sample GST, stock checks and simulated cash receipts. Real invoicing and payment collection are disabled.

## Features at a glance

| Area | Scope |
| --- | --- |
| Authentication | Owner/Admin, Manager and Cashier roles with audited account and session actions |
| Catalog and inventory | Products, customer/supplier records, inventory ledger and stock checks |
| POS and checkout | Editable drafts, GST simulations, demo receipts, history, returns and refunds |
| Voice input | Local Whisper transcription, catalog-backed interpretation and human-reviewed proposals |
| Reporting | Demo receipt PDF/print and CSV sales history; historical archive is read-only |

**Project status:** development / local demonstration only. Real invoicing, live payments, verified tax rules and production deployment are not complete.

## Architecture

- `client/` — React and Vite user interface; development port 5173 with an `/api` proxy.
- `server/` — Node.js and Express API; default port 4000, MySQL storage, voice provider and PDF generation.
- `server/sql/` — baseline schema and additive database migrations.
- `docs/` — API documentation, known issues and development roadmap.

The voice workflow is audio → transcription → catalog-backed proposal → human review → editable POS draft. Saving a draft does not confirm a sale or deduct stock. Only explicit confirmation of eligible demo bills posts simulated checkout movements.

## Requirements

- Node.js 20+
- MySQL 8 with the baseline schema applied

Use a compatible local Node.js runtime with npm and a disposable local MySQL instance. A compatible Node.js 20.19.5 runtime was used during project development; newer runtime compatibility has not been established here. The first local Whisper run may require network access to download the model. Do not open the development servers to the public internet.

## Local setup

Use an isolated development machine and an empty/disposable local database. Do not connect to a customer database or import real shop records.

1. Clone the repository, then install the root, client and server dependencies:

   ```sh
   git clone https://github.com/abhaysingh7295/ai-voice-billing.git
   cd ai-voice-billing
   npm run install:all
   ```

2. Copy `server/.env.example` to `server/.env` (on Windows, use your preferred file manager or shell copy command). Set local MySQL connection variables (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`), use `voice_ledger` for the baseline schema, and set `AUTH_BOOTSTRAP_TOKEN` to a unique, long random private secret. Keep the `.env` file private. Leave demo checkout and optional external OpenAI settings disabled unless explicitly needed.
3. Apply `server/sql/schema.sql` to a local MySQL instance using your MySQL client. For an isolated local instance, `npm --prefix server run db:setup:local` is also available; this helper reads connection settings from the invoking shell environment rather than `server/.env` and uses the schema's `voice_ledger` database. Verify the instance before running it. Never drop or reset an existing database.
4. Apply the additive migrations, and start the client and API:

   ```sh
   npm run db:migrate
   npm run dev
   ```

5. Open `http://localhost:5173`. The API listens on port 4000 by default and exposes `http://localhost:4000/api/health`. Keep this instance on a trusted local machine/network; the development server is not intended for public access.
6. On first load, create the Owner/Admin account with the private setup token and a password of at least 12 characters. The bootstrap endpoint disables itself after the first account exists. Owner/Admin users can create Manager and Cashier accounts in Users & roles.

Authentication uses opaque 8-hour server-side sessions in HttpOnly, SameSite=Lax cookies. Production automatically marks cookies Secure. Configure `AUTH_ALLOWED_ORIGINS` for the exact UI origin(s); its development example must not be reused unchanged for a different deployment. The first account setup secret is accepted only while the user table is empty.

For local development, the API defaults to origins on ports 5173 (`localhost` and `127.0.0.1`). If you open the UI on another port, add that exact origin to `AUTH_ALLOWED_ORIGINS` in `server/.env` and restart the API; for example, port 5174 requires both `http://localhost:5174` and/or `http://127.0.0.1:5174`, matching the address in your browser.

## Build and verify

From the repository root:

```sh
npm test
npm run build
```

The root test script runs the server's Node.js tests; the build runs the Vite production build. `npm --prefix server run test:mysql` is an optional database-backed integration suite; use a separate local test configuration with permission to create and remove its temporary test database. Never run this against production. See [known issues](docs/KNOWN_ISSUES.md) for live microphone and browser-validation limitations. These commands were checked against the repository scripts; this documentation update did not run them or assert a fresh passing result.

## Important safeguards and limits

- Product/catalog and inventory writes require Owner/Admin or Manager; shop profile writes require Owner/Admin. Cashiers can create and access their own POS drafts; Owner/Admin and Manager can access all drafts, including older unowned drafts.
- Successful authenticated API mutations and authentication events are recorded in `audit_events`. Audit insertion is transactionally coupled to implemented auth and business mutation routes; rejected auth attempts await audit persistence. Live database/browser validation and remaining production-grade review are still required.
- Local voice recognition uses the server's Whisper model. The optional OpenAI provider needs separate transcription and interpretation opt-ins and server-side credentials. Voice proposals always require human review.
- Only an explicit confirmation of a saved demo draft deducts demo stock. Voice review, previews and draft saves leave stock alone. Never issue real invoices using sample tax data.
- Shop details and real product tax classifications must come from verified owner/CA information. The explicitly gated main-database demo seed adds only synthetic rows labelled `DEMO ONLY`; its sample quantities are not physical counts and must not be used for real billing.
- The historical invoice archive is read-only. The old invoice schema has no currency field, so verify its currency before using displayed INR amounts for accounting.

See `docs/NEXT_TASKS.md`, `docs/KNOWN_ISSUES.md`, and `docs/API_DOCUMENTATION.md` for current scope and limitations.

## Local demo data and checkout

`npm run db:seed:demo` defaults to a separate `voice_ledger_demo` database. To seed the local main `voice_ledger` database, explicitly set `SEED_DATABASE_NAME=voice_ledger` and `ALLOW_MAIN_DATABASE_SEED=true`. Main-database seeding adds/reuses five `DEMO ONLY` products, four demo categories, three demo role accounts, seven synthetic inventory movements, two demo customers, two demo suppliers, and two open drafts. It skips fictional shop/GST settings and creates no final invoices. All fixture values are synthetic and for UI/testing only. Existing unrelated rows are preserved, and conflicting reserved demo keys abort the run.

To import owner-verified business details and actual products/counts, copy `server/business-data.seed.example.json` to the ignored `server/business-data.seed.json`, fill it from verified records, and leave unverified GST/HSN values null. Physical opening counts need a dated count, unit, and counter name. The importer only fills blank shop fields, inserts new products or reuses exact matches, refuses conflicting product/profile data, and writes an audit event in the same transaction. Run from the repository root after applying migrations:

```powershell
$env:SEED_DATABASE_NAME = 'voice_ledger'
$env:CONFIRM_VERIFIED_BUSINESS_SEED = 'APPLY_TO_LOCAL_VOICE_LEDGER'
$env:BUSINESS_SEED_FILE = 'business-data.seed.json'
npm.cmd --prefix server run db:seed:business
```

This command is gated to the local `voice_ledger` database. Do not set tax fields from assumptions; HSN/GST values require CA/owner verification. The importer does not create invoices, payments, or customer/supplier records.

To run a separate demo API in one terminal:

```powershell
$env:DB_NAME = 'voice_ledger_demo'
$env:DEMO_CHECKOUT_ENABLED = 'true'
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

The fixtures include inactive records, low-stock rice, zero-stock dal and in-stock oil. Only the separate `voice_ledger_demo` seed installs a fictional shop profile. Stop the separate demo terminal processes when finished.

### Try POS Billing

Install the server dependencies and apply migrations through 007 and seed the local fixtures once. Set `DEMO_CHECKOUT_ENABLED=true` in the private `server/.env` and restart the API. The switch defaults to off and works only in development/test with a loopback database named `voice_ledger` or `voice_ledger_demo`. For the main local app open `http://127.0.0.1:5173`. Sign in as the demo owner to see all drafts.

1. In **POS Billing**, add 1 kg of demo Basmati Rice. The original sample price of ₹120 plus ₹3 CGST and ₹3 SGST gives ₹126. Selecting Karnataka changes the split to ₹6 IGST. Removing the only line resets the subtotal to zero.
2. Add demo Toor Dal with zero on hand. The preview still shows the total and explains the shortage. Confirmation stays disabled. Remove the unavailable item or reduce the requested quantity to an available amount.
3. With at least one in-stock line, choose **Save draft** or **Save changes**. Review the refreshed preview. Choose **Confirm demo bill** only to deduct demo stock and save a simulated cash receipt. Choose **Start another draft** and open **Recent demo bills** to view it again.

A receipt preserves the customer name if supplied. Use a walk-in or fictional customer for testing. The sample shop is in Maharashtra. The demo makes no changes to the real shop profile, payment accounts or invoice archive.

## Try a voice command

1. Open **POS Billing** and use the green **Voice proposal** microphone button. Allow microphone access, say “One litre mustard oil and two packets tea” once, then click **Listening…** to stop.
2. Check the **Voice transcript**. You can change it to `1 litre mustard oil, 2 packets tea` and click **Interpret grocery command**. On an empty POS screen, **Type command** also accepts pasted text without recording.
3. Check every proposed line. The local parser suggests litres for “leeta” and packets of tea for “pekati” when no product follows. If repeated lines appear, use **Remove** on any extras. For suggested corrections or repeats, check the review box after making changes. **Skipped products** lists words without a unique catalog match. You can continue with matched items, edit the transcript or explicitly select a suggested product. If nothing matches, draft preparation stays disabled.
4. Choose **Prepare draft in POS**. This opens an unsaved draft. Check totals and stock before saving. Demo confirmation is a separate action.

## Voice Provider Configuration

- Voice uses `VOICE_PROVIDER=local` by default. Whisper runs locally through `@huggingface/transformers`; transcript interpretation uses the local catalog and strict proposal validation. OpenAI remains optional and interpretation never confirms an invoice.

## Sales History

Open **Sales History** to see confirmed demo bills, including bills created before migration 007. Owners and managers can select a period or filter by customer, bill number, date range or status, then export all matching rows as CSV. The three summaries show net sales after refunds by original bill date in India. Weeks begin on Monday. **Legacy archive** retains read-only access to earlier invoices. Cashiers can view and print bills from their own drafts.

- Click a bill number to see its products, GST, simulated cash payment and refund history. **Print** opens the browser print dialog. **Download PDF** generates an A4 demo receipt locally.
- An owner or manager can choose **Return items**. Enter quantities in the original units, leaving other lines blank. Tick **Restock** only for saleable goods received back. Enter the reason, click **Review refund**, check the amount and select **Confirm return**. Further returns can cover remaining quantities.
- **Cancel bill** reverses a whole bill without prior returns. Confirm all goods can go back into stock, give a reason, review and confirm. Use returns for damaged goods. Both actions preserve the original receipt. Refunds are simulated.

