import 'dotenv/config'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import mysql from 'mysql2/promise'
import { registerInvoiceDraftRoutes } from '../src/modules/billing/invoiceDrafts.js'
import { registerSalesRoutes } from '../src/modules/sales/salesHistory.js'
import { registerShopInventoryRoutes } from '../src/modules/inventory/shopInventory.js'
import { authorizeApiRequest, createAuthentication } from '../src/modules/auth/auth.js'
import { registerProductRoutes } from '../src/modules/catalog/products.js'
import { registerPartyRoutes } from '../src/modules/contacts/parties.js'
import { registerPurchaseRoutes } from '../src/modules/purchases/purchases.js'
import { registerLocalVoiceInterpretRoute } from '../src/modules/voice/voiceInterpret.js'
import { registerVoiceSettings, readVoiceSettings, activeCredential } from '../src/modules/voice/voiceSettings.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const databaseName = `voice_ledger_it_${randomUUID().replaceAll('-', '')}`
if (!/^voice_ledger_it_[a-f0-9]{32}$/.test(databaseName) || ['voice_ledger', 'voice_ledger_demo'].includes(databaseName)) {
  throw new Error('Refusing to use a database name outside the isolated integration-test namespace.')
}
const baseConfig = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  waitForConnections: true,
  connectionLimit: 4,
}
const admin = mysql.createConnection(baseConfig)
let pool
let databaseCreated = false
let server
let authServer

function quoteIdentifier(value) {
  const tick = String.fromCharCode(96)
  return tick + value.replaceAll(tick, tick + tick) + tick
}

async function applySqlFile(connection, sql) {
  for (const statement of sql.split(';').map(value => value.trim()).filter(Boolean)) {
    await connection.query(statement)
  }
}

