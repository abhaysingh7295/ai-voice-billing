import { baseMicros, formatMicros, getBalanceMicros, qty } from './stock.js'
import { requestHash } from '../../shared/requestHash.js'
import { insertMutationAudit } from '../../shared/audit.js'

const badRequest = message => Object.assign(new Error(message), { status: 400 })
const text = (value, field, max) => {
  if (value == null || value === '') return null
  if (typeof value !== 'string' || value.trim().length > max) throw badRequest(`${field} must be text with at most ${max} characters.`)
  return value.trim() || null
}
const id = (value, field) => {
  const result = Number(value)
  if (!Number.isSafeInteger(result) || result < 1) throw badRequest(`${field} must be a valid id.`)
  return result
}

export function validateShopSettings(input = {}) {
  const result = {
    shopName: text(input.shopName, 'Shop name', 180),
    addressLine1: text(input.addressLine1, 'Address line 1', 180),
    addressLine2: text(input.addressLine2, 'Address line 2', 180),
    city: text(input.city, 'City', 120),
    state: text(input.state, 'State', 120),
    stateCode: text(input.stateCode, 'State code', 2),
    pincode: text(input.pincode, 'PIN code', 12),
    gstin: text(input.gstin, 'GSTIN', 15)?.toUpperCase() || null,
    gstRegistrationType: input.gstRegistrationType || null,
  }
  if (result.stateCode && !/^\d{2}$/.test(result.stateCode)) throw badRequest('State code must contain exactly 2 digits.')
  if (result.gstin && !/^[A-Z0-9]{15}$/.test(result.gstin)) throw badRequest('GSTIN must contain 15 letters or digits.')
  if (result.gstin && result.stateCode && !result.gstin.startsWith(result.stateCode)) throw badRequest('GSTIN state prefix must match the configured state code.')
  if (result.gstRegistrationType && !['regular', 'composition'].includes(result.gstRegistrationType)) throw badRequest('GST registration type must be regular or composition.')
  return result
}

export const shopSettingsComplete = settings => Boolean(settings?.shopName && settings?.addressLine1 && settings?.city && settings?.state && settings?.stateCode && settings?.gstin && settings?.gstRegistrationType)

function movementInput(body, type) {
  const direction = type === 'adjustment' ? body.direction : null
  if (type === 'adjustment' && !['in', 'out'].includes(direction)) throw badRequest('Adjustment direction must be in or out.')
  const quantity = qty(body.quantity)
  return {
    productId: id(body.productId, 'Product'), unitId: id(body.unitId, 'Unit'), quantity: quantity.value,
    reason: text(body.reason, 'Reason', 240), direction,
  }
}

async function resolveMovementUnit(connection, input) {
  const [products] = await connection.execute(
    `SELECT p.id, u.id AS baseUnitId, u.code AS baseUnitCode, u.label AS baseUnitLabel
     FROM products p JOIN units u ON u.id = p.base_unit_id
     WHERE p.id = ? AND p.is_active = 1 AND u.is_active = 1 FOR UPDATE`, [input.productId],
  )
  if (!products.length) throw badRequest('Active product not found.')
  const product = products[0]
  if (Number(input.unitId) === Number(product.baseUnitId)) return { ...product, unitId: product.baseUnitId, unitCode: product.baseUnitCode, unitLabel: product.baseUnitLabel, factor: '1.000000' }
  const [rows] = await connection.execute(
    `SELECT c.conversion_to_base AS factor, u.id AS unitId, u.code AS unitCode, u.label AS unitLabel
     FROM product_unit_conversions c JOIN units u ON u.id = c.unit_id
     WHERE c.product_id = ? AND c.unit_id = ? AND u.is_active = 1`, [input.productId, input.unitId],
  )
  if (!rows.length) throw badRequest('Selected unit is not configured for this product.')
  return { ...product, ...rows[0] }
}

async function getMovement(pool, movementId) {
  const [rows] = await pool.execute(
    `SELECT id, product_id AS productId, movement_type AS movementType, quantity,
            unit_code_snapshot AS unitCode, unit_label_snapshot AS unitLabel,
            conversion_to_base AS conversionToBase, quantity_base AS quantityBase,
            reason, source_id AS sourceId, created_at AS createdAt
     FROM inventory_movements WHERE id = ?`, [movementId],
  )
  return rows[0] || null
}

async function replayByKey(pool, key, hash) {
  const [rows] = await pool.execute('SELECT id, request_hash AS requestHash FROM inventory_movements WHERE idempotency_key = ?', [key])
  if (!rows.length) return null
  if (rows[0].requestHash !== hash) throw Object.assign(new Error('Idempotency key was already used with different inventory details.'), { status: 409 })
  return getMovement(pool, rows[0].id)
}

