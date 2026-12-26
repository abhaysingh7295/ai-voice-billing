import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { calculateLineTotal, registerInvoiceDraftRoutes, validateDraftInput } from '../src/modules/billing/invoiceDrafts.js'
import { priceDemoBill } from '../src/modules/billing/demoCheckout.js'

test('demo totals handle mixed inclusive and exclusive prices without double taxing', () => {
  const lines = [
    { hsnCode: '1006', gstRate: '5.00', taxInclusive: false, lineTotal: '120.00' },
    { hsnCode: '0000', gstRate: '12.00', taxInclusive: true, lineTotal: '112.00' },
  ]
  const local = priceDemoBill(lines, '27')
  assert.equal(local.subtotal, '232.00')
  assert.equal(local.taxable, '220.00')
  assert.deepEqual([local.cgst, local.sgst, local.igst, local.total], ['9.00', '9.00', '0.00', '238.00'])
  const interstate = priceDemoBill(lines, '29')
  assert.deepEqual([interstate.cgst, interstate.sgst, interstate.igst, interstate.total], ['0.00', '0.00', '18.00', '238.00'])
  assert.throws(() => priceDemoBill(lines, '00'), /place of supply/)
  assert.throws(() => priceDemoBill([{ ...lines[0], gstRate: null }], '27'), /GST rate/)
})

test('demo GST rounds half a paise per line and balances odd paise across local components', () => {
  const line = { hsnCode: '1006', gstRate: '5.00', taxInclusive: false, lineTotal: '0.10' }
  const bill = priceDemoBill([line, line], '27')
  assert.deepEqual(bill.items.map(item => item.tax), ['0.01', '0.01'])
  assert.deepEqual([bill.cgst, bill.sgst, bill.total], ['0.01', '0.01', '0.22'])
})

test('validates draft item count, ids, quantity precision, and mutually exclusive customer fields', () => {
  assert.deepEqual(validateDraftInput({ items: [{ productId: '3', unitId: '1', quantity: '2.250' }], customerName: '  Walk-in  ' }), {
    customerId: null, customerName: 'Walk-in', items: [{ productId: 3, unitId: 1, quantity: '2.250' }],
  })
  assert.throws(() => validateDraftInput({ items: [] }), /1 to 100/)
  assert.throws(() => validateDraftInput({ items: [{ productId: 3, unitId: 1, quantity: '1.0001' }] }), /up to 3 decimal places/)
  assert.throws(() => validateDraftInput({ customerId: 3, customerName: 'Alice', items: [{ productId: 3, unitId: 1, quantity: 1 }] }), /either an existing customer/)
})

test('calculates decimal-safe totals for fractional quantities and alternate units', () => {
  assert.equal(calculateLineTotal({ baseUnitPrice: '120.00', quantity: '250', conversionToBase: '0.001000' }), '30.00')
  assert.equal(calculateLineTotal({ baseUnitPrice: '120.00', quantity: '0.250', conversionToBase: '1.000000' }), '30.00')
  assert.equal(calculateLineTotal({ baseUnitPrice: '7.99', quantity: '1.500', conversionToBase: '1.000000' }), '11.99')
})

test('creates an idempotent server draft with catalog snapshots and no invoice writes', async t => {
  const inserted = []
  const product = { id: 4, name: 'Basmati rice', baseUnitPrice: '120.00', hsnCode: null, gstRate: null, taxInclusive: 0, baseUnitId: 1, baseUnitCode: 'kg', baseUnitLabel: 'Kilogram' }
  const pool = {
    execute: async sql => {
      if (sql.includes('WHERE idempotency_key')) return [[]]
      if (sql.includes('FROM invoice_drafts d')) return [[{ id: 'draft-uuid', customerId: null, customerName: 'Walk-in', status: 'open', version: 1, confirmedInvoiceId: null }]]
      if (sql.includes('FROM invoice_draft_items')) return [[{ lineNumber: 1, productId: 4, productName: 'Basmati rice', quantity: '250.000', unitId: 2, unitCode: 'g', unitLabel: 'Gram', conversionToBase: '0.001000', baseUnitPrice: '120.00', hsnCode: null, gstRate: null, taxInclusive: 0, lineTotal: '30.00' }]]
      if (sql.includes('FROM shop_settings')) return [[]]
      throw new Error(`Unexpected pool query: ${sql}`)
    },
    getConnection: async () => ({
      beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {},
      execute: async (sql, values) => {
        if (sql.includes('FROM products')) return [[product]]
        if (sql.includes('FROM product_unit_conversions')) return [[{ factor: '0.001000', id: 2, code: 'g', label: 'Gram' }]]
        inserted.push(sql)
        return [{ insertId: 1 }]
      },
    }),
  }
  const app = express().use(express.json())
  registerInvoiceDraftRoutes(app, pool)
  const server = app.listen(0)
  t.after(() => server.close())
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/invoices/drafts`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'pos-test-key-0001' },
    body: JSON.stringify({ customerName: 'Walk-in', items: [{ productId: 4, unitId: 2, quantity: '250' }] }),
  })
  const result = await response.json()
  assert.equal(response.status, 201)
  assert.equal(result.subtotal, '30.00')
  assert.equal(result.total, null)
  assert.equal(result.items[0].conversionToBase, '0.001000')
  assert.ok(inserted.some(sql => sql.includes('INSERT INTO invoice_drafts')))
  assert.ok(inserted.some(sql => sql.includes('INSERT INTO invoice_draft_items')))
  assert.equal(inserted.some(sql => sql.includes('INSERT INTO invoices')), false)
})

test('real invoice confirmation stays blocked when demo checkout is disabled', async t => {
  const writes = []
  const pool = { execute: async sql => {
    if (sql.includes('SELECT public_id, created_by')) return [[{ public_id: 'draft-uuid', created_by: null }]]
    if (sql.includes('FROM invoice_drafts d')) return [[{ id: 'draft-uuid', customerId: null, customerName: null, status: 'open', version: 1, confirmedInvoiceId: null }]]
    if (sql.includes('FROM invoice_draft_items')) return [[{ lineTotal: '2.00', gstRate: null, hsnCode: null, taxInclusive: 0 }]]
    if (sql.includes('FROM shop_settings')) return [[]]
    writes.push(sql)
    return [[]]
  } }
  const app = express().use(express.json())
  registerInvoiceDraftRoutes(app, pool, { demoEnabled: false })
  const server = app.listen(0)
  t.after(() => server.close())
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/invoices/drafts/draft-uuid/confirm`, { method: 'POST' })
  const result = await response.json()
  assert.equal(response.status, 409)
  assert.equal(result.draft.total, null)
  assert.deepEqual(result.blockers, ['inventory-sale-confirmation-not-connected', 'gst-calculation-and-invoice-tax-snapshots-not-implemented', 'shop-gst-profile-incomplete', 'product-tax-classification-incomplete'])
  assert.deepEqual(writes, [])
})
