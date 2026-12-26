import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { registerShopInventoryRoutes, shopSettingsComplete, validateShopSettings } from '../src/modules/inventory/shopInventory.js'

test('validates shop GST fields without inventing values or rates', () => {
  const empty = validateShopSettings({})
  assert.equal(empty.gstin, null)
  assert.equal(shopSettingsComplete(empty), false)
  const configured = validateShopSettings({
    shopName: 'Local Grocery', addressLine1: '1 Market Road', city: 'Pune', state: 'Maharashtra',
    stateCode: '27', gstin: '27ABCDE1234F1Z5', gstRegistrationType: 'regular',
  })
  assert.equal(shopSettingsComplete(configured), true)
  assert.throws(() => validateShopSettings({ stateCode: '2X' }), /exactly 2 digits/)
  assert.throws(() => validateShopSettings({ stateCode: '27', gstin: '29ABCDE1234F1Z5' }), /prefix must match/)
  assert.throws(() => validateShopSettings({ gstRegistrationType: 'unknown' }), /must be regular or composition/)
})

test('records an idempotent opening movement using product-specific conversion and no edits', async t => {
  let savedIdempotency = null
  let savedHash = null
  const movementValues = []
  const movement = {
    id: 1, productId: 4, movementType: 'opening', quantity: '250.000', unitCode: 'g', unitLabel: 'Gram',
    conversionToBase: '0.001000', quantityBase: '0.250000', reason: 'Opening physical count',
  }
  const pool = {
    execute: async (sql, values = []) => {
      if (sql.includes('WHERE idempotency_key')) return savedIdempotency ? [[{ id: 1, requestHash: savedHash }]] : [[]]
      if (sql.includes('WHERE id = ?')) return [[movement]]
      throw new Error(`Unexpected pool query: ${sql}`)
    },
    getConnection: async () => ({
      beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {},
      execute: async (sql, values = []) => {
        if (sql.includes('FROM products')) return [[{ id: 4, baseUnitId: 10, baseUnitCode: 'kg', baseUnitLabel: 'Kilogram' }]]
        if (sql.includes('FROM product_unit_conversions')) return [[{ factor: '0.001000', unitId: 11, unitCode: 'g', unitLabel: 'Gram' }]]
        if (sql.includes('idempotency_key = ? FOR UPDATE')) return [[]]
        if (sql.includes('COUNT(*)')) return [[{ count: 0 }]]
        if (sql.includes('INSERT INTO inventory_movements')) {
          movementValues.push(values)
          savedIdempotency = values[9]
          savedHash = values[10]
          return [{ insertId: 1 }]
        }
        if (sql.includes('INSERT INTO audit_events')) return [{ affectedRows: 1 }]
        throw new Error(`Unexpected connection query: ${sql}`)
      },
    }),
  }
  const app = express().use(express.json())
  registerShopInventoryRoutes(app, pool)
  const server = app.listen(0)
  t.after(() => server.close())
  const url = `http://127.0.0.1:${server.address().port}/api/inventory/opening`
  const init = { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'opening-test-0001' }, body: JSON.stringify({ productId: 4, unitId: 11, quantity: '250', reason: 'Opening physical count' }) }
  const created = await fetch(url, init)
  const first = await created.json()
  assert.equal(created.status, 201)
  assert.equal(first.quantityBase, '0.250000')
  assert.equal(movementValues.length, 1)
  const replay = await fetch(url, init)
  assert.equal(replay.status, 200)
  assert.equal(movementValues.length, 1)
})

test('rejects outgoing adjustment that would make inventory negative', async t => {
  let inserted = false
  const pool = {
    execute: async sql => {
      if (sql.includes('WHERE idempotency_key')) return [[]]
      throw new Error(`Unexpected pool query: ${sql}`)
    },
    getConnection: async () => ({
      beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {},
      execute: async sql => {
        if (sql.includes('FROM products')) return [[{ id: 4, baseUnitId: 10, baseUnitCode: 'kg', baseUnitLabel: 'Kilogram' }]]
        if (sql.includes('idempotency_key = ? FOR UPDATE')) return [[]]
        if (sql.includes('COUNT(*)')) return [[{ count: 1 }]]
        if (sql.includes('COALESCE(SUM(CASE movement_type')) return [[{ onHand: '1.500000' }]]
        if (sql.includes('INSERT INTO inventory_movements')) { inserted = true; return [{ insertId: 2 }] }
        throw new Error(`Unexpected connection query: ${sql}`)
      },
    }),
  }
  const app = express().use(express.json())
  registerShopInventoryRoutes(app, pool)
  const server = app.listen(0)
  t.after(() => server.close())
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/inventory/adjustments`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'adjust-test-key-01' },
    body: JSON.stringify({ productId: 4, unitId: 10, quantity: '2', direction: 'out', reason: 'Count correction' }),
  })
  assert.equal(response.status, 409)
  assert.equal(inserted, false)
})
