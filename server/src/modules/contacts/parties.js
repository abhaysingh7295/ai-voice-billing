import { insertMutationAudit } from '../../shared/audit.js'

const definitions = {
  customers: {
    table: 'clients',
    fields: { name: 'name', mobile: 'mobile', email: 'email', gstin: 'gstin', address: 'address', notes: 'notes' },
    searchable: ['name', 'mobile', 'email', 'gstin'],
  },
  suppliers: {
    table: 'suppliers',
    fields: {
      name: 'name', contactPerson: 'contact_person', mobile: 'mobile', email: 'email',
      addressLine1: 'address_line1', addressLine2: 'address_line2', city: 'city',
      state: 'state', stateCode: 'state_code', pincode: 'pincode', gstin: 'gstin', notes: 'notes',
    },
    searchable: ['name', 'contact_person', 'mobile', 'email', 'gstin'],
  },
}

const optionalText = (value, field, max = 500) => {
  if (value == null || value === '') return null
  if (typeof value !== 'string' || value.trim().length > max) throw Object.assign(new Error(`${field} must be text of at most ${max} characters.`), { status: 400 })
  return value.trim() || null
}

function validateParty(kind, body = {}) {
  const definition = definitions[kind]
  const result = {}
  for (const [field, column] of Object.entries(definition.fields)) {
    const max = field === 'email' ? 254 : field === 'notes' || field === 'address' ? 2000 : field === 'name' || field === 'contactPerson' ? 180 : field === 'addressLine1' || field === 'addressLine2' ? 180 : field === 'city' || field === 'state' ? 120 : field === 'gstin' ? 15 : field === 'pincode' ? 12 : field === 'stateCode' ? 2 : 30
    result[field] = optionalText(body[field], field, max)
  }
  if (!result.name) throw Object.assign(new Error('Name is required.'), { status: 400 })
  if (result.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)) throw Object.assign(new Error('Email address is invalid.'), { status: 400 })
  if (result.gstin && !/^[0-9A-Z]{15}$/i.test(result.gstin)) throw Object.assign(new Error('GSTIN must contain 15 letters or digits. This shape check does not verify GST registration.'), { status: 400 })
  if (result.stateCode && !/^\d{2}$/.test(result.stateCode)) throw Object.assign(new Error('State code must contain exactly two digits.'), { status: 400 })
  if (result.pincode && !/^[0-9A-Za-z -]{3,12}$/.test(result.pincode)) throw Object.assign(new Error('Postal code has an invalid format.'), { status: 400 })
  if (result.email) result.email = result.email.toLowerCase()
  if (result.gstin) result.gstin = result.gstin.toUpperCase()
  return result
}

function selectSql(definition) {
  const fields = Object.entries(definition.fields).map(([field, column]) => `${column} AS ${field}`)
  return `SELECT id, ${fields.join(', ')}, is_active AS isActive, created_at AS createdAt, updated_at AS updatedAt FROM ${definition.table}`
}

function routeError(error, res, next) {
  if (error.status) return res.status(error.status).json({ error: error.message })
  if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'A record with that email is already in use.' })
  return next(error)
}

export function registerPartyRoutes(app, pool) {
  for (const [kind, definition] of Object.entries(definitions)) {
    const base = `/api/${kind}`
    app.get(base, async (req, res, next) => {
      try {
        const includeInactive = req.query.includeInactive === 'true' && req.auth?.role !== 'Cashier'
        const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : ''
        const searchSql = definition.searchable.map(column => `${column} LIKE ?`).join(' OR ')
        const values = []
        const conditions = []
        if (search) { conditions.push(`(${searchSql})`); values.push(...definition.searchable.map(() => `%${search}%`)) }
        if (!includeInactive) conditions.push('is_active = 1')
        const [rows] = await pool.execute(`${selectSql(definition)} ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''} ORDER BY name LIMIT 200`, values)
        return res.json(rows.map(row => ({ ...row, isActive: Boolean(Number(row.isActive)) })))
      } catch (error) { return next(error) }
    })

    app.get(`${base}/:id`, async (req, res, next) => {
      try {
        const id = Number(req.params.id)
        if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: 'A valid record id is required.' })
        const activeOnly = kind === 'customers' && req.auth?.role === 'Cashier' ? ' AND is_active = 1' : ''
        const [rows] = await pool.execute(`${selectSql(definition)} WHERE id = ?${activeOnly} LIMIT 1`, [id])
        if (!rows.length) return res.status(404).json({ error: 'Record not found.' })
        return res.json({ ...rows[0], isActive: Boolean(Number(rows[0].isActive)) })
      } catch (error) { return next(error) }
    })

    app.post(base, async (req, res, next) => {
      let connection
      try {
        const party = validateParty(kind, req.body)
        const columns = Object.values(definition.fields)
        const values = Object.keys(definition.fields).map(field => party[field])
        connection = await pool.getConnection()
        await connection.beginTransaction()
        const [result] = await connection.execute(`INSERT INTO ${definition.table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, values)
        await insertMutationAudit(connection, req, 201)
        await connection.commit()
        const [rows] = await pool.execute(`${selectSql(definition)} WHERE id = ?`, [result.insertId])
        return res.status(201).json({ ...rows[0], isActive: Boolean(Number(rows[0].isActive)) })
      } catch (error) {
        if (connection) await connection.rollback().catch(() => {})
        return routeError(error, res, next)
      } finally { connection?.release() }
    })

    app.put(`${base}/:id`, async (req, res, next) => {
      let connection
      try {
        const id = Number(req.params.id)
        if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: 'A valid record id is required.' })
        const party = validateParty(kind, req.body)
        connection = await pool.getConnection()
        await connection.beginTransaction()
        const [existing] = await connection.execute(`SELECT id FROM ${definition.table} WHERE id = ? FOR UPDATE`, [id])
        if (!existing.length) { await connection.rollback(); return res.status(404).json({ error: 'Record not found.' }) }
        const assignments = Object.values(definition.fields).map(column => `${column} = ?`).join(', ')
        const values = [...Object.keys(definition.fields).map(field => party[field]), id]
        await connection.execute(`UPDATE ${definition.table} SET ${assignments} WHERE id = ?`, values)
        await insertMutationAudit(connection, req, 200)
        await connection.commit()
        const [rows] = await pool.execute(`${selectSql(definition)} WHERE id = ?`, [id])
        return res.json({ ...rows[0], isActive: Boolean(Number(rows[0].isActive)) })
      } catch (error) {
        if (connection) await connection.rollback().catch(() => {})
        return routeError(error, res, next)
      } finally { connection?.release() }
    })

    app.patch(`${base}/:id/status`, async (req, res, next) => {
      let connection
      try {
        const id = Number(req.params.id)
        if (!Number.isSafeInteger(id) || id <= 0 || typeof req.body?.isActive !== 'boolean') return res.status(400).json({ error: 'A valid record id and isActive boolean are required.' })
        connection = await pool.getConnection()
        await connection.beginTransaction()
        const [existing] = await connection.execute(`SELECT id FROM ${definition.table} WHERE id = ? FOR UPDATE`, [id])
        if (!existing.length) { await connection.rollback(); return res.status(404).json({ error: 'Record not found.' }) }
        await connection.execute(`UPDATE ${definition.table} SET is_active = ? WHERE id = ?`, [req.body.isActive ? 1 : 0, id])
        await insertMutationAudit(connection, req, 200)
        await connection.commit()
        return res.json({ id, isActive: req.body.isActive })
      } catch (error) {
        if (connection) await connection.rollback().catch(() => {})
        return routeError(error, res, next)
      } finally { connection?.release() }
    })
  }
}
