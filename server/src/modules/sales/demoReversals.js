import { requestHash as digest } from '../../shared/requestHash.js'
import { insertMutationAudit } from '../../shared/audit.js'
import { fixedMoney, invalid, quantityMilli } from '../billing/draftItems.js'
import { formatMicros } from '../inventory/stock.js'

const conflict = message => Object.assign(new Error(message), { status: 409 })
// All persisted snapshots have fixed scales (2 for INR, 3 for units, 6 for base stock).
export const scaled = value => BigInt(String(value).replace('.', ''))
const formatQty = milli => `${milli / 1000n}.${String(milli % 1000n).padStart(3, '0')}`
const share = (amount, part, whole) => whole ? (amount * part + whole / 2n) / whole : 0n

// Allocate from cumulative quantities so many partial refunds cannot exceed the
// original receipt even with odd paise or fractional package conversions.
function allocated(line, quantity) {
  const sold = scaled(line.quantity)
  const total = share(scaled(line.total), quantity, sold)
  const tax = share(scaled(line.tax), total, scaled(line.total))
  const cgst = share(scaled(line.cgst), tax, scaled(line.tax))
  const igst = scaled(line.igst) ? tax : 0n
  return { total, taxable: total - tax, tax, cgst, sgst: tax - cgst - igst, igst,
    base: share(scaled(line.quantityBase), quantity, sold) }
}

export function saleState(receipt, reversals) {
  const taken = new Map()
  for (const record of reversals) {
    for (const item of record.items) {
      taken.set(item.lineNumber, (taken.get(item.lineNumber) || 0n) + scaled(item.quantity))
    }
  }
  const last = reversals.at(-1)
  const refunded = last?.refundedTotal || '0.00'
  const items = receipt.items.map(item => ({
    ...item, remaining: formatQty(scaled(item.quantity) - (taken.get(item.lineNumber) || 0n)),
  }))
  return {
    ...receipt, items, reversals, refunded, revision: reversals.length,
    status: last?.status || 'Confirmed', net: fixedMoney(scaled(receipt.total) - scaled(refunded)),
  }
}

export function quoteReversal(sale, body) {
  const { kind, reason, expectedRevision } = body || {}
  if (!['return', 'cancel'].includes(kind)) throw invalid('Choose a return or cancellation.')
  if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 240) throw invalid('Enter a reason of up to 240 characters.')
  if (expectedRevision !== sale.revision) throw conflict('This bill changed. Reopen it and check the remaining quantities.')
  if (['Returned', 'Cancelled'].includes(sale.status)) throw conflict('This bill has already been fully reversed.')
  const cancel = kind === 'cancel'
  if (cancel && sale.revision) throw conflict('This bill has returns. Return only the remaining quantities.')
  if (cancel && (body.restockAll !== true || body.items != null)) throw invalid('Only cancel a whole bill when all goods are back in saleable stock.')
  if (!cancel && (!Array.isArray(body.items) || !body.items.length || body.items.length > sale.items.length)) {
    throw invalid('Select at least one item to return.')
  }
  const requested = cancel
    ? sale.items.map(line => ({ lineNumber: line.lineNumber, quantity: line.quantity, restock: true }))
    : body.items
  const seen = new Set()
  const sums = { total: 0n, taxable: 0n, tax: 0n, cgst: 0n, sgst: 0n, igst: 0n }
  let closed = true
  const items = requested.map(entry => {
    const line = sale.items.find(item => item.lineNumber === entry?.lineNumber)
    if (!line || seen.has(line.lineNumber)) throw invalid('Each original bill line can be selected once.')
    if (typeof entry.restock !== 'boolean' || !['string', 'number'].includes(typeof entry.quantity)) {
      throw invalid('Include a quantity and stock decision for each return.')
    }
    seen.add(line.lineNumber)
    const { milli, value } = quantityMilli(entry.quantity)
    const remaining = scaled(line.remaining)
    if (milli > remaining) throw conflict(`Only ${line.remaining} ${line.unitCode} of ${line.productName} can still be returned.`)
    if (milli < remaining) closed = false
    const used = scaled(line.quantity) - remaining
    const before = allocated(line, used)
    const after = allocated(line, used + milli)
    if (entry.restock && after.base === before.base) throw invalid('Return a larger amount to record a measurable stock movement.')
    const amounts = {}
    for (const key of Object.keys(sums)) {
      const delta = after[key] - before[key]
      sums[key] += delta
      amounts[key] = fixedMoney(delta)
    }
    return {
      lineNumber: line.lineNumber, productName: line.productName, quantity: value, unitCode: line.unitCode,
      quantityBase: formatMicros(after.base - before.base), restock: entry.restock, ...amounts,
    }
  })
  closed = closed && sale.items.every(line => !scaled(line.remaining) || seen.has(line.lineNumber))
  if (sale.collectionCount && body.expectedCollections !== sale.collectionCount) {
    throw conflict('Payments have changed. Reopen the bill to review the balance.')
  }
  const due = scaled(sale.due || '0.00')
  const reduction = sums.total < due ? sums.total : due
  return {
    ...(sale.payment && { balanceReduction: fixedMoney(reduction), paymentRefund: fixedMoney(sums.total - reduction) }),
    kind, reason: reason.trim(), items, revision: sale.revision + 1,
    status: cancel ? 'Cancelled' : closed ? 'Returned' : 'Partially returned',
    ...Object.fromEntries(Object.entries(sums).map(([key, value]) => [key, fixedMoney(value)])),
    refundedTotal: fixedMoney(scaled(sale.refunded) + sums.total),
    net: fixedMoney(scaled(sale.net) - sums.total),
  }
}

