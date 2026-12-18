import 'dotenv/config'
import mysql from 'mysql2/promise'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const databaseName = process.env.SEED_DATABASE_NAME || ''
if (databaseName !== 'voice_ledger' || process.env.CONFIRM_VERIFIED_BUSINESS_SEED !== 'APPLY_TO_LOCAL_VOICE_LEDGER') {
  throw new Error('Set SEED_DATABASE_NAME=voice_ledger and CONFIRM_VERIFIED_BUSINESS_SEED=APPLY_TO_LOCAL_VOICE_LEDGER to seed verified business data.')
}

const inputPath = process.env.BUSINESS_SEED_FILE
if (!inputPath) throw new Error('Set BUSINESS_SEED_FILE to the owner-supplied verified JSON file.')
const config = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: databaseName,
  waitForConnections: true,
  connectionLimit: 1,
}
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const requiredText = (value, field, max) => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error(`${field} is required and must be at most ${max} characters.`)
  return value.trim()
}
const optionalText = (value, field, max) => {
  if (value == null || value === '') return null
  return requiredText(value, field, max)
}
const decimal = (value, field, maxWhole, maxFraction, { allowZero = true, allowNull = false } = {}) => {
  if (allowNull && value == null) return null
  const match = new RegExp(`^(\\d{1,${maxWhole}})(?:\\.(\\d{1,${maxFraction}}))?$`).exec(String(value))
  if (!match || (!allowZero && BigInt(match[1]) === 0n && BigInt(match[2] || '0') === 0n)) {
    throw new Error(`${field} must be a non-negative decimal with at most ${maxFraction} fractional digits.`)
  }
  return `${match[1]}.${(match[2] || '').padEnd(maxFraction, '0')}`
}
const validDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function validateInput(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Seed file must contain a JSON object.')
  const verifiedBy = requiredText(raw.verifiedBy, 'verifiedBy', 180)
  if (!validDate(raw.verifiedAt)) throw new Error('verifiedAt must be a real date in YYYY-MM-DD format.')
  if (raw.gstStatusConfirmed !== true) throw new Error('Set gstStatusConfirmed=true only after confirming the shop registration status with the owner/CA.')
  const sourceReference = requiredText(raw.sourceReference, 'sourceReference', 180)
  const shop = raw.shop
  if (!shop || typeof shop !== 'object') throw new Error('A verified shop object is required.')
  const gstin = optionalText(shop.gstin, 'shop.gstin', 15)?.toUpperCase() || null
  const stateCode = requiredText(shop.stateCode, 'shop.stateCode', 2)
  if (!/^\d{2}$/.test(stateCode)) throw new Error('shop.stateCode must contain exactly two digits.')
  if (gstin && (!/^[A-Z0-9]{15}$/.test(gstin) || !gstin.startsWith(stateCode))) throw new Error('shop.gstin must be a valid 15-character value with a matching state-code prefix.')
  const gstRegistrationType = shop.gstRegistrationType ?? null
  if (gstRegistrationType !== null && !['regular', 'composition'].includes(gstRegistrationType)) throw new Error('shop.gstRegistrationType must be regular, composition, or null for a confirmed unregistered shop.')
  if (Boolean(gstin) !== Boolean(gstRegistrationType)) throw new Error('Provide both GSTIN and registration type for a registered shop, or set both to null for an unregistered shop.')
  const normalizedShop = {
    shopName: requiredText(shop.shopName, 'shop.shopName', 180),
    addressLine1: requiredText(shop.addressLine1, 'shop.addressLine1', 180),
    addressLine2: optionalText(shop.addressLine2, 'shop.addressLine2', 180),
    city: requiredText(shop.city, 'shop.city', 120),
    state: requiredText(shop.state, 'shop.state', 120),
    stateCode,
    pincode: requiredText(shop.pincode, 'shop.pincode', 12),
    gstin,
    gstRegistrationType,
  }
  if (!Array.isArray(raw.products) || raw.products.length === 0) throw new Error('Add at least one actual product to products[].')
  if (raw.categories != null && !Array.isArray(raw.categories)) throw new Error('categories must be an array.')
  const categories = (raw.categories || []).map((item, i) => requiredText(item, `categories[${i}]`, 120))
  const categorySet = new Set(categories)
  const seenSkus = new Set()
  const products = raw.products.map((item, index) => {
    const field = `products[${index}]`
    if (!item || typeof item !== 'object') throw new Error(`${field} must be an object.`)
    const sku = requiredText(item.sku, `${field}.sku`, 64)
    if (seenSkus.has(sku)) throw new Error(`Duplicate SKU ${sku} in seed file.`)
    seenSkus.add(sku)
    const category = optionalText(item.category, `${field}.category`, 120)
    if (category && !categorySet.has(category)) categorySet.add(category)
    const taxInclusive = item.taxInclusive
    if (typeof taxInclusive !== 'boolean') throw new Error(`${field}.taxInclusive must be explicitly true or false.`)
    const gstRate = item.gstRate == null ? null : decimal(item.gstRate, `${field}.gstRate`, 3, 2)
    if (gstRate != null && Number(gstRate) > 100) throw new Error(`${field}.gstRate must be between 0 and 100.`)
    const hsnCode = optionalText(item.hsnCode, `${field}.hsnCode`, 20)
    const taxVerifiedBy = (gstRate != null || hsnCode) ? requiredText(item.taxVerifiedBy, `${field}.taxVerifiedBy`, 180) : null
    const conversions = item.conversions ?? []
    if (!Array.isArray(conversions)) throw new Error(`${field}.conversions must be an array.`)
    const baseUnit = requiredText(item.baseUnit, `${field}.baseUnit`, 30)
    const seenUnits = new Set([baseUnit])
    const normalizedConversions = conversions.map((conversion, i) => {
      const unit = requiredText(conversion.unit, `${field}.conversions[${i}].unit`, 30)
      if (seenUnits.has(unit)) throw new Error(`${field} has a duplicate/base-unit conversion for ${unit}.`)
      seenUnits.add(unit)
      return { unit, factor: decimal(conversion.conversionToBase, `${field}.conversions[${i}].conversionToBase`, 12, 6, { allowZero: false }) }
    })
    let openingStock = null
    if (item.openingStock != null) {
      const opening = item.openingStock
      const quantity = decimal(opening.quantity, `${field}.openingStock.quantity`, 9, 3, { allowZero: false })
      const asOfDate = opening.asOfDate
      if (!validDate(asOfDate)) throw new Error(`${field}.openingStock.asOfDate must be a real YYYY-MM-DD date.`)
      const countedBy = requiredText(opening.countedBy, `${field}.openingStock.countedBy`, 180)
      const unit = requiredText(opening.unit, `${field}.openingStock.unit`, 30)
      if (unit !== baseUnit && !normalizedConversions.some(value => value.unit === unit)) throw new Error(`${field}.openingStock.unit must be its base unit or a configured conversion.`)
      openingStock = { quantity, asOfDate, countedBy, unit }
    }
    return {
      name: requiredText(item.name, `${field}.name`, 180), sku,
      barcode: optionalText(item.barcode, `${field}.barcode`, 128), category,
      brand: optionalText(item.brand, `${field}.brand`, 120),
      description: optionalText(item.description, `${field}.description`, 500),
      hsnCode, gstRate, taxInclusive,
      purchaseCost: item.purchaseCost == null ? null : decimal(item.purchaseCost, `${field}.purchaseCost`, 10, 2),
      sellingPrice: decimal(item.sellingPrice, `${field}.sellingPrice`, 10, 2),
      mrp: item.mrp == null ? null : decimal(item.mrp, `${field}.mrp`, 10, 2),
      baseUnit, reorderLevel: decimal(item.reorderLevel, `${field}.reorderLevel`, 9, 3),
      taxVerifiedBy, conversions: normalizedConversions, openingStock,
    }
  })
  return { verifiedBy, verifiedAt: raw.verifiedAt, sourceReference, gstStatusConfirmed: true, shop: normalizedShop, categories: [...categorySet], products }
}

