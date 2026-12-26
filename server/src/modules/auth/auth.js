import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCallback)
const roles = ['Owner/Admin', 'Manager', 'Cashier']
const sessionHours = 8
const rateWindowMs = 15 * 60 * 1000
const failedLogins = new Map()
const digest = value => createHash('sha256').update(value).digest('hex')
const publicUser = row => ({ id: Number(row.id), email: row.email, displayName: row.display_name ?? row.displayName, role: row.role })

function authError(status, message) { return Object.assign(new Error(message), { status }) }

function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map(part => part.trim()).filter(Boolean).map(part => {
    const separator = part.indexOf('=')
    if (separator < 0) return [part, '']
    try { return [part.slice(0, separator), decodeURIComponent(part.slice(separator + 1))] }
    catch { return [part.slice(0, separator), ''] }
  }))
}

function normalizeCredentials(input = {}) {
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
  const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : ''
  const password = typeof input.password === 'string' ? input.password : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw authError(400, 'Enter a valid email address.')
  if (!displayName || displayName.length > 180) throw authError(400, 'Name is required and must be 180 characters or fewer.')
  if (password.length < 12 || password.length > 200) throw authError(400, 'Password must be between 12 and 200 characters.')
  return { email, displayName, password }
}

async function hashPassword(password) {
  const salt = randomBytes(16)
  const key = await scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 })
  return `scrypt$32768$8$1$${salt.toString('hex')}$${key.toString('hex')}`
}

async function verifyPassword(password, encoded) {
  const [algorithm, n, r, p, saltHex, keyHex] = String(encoded || '').split('$')
  if (algorithm !== 'scrypt' || n !== '32768' || r !== '8' || p !== '1' || !/^[a-f0-9]{32}$/.test(saltHex || '') || !/^[a-f0-9]{128}$/.test(keyHex || '')) return false
  const actual = await scrypt(typeof password === 'string' ? password : '', Buffer.from(saltHex, 'hex'), 64, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 })
  return timingSafeEqual(actual, Buffer.from(keyHex, 'hex'))
}

function setSessionCookie(res, token) {
  const secure = process.env.AUTH_COOKIE_SECURE === 'true' || process.env.NODE_ENV === 'production'
  res.setHeader('Set-Cookie', `vocal_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${sessionHours * 60 * 60}${secure ? '; Secure' : ''}`)
}

function clearSessionCookie(res) {
  const secure = process.env.AUTH_COOKIE_SECURE === 'true' || process.env.NODE_ENV === 'production'
  res.setHeader('Set-Cookie', `vocal_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`)
}

async function insertAuthEvent(executor, actorId, eventType, method, path, status) {
  await executor.execute(
    'INSERT INTO audit_events (actor_user_id, event_type, http_method, route_path, response_status) VALUES (?, ?, ?, ?, ?)',
    [actorId, eventType, method, path, status],
  )
}

async function createSession(executor, userId) {
  const token = randomBytes(32).toString('hex')
  await executor.execute(`INSERT INTO user_sessions (token_hash, user_id, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${sessionHours} HOUR))`, [digest(token), userId])
  return token
}

