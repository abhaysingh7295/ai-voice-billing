import { checkoutPayment } from '../payments/payments.js'
import { requestHash as digest } from '../../shared/requestHash.js'
import { insertMutationAudit } from '../../shared/audit.js'
import {
  fixedMoney, invalid, moneyCents, readDraftItems, resolveCustomer, resolveLines, validateDraftInput,
} from './draftItems.js'
import { baseMicros, formatMicros, getBalanceMicros } from '../inventory/stock.js'

const shop = { name: 'DEMO ONLY - Future Grocery', state: 'Maharashtra', stateCode: '27' }
const destinations = new Map([['27', 'Maharashtra'], ['29', 'Karnataka']])
const conflict = message => Object.assign(new Error(message), { status: 409 })
const stockLabel = value => formatMicros(value).replace(/\.?0+$/, '')
export const billNumber = id => `DEMO-${String(id).padStart(6, '0')}`

export function demoCheckoutEnabled() {
  return process.env.DEMO_CHECKOUT_ENABLED === 'true'
    && ['development', 'test'].includes(process.env.NODE_ENV || 'development')
    && ['127.0.0.1', 'localhost', '::1'].includes(process.env.DB_HOST || '127.0.0.1')
    && ['voice_ledger', 'voice_ledger_demo'].includes(process.env.DB_NAME || 'voice_ledger')
}

export function canAccessDraft(user, draft) {
  return user?.role !== 'Cashier' || Number(draft.created_by) === Number(user.id)
}

// Both prices (paise) and percentage rates (basis points) use two decimal places.
// Round GST per line. Alternate odd paise so the local components stay balanced on the bill.
export function priceDemoBill(lines, supplyStateCode) {
  if (!destinations.has(supplyStateCode)) throw invalid('Select a demo place of supply.')
  const local = supplyStateCode === shop.stateCode
  const sums = { subtotal: 0n, taxable: 0n, cgst: 0n, sgst: 0n, igst: 0n, tax: 0n, total: 0n }
  const asMoney = amounts => Object.fromEntries(Object.entries(amounts).map(([key, amount]) => [key, fixedMoney(amount)]))
  const items = lines.map(line => {
    if (!line.hsnCode?.trim() || line.gstRate == null) throw conflict(`Add an HSN and GST rate for ${line.productName} before demo checkout.`)
    const rate = moneyCents(line.gstRate)
    if (rate > 10000n) throw invalid('GST rate must be between 0 and 100.')
    const subtotal = moneyCents(line.lineTotal)
    const denominator = line.taxInclusive ? 10000n + rate : 10000n
    const tax = (subtotal * rate + denominator / 2n) / denominator
    const taxable = line.taxInclusive ? subtotal - tax : subtotal
    const cgst = local ? (sums.tax + tax) / 2n - sums.cgst : 0n
    const amounts = { subtotal, taxable, cgst, sgst: local ? tax - cgst : 0n, igst: local ? 0n : tax, tax, total: taxable + tax }
    for (const key of Object.keys(sums)) sums[key] += amounts[key]
    return { ...line, ...asMoney(amounts) }
  })
  return { shop, supplyStateCode, supplyState: destinations.get(supplyStateCode), items, ...asMoney(sums) }
}

async function loadDraft(db, id, user, lock) {
  if (typeof id !== 'string' || !id) throw invalid('Select a saved draft.')
  const [[draft]] = await db.execute(
    `SELECT public_id AS id, created_by, status, version, customer_id AS customerId, customer_name_snapshot AS customerName
     FROM invoice_drafts WHERE public_id = ?${lock ? ' FOR UPDATE' : ''}`, [id],
  )
  if (!draft || !canAccessDraft(user, draft)) throw Object.assign(new Error('Draft not found.'), { status: 404 })
  return draft
}