export async function commitReversal(pool, req, readSale) {
  const key = req.get('Idempotency-Key')
  if (!key || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) throw invalid('A unique Idempotency-Key is required.')
  if (req.body?.confirm !== true) throw invalid('Confirm the reviewed demo adjustment first.')
  const hash = digest({ actor: req.auth.id, saleId: req.params.id, body: req.body })
  const db = await pool.getConnection()
  try {
    await db.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED')
    await db.beginTransaction()
    const sale = await readSale(db, req, true)
    const [[prior]] = await db.execute('SELECT request_hash AS hash, revision FROM demo_sale_reversals WHERE idempotency_key = ?', [key])
    if (prior) {
      if (prior.hash !== hash) throw conflict('That adjustment key has already been used.')
      await db.commit()
      return { revision: prior.revision, replayed: true }
    }
    const quote = quoteReversal(sale, req.body)
    const restock = quote.items.filter(item => item.restock)
    const original = item => sale.items.find(line => line.lineNumber === item.lineNumber)
    const products = new Map(restock.map(item => [original(item).productId, original(item).baseUnitId]))
    for (const id of [...products.keys()].sort((a, b) => a - b)) {
      const [[product]] = await db.execute('SELECT base_unit_id AS baseUnitId FROM products WHERE id = ? FOR UPDATE', [id])
      if (product?.baseUnitId !== products.get(id)) throw conflict('The base stock unit has changed. Review stock before returning.')
    }
    const details = { ...quote, recordedAt: new Date().toISOString() }
    const [result] = await db.execute(
      `INSERT INTO demo_sale_reversals (sale_id, revision, actor_id, kind, reason, refund, refunded_total,
         status_after, details, idempotency_key, request_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [sale.id, quote.revision, req.auth.id, quote.kind, quote.reason, quote.total, quote.refundedTotal,
        quote.status, JSON.stringify(details), key, hash],
    )
    for (const item of restock) {
      const line = original(item)
      await db.execute(
        `INSERT INTO inventory_movements (product_id, movement_type, quantity, unit_id, unit_code_snapshot,
           unit_label_snapshot, conversion_to_base, quantity_base, reason, source_id, idempotency_key, request_hash)
         VALUES (?, 'sale_return_in', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [line.productId, item.quantity, line.unitId, line.unitCode, line.unitLabel, line.conversionToBase, item.quantityBase,
          `DEMO ONLY - ${quote.kind} ${sale.number} #${quote.revision}`, sale.number,
          `demo.reversal.${result.insertId}.${item.lineNumber}`, digest({ hash, item })],
      )
    }
    await insertMutationAudit(db, req, 201)
    await db.commit()
    return { revision: quote.revision, replayed: false }
  } catch (error) {
    await db.rollback().catch(() => {})
    if (['ER_DUP_ENTRY', 'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(error.code)) {
      throw conflict('This adjustment could not be recorded. Refresh the bill before retrying.')
    }
    throw error
  } finally { db.release() }
}
