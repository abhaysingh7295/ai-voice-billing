import { InputValidationError, positiveId, validateProductInput } from './productValidation.js'
import { insertMutationAudit } from '../../shared/audit.js'

const productSelect = `SELECT p.id, p.name, p.sku, p.barcode, p.category_id AS categoryId,
  c.name AS categoryName, p.brand, p.description, p.hsn_code AS hsnCode,
  p.gst_rate AS gstRate, p.tax_inclusive AS taxInclusive, p.purchase_cost AS purchaseCost,
  p.selling_price AS sellingPrice, p.mrp, p.base_unit_id AS baseUnitId,
  u.code AS baseUnitCode, u.label AS baseUnitLabel, p.reorder_level AS reorderLevel,
  p.is_active AS isActive, p.created_at AS createdAt, p.updated_at AS updatedAt
  FROM products p LEFT JOIN product_categories c ON c.id = p.category_id
  JOIN units u ON u.id = p.base_unit_id`

const asBool = value => Boolean(Number(value))

function redactCashierCosts(req, rows) {
  return req.auth?.role === 'Cashier' ? rows.map(({ purchaseCost: _purchaseCost, ...row }) => row) : rows
}

async function includeConversions(pool, rows) {
  if (!rows.length) return []
  const placeholders = rows.map(() => '?').join(',')
  const [conversions] = await pool.execute(
    `SELECT puc.product_id AS productId, puc.unit_id AS unitId, u.code AS unitCode,
            u.label AS unitLabel, puc.conversion_to_base AS conversionToBase
     FROM product_unit_conversions puc JOIN units u ON u.id = puc.unit_id
     WHERE puc.product_id IN (${placeholders}) ORDER BY u.label`, rows.map(row => row.id),
  )
  const byProduct = new Map()
  for (const conversion of conversions) {
    const list = byProduct.get(conversion.productId) || []
    list.push({ unitId: conversion.unitId, unitCode: conversion.unitCode, unitLabel: conversion.unitLabel, conversionToBase: conversion.conversionToBase })
    byProduct.set(conversion.productId, list)
  }
  return rows.map(row => ({ ...row, taxInclusive: asBool(row.taxInclusive), isActive: asBool(row.isActive), conversions: byProduct.get(row.id) || [] }))
}

function handleProductError(error, res, next) {
  if (error instanceof InputValidationError) return res.status(error.status).json({ error: error.message })
  if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'That SKU, barcode, or category name is already in use.' })
  if (error.code === 'ER_NO_REFERENCED_ROW_2') return res.status(400).json({ error: 'Choose an existing category and unit.' })
  return next(error)
}

