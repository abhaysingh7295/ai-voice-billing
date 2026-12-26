import { fixedMoney, invalid, moneyCents } from '../billing/draftItems.js'
import { requestHash } from '../../shared/requestHash.js'
import { withTransaction } from '../../database/transaction.js'
import { insertMutationAudit } from '../../shared/audit.js'

const conflict = message => Object.assign(new Error(message), { status: 409 })
const cents = amount => BigInt(amount.replace('.', ''))

function tender(input) {
  if (!['cash', 'upi', 'card', 'bank'].includes(input?.method)) throw invalid('Select a demo payment method.')
  if (typeof input.amount !== 'string' || !/^\d{1,10}(?:\.\d{1,2})?$/.test(input.amount) || moneyCents(input.amount) <= 0n) {
    throw invalid('Enter a positive amount with up to two decimal places.')
  }
  const reference = input.reference ?? ''
  if (typeof reference !== 'string' || reference.length > 80 || /[\u0000-\u001f]/.test(reference)) throw invalid('Use a reference of up to 80 characters.')
  return { method: input.method, amount: fixedMoney(moneyCents(input.amount)), reference: reference.trim() }
}

export function checkoutPayment(total, plan, customerId, role) {
  if (plan === undefined) return { method: 'demo-cash', amount: total, balance: '0.00' }
  if (!Array.isArray(plan?.parts) || plan.parts.length > 5) throw invalid('Use up to five payment lines.')
  const parts = plan.parts.map(tender)
  const paid = parts.reduce((sum, row) => sum + cents(row.amount), 0n)
  const due = cents(total) - paid
  if (due < 0n) throw invalid('Payment exceeds the bill total.')
  if (due && !(plan.credit === true && customerId && role === 'Owner/Admin')) {
    throw invalid('Pay in full or have an owner approve credit for a saved customer.')
  }
  return { method: 'demo-plan', parts, amount: fixedMoney(paid), balance: fixedMoney(due) }
}

export function settlement(net, collected) {
  const delta = cents(net) - cents(collected)
  return {
    collected,
    due: fixedMoney(delta > 0n ? delta : 0n),
    refundedPayment: fixedMoney(delta < 0n ? -delta : 0n),
  }
}

export async function paymentHistory(db, sale) {
  const [rows] = await db.execute(
    `SELECT c.id, c.method, c.amount, c.payment_reference AS reference, u.display_name AS operatorName,
            DATE_FORMAT(c.recorded_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS recordedAt
       FROM demo_sale_collections c JOIN app_users u ON u.id = c.actor_id
      WHERE c.sale_id = ? ORDER BY c.id`, [sale.id])
  const initial = sale.payment.parts ?? [{ method: 'cash', amount: sale.payment.amount }]
  const payments = [...initial.map(item => ({ ...item, recordedAt: sale.confirmedAt })), ...rows]
  const collected = fixedMoney(payments.reduce((sum, item) => sum + cents(item.amount), 0n))
  return { ...sale, payments, collectionCount: rows.length, ...settlement(sale.net, collected) }
}

export function collectPayment(pool, req, readSale) {
  const key = req.get('Idempotency-Key')
  if (req.body?.confirm !== true || !/^[A-Za-z0-9._:-]{8,128}$/.test(key || '')) throw invalid('Explicit confirmation and a retry key are required.')
  const payment = tender(req.body)
  const hash = requestHash({ actor: req.auth.id, sale: req.params.id, body: req.body })
  return withTransaction(pool, async db => {
    // Use the same sale lock as returns so the balance cannot change during collection.
    const sale = await readSale(db, req, true)
    const [[prior]] = await db.execute('SELECT id, request_hash FROM demo_sale_collections WHERE idempotency_key = ?', [key])
    if (prior) {
      if (prior.request_hash !== hash) throw conflict('This payment key has already been used.')
      return { id: prior.id, replayed: true }
    }
    if (req.body.expectedDue !== sale.due || cents(payment.amount) > cents(sale.due)) {
      throw conflict('Check the current unpaid balance before collecting.')
    }
    try {
      const [result] = await db.execute(
        `INSERT INTO demo_sale_collections (sale_id, actor_id, method, amount, payment_reference, recorded_at, idempotency_key, request_hash)
         VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3), ?, ?)`,
        [sale.id, req.auth.id, payment.method, payment.amount, payment.reference, key, hash])
      await insertMutationAudit(db, req, 201)
      return { id: result.insertId, replayed: false }
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') throw conflict('This payment key has already been used.')
      throw error
    }
  }, { readCommitted: true })
}
