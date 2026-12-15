import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { commandSchema, matchCatalogProposal, registerVoiceInterpretRoute, validateInterpretation } from '../src/voiceInterpret.js'

const proposal = (overrides = {}) => ({
  intent: 'grocery_bill', customerName: 'Rahul Sharma',
  items: [{ spokenName: 'Basmati rice', quantity: 2, unit: 'kg' }], clarifications: [], ...overrides,
})

test('accepts a structured grocery proposal and retains missing values as null', () => {
  const result = validateInterpretation(proposal({ items: [{ spokenName: 'chini', quantity: null, unit: null }] }))
  assert.equal(result.items[0].quantity, null)
  assert.equal(result.items[0].unit, null)
  assert.equal(commandSchema.additionalProperties, false)
})

test('rejects invalid intent, non-positive quantity, oversized items, and malformed proposal', () => {
  assert.throws(() => validateInterpretation(null), /could not be safely interpreted/)
  assert.throws(() => validateInterpretation(proposal({ intent: 'save_invoice' })), /could not be safely interpreted/)
  assert.throws(() => validateInterpretation(proposal({ items: [{ spokenName: 'rice', quantity: 0, unit: 'kg' }] })), /invalid item details/)
  assert.throws(() => validateInterpretation(proposal({ items: Array(51).fill({ spokenName: 'rice', quantity: 1, unit: 'kg' }) })), /could not be safely interpreted/)
})

test('catalog matching resolves only a unique exact product and asks about unclear items', async () => {
  const calls = []
  const pool = { execute: async (sql, values) => {
    calls.push(sql)
    if (sql.includes('FROM products')) return [[{ id: 7, name: 'Basmati rice', sku: null, barcode: null, sellingPrice: '120.00', baseUnitId: 1, baseUnitCode: 'kg', baseUnitLabel: 'Kilogram' }]]
    if (sql.includes('product_unit_conversions')) return [[{ productId: 7, id: 2, code: 'g', label: 'Gram' }]]
    return [[{ id: 9, name: 'Rahul Sharma' }]]
  } }
  const result = await matchCatalogProposal(pool, validateInterpretation(proposal({ items: [{ spokenName: 'Basmati rice', quantity: 2, unit: 'g' }] })))
  assert.deepEqual(result.items[0].productMatch, { id: 7, name: 'Basmati rice' })
  assert.deepEqual(result.items[0].unitMatch, { id: 2, code: 'g', label: 'Gram' })
  assert.deepEqual(result.items[0].productCandidates[0].unitCandidates, [
    { id: 1, code: 'kg', label: 'Kilogram' },
    { id: 2, code: 'g', label: 'Gram' },
  ])
  assert.deepEqual(result.customerMatch, { id: 9, name: 'Rahul Sharma' })
  assert.ok(calls.every(sql => /^\s*SELECT/i.test(sql)))
})

test('catalog matching ignores the DEMO ONLY label for exact spoken-name resolution', async () => {
  const pool = { execute: async (sql) => {
    if (sql.includes('FROM products')) return [[{ id: 12, name: 'DEMO ONLY - Basmati rice', sku: 'DEMO-RICE-001', barcode: null, sellingPrice: '120.00', baseUnitId: 1, baseUnitCode: 'kg', baseUnitLabel: 'Kilogram' }]]
    if (sql.includes('product_unit_conversions')) return [[{ productId: 12, id: 7, code: 'g', label: 'Gram' }]]
    return [[]]
  } }
  const result = await matchCatalogProposal(pool, validateInterpretation(proposal({ items: [{ spokenName: 'basmati rice', quantity: 2, unit: 'kg' }], customerName: null })))
  assert.deepEqual(result.items[0].productMatch, { id: 12, name: 'DEMO ONLY - Basmati rice' })
  assert.deepEqual(result.items[0].unitMatch, { id: 1, code: 'kg', label: 'Kilogram' })
})

test('disabled interpretation endpoint makes no provider request and does not save', async t => {
  let providerCalls = 0
  const app = express().use(express.json())
  registerVoiceInterpretRoute(app, {
    pool: { execute: async () => { throw new Error('DB should not be queried when disabled') } },
    openai: { chat: { completions: { create: async () => { providerCalls++; throw new Error('unexpected call') } } } },
    enabled: false,
    model: 'gpt-4o-mini',
  })
  const server = app.listen(0)
  t.after(() => server.close())
  const { port } = server.address()
  const response = await fetch(`http://127.0.0.1:${port}/api/voice/interpret`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transcript: 'two kilo rice' }),
  })
  assert.equal(response.status, 503)
  assert.equal(providerCalls, 0)
})