export function createAuthentication(pool, { bootstrapToken = process.env.AUTH_BOOTSTRAP_TOKEN || '' } = {}) {
  async function authenticate(req, res, next) {
    try {
      const token = parseCookies(req.headers.cookie).vocal_session
      if (!token || !/^[a-f0-9]{64}$/.test(token)) return res.status(401).json({ error: 'Sign in is required.' })
      const [rows] = await pool.execute(
        `SELECT u.id, u.email, u.display_name, u.role
         FROM user_sessions s JOIN app_users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > UTC_TIMESTAMP() AND u.is_active = 1 LIMIT 1`,
        [digest(token)],
      )
      if (!rows.length) { clearSessionCookie(res); return res.status(401).json({ error: 'Session expired or revoked. Sign in again.' }) }
      req.auth = publicUser(rows[0])
      return next()
    } catch (error) { return next(error) }
  }

  function requireRoles(...allowed) {
    return (req, res, next) => allowed.includes(req.auth?.role) ? next() : res.status(403).json({ error: 'Your role is not allowed to perform this action.' })
  }

  function authenticateMe(req, res, next) { return authenticate(req, res, next) }

  function registerRoutes(app) {
    app.get('/api/auth/status', async (_req, res, next) => {
      try {
        const [[row]] = await pool.execute('SELECT COUNT(*) AS count FROM app_users')
        return res.json({ setupRequired: Number(row.count) === 0, setupAvailable: bootstrapToken.length >= 32 })
      } catch (error) { return next(error) }
    })

    app.post('/api/auth/bootstrap', async (req, res, next) => {
      let connection
      let inTransaction = false
      let acquiredLock = false
      try {
        if (bootstrapToken.length < 32) return res.status(503).json({ error: 'Owner setup is disabled. Configure AUTH_BOOTSTRAP_TOKEN with at least 32 random characters in the private server environment.' })
        const provided = typeof req.body?.bootstrapToken === 'string' ? req.body.bootstrapToken : ''
        if (!provided || !timingSafeEqual(Buffer.from(digest(provided)), Buffer.from(digest(bootstrapToken)))) {
          await insertAuthEvent(pool, null, 'auth.bootstrap_rejected', 'POST', '/api/auth/bootstrap', 403)
          return res.status(403).json({ error: 'Owner setup token is invalid.' })
        }
        const credentials = normalizeCredentials(req.body)
        connection = await pool.getConnection()
        const [[lock]] = await connection.execute("SELECT GET_LOCK('voice_ledger_owner_bootstrap', 5) AS acquired")
        if (Number(lock.acquired) !== 1) return res.status(503).json({ error: 'Owner setup is busy. Retry shortly.' })
        acquiredLock = true
        const [[count]] = await connection.execute('SELECT COUNT(*) AS count FROM app_users')
        if (Number(count.count) !== 0) return res.status(409).json({ error: 'Owner setup is already complete. Sign in instead.' })
        const passwordHash = await hashPassword(credentials.password)
        await connection.beginTransaction()
        inTransaction = true
        const [created] = await connection.execute('INSERT INTO app_users (email, display_name, password_hash, role) VALUES (?, ?, ?, ?)', [credentials.email, credentials.displayName, passwordHash, 'Owner/Admin'])
        const sessionToken = await createSession(connection, created.insertId)
        await insertAuthEvent(connection, created.insertId, 'auth.owner_bootstrapped', 'POST', '/api/auth/bootstrap', 201)
        await connection.commit()
        inTransaction = false
        setSessionCookie(res, sessionToken)
        return res.status(201).json({ user: { id: created.insertId, email: credentials.email, displayName: credentials.displayName, role: 'Owner/Admin' } })
      } catch (error) {
        if (connection && inTransaction) await connection.rollback().catch(() => {})
        if (error.status) return res.status(error.status).json({ error: error.message })
        if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'An account with that email already exists.' })
        return next(error)
      } finally {
        if (connection) {
          if (acquiredLock) await connection.execute("SELECT RELEASE_LOCK('voice_ledger_owner_bootstrap')").catch(() => {})
          connection.release()
        }
      }
    })

    app.post('/api/auth/login', async (req, res, next) => {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
      const key = `${req.ip}:${email.slice(0, 254)}`
      const now = Date.now()
      const attempts = failedLogins.get(key)
      if (attempts && now < attempts.until && attempts.count >= 5) return res.status(429).json({ error: 'Too many sign-in attempts. Wait 15 minutes and try again.' })
      let connection
      let inTransaction = false
      try {
        const [rows] = await pool.execute('SELECT id, email, display_name, password_hash, role FROM app_users WHERE email = ? AND is_active = 1 LIMIT 1', [email])
        const valid = rows.length ? await verifyPassword(req.body?.password, rows[0].password_hash) : false
        if (!valid) {
          const current = attempts && now < attempts.until ? attempts : { count: 0, until: now + rateWindowMs }
          failedLogins.set(key, { count: current.count + 1, until: current.until })
          if (failedLogins.size > 10000) for (const [entry, value] of failedLogins) if (value.until <= now) failedLogins.delete(entry)
          while (failedLogins.size > 10000) failedLogins.delete(failedLogins.keys().next().value)
          await insertAuthEvent(pool, rows[0]?.id || null, 'auth.login_rejected', 'POST', '/api/auth/login', 401)
          return res.status(401).json({ error: 'Email or password is incorrect.' })
        }
        failedLogins.delete(key)
        connection = await pool.getConnection()
        await connection.beginTransaction()
        inTransaction = true
        await connection.execute('DELETE FROM user_sessions WHERE expires_at <= UTC_TIMESTAMP() OR revoked_at IS NOT NULL')
        const sessionToken = await createSession(connection, rows[0].id)
        await insertAuthEvent(connection, rows[0].id, 'auth.login_succeeded', 'POST', '/api/auth/login', 200)
        await connection.commit()
        inTransaction = false
        setSessionCookie(res, sessionToken)
        return res.json({ user: publicUser(rows[0]) })
      } catch (error) {
        if (connection && inTransaction) await connection.rollback().catch(() => {})
        return next(error)
      } finally { connection?.release() }
    })

    app.post('/api/auth/logout', async (req, res, next) => {
      let connection
      let inTransaction = false
      try {
        const token = parseCookies(req.headers.cookie).vocal_session
        if (token && /^[a-f0-9]{64}$/.test(token)) {
          connection = await pool.getConnection()
          await connection.beginTransaction()
          inTransaction = true
          const [sessions] = await connection.execute('SELECT user_id FROM user_sessions WHERE token_hash = ? AND revoked_at IS NULL LIMIT 1', [digest(token)])
          await connection.execute('UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE token_hash = ? AND revoked_at IS NULL', [digest(token)])
          if (sessions.length) await insertAuthEvent(connection, sessions[0].user_id, 'auth.logout', 'POST', '/api/auth/logout', 200)
          await connection.commit()
          inTransaction = false
        }
        clearSessionCookie(res)
        return res.json({ ok: true })
      } catch (error) {
        if (connection && inTransaction) await connection.rollback().catch(() => {})
        return next(error)
      } finally { connection?.release() }
    })

    app.get('/api/auth/me', authenticateMe, (req, res) => res.json({ user: req.auth }))
    app.post('/api/auth/password', authenticate, async (req, res, next) => {
      let connection
      try {
        const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : ''
        const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : ''
        if (newPassword.length < 12 || newPassword.length > 200) return res.status(400).json({ error: 'New password must be between 12 and 200 characters.' })
        if (newPassword === currentPassword) return res.status(400).json({ error: 'Choose a new password different from the current password.' })
        const token = parseCookies(req.headers.cookie).vocal_session
        if (!token || !/^[a-f0-9]{64}$/.test(token)) return res.status(401).json({ error: 'Sign in again before changing your password.' })
        connection = await pool.getConnection()
        await connection.beginTransaction()
        const [users] = await connection.execute('SELECT password_hash, is_active FROM app_users WHERE id = ? FOR UPDATE', [req.auth.id])
        if (!users.length || !Number(users[0].is_active)) {
          await connection.rollback()
          return res.status(401).json({ error: 'This account is no longer active. Sign in again.' })
        }
        const [sessions] = await connection.execute(
          'SELECT token_hash FROM user_sessions WHERE token_hash = ? AND user_id = ? AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP() FOR UPDATE',
          [digest(token), req.auth.id],
        )
        if (!sessions.length) {
          await connection.rollback()
          clearSessionCookie(res)
          return res.status(401).json({ error: 'Session expired or revoked. Sign in again.' })
        }
        if (!await verifyPassword(currentPassword, users[0].password_hash)) {
          await connection.rollback()
          return res.status(400).json({ error: 'Current password is incorrect.' })
        }
        const passwordHash = await hashPassword(newPassword)
        await connection.execute('UPDATE app_users SET password_hash = ? WHERE id = ?', [passwordHash, req.auth.id])
        await connection.execute('UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND token_hash <> ? AND revoked_at IS NULL', [req.auth.id, digest(token)])
        await connection.execute(
          'INSERT INTO audit_events (actor_user_id, event_type, http_method, route_path, response_status) VALUES (?, ?, ?, ?, ?)',
          [req.auth.id, 'auth.password_changed', 'POST', '/api/auth/password', 200],
        )
        await connection.commit()
        return res.json({ ok: true, message: 'Password changed. Other active sessions were signed out.' })
      } catch (error) {
        if (connection) await connection.rollback().catch(() => {})
        return next(error)
      } finally { connection?.release() }
    })
    app.get('/api/auth/users', authenticate, requireRoles('Owner/Admin'), async (_req, res, next) => {
      try {
        const [rows] = await pool.execute('SELECT id, email, display_name, role, is_active, created_at FROM app_users ORDER BY display_name')
        return res.json(rows.map(row => ({ ...publicUser(row), isActive: Boolean(Number(row.is_active)), createdAt: row.created_at })))
      } catch (error) { return next(error) }
    })
    app.post('/api/auth/users', authenticate, requireRoles('Owner/Admin'), async (req, res, next) => {
      let connection
      try {
        const credentials = normalizeCredentials(req.body)
        const role = req.body?.role
        if (!roles.includes(role)) return res.status(400).json({ error: 'Choose Owner/Admin, Manager, or Cashier.' })
        const passwordHash = await hashPassword(credentials.password)
        connection = await pool.getConnection()
        await connection.beginTransaction()
        const [result] = await connection.execute('INSERT INTO app_users (email, display_name, password_hash, role) VALUES (?, ?, ?, ?)', [credentials.email, credentials.displayName, passwordHash, role])
        await insertAuthEvent(connection, req.auth.id, 'auth.user_created', 'POST', '/api/auth/users', 201)
        await connection.commit()
        return res.status(201).json({ id: result.insertId, email: credentials.email, displayName: credentials.displayName, role, isActive: true })
      } catch (error) {
        if (connection) await connection.rollback().catch(() => {})
        if (error.status) return res.status(error.status).json({ error: error.message })
        if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'An account with that email already exists.' })
        return next(error)
      } finally { connection?.release() }
    })
    app.put('/api/auth/users/:id/password', authenticate, requireRoles('Owner/Admin'), async (req, res, next) => {
      let connection
      try {
        const targetId = Number(req.params.id)
        const temporaryPassword = typeof req.body?.temporaryPassword === 'string' ? req.body.temporaryPassword : ''
        if (!Number.isSafeInteger(targetId) || targetId <= 0) return res.status(400).json({ error: 'A valid user id is required.' })
        if (targetId === req.auth.id) return res.status(409).json({ error: 'Use My account to change your own password after verifying your current password.' })
        if (temporaryPassword.length < 12 || temporaryPassword.length > 200) return res.status(400).json({ error: 'Temporary password must be between 12 and 200 characters.' })
        connection = await pool.getConnection()
        await connection.beginTransaction()
        const [users] = await connection.execute('SELECT id FROM app_users WHERE id = ? FOR UPDATE', [targetId])
        if (!users.length) {
          await connection.rollback()
          return res.status(404).json({ error: 'User not found.' })
        }
        const passwordHash = await hashPassword(temporaryPassword)
        await connection.execute('UPDATE app_users SET password_hash = ? WHERE id = ?', [passwordHash, targetId])
        await connection.execute('UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL', [targetId])
        await connection.execute(
          'INSERT INTO audit_events (actor_user_id, event_type, http_method, route_path, response_status) VALUES (?, ?, ?, ?, ?)',
          [req.auth.id, 'auth.user_password_reset', 'PUT', `/api/auth/users/${targetId}/password`, 200],
        )
        await connection.commit()
        return res.json({ id: targetId, ok: true, message: 'Password reset. The user must sign in again with the temporary password.' })
      } catch (error) {
        if (connection) await connection.rollback().catch(() => {})
        return next(error)
      } finally { connection?.release() }
    })
    app.patch('/api/auth/users/:id/role', authenticate, requireRoles('Owner/Admin'), async (req, res, next) => {
      let connection
      try {
        const targetId = Number(req.params.id)
        const role = req.body?.role
        if (!Number.isSafeInteger(targetId) || targetId <= 0 || !roles.includes(role)) return res.status(400).json({ error: 'A valid user id and role are required.' })
        if (targetId === req.auth.id && role !== 'Owner/Admin') return res.status(409).json({ error: 'Use another Owner/Admin account to change your own role.' })
        connection = await pool.getConnection()
        await connection.beginTransaction()
        const [users] = await connection.execute('SELECT id, role, is_active FROM app_users WHERE id = ? FOR UPDATE', [targetId])
        if (!users.length) { await connection.rollback(); return res.status(404).json({ error: 'User not found.' }) }
        if (users[0].role === 'Owner/Admin' && Number(users[0].is_active) && role !== 'Owner/Admin') {
          const [owners] = await connection.execute("SELECT id FROM app_users WHERE role = 'Owner/Admin' AND is_active = 1 FOR UPDATE")
          if (owners.length <= 1) { await connection.rollback(); return res.status(409).json({ error: 'At least one active Owner/Admin account must remain.' }) }
        }
        await connection.execute('UPDATE app_users SET role = ? WHERE id = ?', [role, targetId])
        await insertAuthEvent(connection, req.auth.id, 'auth.user_role_changed', 'PATCH', `/api/auth/users/${targetId}/role`, 200)
        await connection.commit()
        return res.json({ id: targetId, role })
      } catch (error) { if (connection) await connection.rollback().catch(() => {}); return next(error) }
      finally { connection?.release() }
    })
    app.patch('/api/auth/users/:id/status', authenticate, requireRoles('Owner/Admin'), async (req, res, next) => {
      let connection
      try {
        const targetId = Number(req.params.id)
        if (!Number.isSafeInteger(targetId) || targetId <= 0 || typeof req.body?.isActive !== 'boolean') return res.status(400).json({ error: 'A valid user id and isActive boolean are required.' })
        if (targetId === req.auth.id && !req.body.isActive) return res.status(409).json({ error: 'You cannot deactivate your own signed-in account.' })
        connection = await pool.getConnection()
        await connection.beginTransaction()
        const [users] = await connection.execute('SELECT id, role, is_active FROM app_users WHERE id = ? FOR UPDATE', [targetId])
        if (!users.length) { await connection.rollback(); return res.status(404).json({ error: 'User not found.' }) }
        if (!req.body.isActive && users[0].role === 'Owner/Admin' && Number(users[0].is_active)) {
          const [owners] = await connection.execute("SELECT id FROM app_users WHERE role = 'Owner/Admin' AND is_active = 1 FOR UPDATE")
          if (owners.length <= 1) { await connection.rollback(); return res.status(409).json({ error: 'At least one active Owner/Admin account must remain.' }) }
        }
        await connection.execute('UPDATE app_users SET is_active = ? WHERE id = ?', [req.body.isActive ? 1 : 0, targetId])
        if (!req.body.isActive) await connection.execute('UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL', [targetId])
        await insertAuthEvent(connection, req.auth.id, req.body.isActive ? 'auth.user_activated' : 'auth.user_deactivated', 'PATCH', `/api/auth/users/${targetId}/status`, 200)
        await connection.commit()
        return res.json({ id: targetId, isActive: req.body.isActive })
      } catch (error) { if (connection) await connection.rollback().catch(() => {}); return next(error) }
      finally { connection?.release() }
    })
  }

  return { authenticate, requireRoles, registerRoutes }
}

