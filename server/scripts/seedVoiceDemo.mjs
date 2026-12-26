import 'dotenv/config'
import { pool } from '../src/database/db.js'
import { withTransaction } from '../src/database/transaction.js'
import { requestHash } from '../src/shared/requestHash.js'

// Synthetic fixtures for a Hindi checkout rehearsal. Never edit existing stock or prices.
const fixtures = [
  ['SUGAR', 'Sugar', 'Staples', 'kg', 45],
  ['PLAIN-RICE', 'Rice', 'Staples', 'kg', 55],
  ['ATTA', 'Atta', 'Staples', 'kg', 42],
  ['COCONUT', 'Coconut Oil', 'Cooking oil', 'bottle', 120],
  ['BISCUIT', 'Biscuit', 'Packaged goods', 'packet', 20],
  ['SALT', 'Salt', 'Packaged goods', 'packet', 25],
]

async function seed(db) {
  const [[dal]] = await db.execute("SELECT id FROM products WHERE sku = 'DEMO-DAL-001' AND name = 'DEMO ONLY - Toor Dal' AND is_active = 1 FOR UPDATE")
  if (!dal) throw new Error('The existing Toor Dal demo product is required.')
  const [[alias]] = await db.execute("SELECT product_id FROM product_voice_aliases WHERE phrase = 'dal' FOR UPDATE")
  if (alias && alias.product_id !== dal.id) throw new Error('The dal alias is already assigned.')
  if (!alias) await db.execute("INSERT INTO product_voice_aliases (phrase, product_id) VALUES ('dal', ?)", [dal.id])
  let added = 0
  for (const [suffix, label, category, code, price] of fixtures) {
    const sku = `DEMO-${suffix}-001`
    const name = 'DEMO ONLY - ' + label
    const [[existing]] = await db.execute('SELECT name FROM products WHERE sku = ? FOR UPDATE', [sku])
    if (existing && existing.name !== name) throw new Error('Reserved SKU already in use.')
    if (existing) continue
    const [[unit]] = await db.execute('SELECT id, label FROM units WHERE code = ? AND is_active = 1', [code])
    const [[group]] = await db.execute('SELECT id FROM product_categories WHERE name = ?', ['DEMO ONLY - ' + category])
    if (!unit || !group) throw new Error('Demo categories and active units are required.')
    const [product] = await db.execute(
      `INSERT INTO products (name, sku, category_id, description, hsn_code, gst_rate, tax_inclusive,
        selling_price, base_unit_id, reorder_level, is_active)
       VALUES (?, ?, ?, 'DEMO ONLY - synthetic voice test, including fictional tax data', '0000', 0, 0, ?, ?, 5, 1)`,
      [name, sku, group.id, price, unit.id])
    const movement = { productId: product.insertId, unitId: unit.id, quantity: '50.000', quantityBase: '50.000000', conversionToBase: '1.000000' }
    await db.execute(
      `INSERT INTO inventory_movements (product_id, movement_type, quantity, unit_id, unit_code_snapshot,
        unit_label_snapshot, conversion_to_base, quantity_base, reason, idempotency_key, request_hash)
       VALUES (?, 'opening', 50, ?, ?, ?, 1, 50, 'DEMO ONLY - synthetic voice test stock', ?, ?)`,
      [product.insertId, unit.id, code, unit.label, 'demo.opening.' + sku, requestHash(movement)])
    added++
  }
  return added
}

try {
  const { DB_HOST, DB_NAME, ALLOW_MAIN_DATABASE_SEED, NODE_ENV } = process.env
  if (!['localhost', '127.0.0.1', '::1'].includes(DB_HOST) || NODE_ENV === 'production' ||
      !(DB_NAME === 'voice_ledger_demo' || (DB_NAME === 'voice_ledger' && ALLOW_MAIN_DATABASE_SEED === 'true'))) {
    throw new Error('Only local demo databases with explicit main database opt-in are allowed.')
  }
  console.log('Added demo products:', await withTransaction(pool, seed))
} catch (error) {
  console.error('Voice fixture setup failed.', error.code || error.message)
  process.exitCode = 1
} finally { await pool.end() }
