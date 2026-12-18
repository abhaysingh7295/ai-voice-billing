import 'dotenv/config'
import mysql from 'mysql2/promise'
import { createHash, randomBytes, randomUUID, scryptSync } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const databaseName = process.env.SEED_DATABASE_NAME || 'voice_ledger_demo'
if (!['voice_ledger_demo', 'voice_ledger'].includes(databaseName)) {
  throw new Error('Seeder target must be voice_ledger_demo or voice_ledger.')
}
if (databaseName === 'voice_ledger' && process.env.ALLOW_MAIN_DATABASE_SEED !== 'true') {
  throw new Error('Seeding voice_ledger requires ALLOW_MAIN_DATABASE_SEED=true.')
}
const here = path.dirname(fileURLToPath(import.meta.url))
const migrationsPath = path.join(here, '../sql/schema.sql')
const baseConfig = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  waitForConnections: true,
  connectionLimit: 4,
}
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const quote = value => `\`${String(value).replaceAll('`', '``')}\``
const hashDemoPassword = password => {
  const salt = randomBytes(16)
  const key = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 })
  return `scrypt$32768$8$1$${salt.toString('hex')}$${key.toString('hex')}`
}

const categories = [
  { name: 'DEMO ONLY - Staples' },
  { name: 'DEMO ONLY - Cooking oil' },
  { name: 'DEMO ONLY - Packaged goods' },
  { name: 'DEMO ONLY - Validation samples' },
]
const demoProducts = [
  { sku: 'DEMO-RICE-001', name: 'DEMO ONLY - Basmati Rice', category: 'DEMO ONLY - Staples', unit: 'kg', cost: '92.00', price: '120.00', mrp: '150.00', reorder: '5.000', opening: '18.000', hsn: '1006', gst: '5.00', conversions: [{ unit: 'packet', factor: '5.000000' }] },
  { sku: 'DEMO-DAL-001', name: 'DEMO ONLY - Toor Dal', category: 'DEMO ONLY - Staples', unit: 'kg', cost: '138.00', price: '170.00', mrp: '190.00', reorder: '4.000', opening: '12.000', hsn: '0713', gst: '5.00', conversions: [] },
  { sku: 'DEMO-OIL-001', name: 'DEMO ONLY - Mustard Oil', category: 'DEMO ONLY - Cooking oil', unit: 'l', cost: '124.00', price: '155.00', mrp: '175.00', reorder: '6.000', opening: '20.000', hsn: '1507', gst: '5.00', conversions: [{ unit: 'bottle', factor: '1.000000' }] },
  { sku: 'DEMO-TEA-001', name: 'DEMO ONLY - Tea Pack', category: 'DEMO ONLY - Packaged goods', unit: 'packet', cost: '70.00', price: '100.00', mrp: '110.00', reorder: '5.000', opening: '30.000', hsn: '0902', gst: '5.00', conversions: [] },
  { sku: 'DEMO-INACTIVE-001', name: 'DEMO ONLY - Inactive Test Product', category: 'DEMO ONLY - Validation samples', unit: 'piece', cost: '10.00', price: '15.00', mrp: '20.00', reorder: '0.000', opening: null, hsn: null, gst: null, conversions: [], active: false },
]

const demoCustomers = [
  { name: 'DEMO ONLY - Regular Customer', email: 'demo.customer@example.test', mobile: '9000000001', notes: 'DEMO ONLY - Synthetic customer record for POS selection.', active: true },
  { name: 'DEMO ONLY - Inactive Customer', email: 'demo.inactive.customer@example.test', mobile: '9000000002', notes: 'DEMO ONLY - Inactive record; should not be selectable for new drafts.', active: false },
]
const demoSuppliers = [
  { name: 'DEMO ONLY - Sample Grains Supplier', contactPerson: 'DEMO ONLY - Test Contact', mobile: '9000000011', email: 'demo.grains.supplier@example.test', addressLine1: 'DEMO ONLY - 10 Sample Lane', city: 'Demo City', state: 'Demo State', stateCode: '00', pincode: '000000', notes: 'DEMO ONLY - Synthetic supplier record; not a real business.' },
  { name: 'DEMO ONLY - Sample Packaging Supplier', contactPerson: 'DEMO ONLY - Test Contact', mobile: '9000000012', email: 'demo.packaging.supplier@example.test', addressLine1: 'DEMO ONLY - 20 Sample Lane', city: 'Demo City', state: 'Demo State', stateCode: '00', pincode: '000000', notes: 'DEMO ONLY - Synthetic supplier record; not a real business.' },
]
const demoAdjustments = [
  { sku: 'DEMO-RICE-001', quantity: '14.000', direction: 'out', reason: 'DEMO ONLY - leaves rice below reorder level for low-stock testing.' },
  { sku: 'DEMO-DAL-001', quantity: '12.000', direction: 'out', reason: 'DEMO ONLY - brings dal to zero for negative-stock rejection testing.' },
  { sku: 'DEMO-OIL-001', quantity: '2.000', direction: 'in', reason: 'DEMO ONLY - sample positive adjustment for movement history testing.' },
]