export function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=()')
  if (req.path.startsWith('/api/auth')) res.setHeader('Cache-Control', 'no-store')
  next()
}

export function originGuard(allowedOrigins) {
  const allowed = new Set(allowedOrigins)
  return (req, res, next) => {
    const origin = req.get('Origin')
    if (origin && !allowed.has(origin)) return res.status(403).json({ error: 'Request origin is not allowed.' })
    next()
  }
}

export function authorizeApiRequest(req, res, next) {
  const method = req.method.toUpperCase()
  // Match Express's default case and trailing-slash handling for role checks.
  const path = req.path.toLowerCase().replace(/\/+$/, '')
  const owner = ['Owner/Admin']
  const managers = ['Owner/Admin', 'Manager']
  let allowed = ['Owner/Admin', 'Manager', 'Cashier']
  if (path === '/invoices') allowed = managers
  else if (path.startsWith('/settings/')) allowed = owner
  else if (path.startsWith('/inventory') || path.startsWith('/purchases')) allowed = managers
  else if (path.startsWith('/suppliers')) allowed = managers
  else if (path.startsWith('/customers') && ['PUT', 'PATCH', 'DELETE'].includes(method)) allowed = managers
  else if (path.startsWith('/products') || path.startsWith('/categories')) {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) allowed = managers
  }
  if (!allowed.includes(req.auth?.role)) return res.status(403).json({ error: 'Your role is not allowed to access this resource.' })
  return next()
}