export function registerProductRoutes(app, pool) {
  app.get('/api/units', async (_req, res, next) => {
    try {
      const [rows] = await pool.execute('SELECT id, code, label, dimension FROM units WHERE is_active = 1 ORDER BY label')
      res.json(rows)
    } catch (error) { next(error) }
  })

  app.get('/api/categories', async (req, res, next) => {
    try {
      const includeInactive = req.query.includeInactive === 'true'
      const [rows] = await pool.execute(
        `SELECT id, name, is_active AS isActive FROM product_categories ${includeInactive ? '' : 'WHERE is_active = 1'} ORDER BY name`,
      )
      res.json(rows.map(row => ({ ...row, isActive: asBool(row.isActive) })))
    } catch (error) { next(error) }
  })

  app.post('/api/categories', async (req, res, next) => {
    let connection
    try {
      const name = req.body?.name
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) throw new InputValidationError('Category name is required and must be 120 characters or fewer.')
      connection = await pool.getConnection()
      await connection.beginTransaction()
      const [result] = await connection.execute('INSERT INTO product_categories (name) VALUES (?)', [name.trim()])
      await insertMutationAudit(connection, req, 201)
      await connection.commit()
      res.status(201).json({ id: result.insertId, name: name.trim(), isActive: true })
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {})
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'A category with this name already exists.' })
      handleProductError(error, res, next)
    } finally { connection?.release() }
  })

  app.patch('/api/categories/:id', async (req, res, next) => {
    let connection
    try {
      const id = positiveId(req.params.id, 'Category')
      const updates = []
      const values = []
      if (Object.hasOwn(req.body || {}, 'name')) {
        if (typeof req.body.name !== 'string' || !req.body.name.trim() || req.body.name.trim().length > 120) throw new InputValidationError('Category name is required and must be 120 characters or fewer.')
        updates.push('name = ?'); values.push(req.body.name.trim())
      }
      if (Object.hasOwn(req.body || {}, 'isActive')) {
        if (typeof req.body.isActive !== 'boolean') throw new InputValidationError('Active status must be true or false.')
        updates.push('is_active = ?'); values.push(req.body.isActive ? 1 : 0)
      }
      if (!updates.length) throw new InputValidationError('Provide a category name or active status to update.')
      values.push(id)
      connection = await pool.getConnection()
      await connection.beginTransaction()
      const [result] = await connection.execute(`UPDATE product_categories SET ${updates.join(', ')} WHERE id = ?`, values)
      if (!result.affectedRows) { await connection.rollback(); return res.status(404).json({ error: 'Category not found.' }) }
      const [rows] = await connection.execute('SELECT id, name, is_active AS isActive FROM product_categories WHERE id = ?', [id])
      await insertMutationAudit(connection, req, 200)
      await connection.commit()
      res.json({ ...rows[0], isActive: asBool(rows[0].isActive) })
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {})
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'A category with this name already exists.' })
      handleProductError(error, res, next)
    } finally { connection?.release() }
  })

  app.get('/api/products', async (req, res, next) => {
    try {
      const conditions = []
      const values = []
      const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : ''
      if (search) {
        conditions.push('(p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ?)')
        values.push(`%${search}%`, `%${search}%`, `%${search}%`)
      }
      if (req.query.categoryId) { conditions.push('p.category_id = ?'); values.push(positiveId(req.query.categoryId, 'Category')) }
      if (req.query.includeInactive !== 'true') conditions.push('p.is_active = 1')
      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
      const [rows] = await pool.execute(`${productSelect} ${where} ORDER BY p.name LIMIT 200`, values)
      res.json(redactCashierCosts(req, await includeConversions(pool, rows)))
    } catch (error) { handleProductError(error, res, next) }
  })

  app.get('/api/products/:id', async (req, res, next) => {
    try {
      const id = positiveId(req.params.id, 'Product')
      const [rows] = await pool.execute(`${productSelect} WHERE p.id = ? LIMIT 1`, [id])
      if (!rows.length) return res.status(404).json({ error: 'Product not found.' })
      res.json(redactCashierCosts(req, await includeConversions(pool, rows))[0])
    } catch (error) { handleProductError(error, res, next) }
  })

  app.post('/api/products', async (req, res, next) => {
    let connection
    try {
      const product = validateProductInput(req.body)
      connection = await pool.getConnection()
      await connection.beginTransaction()
      const [result] = await connection.execute(
        `INSERT INTO products (name, sku, barcode, category_id, brand, description, hsn_code, gst_rate,
          tax_inclusive, purchase_cost, selling_price, mrp, base_unit_id, reorder_level, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [product.name, product.sku, product.barcode, product.categoryId, product.brand, product.description,
          product.hsnCode, product.gstRate, product.taxInclusive ? 1 : 0, product.purchaseCost,
          product.sellingPrice, product.mrp, product.baseUnitId, product.reorderLevel, product.isActive ? 1 : 0],
      )
      for (const conversion of product.conversions) {
        await connection.execute('INSERT INTO product_unit_conversions (product_id, unit_id, conversion_to_base) VALUES (?, ?, ?)',
          [result.insertId, conversion.unitId, conversion.conversionToBase])
      }
      const [rows] = await connection.execute(`${productSelect} WHERE p.id = ?`, [result.insertId])
      await insertMutationAudit(connection, req, 201)
      await connection.commit()
      res.status(201).json((await includeConversions(pool, rows))[0])
    } catch (error) {
      if (connection) await connection.rollback()
      handleProductError(error, res, next)
    } finally { connection?.release() }
  })

  app.put('/api/products/:id', async (req, res, next) => {
    let connection
    try {
      const id = positiveId(req.params.id, 'Product')
      const product = validateProductInput(req.body)
      connection = await pool.getConnection()
      await connection.beginTransaction()
      const [result] = await connection.execute(
        `UPDATE products SET name = ?, sku = ?, barcode = ?, category_id = ?, brand = ?, description = ?,
          hsn_code = ?, gst_rate = ?, tax_inclusive = ?, purchase_cost = ?, selling_price = ?, mrp = ?,
          base_unit_id = ?, reorder_level = ?, is_active = ? WHERE id = ?`,
        [product.name, product.sku, product.barcode, product.categoryId, product.brand, product.description,
          product.hsnCode, product.gstRate, product.taxInclusive ? 1 : 0, product.purchaseCost,
          product.sellingPrice, product.mrp, product.baseUnitId, product.reorderLevel, product.isActive ? 1 : 0, id],
      )
      if (!result.affectedRows) { await connection.rollback(); return res.status(404).json({ error: 'Product not found.' }) }
      await connection.execute('DELETE FROM product_unit_conversions WHERE product_id = ?', [id])
      for (const conversion of product.conversions) {
        await connection.execute('INSERT INTO product_unit_conversions (product_id, unit_id, conversion_to_base) VALUES (?, ?, ?)',
          [id, conversion.unitId, conversion.conversionToBase])
      }
      const [rows] = await connection.execute(`${productSelect} WHERE p.id = ?`, [id])
      await insertMutationAudit(connection, req, 200)
      await connection.commit()
      res.json((await includeConversions(pool, rows))[0])
    } catch (error) {
      if (connection) await connection.rollback()
      handleProductError(error, res, next)
    } finally { connection?.release() }
  })

  app.patch('/api/products/:id/status', async (req, res, next) => {
    let connection
    try {
      const id = positiveId(req.params.id, 'Product')
      if (typeof req.body?.isActive !== 'boolean') throw new InputValidationError('Active status must be true or false.')
      connection = await pool.getConnection()
      await connection.beginTransaction()
      const [result] = await connection.execute('UPDATE products SET is_active = ? WHERE id = ?', [req.body.isActive ? 1 : 0, id])
      if (!result.affectedRows) { await connection.rollback(); return res.status(404).json({ error: 'Product not found.' }) }
      await insertMutationAudit(connection, req, 200)
      await connection.commit()
      res.json({ id, isActive: req.body.isActive })
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {})
      handleProductError(error, res, next)
    } finally { connection?.release() }
  })
}