async function review(db, user, body, draft, lock = false) {
  if (draft && (draft.status !== 'open' || draft.version !== body.expectedVersion)) {
    throw conflict('This draft has changed or closed. Reopen it before checkout.')
  }
  const stored = draft ? await readDraftItems(db, draft.id) : null
  const input = validateDraftInput(draft ? {
    customerId: draft.customerId, customerName: draft.customerId ? null : draft.customerName, items: stored,
  } : body)
  const productIds = [...new Set(input.items.map(item => item.productId))].sort((a, b) => a - b)
  if (lock) {
    // Use the same product locks as manual stock changes, in a consistent order across tills.
    for (const id of productIds) await db.execute('SELECT id FROM products WHERE id = ? FOR UPDATE', [id])
  }
  const customer = await resolveCustomer(db, input, lock)
  const lines = await resolveLines(db, input, lock)
  if (draft && (draft.customerName !== customer.name || stored.some((saved, index) =>
    Object.keys(saved).some(key => saved[key] !== lines[index][key])))) {
    throw conflict('Customer, price, product, unit or tax details changed. Save changes and review the updated bill.')
  }

  const requested = new Map()
  for (const line of lines) {
    if (!line.productName.startsWith('DEMO ONLY - ') || !line.sku?.startsWith('DEMO-')) {
      throw conflict('Demo checkout only accepts seeded DEMO ONLY products. You can still save this draft.')
    }
    const quantity = baseMicros(line.quantity, line.conversionToBase)
    if (quantity < 1n || quantity > 999999999999999999n) throw invalid(`Check the quantity for ${line.productName}.`)
    line.quantityBase = formatMicros(quantity)
    requested.set(line.productId, (requested.get(line.productId) || 0n) + quantity)
  }

  const blockers = []
  const stock = []
  for (const [id, needed] of requested) {
    const line = lines.find(item => item.productId === id)
    const [[seed]] = await db.execute(
      `SELECT id FROM inventory_movements WHERE product_id = ? AND unit_id = ? AND movement_type = 'opening'
       AND idempotency_key = ? AND reason LIKE 'DEMO ONLY - %'`, [id, line.baseUnitId, `demo.opening.${line.sku}`],
    )
    if (!seed) throw conflict(`${line.productName} has no matching demo opening stock. Choose a seeded product.`)
    const available = await getBalanceMicros(db, id)
    const unit = line.baseUnitCode
    stock.push({ productId: id, unit, available: stockLabel(available), required: stockLabel(needed) })
    if (available < needed) {
      blockers.push(`${line.productName} needs ${stockLabel(needed)} ${unit}. Only ${stockLabel(available)} ${unit} available.`)
    }
  }
  const bill = {
    demo: true, draftId: draft?.id ?? null, version: draft?.version ?? null,
    customerName: customer.name,
    ...priceDemoBill(lines, body.supplyStateCode),
  }
  if (body.paymentPlan !== undefined) {
    try { bill.payment = checkoutPayment(bill.total, body.paymentPlan, customer.id, user.role) }
    catch (error) {
      if (error.status !== 400 || lock) throw error
      blockers.push(error.message)
    }
  }
  const ready = Boolean(draft) && blockers.length === 0
  return { bill, stock, blockers, confirmationReady: ready, previewId: ready ? digest({ userId: user.id, customerId: customer.id, bill }) : null }
}

export async function previewDemoSale(pool, user, body) {
  if (!body || typeof body !== 'object') throw invalid('Provide draft items or a saved draft.')
  const draft = body.draftId != null ? await loadDraft(pool, body.draftId, user, false) : null
  return review(pool, user, body, draft)
}

export async function readDemoSale(db, draftId, includeStatus = false) {
  const [[row]] = await db.execute('SELECT id, receipt FROM demo_sales WHERE draft_public_id = ?', [draftId])
  if (!row) return null
  const receipt = typeof row.receipt === 'string' ? JSON.parse(row.receipt) : row.receipt
  if (includeStatus) {
    const [[latest]] = await db.execute(
      'SELECT status_after AS status, refunded_total AS refunded FROM demo_sale_reversals WHERE sale_id = ? ORDER BY revision DESC LIMIT 1', [row.id],
    )
    if (latest) Object.assign(receipt, latest)
  }
  return { ...receipt, number: billNumber(row.id) }
}

