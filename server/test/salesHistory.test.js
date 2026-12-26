import test from 'node:test'
import assert from 'node:assert/strict'
import { periodTotals } from '../src/modules/sales/salesHistory.js'
import { quoteReversal, saleState, scaled } from '../src/modules/sales/demoReversals.js'
import { buildReceiptPdf } from '../src/modules/sales/receiptPdf.js'

const line = {
  lineNumber: 1, productName: 'DEMO ONLY - Test', productId: 7, quantity: '3.000', unitCode: 'packet',
  quantityBase: '1.000001', baseUnitCode: 'kg', baseUnitPrice: '5.00', hsnCode: '0000', gstRate: '5.00',
  taxInclusive: false, taxable: '5.00', cgst: '0.12', sgst: '0.13', igst: '0.00', tax: '0.25', total: '5.25',
}
const receipt = {
  ...line, items: [line], number: 'DEMO-000001', confirmedAt: '2026-12-18T17:00:00.000Z',
  shop: { name: 'Demo shop', state: 'Maharashtra', stateCode: '27' }, customerName: 'अभय',
  supplyState: 'Maharashtra', supplyStateCode: '27', payment: { amount: '5.25', balance: '0.00' },
}
const item = { quantity: '1', lineNumber: 1, restock: true }
const input = { kind: 'return', reason: 'Sample', expectedRevision: 0, items: [item] }

test('partial refunds allocate exact original stock, price and tax components on the last return', () => {
  const prior = []
  for (let revision = 0; revision < 3; revision++) {
    const sale = saleState(receipt, prior)
    prior.push(quoteReversal(sale, { ...input, expectedRevision: revision }))
  }
  for (const key of ['total', 'tax', 'taxable', 'cgst', 'sgst', 'igst', 'quantityBase']) {
    assert.equal(prior.reduce((sum, event) => sum + scaled(event.items[0][key]), 0n), scaled(line[key]), key)
  }
  assert.equal(prior[0].status, 'Partially returned')
  assert.equal(prior[2].status, 'Returned')
  assert.equal(prior[2].net, '0.00')
  assert.equal(saleState(receipt, prior).items[0].remaining, '0.000')
  assert.throws(() => quoteReversal(saleState(receipt, prior), { ...input, expectedRevision: 3 }), /fully reversed/)
  assert.equal(receipt.items[0].quantity, '3.000')
})

test('returns track repeated products by original line and keep the other line eligible', () => {
  const second = { ...line, lineNumber: 2, cgst: '0.00', sgst: '0.00', igst: '0.25' }
  const bill = { ...receipt, items: [line, second], total: '10.50' }
  const sale = saleState(bill, [])
  const event = quoteReversal(sale, { ...input, items: [{ ...item, lineNumber: 2, quantity: '3', restock: false }] })
  assert.equal(event.status, 'Partially returned')
  assert.equal(event.igst, '0.25')
  assert.equal(event.net, '5.25')
  assert.deepEqual(saleState(bill, [event]).items.map(row => row.remaining), ['3.000', '0.000'])
  assert.throws(() => quoteReversal(sale, { ...input, items: [item, item] }), /once/)
})

test('reject empty or invalid adjustments without a reason, stock choice or current revision', () => {
  const sale = saleState(receipt, [])
  for (const patch of [
    { reason: ' ' }, { items: [] }, { expectedRevision: 1 }, { items: [null] },
    ...[{ lineNumber: 99 }, { restock: null }, { quantity: '3.001' }, { quantity: '-1' }, { quantity: '0.0001' }]
      .map(change => ({ items: [{ ...item, ...change }] })),
  ]) assert.throws(() => quoteReversal(sale, { ...input, ...patch }))
})

test('sales periods use Indian midnight, Monday start, calendar months and original bill dates', () => {
  const rows = [
    { date: '2026-12-13', net: '5.00' }, { date: '2026-12-14', net: '2.25' },
    { date: '2026-12-19', net: '3.50' }, { date: '2026-12-20', net: '9.00' },
  ]
  const totals = periodTotals(rows, new Date('2026-12-18T18:30:00Z'))
  assert.deepEqual(totals.today, { start: '2026-12-19', end: '2026-12-19', total: '3.50' })
  assert.equal(totals.week.total, '5.75')
  assert.equal(totals.month.total, '10.75')
  assert.equal(periodTotals(rows, new Date('2026-12-20T18:30:00Z')).week.total, '0.00')
})

test('long demo receipts with a Devanagari customer name produce a multi-page PDF', async () => {
  const sale = saleState({ ...receipt, items: Array.from({ length: 80 }, (_, i) => ({ ...line, lineNumber: i + 1 })) }, [])
  const data = (await buildReceiptPdf(sale)).toString('latin1')
  assert.ok(data.startsWith('%PDF-'))
  assert.ok(data.match(/\/Type \/Page\b/g).length > 1)
  assert.ok(data.trimEnd().endsWith('%%EOF'))
})
