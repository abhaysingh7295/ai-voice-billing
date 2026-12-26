# Grocery Shop Management & Voice Billing

This single-shop grocery app uses React/Vite, Node.js/Express and MySQL. It supports role-based access, catalog and contact records, an inventory ledger, shop settings, POS drafts and read-only voice proposals. Local demo checkout adds sample GST, stock checks and simulated payment receipts. Real invoicing and payment collection are disabled.

## Code map and local checks

The project uses JavaScript, React and Node.js with Express 4. Start with [the Express app](server/src/app.js) for HTTP behavior and [the React app](client/src/App.jsx) for screen selection.

| Change | Location |
| --- | --- |
| Server startup and environment | `server/src/index.js` |
| Express middleware and route registration | `server/src/app.js` and `server/src/middleware/` |
| Feature routes, validation and services | `server/src/modules/<feature>/` |
| Connection pool and transaction helper | `server/src/database/` |
| Mutation auditing and request hashes | `server/src/shared/` |
| React pages, feature components and hooks | `client/src/features/<feature>/` |
| Sidebar and shared browser utilities | `client/src/layout/` and `client/src/shared/` |

To follow a feature end to end, start at [PurchasesPage](client/src/features/purchases/PurchasesPage.jsx), then read its [routes](server/src/modules/purchases/purchases.js) and [service](server/src/modules/purchases/purchaseService.js). Put reusable rules in the service. Keep HTTP parsing and status codes in the route. Register new protected routes in `createApp` and define role access in `modules/auth/auth.js`. The API enforces permissions independently of the sidebar.

Run `npm test` from the repository root for both test suites, `npm run test:mysql` for the disposable database suite and `npm run build` for the client bundle. Use the configured local MariaDB port. This workstation uses port 3306. Clear any old PowerShell override with `$env:DB_PORT = $null` before running `npm.cmd run dev`.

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
- The owner selects Local speech, OpenAI, Google Gemini or Sarvam AI under Shop Settings. Every voice proposal requires human review.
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

Install the server dependencies and apply migrations through 011 and seed the local fixtures once. Set `DEMO_CHECKOUT_ENABLED=true` in the private `server/.env` and restart the API. The switch defaults to off and works only in development/test with a loopback database named `voice_ledger` or `voice_ledger_demo`. For the main local app open `http://127.0.0.1:5173`. Sign in as the demo owner to see all drafts.

1. In **POS Billing**, add 1 kg of demo Basmati Rice. The original sample price of ₹120 plus ₹3 CGST and ₹3 SGST gives ₹126. Selecting Karnataka changes the split to ₹6 IGST. Removing the only line resets the subtotal to zero.
2. Add demo Toor Dal with zero on hand. The preview still shows the total and explains the shortage. Confirmation stays disabled. Remove the unavailable item or reduce the requested quantity to an available amount.
3. With at least one in-stock line, choose **Save draft** or **Save changes**. Review the refreshed preview. Choose **Confirm demo bill** only to deduct demo stock and save a simulated receipt. Choose **Start another draft** and open **Recent demo bills** to view it again.

### Test a payment

- In POS Billing, add a product. Cash defaults to the total. Select **Split payment**, reduce the first amount and enter the remainder in the second line. Select cash, UPI, card or bank transfer. Use fictional references only.
- An owner can choose an existing customer and tick **Approve unpaid balance** to leave a debt. Remove all payment lines for full credit. Walk-ins, managers and cashiers require payment in full.
- Payment selections are local until explicit bill confirmation. Saving a draft alone records no payment. Reopening a draft defaults to cash.
- Under **Sales History**, filter by **Balance due**. Owners and managers can open a bill, enter a payment, review and confirm. Returns reduce debt before simulating any refund. The receipt, PDF and CSV show the updated amounts. No real money moves.

A receipt preserves the customer name if supplied. Use a walk-in or fictional customer for testing. The sample shop is in Maharashtra. The demo makes no changes to the real shop profile, payment accounts or invoice archive.

## Try a voice command