export function registerShopInventoryRoutes(app, pool) {
  app.get('/api/settings/shop', async (_req, res, next) => {
    try {
      const [rows] = await pool.execute('SELECT shop_name AS shopName, address_line1 AS addressLine1, address_line2 AS addressLine2, city, state, state_code AS stateCode, pincode, gstin, gst_registration_type AS gstRegistrationType FROM shop_settings WHERE id = 1')
      if (!rows.length) return res.status(503).json({ error: 'Shop settings migration has not been applied.' })
      return res.json({ ...rows[0], configured: shopSettingsComplete(rows[0]) })
    } catch (error) { return next(error) }
  })

  app.put('/api/settings/shop', async (req, res, next) => {
    let connection
    try {
      const settings = validateShopSettings(req.body)
      connection = await pool.getConnection()
      await connection.beginTransaction()
      await connection.execute(
        `UPDATE shop_settings SET shop_name = ?, address_line1 = ?, address_line2 = ?, city = ?, state = ?,
         state_code = ?, pincode = ?, gstin = ?, gst_registration_type = ? WHERE id = 1`,
        [settings.shopName, settings.addressLine1, settings.addressLine2, settings.city, settings.state,
          settings.stateCode, settings.pincode, settings.gstin, settings.gstRegistrationType],
      )
      await insertMutationAudit(connection, req, 200)
      await connection.commit()
      return res.json({ ...settings, configured: shopSettingsComplete(settings) })
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {})
      if (error.status === 400) return res.status(400).json({ error: error.message })
      return next(error)
    } finally { connection?.release() }
  })

  app.get('/api/inventory', async (req, res, next) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : ''
      const [rows] = await pool.execute(
        `SELECT p.id AS productId, p.name AS productName, p.sku, p.barcode,
                p.reorder_level AS reorderLevel, u.id AS baseUnitId, u.code AS baseUnitCode, u.label AS baseUnitLabel,
                COALESCE(SUM(CASE m.movement_type
                  WHEN 'opening' THEN m.quantity_base WHEN 'purchase_in' THEN m.quantity_base
                  WHEN 'sale_return_in' THEN m.quantity_base WHEN 'adjustment_in' THEN m.quantity_base
                  WHEN 'sale_out' THEN -m.quantity_base WHEN 'purchase_return_out' THEN -m.quantity_base
                  WHEN 'adjustment_out' THEN -m.quantity_base ELSE 0 END), 0) AS onHandBase,
                EXISTS(SELECT 1 FROM inventory_movements o WHERE o.product_id = p.id AND o.movement_type = 'opening') AS openingRecorded,
                COUNT(m.id) > 0 AS hasMovements
         FROM products p JOIN units u ON u.id = p.base_unit_id
         LEFT JOIN inventory_movements m ON m.product_id = p.id
         WHERE p.is_active = 1 AND (? = '' OR p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ?)
         GROUP BY p.id ORDER BY p.name LIMIT 300`, [search, `%${search}%`, `%${search}%`, `%${search}%`],
      )
      return res.json(rows.map(row => ({ ...row, openingRecorded: Boolean(Number(row.openingRecorded)), hasMovements: Boolean(Number(row.hasMovements)), isLowStock: Number(row.onHandBase) <= Number(row.reorderLevel) })))
    } catch (error) { return next(error) }
  })

  app.get('/api/inventory/:productId/aliases', async (req, res, next) => {
    try {
      const [rows] = await pool.execute('SELECT phrase FROM product_voice_aliases WHERE product_id = ? ORDER BY phrase', [id(req.params.productId, 'Product')])
      res.json(rows.map(row => row.phrase))
    } catch (error) { next(error) }
  })

  app.put('/api/inventory/:productId/aliases', async (req, res, next) => {
    let connection
    try {
      const productId = id(req.params.productId, 'Product')
      const input = req.body?.aliases
      if (!Array.isArray(input) || input.length > 20 || input.some(value => typeof value !== 'string')) {
        return res.status(400).json({ error: 'Enter up to 20 pronunciation aliases.' })
      }
      const aliases = [...new Set(input.map(value => value.trim().toLocaleLowerCase('en-IN').replace(/\s+/g, ' ')))]
      if (aliases.some(phrase => !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} '-]{0,99}$/u.test(phrase))) {
        return res.status(400).json({ error: 'Use up to 100 letters, numbers, spaces, apostrophes or hyphens per alias.' })
      }
      connection = await pool.getConnection()
      await connection.beginTransaction()
      const [[product]] = await connection.execute('SELECT id FROM products WHERE id = ? AND is_active = 1 FOR UPDATE', [productId])
      if (!product) {
        await connection.rollback()
        return res.status(404).json({ error: 'Select an active product.' })
      }
      await connection.execute('DELETE FROM product_voice_aliases WHERE product_id = ?', [productId])
      for (const phrase of aliases.sort()) await connection.execute('INSERT INTO product_voice_aliases (product_id, phrase) VALUES (?, ?)', [productId, phrase])
      await insertMutationAudit(connection, req, 200)
      await connection.commit()
      res.json(aliases)
    } catch (error) {
      if (connection) await connection.rollback()
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Another product already uses that pronunciation.' })
      if (error.status === 400) return res.status(400).json({ error: error.message })
      next(error)
    } finally { connection?.release() }
  })

  app.get('/api/inventory/:productId/movements', async (req, res, next) => {
    try {
      const productId = id(req.params.productId, 'Product')
      const [rows] = await pool.execute(
        `SELECT id, movement_type AS movementType, quantity, unit_code_snapshot AS unitCode,
                unit_label_snapshot AS unitLabel, conversion_to_base AS conversionToBase,
                quantity_base AS quantityBase, reason, source_id AS sourceId, created_at AS createdAt
         FROM inventory_movements WHERE product_id = ? ORDER BY id DESC LIMIT 200`, [productId],
      )
      return res.json(rows)
    } catch (error) { return next(error) }
  })

  const record = type => async (req, res, next) => {
    let connection
    const key = req.get('Idempotency-Key')
    if (typeof key !== 'string' || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) return res.status(400).json({ error: 'A unique Idempotency-Key header (8–128 safe characters) is required.' })
    try {
      const input = movementInput(req.body, type)
      if (!input.reason) throw badRequest('A reason/source reference is required for every inventory movement.')
      const hash = requestHash({ ...input, type })
      const prior = await replayByKey(pool, key, hash)
      if (prior) return res.status(200).json(prior)
      connection = await pool.getConnection()
      await connection.beginTransaction()
      const productUnit = await resolveMovementUnit(connection, input)
      const [existing] = await connection.execute('SELECT id, request_hash AS requestHash FROM inventory_movements WHERE idempotency_key = ? FOR UPDATE', [key])
      if (existing.length) {
        await connection.rollback()
        if (existing[0].requestHash !== hash) return res.status(409).json({ error: 'Idempotency key was already used with different inventory details.' })
        return res.status(200).json(await getMovement(pool, existing[0].id))
      }
      const [history] = await connection.execute('SELECT COUNT(*) AS count FROM inventory_movements WHERE product_id = ?', [input.productId])
      let movementType
      if (type === 'opening') {
        if (Number(history[0].count)) throw Object.assign(badRequest('Opening stock can only be recorded before any other movement. Use a reasoned adjustment to correct opening stock.'), { status: 409 })
        movementType = 'opening'
      } else {
        movementType = input.direction === 'in' ? 'adjustment_in' : 'adjustment_out'
        if (movementType === 'adjustment_out') {
          const balance = await getBalanceMicros(connection, input.productId)
          const deduction = baseMicros(input.quantity, productUnit.factor)
          if (deduction > balance) throw Object.assign(badRequest('Adjustment would make stock negative.'), { status: 409 })
        }
      }
      const quantityBase = baseMicros(input.quantity, productUnit.factor)
      if (quantityBase <= 0n) throw badRequest('Quantity rounds to zero in the product base unit.')
      if (quantityBase > 999999999999999999n) throw badRequest('Converted base quantity is outside the supported stock range.')
      const [result] = await connection.execute(
        `INSERT INTO inventory_movements
         (product_id, movement_type, quantity, unit_id, unit_code_snapshot, unit_label_snapshot,
          conversion_to_base, quantity_base, reason, source_id, idempotency_key, request_hash)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        [input.productId, movementType, input.quantity, productUnit.unitId, productUnit.unitCode,
          productUnit.unitLabel, productUnit.factor, formatMicros(quantityBase), input.reason, key, hash],
      )
      await insertMutationAudit(connection, req, 201)
      await connection.commit()
      return res.status(201).json(await getMovement(pool, result.insertId))
    } catch (error) {
      if (connection) await connection.rollback()
      if (error.status) return res.status(error.status).json({ error: error.message })
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'This product already has an opening balance or the idempotency key was used concurrently.' })
      return next(error)
    } finally { connection?.release() }
  }

  app.post('/api/inventory/opening', record('opening'))
  app.post('/api/inventory/adjustments', record('adjustment'))
}
