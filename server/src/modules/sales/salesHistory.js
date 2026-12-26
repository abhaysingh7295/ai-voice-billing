import { collectPayment, paymentHistory, settlement } from '../payments/payments.js'
import { demoCheckoutEnabled, billNumber } from '../billing/demoCheckout.js'
import { fixedMoney } from '../billing/draftItems.js'
import { commitReversal, quoteReversal, saleState, scaled } from './demoReversals.js'
import { buildReceiptPdf } from './receiptPdf.js'

const parseJson = value => typeof value === 'string' ? JSON.parse(value) : value
const forbidden = (message, status = 403) => Object.assign(new Error(message), { status })
const canManage = user => ['Owner/Admin', 'Manager'].includes(user.role)
const istDate = date => new Date(new Date(date).getTime() + 330 * 60000).toISOString().slice(0, 10)
const scope = user => canManage(user)
  ? { where: '1=1', args: [] }
  : { where: 'd.created_by = ?', args: [user.id] }

export function periodTotals(rows, now = new Date()) {
  const today = istDate(now)
  const monday = new Date(today + 'T00:00:00Z')
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7)
  const starts = { today, week: monday.toISOString().slice(0, 10), month: today.slice(0, 8) + '01' }
  return Object.fromEntries(Object.entries(starts).map(([key, start]) => {
    const amount = rows.reduce((total, row) =>
      row.date >= start && row.date <= today ? total + scaled(row.net) : total, 0n)
    return [key, { start, end: today, total: fixedMoney(amount) }]
  }))
}

async function listSales(pool, user) {
  const { where, args } = scope(user)
  // Fetch only summary fields. The POS quick list is capped at 50, history is not.
  const [rows] = await pool.execute(
    `SELECT s.id, d.customer_name_snapshot AS customerName, JSON_LENGTH(s.receipt, '$.items') AS itemCount,
            JSON_UNQUOTE(JSON_EXTRACT(s.receipt, '$.confirmedAt')) AS confirmedAt,
            JSON_UNQUOTE(JSON_EXTRACT(s.receipt, '$.total')) AS total,
            JSON_UNQUOTE(JSON_EXTRACT(s.receipt, '$.payment.amount')) AS initialPaid,
            COALESCE((SELECT SUM(c.amount) FROM demo_sale_collections c WHERE c.sale_id = s.id), 0.00) AS laterPaid,
            r.status_after AS status, r.refunded_total AS refunded
       FROM demo_sales s JOIN invoice_drafts d ON d.public_id = s.draft_public_id
       LEFT JOIN demo_sale_reversals r ON r.id = (
         SELECT a.id FROM demo_sale_reversals a WHERE a.sale_id = s.id ORDER BY a.revision DESC LIMIT 1
       )
       WHERE ${where} ORDER BY s.id DESC`, args,
  )
  return rows.map(({ initialPaid, laterPaid, ...row }) => {
    const net = fixedMoney(scaled(row.total) - scaled(row.refunded || '0.00'))
    return {
      ...row, number: billNumber(row.id), date: istDate(row.confirmedAt), net,
      status: row.status || 'Confirmed', refunded: row.refunded || '0.00',
      ...settlement(net, fixedMoney(scaled(initialPaid) + scaled(laterPaid))),
    }
  })
}

async function readSale(db, req, lock = false) {
  if (!/^[1-9]\d{0,15}$/.test(req.params.id)) throw forbidden('Bill not found.', 404)
  const { where, args } = scope(req.auth)
  const [[sale]] = await db.execute(
    `SELECT s.id, s.receipt, s.confirmed_by AS operatorId FROM demo_sales s
     JOIN invoice_drafts d ON d.public_id = s.draft_public_id
     WHERE s.id = ? AND ${where}${lock ? ' FOR UPDATE' : ''}`, [req.params.id, ...args],
  )
  if (!sale) throw forbidden('Bill not found.', 404)
  const [events] = await db.execute(
    `SELECT r.details, u.display_name AS operatorName FROM demo_sale_reversals r
     JOIN app_users u ON u.id = r.actor_id WHERE sale_id = ? ORDER BY revision`, [sale.id],
  )
  const receipt = { ...parseJson(sale.receipt), id: sale.id, number: billNumber(sale.id), operatorId: sale.operatorId }
  const state = saleState(receipt, events.map(row => ({ ...parseJson(row.details), operatorName: row.operatorName })))
  return paymentHistory(db, state)
}

export function registerSalesRoutes(app, pool, { demoEnabled = demoCheckoutEnabled() } = {}) {
  const route = handler => async (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    try {
      if (!demoEnabled) throw forbidden('Demo sales are disabled on this server.', 409)
      if (!canManage(req.auth) && (req.auth.role !== 'Cashier' || req.method !== 'GET')) {
        throw forbidden('Only an owner or manager can adjust bills or collect balances.')
      }
      await handler(req, res)
    } catch (error) {
      if (error.status) return res.status(error.status).json({ error: error.message })
      next(error)
    }
  }
  app.get('/api/sales', route(async (req, res) => {
    const rows = await listSales(pool, req.auth)
    res.json({ rows, periods: canManage(req.auth) ? periodTotals(rows) : null })
  }))
  app.get('/api/sales/:id', route(async (req, res) => {
    res.json(await readSale(pool, req))
  }))
  app.get('/api/sales/:id/pdf', route(async (req, res) => {
    const sale = await readSale(pool, req)
    const pdf = await buildReceiptPdf(sale)
    res.attachment(`${sale.number}.pdf`).send(pdf)
  }))
  app.post('/api/sales/:id/payments', route(async (req, res) => {
    const result = await collectPayment(pool, req, readSale)
    res.status(result.replayed ? 200 : 201).json(result)
  }))
  app.post('/api/sales/:id/reversals/preview', route(async (req, res) => {
    res.json(quoteReversal(await readSale(pool, req), req.body))
  }))
  app.post('/api/sales/:id/reversals', route(async (req, res) => {
    const result = await commitReversal(pool, req, readSale)
    res.status(result.replayed ? 200 : 201).json(result)
  }))
}
