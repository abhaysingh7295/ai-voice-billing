import { insertMutationAudit } from '../../shared/audit.js'
import { invalid } from '../billing/draftItems.js'
import { demoCheckoutEnabled } from '../billing/demoCheckout.js'
import { listPurchases, processPurchase } from './purchaseService.js'

export function registerPurchaseRoutes(app, pool, { demoEnabled = demoCheckoutEnabled() } = {}) {
  app.use('/api/purchases', (_req, res, next) => demoEnabled ? next() :
    res.status(403).json({ error: 'Purchases are available only in the local demo.' }))

  app.get('/api/purchases', async (req, res, next) => {
    try {
      const before = Number(req.query.before || Number.MAX_SAFE_INTEGER)
      if (!Number.isSafeInteger(before) || before <= 0) return res.status(400).json({ error: 'Invalid page.' })
      res.json(await listPurchases(pool, before))
    } catch (error) { next(error) }
  })

  const handle = (returning, commit) => async (req, res, next) => {
    try {
      const body = req.body || {}
      const id = returning ? Number(req.params.id) : null
      if (returning && (!Number.isSafeInteger(id) || id < 1)) throw invalid('Choose a purchase.')
      const key = req.get('Idempotency-Key')
      if (commit && (body.confirm !== true || !/^[A-Za-z0-9._:-]{8,128}$/.test(key || ''))) {
        throw invalid('Confirm explicitly with a valid idempotency key.')
      }
      const result = await processPurchase(pool, {
        id, body, commit, key, actorId: req.auth.id,
        audit: db => insertMutationAudit(db, req, 201),
      })
      res.status(commit && !result.replayed ? 201 : 200).json(result)
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Purchase or return already recorded. Refresh history.' })
      if ([400, 404, 409].includes(error.status)) return res.status(error.status).json({ error: error.message })
      next(error)
    }
  }

  app.post('/api/purchases/preview', handle(false, false))
  app.post('/api/purchases', handle(false, true))
  app.post('/api/purchases/:id/returns/preview', handle(true, false))
  app.post('/api/purchases/:id/returns', handle(true, true))
}
