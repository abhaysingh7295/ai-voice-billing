import 'dotenv/config'
import mysql from 'mysql2/promise'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const databaseName = 'voice_ledger_demo'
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

const categories = [
  { name: 'DEMO ONLY - Staples' },
  { name: 'DEMO ONLY - Cooking oil' },
  { name: 'DEMO ONLY - Packaged goods' },
]
const demoProducts = [
  { sku: 'DEMO-RICE-001', name: 'DEMO ONLY - Basmati Rice', category: 'DEMO ONLY - Staples', unit: 'kg', cost: '92.00', price: '120.00', mrp: '150.00', reorder: '5.000', opening: '18.000', conversions: [{ unit: 'packet', factor: '5.000000' }] },
  { sku: 'DEMO-DAL-001', name: 'DEMO ONLY - Toor Dal', category: 'DEMO ONLY - Staples', unit: 'kg', cost: '138.00', price: '170.00', mrp: '190.00', reorder: '4.000', opening: '12.000', conversions: [] },
  { sku: 'DEMO-OIL-001', name: 'DEMO ONLY - Mustard Oil', category: 'DEMO ONLY - Cooking oil', unit: 'l', cost: '124.00', price: '155.00', mrp: '175.00', reorder: '6.000', opening: '20.000', conversions: [{ unit: 'bottle', factor: '1.000000' }] },
  { sku: 'DEMO-TEA-001', name: 'DEMO ONLY - Tea Pack', category: 'DEMO ONLY - Packaged goods', unit: 'packet', cost: '70.00', price: '100.00', mrp: '110.00', reorder: '5.000', opening: '30.000', conversions: [] },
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
         VALUES (?, ?, ?, ?, NULL, NULL, 0, ?, ?, ?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
        [product.name, product.sku, categoryIds.get(product.category), 'DEMO ONLY - Synthetic test fixture; not verified shop data.',
          product.cost, product.price, product.mrp, units.get(product.unit).id, product.reorder],
      )
      const productId = result.insertId || existing[0]?.id
      const [rows] = await pool.execute('SELECT id, name, sku, base_unit_id FROM products WHERE id = ?', [productId])
      if (!rows.length || rows[0].sku !== product.sku || !rows[0].name.startsWith('DEMO ONLY - ')) throw new Error(`Refusing to seed a product that does not carry the DEMO ONLY label (${product.sku}).`)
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

    await pool.execute('UPDATE shop_settings SET shop_name = COALESCE(shop_name, ?) WHERE id = 1', ['DEMO ONLY - NOT A REAL STORE'])

    for (const product of products) {
      const movement = {
        productId: product.id,
        type: 'opening',
        quantity: product.opening,
        unitId: product.unitId,
        conversionToBase: '1.000000',
        reason: 'DEMO ONLY - synthetic test quantity; not a verified physical count.',
        idempotencyKey: `demo.opening.${product.sku.toLowerCase()}.v1`,
      }
      await pool.execute(
        `INSERT INTO inventory_movements
         (product_id, movement_type, quantity, unit_id, unit_code_snapshot, unit_label_snapshot,
          conversion_to_base, quantity_base, reason, source_id, idempotency_key, request_hash)
         VALUES (?, 'opening', ?, ?, ?, ?, '1.000000', ?, ?, NULL, ?, ?)
         ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
        [product.id, product.opening, product.unitId, units.get(product.unit).code, units.get(product.unit).label,
          `${Number(product.opening).toFixed(6)}`, movement.reason, movement.idempotencyKey, hash(movement)],
      )
    }

    const draftId = 'de000000-0000-4000-8000-000000000001'
    const draftKey = 'demo.seed.open-draft.v1'
    const draftLines = [
      { productSku: 'DEMO-RICE-001', quantity: '1.500', total: '180.00' },
      { productSku: 'DEMO-DAL-001', quantity: '1.000', total: '170.00' },
    ]
    const draftHash = hash({ fixture: 'DEMO ONLY', lines: draftLines })
    const [priorDrafts] = await pool.execute('SELECT public_id, request_hash FROM invoice_drafts WHERE idempotency_key = ? LIMIT 1', [draftKey])
    if (priorDrafts.length && priorDrafts[0].request_hash !== draftHash) throw new Error('The reserved demo draft key is in use by different data; refusing to overwrite it.')
    if (!priorDrafts.length) {
      await pool.execute(
        'INSERT INTO invoice_drafts (public_id, idempotency_key, request_hash, customer_name_snapshot) VALUES (?, ?, ?, ?)',
        [draftId, draftKey, draftHash, 'DEMO ONLY - Walk-in customer'],
      )
      for (const [index, line] of draftLines.entries()) {
        const product = products.find(item => item.sku === line.productSku)
        const unit = units.get(product.unit)
        await pool.execute(
          `INSERT INTO invoice_draft_items
           (draft_public_id, line_number, product_id, product_name_snapshot, quantity, unit_id,
            unit_code_snapshot, unit_label_snapshot, conversion_to_base_snapshot, base_unit_price_snapshot,
            hsn_code_snapshot, gst_rate_snapshot, tax_inclusive_snapshot, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, '1.000000', ?, NULL, NULL, 0, ?)`,
          [draftId, index + 1, product.id, product.name, line.quantity, product.unitId,
            unit.code, unit.label, product.price, line.total],
        )
      }
    }

    const [[productCount]] = await pool.execute("SELECT COUNT(*) AS count FROM products WHERE sku LIKE 'DEMO-%'")
    const [[movementCount]] = await pool.execute("SELECT COUNT(*) AS count FROM inventory_movements WHERE idempotency_key LIKE 'demo.opening.%'")
    console.log(`Demo fixtures ready in ${databaseName}: ${productCount.count} labeled products, ${movementCount.count} synthetic stock movements, 1 open draft; GST and verified shop details remain unset.`)
  } finally { await pool.end() }
}

seedDemo().catch(error => {
  console.error('Demo seeding failed', { errorType: error?.name || 'Error', code: error?.code || 'unknown' })
  process.exitCode = 1
})
