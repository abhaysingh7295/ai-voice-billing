import express from 'express'
import cors from 'cors'
import { registerProductRoutes } from './modules/catalog/products.js'
import { registerInvoiceDraftRoutes } from './modules/billing/invoiceDrafts.js'
import { registerSalesRoutes } from './modules/sales/salesHistory.js'
import { registerShopInventoryRoutes } from './modules/inventory/shopInventory.js'
import { registerPartyRoutes } from './modules/contacts/parties.js'
import { registerPurchaseRoutes } from './modules/purchases/purchases.js'
import { authorizeApiRequest, createAuthentication, originGuard, securityHeaders } from './modules/auth/auth.js'
import { registerVoiceRoutes } from './modules/voice/voiceRoutes.js'
import { registerArchiveRoutes } from './modules/archive/archive.js'
import { errorHandler } from './middleware/errorHandler.js'

const features = [
  registerProductRoutes,
  registerInvoiceDraftRoutes,
  registerSalesRoutes,
  registerShopInventoryRoutes,
  registerPartyRoutes,
  registerPurchaseRoutes,
  registerVoiceRoutes,
  registerArchiveRoutes,
]

export function createApp(pool) {
  const app = express()
  const allowedOrigins = (process.env.AUTH_ALLOWED_ORIGINS || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173,http://127.0.0.1:5173'))
    .split(',').map(origin => origin.trim()).filter(Boolean)
  app.use(securityHeaders)
  app.use(cors({ origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)), credentials: true }))
  app.use(express.json({ limit: '1mb' }))
  app.use('/api', originGuard(allowedOrigins))

  app.get('/api/health', async (_req, res) => {
    try { await pool.query('SELECT 1'); res.json({ status: 'ok', database: 'connected' }) }
    catch { res.status(503).json({ status: 'error', database: 'unavailable' }) }
  })

  const authentication = createAuthentication(pool)
  authentication.registerRoutes(app)
  app.use('/api', authentication.authenticate)
  app.use('/api', authorizeApiRequest)

  // Keep full request paths in audit events. Each feature owns its routes.
  for (const register of features) {
    const router = express.Router()
    register(router, pool)
    app.use(router)
  }

  app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found.' }))
  app.use(errorHandler)
  return app
}