export async function confirmDemoSale(pool, req) {
  const { expectedVersion, previewId, supplyStateCode, paymentMethod } = req.body || {}
  const key = req.get('Idempotency-Key')
  if (!key || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) throw invalid('A unique Idempotency-Key is required.')
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1 || !/^[a-f0-9]{64}$/.test(previewId || '')) {
    throw invalid('Review the saved draft before confirming.')
  }
  const { paymentPlan } = req.body
  if (paymentMethod !== (paymentPlan === undefined ? 'demo-cash' : 'demo-plan')) throw invalid('Choose a simulated payment method.')
  const requestHash = digest({ id: req.params.id, actor: req.auth.id, expectedVersion, previewId, supplyStateCode, paymentMethod, paymentPlan })
  const db = await pool.getConnection()
  try {
    // Stock reads must see commits made while waiting for another sale's product locks.
    await db.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED')
    await db.beginTransaction()
    const draft = await loadDraft(db, req.params.id, req.auth, true)
    const [[prior]] = await db.execute('SELECT request_hash FROM demo_sales WHERE idempotency_key = ?', [key])
    if (prior) {
      if (prior.request_hash !== requestHash) throw conflict('This confirmation key has already been used.')
      const receipt = await readDemoSale(db, draft.id)
      await db.commit()
      return { receipt, replayed: true }
    }
    const checked = await review(db, req.auth, req.body, draft, true)
    if (!checked.confirmationReady) throw conflict(checked.blockers.join(' '))
    if (checked.previewId !== previewId) throw conflict('The bill changed. Refresh the preview before confirming.')
    const { bill } = checked
    const receipt = {
      ...bill, confirmedAt: new Date().toISOString(),
      payment: bill.payment ?? checkoutPayment(bill.total),
    }
    const [sale] = await db.execute(
      `INSERT INTO demo_sales (draft_public_id, confirmed_by, idempotency_key, request_hash, receipt)
       VALUES (?, ?, ?, ?, ?)`,
      [draft.id, req.auth.id, key, requestHash, JSON.stringify(receipt)],
    )
    receipt.number = billNumber(sale.insertId)
    for (const item of bill.items) {
      await db.execute(
        `INSERT INTO inventory_movements
         (product_id, movement_type, quantity, unit_id, unit_code_snapshot, unit_label_snapshot,
          conversion_to_base, quantity_base, reason, source_id, idempotency_key, request_hash)
         VALUES (?, 'sale_out', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [item.productId, item.quantity, item.unitId, item.unitCode, item.unitLabel,
          item.conversionToBase, item.quantityBase, `DEMO ONLY - Sale ${receipt.number}`, receipt.number,
          `demo.sale.${sale.insertId}.${item.lineNumber}`, digest({ requestHash, item })],
      )
    }
    const [closed] = await db.execute(
      `UPDATE invoice_drafts SET status = 'confirmed', confirmed_at = UTC_TIMESTAMP(), updated_by = ?, version = version + 1
       WHERE public_id = ? AND status = 'open' AND version = ?`, [req.auth.id, draft.id, expectedVersion],
    )
    if (closed.affectedRows !== 1) throw conflict('The draft changed. Reopen it before checkout.')
    await insertMutationAudit(db, req, 201)
    await db.commit()
    return { receipt, replayed: false }
  } catch (error) {
    await db.rollback().catch(() => {})
    if (error.code === 'ER_DUP_ENTRY') throw conflict('This bill or confirmation key was already used. Check recent demo bills.')
    if (['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(error.code)) throw conflict('Stock is being updated. Refresh the preview and retry.')
    throw error
  } finally { db.release() }
}