async function request(baseUrl, route, { method = 'GET', body, key, user = 'owner' } = {}) {
  const headers = { 'X-Test-User': user }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (key) headers['Idempotency-Key'] = key
  const response = await fetch(`${baseUrl}${route}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  return { response, data: await response.json() }
}

async function authRequest(baseUrl, route, { method = 'GET', body, cookie } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (cookie) headers.Cookie = cookie
  const response = await fetch(`${baseUrl}${route}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const data = await response.json()
  const setCookie = response.headers.get('set-cookie') || ''
  const match = setCookie.match(/vocal_session=([^;]+)/)
  return { response, data, cookie: match ? `vocal_session=${match[1]}` : cookie }
}

try {
  const adminConnection = await admin
  await adminConnection.query(`CREATE DATABASE ${quoteIdentifier(databaseName)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
  databaseCreated = true
  pool = mysql.createPool({ ...baseConfig, database: databaseName })

  let baseline = await readFile(path.join(root, 'sql/schema.sql'), 'utf8')
  baseline = baseline.replace(/^CREATE DATABASE IF NOT EXISTS voice_ledger[^;]*;\s*USE voice_ledger;\s*/i, '')
  if (/CREATE DATABASE|\bUSE\s+voice_ledger\b/i.test(baseline)) throw new Error('Baseline SQL did not pass the isolated-database safety check.')
  await applySqlFile(pool, baseline)

  const migrationDirectory = path.join(root, 'sql/migrations')
  const migrations = (await readdir(migrationDirectory)).filter(file => file.endsWith('.sql')).sort()
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(190) NOT NULL PRIMARY KEY,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`)
  for (const file of migrations) {
    const [applied] = await pool.execute('SELECT version FROM schema_migrations WHERE version = ?', [file])
    if (applied.length) continue
    await applySqlFile(pool, await readFile(path.join(migrationDirectory, file), 'utf8'))
    await pool.execute('INSERT INTO schema_migrations (version) VALUES (?)', [file])
  }

  const [[unit]] = await pool.execute("SELECT id FROM units WHERE code = 'kg' AND is_active = 1")
  assert.ok(unit, 'Migration 001 should provide the kg unit.')
  const bootstrapToken = `integration-bootstrap-${randomUUID()}`
  const auth = createAuthentication(pool, { bootstrapToken })
  const authApp = express()
  authApp.use(express.json())
  auth.registerRoutes(authApp)
  authApp.use((error, _req, res, _next) => res.status(500).json({ error: error.message }))
  authServer = authApp.listen(0, '127.0.0.1')
  await new Promise((resolve, reject) => {
    authServer.once('listening', resolve)
    authServer.once('error', reject)
  })
  const authUrl = `http://127.0.0.1:${authServer.address().port}`
  const authStatus = await authRequest(authUrl, '/api/auth/status')
  assert.equal(authStatus.data.setupRequired, true)
  const bootstrapped = await authRequest(authUrl, '/api/auth/bootstrap', {
    method: 'POST', body: { bootstrapToken, displayName: 'Integration Owner', email: 'it-owner@example.test', password: 'IntegrationOwner!2026' },
  })
  assert.equal(bootstrapped.response.status, 201)
  assert.ok(bootstrapped.cookie, 'Bootstrap should start an authenticated session.')
  const bootstrappedMe = await authRequest(authUrl, '/api/auth/me', { cookie: bootstrapped.cookie })
  assert.equal(bootstrappedMe.response.status, 200)
  assert.equal(bootstrappedMe.data.user.role, 'Owner/Admin')
  const ownerLogin = await authRequest(authUrl, '/api/auth/login', {
    method: 'POST', body: { email: 'it-owner@example.test', password: 'IntegrationOwner!2026' },
  })
  assert.equal(ownerLogin.response.status, 200)
  const cashierCreated = await authRequest(authUrl, '/api/auth/users', {
    method: 'POST', cookie: ownerLogin.cookie,
    body: { email: 'it-cashier@example.test', displayName: 'Integration Cashier', password: 'IntegrationCashier!2026', role: 'Cashier' },
  })
  assert.equal(cashierCreated.response.status, 201)
  const cashierLogin = await authRequest(authUrl, '/api/auth/login', {
    method: 'POST', body: { email: 'it-cashier@example.test', password: 'IntegrationCashier!2026' },
  })
  assert.equal(cashierLogin.response.status, 200)
  const secondCashierLogin = await authRequest(authUrl, '/api/auth/login', {
    method: 'POST', body: { email: 'it-cashier@example.test', password: 'IntegrationCashier!2026' },
  })
  assert.equal(secondCashierLogin.response.status, 200)
  const passwordChanged = await authRequest(authUrl, '/api/auth/password', {
    method: 'POST', cookie: cashierLogin.cookie,
    body: { currentPassword: 'IntegrationCashier!2026', newPassword: 'IntegrationCashierNew!2026' },
  })
  assert.equal(passwordChanged.response.status, 200)
  assert.equal((await authRequest(authUrl, '/api/auth/me', { cookie: cashierLogin.cookie })).response.status, 200)
  assert.equal((await authRequest(authUrl, '/api/auth/me', { cookie: secondCashierLogin.cookie })).response.status, 401)
  assert.equal((await authRequest(authUrl, '/api/auth/login', {
    method: 'POST', body: { email: 'it-cashier@example.test', password: 'IntegrationCashier!2026' },
  })).response.status, 401)
  const ownerId = Number(bootstrapped.data.user.id)
  const cashierId = Number(cashierCreated.data.id)
  const reset = await authRequest(authUrl, `/api/auth/users/${cashierId}/password`, {
    method: 'PUT', cookie: ownerLogin.cookie, body: { temporaryPassword: 'IntegrationTemporary!2026' },
  })
  assert.equal(reset.response.status, 200)
  assert.equal((await authRequest(authUrl, '/api/auth/me', { cookie: cashierLogin.cookie })).response.status, 401)
  assert.equal((await authRequest(authUrl, '/api/auth/login', {
    method: 'POST', body: { email: 'it-cashier@example.test', password: 'IntegrationCashierNew!2026' },
  })).response.status, 401)
  const temporaryLogin = await authRequest(authUrl, '/api/auth/login', {
    method: 'POST', body: { email: 'it-cashier@example.test', password: 'IntegrationTemporary!2026' },
  })
  assert.equal(temporaryLogin.response.status, 200)
  const logout = await authRequest(authUrl, '/api/auth/logout', { method: 'POST', cookie: temporaryLogin.cookie })
  assert.equal(logout.response.status, 200)
  assert.equal((await authRequest(authUrl, '/api/auth/me', { cookie: temporaryLogin.cookie })).response.status, 401)
  await new Promise(resolve => authServer.close(resolve))
  const [[ownerRow]] = await pool.execute('SELECT id FROM app_users WHERE id = ?', [ownerId])
  const [[cashierRow]] = await pool.execute('SELECT id FROM app_users WHERE id = ?', [cashierId])
  assert.ok(ownerRow && cashierRow)
  const [productResult] = await pool.execute(
    "INSERT INTO products (name, selling_price, base_unit_id) VALUES ('INTEGRATION ONLY - Rice', '2.00', ?)", [unit.id],
  )
  const productId = Number(productResult.insertId)
  const app = express()
  app.use(express.json())
  app.use((req, _res, next) => {
    const cashier = req.get('X-Test-User') === 'cashier'
    req.auth = cashier ? { id: cashierId, role: 'Cashier' } : { id: ownerId, role: req.get('X-Test-User') === 'manager' ? 'Manager' : 'Owner/Admin' }
    next()
  })
  app.use('/api', authorizeApiRequest)
  registerProductRoutes(app, pool)
  registerPartyRoutes(app, pool)
  registerInvoiceDraftRoutes(app, pool, { demoEnabled: true })
  registerSalesRoutes(app, pool, { demoEnabled: true })
  registerShopInventoryRoutes(app, pool)
  registerPurchaseRoutes(app, pool, { demoEnabled: true })
  registerLocalVoiceInterpretRoute(app, { pool })
  const testKey = async () => Buffer.alloc(32, 7)
  registerVoiceSettings(app, pool, testKey)
  app.use((error, _req, res, _next) => res.status(500).json({ error: error.message }))
  server = app.listen(0, '127.0.0.1')
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  const baseUrl = `http://127.0.0.1:${server.address().port}`

  const customerBody = { name: 'Integration Customer', mobile: '+91 90000 00001', email: 'it-customer@example.test', gstin: '', address: 'Synthetic address', notes: 'Test-only record' }
  const customer = await request(baseUrl, '/api/customers', { method: 'POST', body: customerBody })
  assert.equal(customer.response.status, 201)
  const customerId = Number(customer.data.id)
  assert.equal(customer.data.email, 'it-customer@example.test')
  const duplicateCustomerEmail = await request(baseUrl, '/api/customers', {
    method: 'POST', body: { ...customerBody, name: 'Duplicate Integration Customer' },
  })
  assert.equal(duplicateCustomerEmail.response.status, 409)
  const cashierWalkIn = await request(baseUrl, '/api/customers', {
    method: 'POST', user: 'cashier', body: { name: 'Integration Cashier Walk-in' },
  })
  assert.equal(cashierWalkIn.response.status, 201, 'Cashiers can create a customer record for billing lookup.')
  const cashierWalkInId = Number(cashierWalkIn.data.id)
  const cashierCustomerEdit = await request(baseUrl, `/api/customers/${customerId}`, {
    method: 'PUT', user: 'cashier', body: { ...customerBody, name: 'Unauthorized edit' },
  })
  assert.equal(cashierCustomerEdit.response.status, 403)
  const updatedCustomer = await request(baseUrl, `/api/customers/${customerId}`, {
    method: 'PUT', body: { ...customerBody, name: 'Updated Integration Customer', notes: 'Updated synthetic details' },
  })
  assert.equal(updatedCustomer.response.status, 200)
  assert.equal(updatedCustomer.data.name, 'Updated Integration Customer')
  assert.equal((await request(baseUrl, '/api/customers?search=90000')).data.length, 1)
  const inactiveCustomer = await request(baseUrl, `/api/customers/${customerId}/status`, {
    method: 'PATCH', body: { isActive: false },
  })
  assert.equal(inactiveCustomer.response.status, 200)
  assert.equal((await request(baseUrl, '/api/customers')).data.some(row => Number(row.id) === customerId), false)
  assert.equal((await request(baseUrl, '/api/customers?includeInactive=true')).data.some(row => Number(row.id) === customerId), true)
  assert.equal((await request(baseUrl, `/api/customers/${customerId}`, { user: 'cashier' })).response.status, 404)
  assert.equal((await request(baseUrl, '/api/customers?includeInactive=true', { user: 'cashier' })).data.some(row => Number(row.id) === customerId), false)

  const supplierBody = { name: 'Integration Supplier', contactPerson: 'Synthetic Contact', mobile: '9000000002', email: 'it-supplier@example.test', gstin: '', addressLine1: 'Synthetic Supplier Address', city: 'Test City', state: 'Test State', stateCode: '00', pincode: '000000', notes: 'Test-only supplier' }
  const supplier = await request(baseUrl, '/api/suppliers', { method: 'POST', body: supplierBody })
  assert.equal(supplier.response.status, 201)
  const supplierId = Number(supplier.data.id)
  assert.equal((await request(baseUrl, '/api/suppliers', { user: 'cashier' })).response.status, 403)
  assert.equal((await request(baseUrl, '/api/suppliers', { method: 'POST', user: 'cashier', body: { name: 'Forbidden supplier' } })).response.status, 403)
  const updatedSupplier = await request(baseUrl, `/api/suppliers/${supplierId}`, {
    method: 'PUT', body: { ...supplierBody, contactPerson: 'Updated Synthetic Contact' },
  })
  assert.equal(updatedSupplier.response.status, 200)
  assert.equal(updatedSupplier.data.contactPerson, 'Updated Synthetic Contact')
  assert.equal((await request(baseUrl, '/api/suppliers?search=9000000002')).data.length, 1)
  assert.equal((await request(baseUrl, `/api/suppliers/${supplierId}/status`, { method: 'PATCH', body: { isActive: false } })).response.status, 200)

  const category = await request(baseUrl, '/api/categories', {
    method: 'POST', body: { name: 'INTEGRATION ONLY - Dry goods' },
  })
  assert.equal(category.response.status, 201)
  const categoryId = Number(category.data.id)
  const gram = await pool.execute("SELECT id FROM units WHERE code = 'g' AND is_active = 1")
  const oatsBody = {
    name: 'INTEGRATION ONLY - Oats', sku: 'IT-OATS-001', categoryId, sellingPrice: '3.00',
    baseUnitId: Number(gram[0][0].id), reorderLevel: '0.000',
    conversions: [{ unitId: Number(unit.id), conversionToBase: '1000.000000' }],
  }
  const oats = await request(baseUrl, '/api/products', { method: 'POST', body: oatsBody })
  assert.equal(oats.response.status, 201)
  const oatsId = Number(oats.data.id)
  assert.equal(oats.data.gstRate, null, 'Product GST metadata must remain unset when no verified rate was supplied.')
  assert.equal(oats.data.conversions[0].conversionToBase, '1000.000000')
  const cashierCatalogRead = await request(baseUrl, `/api/products/${oatsId}`, { user: 'cashier' })
  assert.equal(cashierCatalogRead.response.status, 200)
  assert.equal(Object.hasOwn(cashierCatalogRead.data, 'purchaseCost'), false, 'Cashiers must not receive purchase cost.')
  const cashierCatalogWrite = await request(baseUrl, '/api/categories', {
    method: 'POST', user: 'cashier', body: { name: 'INTEGRATION ONLY - Forbidden' },
  })
  assert.equal(cashierCatalogWrite.response.status, 403)
  const cashierShopRead = await request(baseUrl, '/api/settings/shop', { user: 'cashier' })
  assert.equal(cashierShopRead.response.status, 403)
  const ownerShopRead = await request(baseUrl, '/api/settings/shop')
  assert.equal(ownerShopRead.response.status, 200)
  assert.equal(ownerShopRead.data.configured, false, 'The temporary database must keep owner business details blank.')
  const updatedOats = await request(baseUrl, `/api/products/${oatsId}`, {
    method: 'PUT', body: { ...oatsBody, sellingPrice: '3.25' },
  })
  assert.equal(updatedOats.response.status, 200)
  assert.equal(updatedOats.data.sellingPrice, '3.25')
  const deactivatedOats = await request(baseUrl, `/api/products/${oatsId}/status`, {
    method: 'PATCH', body: { isActive: false },
  })
  assert.equal(deactivatedOats.response.status, 200)
  const inactiveOats = await request(baseUrl, `/api/products/${oatsId}?includeInactive=true`)
  assert.equal(inactiveOats.response.status, 200)
  assert.equal(inactiveOats.data.isActive, false)

  const inactiveCustomerDraft = await request(baseUrl, '/api/invoices/drafts', {
    method: 'POST', body: { customerId, items: [{ productId, unitId: Number(unit.id), quantity: '1.000' }] }, key: 'integration-inactive-customer-01',
  })
  assert.equal(inactiveCustomerDraft.response.status, 400, 'Inactive customers must not be attached to a new draft.')
  const draftBody = { customerId: cashierWalkInId, items: [{ productId, unitId: Number(unit.id), quantity: '2.000' }] }
  const created = await request(baseUrl, '/api/invoices/drafts', { method: 'POST', body: draftBody, key: 'integration-draft-key-0001' })
  assert.equal(created.response.status, 201)
  assert.equal(created.data.subtotal, '4.00')
  assert.equal(created.data.total, null)
  assert.equal(created.data.customerName, 'Integration Cashier Walk-in')
  const draftId = created.data.id

  const replay = await request(baseUrl, '/api/invoices/drafts', { method: 'POST', body: draftBody, key: 'integration-draft-key-0001' })
  assert.equal(replay.response.status, 200)
  assert.equal(replay.data.id, draftId, 'A matching idempotency retry should return the same draft.')
  const conflictingReplay = await request(baseUrl, '/api/invoices/drafts', {
    method: 'POST', body: { ...draftBody, items: [{ ...draftBody.items[0], quantity: '3.000' }] }, key: 'integration-draft-key-0001',
  })
  assert.equal(conflictingReplay.response.status, 409)

  const hiddenFromCashier = await request(baseUrl, `/api/invoices/drafts/${draftId}`, { user: 'cashier' })
  assert.equal(hiddenFromCashier.response.status, 404, 'Cashiers must not read another user’s draft.')
  const updated = await request(baseUrl, `/api/invoices/drafts/${draftId}`, {
    method: 'PUT', body: { ...draftBody, expectedVersion: 1, items: [{ ...draftBody.items[0], quantity: '3.000' }] },
  })
  assert.equal(updated.response.status, 200)
  assert.equal(updated.data.version, 2)
  assert.equal(updated.data.subtotal, '6.00')
  const staleUpdate = await request(baseUrl, `/api/invoices/drafts/${draftId}`, {
    method: 'PUT', body: { ...draftBody, expectedVersion: 1 },
  })
  assert.equal(staleUpdate.response.status, 409)
  const cancelled = await request(baseUrl, `/api/invoices/drafts/${draftId}/cancel`, { method: 'POST' })
  assert.equal(cancelled.response.status, 200)
  assert.equal(cancelled.data.status, 'cancelled')

  const openingBody = { productId, unitId: Number(unit.id), quantity: '5.000', reason: 'Synthetic integration fixture' }
  const opening = await request(baseUrl, '/api/inventory/opening', { method: 'POST', body: openingBody, key: 'integration-stock-key-0001' })
  assert.equal(opening.response.status, 201)
  assert.equal(opening.data.quantityBase, '5.000000')
  const openingReplay = await request(baseUrl, '/api/inventory/opening', { method: 'POST', body: openingBody, key: 'integration-stock-key-0001' })
  assert.equal(openingReplay.response.status, 200)
  const overspend = await request(baseUrl, '/api/inventory/adjustments', {
    method: 'POST', body: { ...openingBody, quantity: '6.000', direction: 'out' }, key: 'integration-stock-key-0002',
  })
  assert.equal(overspend.response.status, 409, 'Outgoing adjustments must not make stock negative.')

  const [[counts]] = await pool.query(`
    SELECT (SELECT COUNT(*) FROM invoices) AS invoices,
           (SELECT COUNT(*) FROM inventory_movements) AS movements,
           (SELECT COUNT(*) FROM audit_events WHERE event_type IN ('http.post', 'http.put', 'http.patch')) AS businessAuditEvents,
           (SELECT COUNT(*) FROM invoice_drafts WHERE status = 'cancelled') AS cancelledDrafts
  `)
  assert.equal(Number(counts.invoices), 0, 'Draft routes must never create a final invoice.')
  assert.equal(Number(counts.movements), 1, 'Only the single opening movement should be persisted.')
  assert.equal(Number(counts.businessAuditEvents), 15, 'Only committed catalog, party, draft, and opening-stock writes should be audited.')
  assert.equal(Number(counts.cancelledDrafts), 1)

  // Two saved drafts can see the last kilo. Only one confirmation may consume it.
  const draftPath = '/api/invoices/drafts'
  const post = (path, body, key = randomUUID(), user = 'owner') =>
    request(baseUrl, draftPath + path, { method: 'POST', body, key, user })
  const regular = await post('/preview', { ...draftBody, supplyStateCode: '27' })
  assert.equal(regular.response.status, 409, 'Checkout must reject non-demo goods.')
  const [seed] = await pool.execute(
    `INSERT INTO products (name, sku, selling_price, base_unit_id, hsn_code, gst_rate, tax_inclusive)
     VALUES ('DEMO ONLY - Rice', 'DEMO-IT', 120, ?, '1006', 5, 0)`, [unit.id],
  )
  const rice = { productId: seed.insertId, unitId: unit.id, quantity: '1.000' }
  const initial = await request(baseUrl, '/api/inventory/opening', {
    method: 'POST', body: { ...rice, reason: 'DEMO ONLY - temporary test' }, key: 'demo.opening.DEMO-IT',
  })
  assert.equal(initial.response.status, 201)
  const shortage = await post('/preview', { items: [rice, rice], supplyStateCode: '27' })
  assert.equal(shortage.data.stock[0].required, '2')
  assert.equal(shortage.data.blockers.length, 1)
  assert.equal(shortage.data.previewId, null)
  const prepare = async () => {
    const { data: draft } = await post('', { items: [rice] })
    const review = { draftId: draft.id, expectedVersion: draft.version, supplyStateCode: '27' }
    const { data: preview } = await post('/preview', review)
    assert.equal(preview.confirmationReady, true)
    assert.equal(preview.bill.total, '126.00')
    const body = { ...review, previewId: preview.previewId, confirmDemo: true, paymentMethod: 'demo-cash' }
    const key = randomUUID()
    return (overrides, user) => post(`/${draft.id}/confirm`, { ...body, ...overrides }, key, user)
  }
  const first = await prepare()
  const second = await prepare()
  assert.equal((await first({}, 'cashier')).response.status, 404)
  assert.equal((await first({ expectedVersion: 2 })).response.status, 409)
  assert.equal((await first({ supplyStateCode: '29' })).response.status, 409)
  const results = await Promise.all([first(), second()])
  assert.deepEqual(results.map(result => result.response.status).sort(), [201, 409])
  const winner = results.findIndex(result => result.response.status === 201)
  const retry = await [first, second][winner]()
  assert.equal(retry.response.status, 200)
  assert.equal(retry.data.replayed, true)
  assert.deepEqual(retry.data.receipt, results[winner].data.receipt)
  const [[afterSale]] = await pool.query(`
    SELECT (SELECT COUNT(*) FROM demo_sales) AS sales,
           (SELECT COUNT(*) FROM inventory_movements WHERE movement_type = 'sale_out') AS deductions,
           (SELECT COUNT(*) FROM audit_events WHERE route_path LIKE '%/confirm') AS confirmations,
           (SELECT COUNT(*) FROM invoices) AS invoices
  `)
  assert.deepEqual([afterSale.sales, afterSale.deductions, afterSale.confirmations, afterSale.invoices].map(Number), [1, 1, 1, 0])

  const history = async (user = 'owner') => (await request(baseUrl, '/api/sales', { user })).data
  const { rows, periods } = await history()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].net, '126.00')
  assert.equal(periods.today.total, '126.00')
  const pathToSale = '/api/sales/' + rows[0].id
  assert.deepEqual(await history('cashier'), { rows: [], periods: null })
  assert.equal((await request(baseUrl, pathToSale, { user: 'cashier' })).response.status, 404)
  assert.equal((await fetch(baseUrl + pathToSale + '/pdf', { headers: { 'X-Test-User': 'cashier' } })).status, 404)
  const action = (url, body, key = randomUUID(), user = 'owner') =>
    request(baseUrl, url + '/reversals', { method: 'POST', body: { ...body, confirm: true }, key, user })
  const partial = { kind: 'return', reason: 'Return test', expectedRevision: 0,
    items: [{ lineNumber: 1, quantity: '0.400', restock: true }] }
  const cancel = { kind: 'cancel', reason: 'Cancel test', expectedRevision: 0, restockAll: true }
  const quote = await request(baseUrl, pathToSale + '/reversals/preview', { method: 'POST', body: partial })
  assert.equal(quote.data.total, '50.40')
  assert.equal((await history()).rows[0].status, 'Confirmed')
  assert.equal((await action(pathToSale, partial, randomUUID(), 'cashier')).response.status, 403)
  const keys = [randomUUID(), randomUUID()]
  const attempts = await Promise.all(keys.map(key => action(pathToSale, partial, key)))
  assert.deepEqual(attempts.map(r => r.response.status).sort(), [201, 409])
  const accepted = keys[attempts.findIndex(r => r.response.status === 201)]
  assert.equal((await action(pathToSale, partial, accepted)).data.replayed, true)
  assert.equal((await action(pathToSale, cancel, accepted)).response.status, 409)
  assert.equal((await action(pathToSale, { ...cancel, expectedRevision: 1 })).response.status, 409)
  const remaining = { ...partial, expectedRevision: 1, items: [{ lineNumber: 1, quantity: '0.601', restock: false }] }
  assert.equal((await action(pathToSale, remaining)).response.status, 409)
  remaining.items[0].quantity = '0.600'
  assert.equal((await action(pathToSale, remaining)).response.status, 201)
  const returned = (await request(baseUrl, pathToSale)).data
  assert.equal(returned.status, 'Returned')
  assert.equal(returned.net, '0.00')
  assert.equal(returned.total, '126.00')
  assert.equal(returned.items[0].remaining, '0.000')
  const pdf = await fetch(baseUrl + pathToSale + '/pdf', { headers: { 'X-Test-User': 'owner' } })
  assert.equal(pdf.headers.get('content-type'), 'application/pdf')
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-')

  const newDraft = await post('', { items: [{ ...rice, quantity: '0.400' }] })
  const review = { draftId: newDraft.data.id, expectedVersion: 1, supplyStateCode: '27' }
  const preview = await post('/preview', review)
  const secondSale = await post('/' + review.draftId + '/confirm', {
    ...review, previewId: preview.data.previewId, confirmDemo: true, paymentMethod: 'demo-cash',
  })
  assert.equal(secondSale.response.status, 201)
  const secondUrl = '/api/sales/' + (await history()).rows[0].id
  assert.equal((await action(secondUrl, { ...cancel, restockAll: false })).response.status, 400)
  assert.equal((await action(secondUrl, cancel)).response.status, 201)
  assert.equal((await action(secondUrl, cancel)).response.status, 409)
  const closed = await history()
  assert.deepEqual(closed.rows.map(row => row.status), ['Cancelled', 'Returned'])
  assert.equal(closed.periods.today.total, '0.00')
  const [[restored]] = await pool.execute(`
    SELECT SUM(IF(movement_type='sale_out', -quantity_base, quantity_base)) AS balance,
           (SELECT COUNT(*) FROM demo_sale_reversals) AS adjustments,
           (SELECT COUNT(*) FROM audit_events WHERE route_path LIKE '%/reversals') AS audits,
           (SELECT COUNT(*) FROM invoices) AS invoices
    FROM inventory_movements WHERE product_id = ?`, [seed.insertId])
  assert.equal(restored.balance, '0.400000')
  assert.deepEqual([restored.adjustments, restored.audits, restored.invoices].map(Number), [3, 3, 0])

  async function verifyVoiceAndPurchases() {
    const settingsPath = '/api/settings/voice'
    const synthetic = 'synthetic-provider-test-key'
    const settings = { provider: 'gemini', language: 'hinglish', revision: 0, keys: { gemini: synthetic } }
    const putVoice = (body, user = 'owner') => request(baseUrl, settingsPath, { method: 'PUT', body, user })
    for (const user of ['cashier', 'manager']) {
      assert.equal((await request(baseUrl, settingsPath, { user })).response.status, 403)
      assert.equal((await putVoice(settings, user)).response.status, 403)
    }
    assert.equal((await putVoice({ ...settings, keys: { gemini: null } })).response.status, 400)
    const savedVoice = await putVoice(settings)
    assert.equal(savedVoice.response.status, 200)
    assert.equal(savedVoice.data.keys.gemini, 'saved')
    assert.ok(!JSON.stringify(savedVoice.data).includes(synthetic))
    const storedVoice = await readVoiceSettings(pool)
    assert.ok(!JSON.stringify(storedVoice).includes(synthetic))
    assert.equal(await activeCredential(storedVoice, testKey), synthetic)
    assert.equal((await putVoice(settings)).response.status, 409)
    const options = await request(baseUrl, '/api/voice/options', { user: 'cashier' })
    assert.deepEqual(options.data, { provider: 'gemini', language: 'hinglish', revision: 1 })
    assert.equal((await putVoice({ ...settings, revision: 1, keys: {}, language: 'en' })).response.status, 200)
    assert.equal(await activeCredential(await readVoiceSettings(pool), testKey), synthetic)
    const cleared = await putVoice({ ...settings, provider: 'local', keys: { gemini: null }, revision: 2 })
    assert.equal(cleared.data.keys.gemini, 'missing')
    assert.equal((await readVoiceSettings(pool)).credentials.gemini, null)
    const [[audit]] = await pool.execute("SELECT COUNT(*) AS count FROM audit_events WHERE route_path = '/api/settings/voice'")
    assert.equal(Number(audit.count), 3)

    const aliasPath = '/api/inventory/' + rice.productId + '/aliases'
    const aliasInput = { method: 'PUT', body: { aliases: ['Test Chavalz', 'test chavalz'] } }
    assert.equal((await request(baseUrl, aliasPath, { ...aliasInput, user: 'cashier' })).response.status, 403)
    assert.equal((await request(baseUrl, aliasPath, { ...aliasInput, user: 'manager' })).response.status, 200)
    assert.deepEqual((await request(baseUrl, aliasPath)).data, ['test chavalz'])
    assert.equal((await request(baseUrl, '/api/inventory/' + productId + '/aliases', aliasInput)).response.status, 409)
    const interpret = transcript => request(baseUrl, '/api/voice/interpret', { method: 'POST', body: { transcript }, user: 'cashier' })
    const spoken = await interpret('2 kg test chavalz, 1 kg unknown')
    assert.equal(spoken.data.saved, false, JSON.stringify(spoken.data))
    assert.equal(spoken.data.proposal.items.length, 1)
    assert.equal(spoken.data.proposal.items[0].productMatch.id, rice.productId)
    assert.equal(spoken.data.proposal.unmatchedItems.length, 1)
    assert.equal((await interpret('remove test chavalz')).data.proposal.operation, 'remove')

    const suppliers = await request(baseUrl, '/api/suppliers', {
      method: 'POST', body: { ...supplierBody, name: 'DEMO ONLY - IT', mobile: '9000000380', email: 'demo.it@example.test' },
    })
    const purchasePath = '/api/purchases'
    const purchase = { supplierId: suppliers.data.id, invoiceNumber: 'IT-1', invoiceDate: '2026-01-01', supplyStateCode: '27',
      items: [{ ...rice, rate: '110', discount: '10' }, { ...rice, rate: '100' }], fees: '5', paid: '100' }
    const review = (path, body, user = 'manager') => request(baseUrl, path + '/preview', { user, method: 'POST', body })
    const confirm = (path, body, review, key = randomUUID()) => request(baseUrl, path, { method: 'POST', body: { ...body, review, confirm: true }, key })
    const stockNow = async () => (await request(baseUrl, '/api/inventory')).data.find(p => p.productId === rice.productId).onHandBase
    assert.equal((await request(baseUrl, purchasePath, { user: 'cashier' })).response.status, 403)
    assert.equal((await review(purchasePath, purchase, 'cashier')).response.status, 403)
    assert.equal((await review(purchasePath, { ...purchase, supplierId })).response.status, 409)
    assert.equal((await review(purchasePath, { ...purchase, invoiceDate: '2026-02-30' })).response.status, 400)
    assert.equal((await review(purchasePath, { ...purchase, paid: '999' })).response.status, 400)
    assert.equal((await review(purchasePath, { ...purchase, items: [{ ...purchase.items[0], productId }] })).response.status, 409)
    const preview = await review(purchasePath, purchase)
    assert.equal(preview.response.status, 200, JSON.stringify(preview.data))
    assert.equal(preview.data.quote.total, '215.00')
    assert.equal(preview.data.quote.due, '115.00')
    assert.equal((await confirm(purchasePath, { ...purchase, fees: 10 }, preview.data.review)).response.status, 409)
    assert.equal((await request(baseUrl, purchasePath, { method: 'POST', body: purchase, key: randomUUID() })).response.status, 400)
    assert.equal(await stockNow(), '0.400000')
    const purchaseKey = randomUUID()
    const received = await confirm(purchasePath, purchase, preview.data.review, purchaseKey)
    assert.equal(received.response.status, 201, JSON.stringify(received.data))
    assert.equal((await confirm(purchasePath, purchase, preview.data.review, purchaseKey)).data.replayed, true)
    assert.equal((await confirm(purchasePath, purchase, preview.data.review)).response.status, 409)
    assert.equal(await stockNow(), '2.400000')
    const returnPath = purchasePath + '/' + received.data.id + '/returns'
    const returnInput = { kind: 'return', reason: 'Damaged', expectedRevision: 0, items: [{ lineNumber: 1, quantity: '0.5' }] }
    const returnReview = await review(returnPath, returnInput)
    assert.equal(returnReview.data.quote.total, '52.50')
    const concurrent = await Promise.all([1, 2].map(() => confirm(returnPath, returnInput, returnReview.data.review)))
    assert.deepEqual(concurrent.map(x => x.response.status).sort(), [201, 409])
    assert.equal(await stockNow(), '1.900000')
    assert.equal((await review(returnPath, { ...returnInput, expectedRevision: 1, items: [{ lineNumber: 1, quantity: '1' }] })).response.status, 409)
    const purchaseHistory = (await request(baseUrl, purchasePath)).data.rows
    assert.equal(purchaseHistory[0].status, 'Partially returned')
    assert.equal(purchaseHistory[0].due, '62.50')
    assert.equal(purchaseHistory[0].items[0].remaining, '0.500')
    const adjustment = await request(baseUrl, '/api/inventory/adjustments', {
      method: 'POST', body: { ...rice, quantity: '1', direction: 'out', reason: 'Test insufficient stock' }, key: randomUUID(),
    })
    assert.equal(adjustment.response.status, 201)
    assert.equal((await review(returnPath, { ...returnInput, expectedRevision: 1, items: [
      { lineNumber: 1, quantity: '0.5' }, { lineNumber: 2, quantity: '0.5' },
    ] })).response.status, 409)
    const [[purchaseAudits]] = await pool.execute("SELECT COUNT(*) AS count FROM audit_events WHERE route_path LIKE '%/purchases%'")
    assert.equal(Number(purchaseAudits.count), 2)

    const secondPurchase = { ...purchase, invoiceNumber: 'IT-2' }
    const secondPreview = await review(purchasePath, secondPurchase)
    const balanceBefore = await stockNow()
    const secondReceipt = await confirm(purchasePath, secondPurchase, secondPreview.data.review)
    const cancelPath = purchasePath + '/' + secondReceipt.data.id + '/returns'
    const cancelInput = { kind: 'cancel', expectedRevision: 0, reason: 'Duplicate delivery' }
    const cancelPreview = await review(cancelPath, cancelInput)
    assert.equal(cancelPreview.data.quote.credit, '100.00')
    assert.equal(cancelPreview.data.quote.net, '0.00')
    const cancelKey = randomUUID()
    assert.equal((await confirm(cancelPath, cancelInput, cancelPreview.data.review, cancelKey)).response.status, 201)
    assert.equal((await confirm(cancelPath, cancelInput, cancelPreview.data.review, cancelKey)).data.replayed, true)
    assert.equal(await stockNow(), balanceBefore)
    assert.equal((await request(baseUrl, purchasePath)).data.rows[0].status, 'Cancelled')

    const creditDraft = await post('', { customerId: cashierWalkInId, items: [{ ...rice, quantity: '0.5' }] })
    const plan = { credit: true, parts: [{ method: 'cash', amount: '10' }, { method: 'upi', amount: '20' }] }
    const input = { draftId: creditDraft.data.id, expectedVersion: creditDraft.data.version, supplyStateCode: '27', paymentPlan: plan }
    const quoted = await post('/preview', input)
    assert.equal(quoted.data.bill.payment.balance, '33.00')
    const payload = { ...input, previewId: quoted.data.previewId, paymentMethod: 'demo-plan', confirmDemo: true }
    const path = '/' + input.draftId + '/confirm'
    assert.equal((await post(path, { ...payload, paymentPlan: { ...plan, parts: [] } })).response.status, 409)
    const confirmed = await post(path, payload)
    assert.equal(confirmed.data.receipt.payment.amount, '30.00')
    const current = (await history()).rows[0]
    assert.equal(current.due, '33.00')
    const billPath = '/api/sales/' + current.id
    const collect = (key, user = 'manager', amount = '10') => request(baseUrl, billPath + '/payments', {
      method: 'POST', key, user, body: { confirm: true, method: 'bank', amount, expectedDue: '33.00', reference: 'TEST' },
    })
    assert.equal((await collect(randomUUID(), 'cashier')).response.status, 403)
    assert.equal((await collect(randomUUID(), 'owner', '34')).response.status, 409)
    const keys = [randomUUID(), randomUUID()]
    const race = await Promise.all(keys.map(key => collect(key)))
    assert.deepEqual(race.map(r => r.response.status).sort(), [201, 409])
    assert.equal((await collect(keys[race.findIndex(r => r.response.status === 201)])).data.replayed, true)
    const detail = (await request(baseUrl, billPath)).data
    assert.equal(detail.due, '23.00')
    assert.equal(detail.payments.length, 3)
    const adjustmentInput = { ...partial, items: [{ lineNumber: 1, quantity: '0.250', restock: false }] }
    assert.equal((await action(billPath, adjustmentInput)).response.status, 409)
    assert.equal((await action(billPath, { ...adjustmentInput, expectedCollections: 1 })).response.status, 201)
    const adjusted = (await request(baseUrl, billPath)).data
    assert.equal(adjusted.due, '0.00')
    assert.equal(adjusted.refundedPayment, '8.50')
    assert.equal(adjusted.reversals[0].balanceReduction, '23.00')
    assert.equal((await history()).rows[0].refundedPayment, '8.50')
    const beforeFailedPurchase = await stockNow()
    assert.equal(beforeFailedPurchase, '0.400000', 'Collections and non-restocked returns must leave sale stock unchanged.')

    // Inject an audit failure only in this disposable database and verify rollback of both writes.
    await pool.query(`CREATE TRIGGER reject_purchase_audit BEFORE INSERT ON audit_events
      FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Test audit failure'`)
    const failedPurchase = { ...purchase, invoiceNumber: 'IT-3' }
    const failedPreview = await review(purchasePath, failedPurchase)
    assert.equal((await confirm(purchasePath, failedPurchase, failedPreview.data.review)).response.status, 500)
    assert.equal(await stockNow(), beforeFailedPurchase)
    assert.equal((await request(baseUrl, purchasePath)).data.rows.length, 2)
  }
  await verifyVoiceAndPurchases()

  await new Promise(resolve => authServer.close(resolve))
  authServer = null
  console.log('MySQL integration checks passed against a temporary isolated database.')
} finally {
  if (authServer) await new Promise(resolve => authServer.close(resolve))
  if (server) await new Promise(resolve => server.close(resolve))
  if (pool) await pool.end()
  if (databaseCreated) {
    const adminConnection = await admin
    await adminConnection.query(`DROP DATABASE ${quoteIdentifier(databaseName)}`)
    console.log('Temporary integration database removed; voice_ledger and voice_ledger_demo were not targeted.')
  }
  await (await admin).end()
}
