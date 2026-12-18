import { createHash, randomUUID } from 'node:crypto'
import { shopSettingsComplete } from './shopInventory.js'
import { insertMutationAudit } from './audit.js'
import { canAccessDraft, confirmDemoSale, demoCheckoutEnabled, previewDemoSale, readDemoSale } from './demoCheckout.js'
import { fixedMoney, invalid, moneyCents, readDraftItems, resolveCustomer, resolveLines, validateDraftInput } from './draftItems.js'
export { calculateLineTotal, validateDraftInput } from './draftItems.js'

async function saveLines(connection, publicId, lines) {
  for (const line of lines) {
    await connection.execute(
      `INSERT INTO invoice_draft_items
       (draft_public_id, line_number, product_id, product_name_snapshot, quantity, unit_id,
        unit_code_snapshot, unit_label_snapshot, conversion_to_base_snapshot, base_unit_price_snapshot,
        hsn_code_snapshot, gst_rate_snapshot, tax_inclusive_snapshot, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [publicId, line.lineNumber, line.productId, line.productName, line.quantity, line.unitId,
        line.unitCode, line.unitLabel, line.conversionToBase, line.baseUnitPrice, line.hsnCode,
        line.gstRate, line.taxInclusive ? 1 : 0, line.lineTotal],
    )
  }
}

async function loadSavedDraft(pool, publicId, demoEnabled) {
  const [drafts] = await pool.execute(
    `SELECT d.public_id AS id, d.customer_id AS customerId, d.customer_name_snapshot AS customerName,
            d.status, d.version, d.confirmed_invoice_id AS confirmedInvoiceId, d.created_at AS createdAt, d.updated_at AS updatedAt
     FROM invoice_drafts d WHERE d.public_id = ?`, [publicId],
  )
  if (!drafts.length) return null
  const items = await readDraftItems(pool, publicId)
  const subtotalCents = items.reduce((sum, item) => sum + moneyCents(item.lineTotal), 0n)
  if (demoEnabled) {
    const receipt = drafts[0].status === 'confirmed' ? await readDemoSale(pool, publicId, true) : null
    return {
      ...drafts[0], items, receipt, subtotal: fixedMoney(subtotalCents),
      tax: receipt?.tax ?? null, total: receipt?.total ?? null,
      taxStatus: receipt ? 'demo-confirmed' : 'preview-required',
      confirmationReady: false, confirmationBlockers: [drafts[0].status === 'open' ? 'preview-required' : 'draft-closed'],
    }
  }
  const missingProductTax = items.some(item => item.gstRate == null || item.hsnCode == null)
  const [settingsRows] = await pool.execute('SELECT shop_name AS shopName, address_line1 AS addressLine1, city, state, state_code AS stateCode, gstin, gst_registration_type AS gstRegistrationType FROM shop_settings WHERE id = 1')
  const shopConfigured = shopSettingsComplete(settingsRows[0])
  const blockers = [
    'inventory-sale-confirmation-not-connected',
    'gst-calculation-and-invoice-tax-snapshots-not-implemented',
    ...(!shopConfigured ? ['shop-gst-profile-incomplete'] : []),
    ...(missingProductTax ? ['product-tax-classification-incomplete'] : []),
  ]
  return {
    ...drafts[0], items,
    subtotal: fixedMoney(subtotalCents), tax: null, total: null,
    taxStatus: missingProductTax ? 'product-tax-data-incomplete' : shopConfigured ? 'tax-engine-not-implemented' : 'shop-tax-configuration-required',
    confirmationReady: false, confirmationBlockers: blockers,
  }
}

function requestHash(input) { return createHash('sha256').update(JSON.stringify(input)).digest('hex') }

async function draftForAccess(pool, publicId, user) {
  const [rows] = await pool.execute('SELECT public_id, created_by FROM invoice_drafts WHERE public_id = ?', [publicId])
  if (!rows.length || !canAccessDraft(user, rows[0])) return null
  return rows[0]
}

export function registerInvoiceDraftRoutes(app, pool, { demoEnabled = demoCheckoutEnabled() } = {}) {
  const readDraft = (executor, id) => loadSavedDraft(executor, id, demoEnabled)

  app.post('/api/invoices/drafts/preview', async (req, res, next) => {
    if (!demoEnabled) return res.status(409).json({ error: 'Demo checkout is off. You can still save and edit drafts.' })
    try {
      return res.json(await previewDemoSale(pool, req.auth, req.body))
    } catch (error) {
      if (error.status) return res.status(error.status).json({ error: error.message })
      return next(error)
    }
  })

  app.get('/api/invoices/drafts', async (req, res, next) => {
    try {
      const status = ['open', 'confirmed', 'cancelled'].includes(req.query.status) ? req.query.status : 'open'
      const cashier = req.auth?.role === 'Cashier'
      const [rows] = await pool.execute(`SELECT public_id AS id FROM invoice_drafts WHERE status = ? ${cashier ? 'AND created_by = ?' : ''} ORDER BY updated_at DESC LIMIT 50`, cashier ? [status, req.auth.id] : [status])
      return res.json(await Promise.all(rows.map(row => readDraft(pool, row.id))))
    } catch (error) { return next(error) }
  })

  app.post('/api/invoices/drafts', async (req, res, next) => {
    const idempotencyKey = req.get('Idempotency-Key')
    if (typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)) return res.status(400).json({ error: 'A unique Idempotency-Key header (8–128 safe characters) is required.' })
    let connection
    try {
      const input = validateDraftInput(req.body)
      const hash = requestHash(input)
      const [existing] = await pool.execute('SELECT public_id AS id, request_hash AS requestHash, created_by FROM invoice_drafts WHERE idempotency_key = ?', [idempotencyKey])
      if (existing.length) {
        if (existing[0].requestHash !== hash) return res.status(409).json({ error: 'That idempotency key was already used with different draft details.' })
        if (!canAccessDraft(req.auth, existing[0])) return res.status(404).json({ error: 'Draft not found.' })
        return res.status(200).json(await readDraft(pool, existing[0].id))
      }
      connection = await pool.getConnection()
      await connection.beginTransaction()
      const customer = await resolveCustomer(connection, input)
      const lines = await resolveLines(connection, input)
      const publicId = randomUUID()
      await connection.execute(
        'INSERT INTO invoice_drafts (public_id, idempotency_key, request_hash, customer_id, customer_name_snapshot, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [publicId, idempotencyKey, hash, customer.id, customer.name, req.auth?.id || null, req.auth?.id || null],
      )
      await saveLines(connection, publicId, lines)
      await insertMutationAudit(connection, req, 201)
      await connection.commit()
      return res.status(201).json(await readDraft(pool, publicId))
    } catch (error) {
      if (connection) await connection.rollback()
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'That idempotency key was used concurrently. Retry with the same key to retrieve the draft.' })
      if (error.status === 400) return res.status(400).json({ error: error.message })
      return next(error)
    } finally { connection?.release() }
  })

  app.get('/api/invoices/drafts/:id', async (req, res, next) => {
    try {
      if (!await draftForAccess(pool, req.params.id, req.auth)) return res.status(404).json({ error: 'Draft not found.' })
      const draft = await readDraft(pool, req.params.id)
      return draft ? res.json(draft) : res.status(404).json({ error: 'Draft not found.' })
    } catch (error) { return next(error) }
  })

  app.put('/api/invoices/drafts/:id', async (req, res, next) => {
    let connection
    try {
      const input = validateDraftInput(req.body)
      const expectedVersion = Number(req.body?.expectedVersion)
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) throw invalid('A valid expectedVersion is required to update a draft.')
      connection = await pool.getConnection()
      await connection.beginTransaction()
      const [drafts] = await connection.execute('SELECT status, version, created_by FROM invoice_drafts WHERE public_id = ? FOR UPDATE', [req.params.id])
      if (!drafts.length) { await connection.rollback(); return res.status(404).json({ error: 'Draft not found.' }) }
      if (!canAccessDraft(req.auth, drafts[0])) { await connection.rollback(); return res.status(404).json({ error: 'Draft not found.' }) }
      if (drafts[0].status !== 'open') { await connection.rollback(); return res.status(409).json({ error: 'Only open drafts can be edited.' }) }
      if (Number(drafts[0].version) !== expectedVersion) { await connection.rollback(); return res.status(409).json({ error: 'Draft changed since it was loaded. Reload before editing.' }) }
      const customer = await resolveCustomer(connection, input)
      const lines = await resolveLines(connection, input)
      await connection.execute('UPDATE invoice_drafts SET customer_id = ?, customer_name_snapshot = ?, updated_by = ?, version = version + 1 WHERE public_id = ?', [customer.id, customer.name, req.auth?.id || null, req.params.id])
      await connection.execute('DELETE FROM invoice_draft_items WHERE draft_public_id = ?', [req.params.id])
      await saveLines(connection, req.params.id, lines)
      await insertMutationAudit(connection, req, 200)
      await connection.commit()
      return res.json(await readDraft(pool, req.params.id))
    } catch (error) {
      if (connection) await connection.rollback()
      if (error.status === 400) return res.status(400).json({ error: error.message })
      return next(error)
    } finally { connection?.release() }
  })

  app.post('/api/invoices/drafts/:id/cancel', async (req, res, next) => {
    let connection
    try {
      connection = await pool.getConnection()
      await connection.beginTransaction()
      const [drafts] = await connection.execute('SELECT status, created_by FROM invoice_drafts WHERE public_id = ? FOR UPDATE', [req.params.id])
      if (!drafts.length || !canAccessDraft(req.auth, drafts[0])) { await connection.rollback(); return res.status(404).json({ error: 'Draft not found.' }) }
      if (drafts[0].status !== 'open') {
        await connection.rollback()
        const draft = await readDraft(pool, req.params.id)
        return draft ? res.status(409).json({ error: 'Only open drafts can be cancelled.', draft }) : res.status(404).json({ error: 'Draft not found.' })
      }
      const cashierClause = req.auth?.role === 'Cashier' ? ' AND created_by = ?' : ''
      const values = req.auth?.role === 'Cashier' ? [req.auth.id, req.params.id, req.auth.id] : [req.auth?.id || null, req.params.id]
      await connection.execute(`UPDATE invoice_drafts SET updated_by = ?, status = 'cancelled', version = version + 1 WHERE public_id = ? AND status = 'open'${cashierClause}`, values)
      await insertMutationAudit(connection, req, 200)
      await connection.commit()
      return res.json(await readDraft(pool, req.params.id))
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {})
      return next(error)
    } finally { connection?.release() }
  })

  app.post('/api/invoices/drafts/:id/confirm', async (req, res, next) => {
    try {
      if (demoEnabled && req.body?.confirmDemo === true) {
        const result = await confirmDemoSale(pool, req)
        return res.status(result.replayed ? 200 : 201).json(result)
      }
      if (!await draftForAccess(pool, req.params.id, req.auth)) return res.status(404).json({ error: 'Draft not found.' })
      const draft = await readDraft(pool, req.params.id)
      if (!draft) return res.status(404).json({ error: 'Draft not found.' })
      return res.status(409).json({
        error: 'Real invoices are disabled. Only a reviewed demo bill can be confirmed in local demo mode.',
        draft,
        blockers: draft.confirmationBlockers,
      })
    } catch (error) {
      if (error.status) return res.status(error.status).json({ error: error.message })
      return next(error)
    }
  })
}