const demoAccounts = [
  { email: 'demo.owner@example.test', displayName: 'DEMO ONLY - Owner', role: 'Owner/Admin', password: 'DemoOwner123!' },
  { email: 'demo.manager@example.test', displayName: 'DEMO ONLY - Manager', role: 'Manager', password: 'DemoManager123!' },
  { email: 'demo.cashier@example.test', displayName: 'DEMO ONLY - Cashier', role: 'Cashier', password: 'DemoCashier123!' },
]

async function seedDemo() {
  const server = mysql.createPool({ ...baseConfig, connectionLimit: 1 })
  try {
    await server.query(`CREATE DATABASE IF NOT EXISTS ${quote(databaseName)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
  } finally { await server.end() }

  const pool = mysql.createPool({ ...baseConfig, database: databaseName })
  try {
    const baseline = await readFile(migrationsPath, 'utf8')
    const baselineTables = baseline.replace(/^CREATE DATABASE IF NOT EXISTS voice_ledger[\s\S]*?;\s*USE voice_ledger;\s*/m, '')
    for (const statement of baselineTables.split(';').map(value => value.trim()).filter(Boolean)) await pool.query(statement)

    execFileSync(process.execPath, [path.join(here, 'migrate.js')], {
      cwd: path.join(here, '..'),
      stdio: 'inherit',
      env: { ...process.env, DB_NAME: databaseName },
    })

    const categoryIds = new Map()
    for (const category of categories) {
      const [result] = await pool.execute(
        'INSERT INTO product_categories (name) VALUES (?) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)',
        [category.name],
      )
      categoryIds.set(category.name, result.insertId)
    }
    const [unitRows] = await pool.execute('SELECT id, code, label FROM units WHERE is_active = 1')
    const units = new Map(unitRows.map(unit => [unit.code, unit]))
    for (const code of new Set(demoProducts.flatMap(product => [product.unit, ...product.conversions.map(conversion => conversion.unit)]))) {
      if (!units.has(code)) throw new Error(`Required active unit '${code}' is missing from migration 001.`)
    }

    const products = []
    for (const product of demoProducts) {
      const [existing] = await pool.execute('SELECT id, name FROM products WHERE sku = ? LIMIT 1', [product.sku])
      if (existing.length && !existing[0].name.startsWith('DEMO ONLY - ')) throw new Error(`Refusing to use non-demo product with reserved demo SKU ${product.sku}.`)
      const [result] = await pool.execute(
        `INSERT INTO products
         (name, sku, category_id, description, hsn_code, gst_rate, tax_inclusive, purchase_cost,
          selling_price, mrp, base_unit_id, reorder_level, is_active)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
        [product.name, product.sku, categoryIds.get(product.category), 'DEMO ONLY - Synthetic test fixture; not verified shop data.',
          product.hsn, product.gst, product.cost, product.price, product.mrp, units.get(product.unit).id, product.reorder, product.active === false ? 0 : 1],
      )
      const productId = result.insertId || existing[0]?.id
      const [rows] = await pool.execute('SELECT id, name, sku, base_unit_id FROM products WHERE id = ?', [productId])
      if (!rows.length || rows[0].sku !== product.sku || !rows[0].name.startsWith('DEMO ONLY - ')) throw new Error(`Refusing to seed a product that does not carry the DEMO ONLY label (${product.sku}).`)
      await pool.execute('UPDATE products SET is_active = ? WHERE id = ?', [product.active === false ? 0 : 1, productId])
      const fixture = { ...product, id: Number(rows[0].id), unitId: Number(rows[0].base_unit_id) }
      products.push(fixture)
      for (const conversion of product.conversions) {
        await pool.execute(
          `INSERT INTO product_unit_conversions (product_id, unit_id, conversion_to_base) VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE conversion_to_base = VALUES(conversion_to_base)`,
          [fixture.id, units.get(conversion.unit).id, conversion.factor],
        )
      }
    }

    for (const fixture of products) {
      if (!fixture.opening) continue
      const unit = units.get(fixture.unit)
      const idempotencyKey = `demo.opening.${fixture.sku}`
      const quantity = fixture.opening
      const quantityBase = `${quantity.split('.')[0]}.${(quantity.split('.')[1] || '').padEnd(6, '0')}`
      const movementRequest = { productId: fixture.id, unitId: fixture.unitId, quantity, quantityBase, conversionToBase: '1.000000' }
      const requestHash = hash(movementRequest)
      const [existing] = await pool.execute(
        'SELECT id, product_id AS productId, request_hash AS requestHash FROM inventory_movements WHERE idempotency_key = ?',
        [idempotencyKey],
      )
      if (existing.length) {
        if (Number(existing[0].productId) !== fixture.id || existing[0].requestHash !== requestHash) {
          throw new Error(`Existing demo opening movement ${idempotencyKey} does not match its fixture.`)
        }
        continue
      }
      const [[history]] = await pool.execute('SELECT COUNT(*) AS count FROM inventory_movements WHERE product_id = ?', [fixture.id])
      if (Number(history.count)) {
        console.log(`Skipped synthetic opening quantity for ${fixture.sku}; the product already has inventory history.`)
        continue
      }
      await pool.execute(
        `INSERT INTO inventory_movements
         (product_id, movement_type, quantity, unit_id, unit_code_snapshot, unit_label_snapshot,
          conversion_to_base, quantity_base, reason, source_id, idempotency_key, request_hash)
         VALUES (?, 'opening', ?, ?, ?, ?, '1.000000', ?, ?, NULL, ?, ?)`,
        [fixture.id, quantity, fixture.unitId, unit.code, unit.label, quantityBase,
          'DEMO ONLY - synthetic sample quantity; not a physical count.', idempotencyKey, requestHash],
      )
    }

    for (const adjustment of demoAdjustments) {
      const fixture = products.find(product => product.sku === adjustment.sku)
      const unit = units.get(fixture.unit)
      const movementType = adjustment.direction === 'in' ? 'adjustment_in' : 'adjustment_out'
      const idempotencyKey = `demo.adjust.${adjustment.direction}.${adjustment.sku}`
      const movementInput = { productId: fixture.id, unitId: fixture.unitId, quantity: adjustment.quantity, reason: adjustment.reason, direction: adjustment.direction }
      const requestHash = hash({ ...movementInput, type: 'adjustment' })
      const [existing] = await pool.execute(
        'SELECT id, product_id AS productId, request_hash AS requestHash FROM inventory_movements WHERE idempotency_key = ?', [idempotencyKey],
      )
      if (existing.length) {
        if (Number(existing[0].productId) !== fixture.id || existing[0].requestHash !== requestHash) throw new Error(`Existing demo adjustment ${idempotencyKey} does not match its fixture.`)
        continue
      }
      if (adjustment.direction === 'out') {
        const [[balance]] = await pool.execute(
          `SELECT COALESCE(SUM(CASE movement_type
             WHEN 'opening' THEN quantity_base WHEN 'purchase_in' THEN quantity_base WHEN 'sale_return_in' THEN quantity_base WHEN 'adjustment_in' THEN quantity_base
             WHEN 'sale_out' THEN -quantity_base WHEN 'purchase_return_out' THEN -quantity_base WHEN 'adjustment_out' THEN -quantity_base ELSE 0 END), 0) AS onHand
           FROM inventory_movements WHERE product_id = ?`, [fixture.id],
        )
        const available = BigInt(String(balance.onHand).replace('.', '').padEnd(7, '0'))
        const requested = BigInt(adjustment.quantity.replace('.', '').padEnd(7, '0'))
        if (available < requested) {
          console.log(`Skipped ${idempotencyKey}; existing demo stock is below the synthetic adjustment quantity.`)
          continue
        }
      }
      const quantityBase = `${adjustment.quantity.split('.')[0]}.${(adjustment.quantity.split('.')[1] || '').padEnd(6, '0')}`
      await pool.execute(
        `INSERT INTO inventory_movements
         (product_id, movement_type, quantity, unit_id, unit_code_snapshot, unit_label_snapshot,
          conversion_to_base, quantity_base, reason, source_id, idempotency_key, request_hash)
         VALUES (?, ?, ?, ?, ?, ?, '1.000000', ?, ?, NULL, ?, ?)`,
        [fixture.id, movementType, adjustment.quantity, fixture.unitId, unit.code, unit.label,
          quantityBase, adjustment.reason, idempotencyKey, requestHash],
      )
    }

    if (databaseName === 'voice_ledger_demo') {
      await pool.execute(
        `UPDATE shop_settings SET
         shop_name = 'DEMO ONLY - Future Grocery', address_line1 = 'Demo Market Road 101', address_line2 = 'Not a real business address',
         city = 'Mumbai', state = 'Maharashtra', state_code = '27', pincode = '400001',
         gstin = '27DEMOO1234F1Z5', gst_registration_type = 'regular' WHERE id = 1`,
      )
    } else {
      console.log('Skipped fictional demo shop/GST settings in the main database.')
    }

    for (const account of demoAccounts) {
      await pool.execute(
        `INSERT INTO app_users (email, display_name, password_hash, role, is_active)
         VALUES (?, ?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
        [account.email, account.displayName, hashDemoPassword(account.password), account.role],
      )
    }

    const demoCustomerIds = new Map()
    for (const customer of demoCustomers) {
      await pool.execute(
        `INSERT INTO clients (name, email, mobile, notes, is_active)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
        [customer.name, customer.email, customer.mobile, customer.notes, customer.active ? 1 : 0],
      )
      const [[row]] = await pool.execute('SELECT id, name FROM clients WHERE email = ? LIMIT 1', [customer.email])
      if (!row || !row.name.startsWith('DEMO ONLY - ')) throw new Error(`Refusing to use non-demo customer email ${customer.email}.`)
      demoCustomerIds.set(customer.email, Number(row.id))
    }

    for (const supplier of demoSuppliers) {
      const [[existingSupplier]] = await pool.execute('SELECT id, name FROM suppliers WHERE email = ? LIMIT 1', [supplier.email])
      if (existingSupplier) {
        if (!existingSupplier.name.startsWith('DEMO ONLY - ')) throw new Error(`Refusing to use non-demo supplier email ${supplier.email}.`)
        continue
      }
      await pool.execute(
        `INSERT INTO suppliers (name, contact_person, mobile, email, address_line1, city, state, state_code, pincode, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [supplier.name, supplier.contactPerson, supplier.mobile, supplier.email, supplier.addressLine1, supplier.city,
          supplier.state, supplier.stateCode, supplier.pincode, supplier.notes],
      )
    }

    const rice = products.find(product => product.sku === 'DEMO-RICE-001')
    const riceUnit = units.get(rice.unit)
    const draftIdempotencyKey = 'demo.open.draft.v1'
    const draftInput = { customerId: null, customerName: 'DEMO ONLY - Walk-in', items: [{ productId: rice.id, unitId: rice.unitId, quantity: '2.000' }] }
    const draftRequestHash = hash(draftInput)
    const [existingDrafts] = await pool.execute(
      'SELECT public_id AS id, request_hash AS requestHash FROM invoice_drafts WHERE idempotency_key = ?', [draftIdempotencyKey],
    )
    if (existingDrafts.length && existingDrafts[0].requestHash !== draftRequestHash) {
      throw new Error('Existing demo draft key does not match the synthetic draft fixture.')
    }
    if (!existingDrafts.length) {
      const [[demoOwner]] = await pool.execute('SELECT id FROM app_users WHERE email = ? LIMIT 1', ['demo.owner@example.test'])
      const draftId = randomUUID()
      await pool.execute(
        `INSERT INTO invoice_drafts
         (public_id, idempotency_key, request_hash, customer_id, customer_name_snapshot, created_by, updated_by)
         VALUES (?, ?, ?, NULL, ?, ?, ?)`,
        [draftId, draftIdempotencyKey, draftRequestHash, draftInput.customerName, demoOwner.id, demoOwner.id],
      )
      await pool.execute(
        `INSERT INTO invoice_draft_items
         (draft_public_id, line_number, product_id, product_name_snapshot, quantity, unit_id,
          unit_code_snapshot, unit_label_snapshot, conversion_to_base_snapshot, base_unit_price_snapshot,
          hsn_code_snapshot, gst_rate_snapshot, tax_inclusive_snapshot, line_total)
         VALUES (?, 1, ?, ?, '2.000', ?, ?, ?, '1.000000', ?, ?, ?, 0, ?)`,
        [draftId, rice.id, rice.name, rice.unitId, riceUnit.code, riceUnit.label,
          rice.price, rice.hsn, rice.gst, (Number(rice.price) * 2).toFixed(2)],
      )
    }

    const dal = products.find(product => product.sku === 'DEMO-DAL-001')
    const oil = products.find(product => product.sku === 'DEMO-OIL-001')
    const multiItems = [rice, oil, dal].map(product => ({ product, quantity: '1.000' }))
    const customerId = demoCustomerIds.get('demo.customer@example.test')
    const multiDraftKey = 'demo.open.draft.customer-multi.v1'
    const multiDraftInput = {
      customerId, customerName: null,
      items: multiItems.map(({ product, quantity }) => ({ productId: product.id, unitId: product.unitId, quantity })),
    }
    const multiDraftHash = hash(multiDraftInput)
    const [existingMultiDrafts] = await pool.execute(
      'SELECT public_id AS id, request_hash AS requestHash FROM invoice_drafts WHERE idempotency_key = ?', [multiDraftKey],
    )
    if (existingMultiDrafts.length && existingMultiDrafts[0].requestHash !== multiDraftHash) {
      throw new Error('Existing customer multi-item demo draft key does not match its fixture.')
    }
    if (!existingMultiDrafts.length) {
      const [[demoOwner]] = await pool.execute('SELECT id FROM app_users WHERE email = ? LIMIT 1', ['demo.owner@example.test'])
      const connection = await pool.getConnection()
      const draftId = randomUUID()
      try {
        await connection.beginTransaction()
        await connection.execute(
          `INSERT INTO invoice_drafts
           (public_id, idempotency_key, request_hash, customer_id, customer_name_snapshot, created_by, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [draftId, multiDraftKey, multiDraftHash, customerId, 'DEMO ONLY - Regular Customer', demoOwner.id, demoOwner.id],
        )
        for (const [index, { product, quantity }] of multiItems.entries()) {
          const unit = units.get(product.unit)
          await connection.execute(
            `INSERT INTO invoice_draft_items
             (draft_public_id, line_number, product_id, product_name_snapshot, quantity, unit_id,
              unit_code_snapshot, unit_label_snapshot, conversion_to_base_snapshot, base_unit_price_snapshot,
              hsn_code_snapshot, gst_rate_snapshot, tax_inclusive_snapshot, line_total)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, '1.000000', ?, ?, ?, 0, ?)` ,
            [draftId, index + 1, product.id, product.name, quantity, product.unitId, unit.code, unit.label,
              product.price, product.hsn, product.gst, (Number(product.price) * Number(quantity)).toFixed(2)],
          )
        }
        await connection.commit()
      } catch (error) {
        await connection.rollback().catch(() => {})
        throw error
      } finally { connection.release() }
    }

    const [[productCount]] = await pool.execute("SELECT COUNT(*) AS count FROM products WHERE sku LIKE 'DEMO-%'")
    const [[movementCount]] = await pool.execute("SELECT COUNT(*) AS count FROM inventory_movements WHERE idempotency_key LIKE 'demo.%'")
    const [[accountCount]] = await pool.execute("SELECT COUNT(*) AS count FROM app_users WHERE email LIKE 'demo.%@example.test'")
    const [[customerCount]] = await pool.execute("SELECT COUNT(*) AS count FROM clients WHERE email LIKE 'demo.%@example.test'")
    const [[supplierCount]] = await pool.execute("SELECT COUNT(*) AS count FROM suppliers WHERE email LIKE 'demo.%@example.test'")
    const [[draftCount]] = await pool.execute("SELECT COUNT(*) AS count FROM invoice_drafts WHERE idempotency_key LIKE 'demo.%' AND status = 'open'")
    console.log(`Demo fixtures ready in ${databaseName}: ${productCount.count} labeled products, ${movementCount.count} synthetic stock movements, ${customerCount.count} demo customers, ${supplierCount.count} demo suppliers, ${accountCount.count} demo accounts, ${draftCount.count} demo open drafts.`)
    console.log('Inventory test states: Rice is intended below reorder level; Dal is intended at zero stock; Oil has a positive adjustment. Try an adjustment-out greater than the Dal balance; it should be rejected without recording negative stock.')
    console.log('The initial fixtures include a walk-in and a 3-item demo customer draft. Reruns preserve edits, closed drafts and stock movements. Create a new draft in POS Billing to repeat checkout.')
    console.log('Demo login accounts: owner=demo.owner@example.test, manager=demo.manager@example.test, cashier=demo.cashier@example.test; passwords are DemoOwner123!, DemoManager123!, and DemoCashier123!.')
  } finally { await pool.end() }
}

seedDemo().catch(error => {
  console.error('Demo seeding failed', { errorType: error?.name || 'Error', code: error?.code || 'unknown' })
  process.exitCode = 1
})