1. Open **POS Billing** and use the green **Voice proposal** microphone button. Allow microphone access, say “One litre mustard oil and two packets tea” once, then click **Listening…** to stop.
2. Check the **Voice transcript**. You can change it to `1 litre mustard oil, 2 packets tea` and click **Interpret grocery command**. On any editable POS draft, **Type command** also accepts pasted text without recording.
3. Check every proposed line. The local parser suggests litres for “leeta” and packets of tea for “pekati” when no product follows. If repeated lines appear, use **Remove** on any extras. For suggested corrections or repeats, check the review box after making changes. **Skipped products** lists words without a unique catalog match. You can continue with matched items, edit the transcript or explicitly select a suggested product. If nothing matches, draft preparation stays disabled.
4. Choose **Add to POS draft**. It appends matched lines to the current editable bill. Check totals and stock before saving. Confirmation remains a separate action.
5. Try `set mustard oil to 3 litres`, `mustard oil ki quantity teen litre kar do`, `remove tea` or `चाय हटाओ`. Apply each change separately. Edits require one matching line. If a product repeats or you need to change its unit, edit the line manually.

## Voice Provider Configuration

Sign in as Owner/Admin and open **Shop Settings → Voice proposal settings** on localhost or over HTTPS. Select the service and default language. Local speech needs no key. For a cloud service, use **Get key**, enter the key and click **Save voice settings**. Saving checks configuration only. Test with a short, non-sensitive recording in POS Billing. Cloud audio goes to the selected service and may incur charges. Failed requests fall back to local speech recognition when available.

Cashiers can change language per recording. Hindi and English each use a single local pass. With the optional Hindi model, Auto keeps Hindi quantity and unit commands and otherwise tries Whisper. Select Hindi for Hindi speech or English for English speech to avoid extra passes. Hinglish compares both. Review the transcript and matched products before applying a proposal. Unmatched products are skipped. Saving or confirming a bill is a separate action.

Keep a private backup of `server/.env.voice-key` separate from database backups. This file is generated on first key entry and is needed to decrypt stored credentials. The API process must have write access then. Leave fields empty to retain keys. Removing a key also disables its environment fallback without editing `server/.env`. Switch to Local speech before removing the active cloud key or choose another configured provider in the same save.

## Inventory and demo purchases

Owners and managers can open **Inventory**, filter low stock, select a product to see movements or record a correction, and save comma-separated pronunciations under **Voice aliases**. Only approved names should be saved.

In **Purchases**, choose a demo supplier, a unique invoice reference and a seeded product. Enter the quantity, unit and price before GST. Check the conversion beside the selected unit. Purchases use the current product settings. Rerunning the demo seed can overwrite custom unit conversions. **Preview purchase** checks sample tax, fees and amount due without writing. **Confirm and receive stock** records an invoice and increases stock. In history, use **Return goods or cancel** to review a reasoned reversal. A return keeps extra charges. A full cancellation before any return reverses them. Return quantities cannot exceed the original remainder or on-hand stock. All amounts, credits and payments here are simulations.

## Sales History

Open **Sales History** to see confirmed demo bills, including bills created before migration 007. Owners and managers can select a period or filter by customer, bill number, date range or status, then export all matching rows as CSV. The three summaries show net sales after refunds by original bill date in India. Weeks begin on Monday. **Legacy archive** retains read-only access to earlier invoices. Cashiers can view and print bills from their own drafts.

- Click a bill number to see its products, GST, simulated payment and refund history. **Print** opens the browser print dialog. **Download PDF** generates an A4 demo receipt locally.
- An owner or manager can choose **Return items**. Enter quantities in the original units, leaving other lines blank. Tick **Restock** only for saleable goods received back. Enter the reason, click **Review refund**, check the amount and select **Confirm return**. Further returns can cover remaining quantities.
- **Cancel bill** reverses a whole bill without prior returns. Confirm all goods can go back into stock, give a reason, review and confirm. Use returns for damaged goods. Both actions preserve the original receipt. Refunds are simulated.


## Hindi counter rehearsal

After the regular demo setup, run `npm --prefix server run db:seed:voice` against a local demo database selected with DB_NAME. The main voice_ledger database requires ALLOW_MAIN_DATABASE_SEED=true. This adds six DEMO ONLY products with fictional prices, tax data and opening stock and maps dal to demo Toor Dal. Existing SKUs are skipped. Use Hindi and explicitly say bottle or packet to reduce manual unit choices.

## Optional local Hindi model

Run `python server/scripts/setupHindiVoice.py` from the repository root with Python 3.12 and internet access, then restart the Node server. The installer verifies the Hindi model archive, creates an isolated environment and installs Vosk in ignored `server/.voice-hi/`. Keep the API workspace private. Once installed, Hindi recognition needs no cloud key. Select Local speech and Hindi. The review shows Vosk Hindi when used. Without the installation, the app uses Whisper. Confirm all quantities and check salt spelling suggestions.
