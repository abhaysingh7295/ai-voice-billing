import { withTransaction } from '../../database/transaction.js'
import { requestHash as digest } from '../../shared/requestHash.js'
import { calculateLineTotal, fixedMoney, invalid, moneyCents, resolveLines, validateDraftInput } from '../billing/draftItems.js'
import { baseMicros, formatMicros, getBalanceMicros } from '../inventory/stock.js'
import { priceDemoBill } from '../billing/demoCheckout.js'
import { quoteReversal, saleState, scaled } from '../sales/demoReversals.js'

const conflict = message => Object.assign(new Error(message), { status: 409 })
const snapshot = value => typeof value === 'string' ? JSON.parse(value) : value

function amount(value) {
  if (!['string', 'number'].includes(typeof value)) throw invalid('Enter an amount with up to two decimals.')
  return moneyCents(value)
}

function balance(net, paid) {
  const delta = scaled(net) - scaled(paid)
  return { due: fixedMoney(delta > 0n ? delta : 0n), credit: fixedMoney(delta < 0n ? -delta : 0n) }
}

async function lockProducts(db, lines) {
  const ids = [...new Set(lines.map(line => Number(line.productId)))].sort((a, b) => a - b)
  for (const id of ids) await db.execute('SELECT id FROM products WHERE id = ? FOR UPDATE', [id])
}

export function pricePurchase(lines, input) {
  const priced = lines.map((line, index) => {
    const entry = input.items[index]
    const rate = amount(entry.rate)
    const discount = amount(entry.discount ?? 0)
    const batch = entry.batch ?? ''
    if (typeof batch !== 'string' || batch.length > 64) throw invalid('Batch reference must be at most 64 characters.')
    // The supplier quotes a rate for the selected unit, including a packet or bottle.
    const gross = calculateLineTotal({ baseUnitPrice: fixedMoney(rate), quantity: line.quantity, conversionToBase: '1' })
    if (discount >= scaled(gross)) throw invalid('Enter a positive purchase rate and a discount below the line amount.')
    const quantity = baseMicros(line.quantity, line.conversionToBase)
    if (quantity < 1n || quantity > 999999999999999999n) throw invalid('Purchase quantity is outside the supported stock range.')
    const { baseUnitPrice, ...product } = line
    return {
      ...product, batch: batch.trim(), rate: fixedMoney(rate), gross, discount: fixedMoney(discount),
      quantityBase: formatMicros(quantity), taxInclusive: false, lineTotal: fixedMoney(scaled(gross) - discount),
    }
  })
  const bill = priceDemoBill(priced, input.supplyStateCode)
  const fees = amount(input.fees ?? 0)
  const total = scaled(bill.total) + fees
  const paid = amount(input.paid ?? 0)
  if (paid > total) throw invalid('Amount paid cannot exceed the purchase total.')
  return { ...bill, fees: fixedMoney(fees), total: fixedMoney(total), paid: fixedMoney(paid) }
}

async function preparePurchase(db, body, lock) {
  const input = validateDraftInput({ items: body.items })
  const supplierId = Number(body.supplierId)
  if (!Number.isSafeInteger(supplierId) || supplierId < 1) throw invalid('Choose a supplier.')
  const { invoiceNumber, invoiceDate } = body
  if (typeof invoiceNumber !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9./_-]{0,63}$/.test(invoiceNumber.trim())) {
    throw invalid('Enter a supplier invoice number using letters, numbers, dots, slashes, hyphens or underscores.')
  }
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10)
  if (typeof invoiceDate !== 'string' || !/^[1-9]\d{3}-\d\d-\d\d$/.test(invoiceDate) ||
      !Number.isFinite(Date.parse(invoiceDate)) || new Date(invoiceDate).toISOString().slice(0, 10) !== invoiceDate || invoiceDate > today) {
    throw invalid('Enter a valid invoice date up to today.')
  }
  const [[supplier]] = await db.execute(
    `SELECT name, email FROM suppliers WHERE id = ? AND is_active = 1${lock ? ' LOCK IN SHARE MODE' : ''}`, [supplierId])
  if (!supplier?.name.startsWith('DEMO ONLY - ') || !/^demo\..+@example\.test$/.test(supplier.email)) {
    throw conflict('Select an active demo supplier.')
  }
  const number = invoiceNumber.trim().toUpperCase()
  const [[prior]] = await db.execute('SELECT id FROM demo_purchases WHERE supplier_id = ? AND invoice_number = ?', [supplierId, number])
  if (prior) throw conflict('This supplier invoice has already been received.')
  if (lock) await lockProducts(db, input.items)
  const lines = await resolveLines(db, input, lock)
  for (const line of lines) {
    if (!line.productName.startsWith('DEMO ONLY - ') || !line.sku?.startsWith('DEMO-')) throw conflict('Choose seeded demo products only.')
    const [[seed]] = await db.execute(
      `SELECT id FROM inventory_movements WHERE product_id = ? AND unit_id = ? AND movement_type = 'opening'
       AND idempotency_key = ? AND reason LIKE 'DEMO ONLY - %'`, [line.productId, line.baseUnitId, 'demo.opening.' + line.sku])
    if (!seed) throw conflict('A matching demo opening movement is required.')
  }
  const receipt = { supplierId, supplier: supplier.name, invoiceNumber: number, invoiceDate, ...pricePurchase(lines, body) }
  const incoming = new Map()
  for (const line of receipt.items) {
    incoming.set(line.productId, (incoming.get(line.productId) || 0n) + scaled(line.quantityBase))
  }
  for (const [productId, quantity] of incoming) {
    if (await getBalanceMicros(db, productId) + quantity > 999999999999999999n) {
      throw invalid('The resulting stock balance exceeds the supported range.')
    }
  }
  return { ...receipt, ...balance(receipt.total, receipt.paid) }
}

