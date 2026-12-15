import { createHash, randomUUID } from 'node:crypto'
import { shopSettingsComplete } from './shopInventory.js'
import { insertMutationAudit } from './audit.js'

const invalid = message => Object.assign(new Error(message), { status: 400 })
const moneyCents = value => {
  const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(String(value))
  if (!match) throw invalid('Product price is outside the supported money range.')
  return BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0') || 0)
}
const quantityMilli = value => {
  const match = /^(\d{1,9})(?:\.(\d{1,3}))?$/.exec(String(value))
  if (!match) throw invalid('Quantity must be positive with up to 3 decimal places.')
  const milli = BigInt(match[1]) * 1000n + BigInt((match[2] || '').padEnd(3, '0') || 0)
  if (!milli || milli > 1000000000000n) throw invalid('Quantity must be positive and within the supported range.')
  return { milli, value: `${match[1]}.${(match[2] || '').padEnd(3, '0')}` }
}
const factorMicros = value => {
  const match = /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(String(value))
  if (!match) throw invalid('Product unit conversion is invalid.')
  return BigInt(match[1]) * 1000000n + BigInt((match[2] || '').padEnd(6, '0') || 0)
}
const fixedMoney = cents => `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`
export function calculateLineTotal({ baseUnitPrice, quantity, conversionToBase }) {
  const quantityValue = quantityMilli(quantity).milli
  const factor = factorMicros(conversionToBase)
  const rawCents = moneyCents(baseUnitPrice) * quantityValue * factor
  return fixedMoney((rawCents + 500000000n) / 1000000000n)
}
const normalizedText = (value, field, max, required = false) => {
  if (value == null || value === '') {
    if (required) throw invalid(`${field} is required.`)
    return null
  }
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) throw invalid(`${field} must be text of at most ${max} characters.`)
  return value.trim() || null
}
const positiveId = (value, field, optional = false) => {
  if ((value == null || value === '') && optional) return null
  const id = Number(value)
  if (!Number.isSafeInteger(id) || id <= 0) throw invalid(`${field} must be a valid id.`)
  return id
}

export function validateDraftInput(body = {}) {
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 100) throw invalid('A draft must contain 1 to 100 product lines.')
  const customerId = positiveId(body.customerId, 'Customer', true)
  const customerName = normalizedText(body.customerName, 'Customer name', 180)
  if (customerId && customerName) throw invalid('Choose either an existing customer or a customer name, not both.')
  const items = body.items.map((item, index) => {
    if (!item || typeof item.quantity !== 'string' && typeof item.quantity !== 'number') throw invalid(`Line ${index + 1} quantity is invalid.`)
    const quantity = quantityMilli(item.quantity)
    return { productId: positiveId(item.productId, `Line ${index + 1} product`), unitId: positiveId(item.unitId, `Line ${index + 1} unit`), quantity: quantity.value }
  })
  return { customerId, customerName, items }
}

async function resolveLines(connection, input) {
  const lines = []
  for (const [index, item] of input.items.entries()) {
    const [[product]] = await connection.execute(
      `SELECT p.id, p.name, p.selling_price AS baseUnitPrice, p.hsn_code AS hsnCode,
              p.gst_rate AS gstRate, p.tax_inclusive AS taxInclusive,
              u.id AS baseUnitId, u.code AS baseUnitCode, u.label AS baseUnitLabel
       FROM products p JOIN units u ON u.id = p.base_unit_id
       WHERE p.id = ? AND p.is_active = 1 AND u.is_active = 1`, [item.productId],
    )
    if (!product) throw invalid(`Product on line ${index + 1} is unavailable. Refresh the catalog and try again.`)
    let unit = { id: product.baseUnitId, code: product.baseUnitCode, label: product.baseUnitLabel, factor: '1.000000' }
    if (item.unitId !== Number(product.baseUnitId)) {
      const [conversions] = await connection.execute(
        `SELECT c.conversion_to_base AS factor, u.id, u.code, u.label
         FROM product_unit_conversions c JOIN units u ON u.id = c.unit_id
         WHERE c.product_id = ? AND c.unit_id = ? AND u.is_active = 1`, [item.productId, item.unitId],
      )
      if (!conversions.length) throw invalid(`Unit on line ${index + 1} is not configured for ${product.name}.`)
      unit = conversions[0]
    }
    lines.push({
      lineNumber: index + 1, productId: product.id, productName: product.name,
      quantity: item.quantity, unitId: unit.id, unitCode: unit.code, unitLabel: unit.label,
      conversionToBase: unit.factor, baseUnitPrice: product.baseUnitPrice,
      hsnCode: product.hsnCode, gstRate: product.gstRate, taxInclusive: Boolean(Number(product.taxInclusive)),
      lineTotal: calculateLineTotal({ baseUnitPrice: product.baseUnitPrice, quantity: item.quantity, conversionToBase: unit.factor }),
    })
  }
  return lines
}