function normalizedProductMatches(row, product, categoryId, unitId) {
  return row.name === product.name && row.sku === product.sku && row.barcode === product.barcode
    && Number(row.category_id || 0) === Number(categoryId || 0) && row.brand === product.brand
    && row.description === product.description && row.hsn_code === product.hsnCode
    && String(row.gst_rate ?? '') === String(product.gstRate ?? '')
    && Number(row.tax_inclusive) === Number(product.taxInclusive)
    && String(row.purchase_cost ?? '') === String(product.purchaseCost ?? '')
    && String(row.selling_price) === product.sellingPrice && String(row.mrp ?? '') === String(product.mrp ?? '')
    && Number(row.base_unit_id) === Number(unitId) && String(row.reorder_level) === product.reorderLevel
}

async function seed() {
  const raw = JSON.parse(await readFile(path.resolve(inputPath), 'utf8'))
  const input = validateInput(raw)
  const pool = mysql.createPool(config)
  let connection
  try {
    connection = await pool.getConnection()
    await connection.beginTransaction()
    const [[owner]] = await connection.execute("SELECT id FROM app_users WHERE role = 'Owner/Admin' AND is_active = 1 ORDER BY id LIMIT 1 FOR UPDATE")
    if (!owner) throw new Error('An active Owner/Admin account is required before importing business data.')

    const [[settings]] = await connection.execute('SELECT * FROM shop_settings WHERE id = 1 FOR UPDATE')
    if (!settings) throw new Error('shop_settings migration is missing.')
    const settingsFields = {
      shop_name: input.shop.shopName, address_line1: input.shop.addressLine1, address_line2: input.shop.addressLine2,
      city: input.shop.city, state: input.shop.state, state_code: input.shop.stateCode, pincode: input.shop.pincode,
      gstin: input.shop.gstin, gst_registration_type: input.shop.gstRegistrationType,
    }
    for (const [column, value] of Object.entries(settingsFields)) {
      if (settings[column] != null && value != null && String(settings[column]) !== String(value)) {
        throw new Error(`Existing shop setting ${column} differs from this verified import; refusing to overwrite it.`)
      }
    }

    let insertedProducts = 0
    let reusedProducts = 0
    let openingMovements = 0
    let changed = false
    for (const category of input.categories) {
      const [result] = await connection.execute('INSERT INTO product_categories (name) VALUES (?) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)', [category])
      if (result.affectedRows === 1) changed = true
    }
    for (const product of input.products) {
      const [[unit]] = await connection.execute('SELECT id FROM units WHERE code = ? AND is_active = 1', [product.baseUnit])
      if (!unit) throw new Error(`Active base unit '${product.baseUnit}' is not configured.`)
      let categoryId = null
      if (product.category) {
        const [[category]] = await connection.execute('SELECT id FROM product_categories WHERE name = ? AND is_active = 1', [product.category])
        if (!category) throw new Error(`Active category '${product.category}' is not configured.`)
        categoryId = category.id
      }
      let [matches] = await connection.execute('SELECT * FROM products WHERE sku = ? FOR UPDATE', [product.sku])
      if (!matches.length && product.barcode) [matches] = await connection.execute('SELECT * FROM products WHERE barcode = ? FOR UPDATE', [product.barcode])
      let productId
      if (matches.length) {
        if (!normalizedProductMatches(matches[0], product, categoryId, unit.id)) throw new Error(`Existing product for SKU/barcode ${product.sku} differs; refusing to change it.`)
        productId = matches[0].id
        reusedProducts += 1
      } else {
        const [result] = await connection.execute(
          `INSERT INTO products (name, sku, barcode, category_id, brand, description, hsn_code, gst_rate,
             tax_inclusive, purchase_cost, selling_price, mrp, base_unit_id, reorder_level, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
          [product.name, product.sku, product.barcode, categoryId, product.brand, product.description, product.hsnCode,
            product.gstRate, product.taxInclusive ? 1 : 0, product.purchaseCost, product.sellingPrice, product.mrp,
            unit.id, product.reorderLevel],
        )
        productId = result.insertId
        insertedProducts += 1
        changed = true
      }

      const expectedConversions = []
      for (const conversion of product.conversions) {
        const [[conversionUnit]] = await connection.execute('SELECT id FROM units WHERE code = ? AND is_active = 1', [conversion.unit])
        if (!conversionUnit) throw new Error(`Active conversion unit '${conversion.unit}' is not configured.`)
        expectedConversions.push({ unitId: Number(conversionUnit.id), factor: conversion.factor })
      }
      const [actualConversions] = await connection.execute('SELECT unit_id AS unitId, conversion_to_base AS factor FROM product_unit_conversions WHERE product_id = ? ORDER BY unit_id', [productId])
      const sortedExpected = expectedConversions.sort((a, b) => a.unitId - b.unitId)
      if (actualConversions.length && JSON.stringify(actualConversions.map(row => ({ unitId: Number(row.unitId), factor: String(row.factor) }))) !== JSON.stringify(sortedExpected)) {
        throw new Error(`Existing unit conversions for ${product.sku} differ; refusing to replace them.`)
      }
      if (!actualConversions.length && sortedExpected.length) {
        for (const conversion of sortedExpected) await connection.execute('INSERT INTO product_unit_conversions (product_id, unit_id, conversion_to_base) VALUES (?, ?, ?)', [productId, conversion.unitId, conversion.factor])
        changed = true
      }

      if (product.openingStock) {
        const opening = product.openingStock
        const [[movementUnit]] = await connection.execute('SELECT id, code, label FROM units WHERE code = ? AND is_active = 1', [opening.unit])
        const factor = opening.unit === product.baseUnit ? '1.000000' : sortedExpected.find(value => value.unitId === Number(movementUnit.id))?.factor
        if (!factor) throw new Error(`No conversion factor is configured for opening unit ${opening.unit} on ${product.sku}.`)
        if (Number(opening.quantity) > 0) {
          const quantityMilli = BigInt(opening.quantity.split('.')[0]) * 1000n + BigInt(opening.quantity.split('.')[1] || '0')
          const factorMicros = BigInt(factor.replace('.', ''))
          const quantityBase = (quantityMilli * factorMicros + 500n) / 1000n
          if (quantityBase <= 0n || quantityBase > 999999999999999999n) throw new Error(`Opening count for ${product.sku} is outside the supported base-unit range.`)
          const quantityBaseFormatted = `${quantityBase / 1000000n}.${String(quantityBase % 1000000n).padStart(6, '0')}`
          const key = `business.opening.${digest({ sku: product.sku, opening, sourceReference: input.sourceReference }).slice(0, 52)}`
          const reason = `Physical count ${opening.asOfDate}; by ${opening.countedBy}; ref ${input.sourceReference}`
          if (reason.length > 240) throw new Error(`Opening count note for ${product.sku} exceeds the inventory ledger limit of 240 characters.`)
          const movementRequest = { productId: Number(productId), unitId: Number(movementUnit.id), quantity: opening.quantity, reason }
          const requestHash = digest({ ...movementRequest, direction: null, type: 'opening' })
          const [[existingMovement]] = await connection.execute('SELECT id, product_id AS productId, request_hash AS requestHash FROM inventory_movements WHERE idempotency_key = ? FOR UPDATE', [key])
          if (existingMovement) {
            if (Number(existingMovement.productId) !== Number(productId) || existingMovement.requestHash !== requestHash) throw new Error(`Existing opening movement key for ${product.sku} conflicts with this import.`)
          } else {
            const [[history]] = await connection.execute('SELECT COUNT(*) AS count FROM inventory_movements WHERE product_id = ? FOR UPDATE', [productId])
            if (Number(history.count)) throw new Error(`${product.sku} already has inventory history; use the reviewed adjustment workflow instead of importing an opening count.`)
            await connection.execute(
              `INSERT INTO inventory_movements (product_id, movement_type, quantity, unit_id, unit_code_snapshot, unit_label_snapshot,
                 conversion_to_base, quantity_base, reason, source_id, idempotency_key, request_hash)
               VALUES (?, 'opening', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [productId, opening.quantity, movementUnit.id, movementUnit.code, movementUnit.label, factor, quantityBaseFormatted,
                reason, `COUNT-${opening.asOfDate}`, key, requestHash],
            )
            openingMovements += 1
            changed = true
          }
        }
      }
    }

    const [updatedSettings] = await connection.execute(
      `UPDATE shop_settings SET
        shop_name = COALESCE(shop_name, ?), address_line1 = COALESCE(address_line1, ?), address_line2 = COALESCE(address_line2, ?),
        city = COALESCE(city, ?), state = COALESCE(state, ?), state_code = COALESCE(state_code, ?), pincode = COALESCE(pincode, ?),
        gstin = COALESCE(gstin, ?), gst_registration_type = COALESCE(gst_registration_type, ?) WHERE id = 1`,
      [input.shop.shopName, input.shop.addressLine1, input.shop.addressLine2, input.shop.city, input.shop.state,
        input.shop.stateCode, input.shop.pincode, input.shop.gstin, input.shop.gstRegistrationType],
    )
    if (updatedSettings.affectedRows) changed = true
    if (changed) {
      await connection.execute(
        "INSERT INTO audit_events (actor_user_id, event_type, http_method, route_path, response_status) VALUES (?, 'verified_business_seed', 'SEED', '/seed/business-data', 201)",
        [owner.id],
      )
    }
    await connection.commit()
    console.log(`Verified business seed applied to ${databaseName}: ${insertedProducts} products inserted, ${reusedProducts} matching products reused, ${openingMovements} opening counts recorded. Shop fields are filled only where they were blank.`)
    if (!changed) console.log('This data file already matches the database; no changes or duplicate audit event were written.')
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {})
    throw error
  } finally {
    connection?.release()
    await pool.end()
  }
}

seed().catch(error => {
  console.error('Verified business seeding failed:', error.message || 'unknown error')
  process.exitCode = 1
})