function purchaseState(row, returns) {
  const state = saleState(snapshot(row.receipt), returns.map(entry => snapshot(entry.details)))
  return { ...state, id: row.id, ...balance(state.net, state.paid) }
}

async function prepareReturn(db, id, body, lock) {
  const [[purchase]] = await db.execute(`SELECT id, receipt FROM demo_purchases WHERE id = ?${lock ? ' FOR UPDATE' : ''}`, [id])
  if (!purchase) throw Object.assign(new Error('Purchase not found.'), { status: 404 })
  const [returns] = await db.execute('SELECT details FROM demo_purchase_returns WHERE purchase_id = ? ORDER BY revision', [id])
  const state = purchaseState(purchase, returns)
  if (!['return', 'cancel'].includes(body.kind)) throw invalid('Choose return or cancellation.')
  // Reuse the cumulative allocation of stock and odd paise. Goods always leave stock.
  const quote = quoteReversal(state, {
    reason: body.reason, expectedRevision: body.expectedRevision, kind: body.kind, restockAll: true,
    items: Array.isArray(body.items) ? body.items.map(item => ({ ...item, restock: true })) : body.items,
  })
  if (body.kind === 'cancel') {
    quote.total = state.total
    quote.refundedTotal = state.total
    quote.net = '0.00'
  }
  const needed = new Map()
  quote.items = quote.items.map(({ restock, ...item }) => {
    const line = state.items.find(original => original.lineNumber === item.lineNumber)
    needed.set(line.productId, (needed.get(line.productId) || 0n) + scaled(item.quantityBase))
    return { ...line, ...item }
  })
  if (lock) await lockProducts(db, quote.items)
  for (const [productId, required] of needed) {
    if (await getBalanceMicros(db, productId) < required) throw conflict('Insufficient on-hand stock for this supplier return.')
  }
  return { ...quote, invoiceNumber: state.invoiceNumber, supplier: state.supplier, ...balance(quote.net, state.paid) }
}

async function recordMovements(db, quote, id, returning, hash) {
  const source = `purchase-${id}${returning ? '-return-' + quote.revision : ''}`
  for (const line of quote.items) {
    await db.execute(
      `INSERT INTO inventory_movements
       (product_id, movement_type, quantity, unit_id, unit_code_snapshot, unit_label_snapshot,
        conversion_to_base, quantity_base, reason, source_id, idempotency_key, request_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [line.productId, returning ? 'purchase_return_out' : 'purchase_in', line.quantity, line.unitId, line.unitCode,
        line.unitLabel, line.conversionToBase, line.quantityBase, quote.reason || 'DEMO ONLY - Supplier invoice ' + quote.invoiceNumber,
        source, source + '.' + line.lineNumber, hash],
    )
  }
}

export async function listPurchases(pool, before) {
  const [rows] = await pool.execute('SELECT id, receipt FROM demo_purchases WHERE id < ? ORDER BY id DESC LIMIT 51', [before])
  const page = rows.slice(0, 50)
  const [returns] = page.length ? await pool.execute(
    `SELECT purchase_id, details FROM demo_purchase_returns WHERE purchase_id IN (${page.map(() => '?').join(',')}) ORDER BY revision`, page.map(row => row.id),
  ) : [[]]
  return { rows: page.map(row => purchaseState(row, returns.filter(entry => entry.purchase_id === row.id))), more: rows.length > 50 }
}

export function processPurchase(pool, { id, body, commit, key, actorId, audit }) {
  const returning = id !== null
  const hash = digest({ id, actor: actorId, body })
  return withTransaction(pool, async db => {
    if (commit) {
      const table = returning ? 'demo_purchase_returns' : 'demo_purchases'
      const [[prior]] = await db.execute(`SELECT ${returning ? 'purchase_id' : 'id'} AS purchaseId, request_hash FROM ${table} WHERE idempotency_key = ?`, [key])
      if (prior) {
        if (prior.request_hash !== hash) throw conflict('That key was used for another request.')
        return { id: prior.purchaseId, replayed: true }
      }
    }
    const quote = returning ? await prepareReturn(db, id, body, commit) : await preparePurchase(db, body, commit)
    const review = digest(quote)
    if (!commit) return { quote, review }
    if (body.review !== review) throw conflict('Purchase details changed. Preview again before confirming.')
    let purchaseId = id
    if (returning) {
      await db.execute(
        'INSERT INTO demo_purchase_returns (purchase_id, revision, actor_id, details, idempotency_key, request_hash) VALUES (?, ?, ?, ?, ?, ?)',
        [id, quote.revision, actorId, JSON.stringify(quote), key, hash],
      )
    } else {
      const [result] = await db.execute(
        'INSERT INTO demo_purchases (supplier_id, invoice_number, invoice_date, actor_id, receipt, idempotency_key, request_hash) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [quote.supplierId, quote.invoiceNumber, quote.invoiceDate, actorId, JSON.stringify(quote), key, hash],
      )
      purchaseId = result.insertId
    }
    await recordMovements(db, quote, purchaseId, returning, hash)
    await audit(db)
    return { id: purchaseId, replayed: false }
  }, { readCommitted: true })
}