async function resolveCustomer(connection, input) {
  if (!input.customerId) return { id: null, name: input.customerName }
  const [rows] = await connection.execute('SELECT id, name FROM clients WHERE id = ?', [input.customerId])
  if (!rows.length) throw invalid('Customer was not found. Refresh and choose a valid customer or walk-in.')
  return { id: rows[0].id, name: rows[0].name }
}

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

async function readDraft(pool, publicId) {
  const [drafts] = await pool.execute(
    `SELECT d.public_id AS id, d.customer_id AS customerId, d.customer_name_snapshot AS customerName,
            d.status, d.version, d.confirmed_invoice_id AS confirmedInvoiceId, d.created_at AS createdAt, d.updated_at AS updatedAt
     FROM invoice_drafts d WHERE d.public_id = ?`, [publicId],
  )
  if (!drafts.length) return null
  const [items] = await pool.execute(
    `SELECT line_number AS lineNumber, product_id AS productId, product_name_snapshot AS productName,
            quantity, unit_id AS unitId, unit_code_snapshot AS unitCode, unit_label_snapshot AS unitLabel,
            conversion_to_base_snapshot AS conversionToBase, base_unit_price_snapshot AS baseUnitPrice,
            hsn_code_snapshot AS hsnCode, gst_rate_snapshot AS gstRate, tax_inclusive_snapshot AS taxInclusive,
            line_total AS lineTotal
     FROM invoice_draft_items WHERE draft_public_id = ? ORDER BY line_number`, [publicId],
  )
  const subtotalCents = items.reduce((sum, item) => sum + moneyCents(item.lineTotal), 0n)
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
    ...drafts[0], items: items.map(item => ({ ...item, taxInclusive: Boolean(Number(item.taxInclusive)) })),
    subtotal: fixedMoney(subtotalCents), tax: null, total: null,
    taxStatus: missingProductTax ? 'product-tax-data-incomplete' : shopConfigured ? 'tax-engine-not-implemented' : 'shop-tax-configuration-required',
    confirmationReady: false, confirmationBlockers: blockers,
  }
}

function requestHash(input) { return createHash('sha256').update(JSON.stringify(input)).digest('hex') }

function canAccessDraft(user, draft) {
  return user?.role !== 'Cashier' || Number(draft.created_by) === Number(user.id)
}

async function draftForAccess(pool, publicId, user) {
  const [rows] = await pool.execute('SELECT public_id, created_by FROM invoice_drafts WHERE public_id = ?', [publicId])
  if (!rows.length || !canAccessDraft(user, rows[0])) return null
  return rows[0]
}

export function registerInvoiceDraftRoutes(app, pool) {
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
      if (!await draftForAccess(pool, req.params.id, req.auth)) return res.status(404).json({ error: 'Draft not found.' })
      const draft = await readDraft(pool, req.params.id)
      if (!draft) return res.status(404).json({ error: 'Draft not found.' })
      return res.status(409).json({
        error: 'This workspace is not ready to issue a grocery invoice. The draft remains saved and unchanged.',
        draft,
        blockers: draft.confirmationBlockers,
      })
    } catch (error) { return next(error) }
  })
}
