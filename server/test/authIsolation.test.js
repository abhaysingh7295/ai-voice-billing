import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, scryptSync } from 'node:crypto'
import express from 'express'
import { authorizeApiRequest, createAuthentication } from '../src/modules/auth/auth.js'
import { registerInvoiceDraftRoutes } from '../src/modules/billing/invoiceDrafts.js'

const digest = value => createHash('sha256').update(value).digest('hex')
const token = 'b'.repeat(64)

async function withServer(app, run) {
  app.use((error, _req, res, _next) => res.status(500).json({ error: error.message }))
  const server = app.listen(0)
  try {
    await new Promise(resolve => server.once('listening', resolve))
    return await run(`http://127.0.0.1:${server.address().port}`)
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
}

test('authentication rejects revoked or expired sessions and clears the cookie', async () => {
  let authLookup
  const pool = { async execute(sql, values) { authLookup = { sql, values }; return [[], []] } }
  const app = express()
  app.get('/protected', createAuthentication(pool).authenticate, (_req, res) => res.json({ ok: true }))
  await withServer(app, async baseUrl => {
    const response = await fetch(`${baseUrl}/protected`, { headers: { Cookie: `vocal_session=${token}` } })
    assert.equal(response.status, 401)
    assert.match(response.headers.get('set-cookie') || '', /Max-Age=0/)
  })
  assert.match(authLookup.sql, /revoked_at IS NULL/)
  assert.match(authLookup.sql, /expires_at > UTC_TIMESTAMP\(\)/)
  assert.equal(authLookup.values[0], digest(token))
})

test('self-service password change revokes other sessions but retains the current session transactionally', async () => {
  const salt = Buffer.from('00112233445566778899aabbccddeeff', 'hex')
  const key = scryptSync('current password valid', salt, 64, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 })
  const passwordHash = `scrypt$32768$8$1$${salt.toString('hex')}$${key.toString('hex')}`
  const calls = []
  const state = { committed: false, rolledBack: false, released: false }
  const connection = {
    async beginTransaction() { calls.push('begin') },
    async execute(sql, values) {
      calls.push({ sql, values })
      if (sql.includes('SELECT password_hash, is_active')) return [[{ password_hash: passwordHash, is_active: 1 }], []]
      if (sql.includes('SELECT token_hash FROM user_sessions')) return [[{ token_hash: digest(token) }], []]
      if (sql.includes('UPDATE app_users SET password_hash')) return [{ affectedRows: 1 }, []]
      if (sql.includes('UPDATE user_sessions SET revoked_at')) return [{ affectedRows: 2 }, []]
      if (sql.includes('INSERT INTO audit_events')) return [{ affectedRows: 1 }, []]
      throw new Error(`Unexpected connection query: ${sql}`)
    },
    async commit() { state.committed = true; calls.push('commit') },
    async rollback() { state.rolledBack = true },
    release() { state.released = true },
  }
  const pool = {
    async execute(sql) {
      if (sql.includes('FROM user_sessions s JOIN app_users')) return [[{ id: 4, email: 'owner@example.test', display_name: 'Owner', role: 'Owner/Admin' }], []]
      throw new Error(`Unexpected pool query: ${sql}`)
    },
    async getConnection() { return connection },
  }
  const app = express().use(express.json())
  createAuthentication(pool).registerRoutes(app)
  await withServer(app, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/auth/password`, {
      method: 'POST', headers: { Cookie: `vocal_session=${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: 'current password valid', newPassword: 'new password is longer' }),
    })
    assert.equal(response.status, 200)
    assert.equal(state.committed, true)
    assert.equal(state.rolledBack, false)
  })
  const revoke = calls.find(call => typeof call === 'object' && call.sql.includes('UPDATE user_sessions SET revoked_at'))
  assert.deepEqual(revoke.values, [4, digest(token)])
  assert.match(revoke.sql, /token_hash <> \?/)
  const auditIndex = calls.findIndex(call => typeof call === 'object' && call.sql.includes('INSERT INTO audit_events'))
  assert.ok(auditIndex >= 0)
  assert.ok(calls.indexOf('commit') > auditIndex)
  assert.equal(state.released, true)
})

test('cashiers cannot access invoice archive or mutate catalog, but may read products', async () => {
  const app = express()
  app.use('/api', (req, _res, next) => { req.auth = { id: 9, role: 'Cashier' }; next() })
  app.use('/api', authorizeApiRequest)
  app.get('/api/products', (_req, res) => res.json([]))
  app.post('/api/products', (_req, res) => res.status(201).json({ ok: true }))
  app.get('/api/invoices', (_req, res) => res.json([]))
  await withServer(app, async baseUrl => {
    assert.equal((await fetch(`${baseUrl}/api/products`)).status, 200)
    assert.equal((await fetch(`${baseUrl}/api/products`, { method: 'POST' })).status, 403)
    assert.equal((await fetch(`${baseUrl}/api/invoices`)).status, 403)
  })
})

test('cashier draft access is scoped to its creator while manager access is not', async () => {
  const seen = []
  const pool = {
    async execute(sql, values) {
      seen.push({ sql, values })
      if (sql.includes('SELECT public_id, created_by FROM invoice_drafts')) return [[{ public_id: 'draft-uuid', created_by: 8 }], []]
      if (sql.includes('FROM invoice_drafts d')) return [[{ id: 'draft-uuid', customerId: null, customerName: 'Walk-in', status: 'open', version: 1, confirmedInvoiceId: null }], []]
      if (sql.includes('FROM invoice_draft_items')) return [[{ lineTotal: '5.00', gstRate: null, hsnCode: null, taxInclusive: 0 }], []]
      if (sql.includes('FROM shop_settings')) return [[]]
      throw new Error(`Unexpected query: ${sql}`)
    },
  }
  const app = express()
  app.use('/api', (req, _res, next) => {
    req.auth = { id: 9, role: req.get('X-Test-Role') || 'Cashier' }
    next()
  })
  registerInvoiceDraftRoutes(app, pool)
  await withServer(app, async baseUrl => {
    const forbidden = await fetch(`${baseUrl}/api/invoices/drafts/draft-uuid`)
    assert.equal(forbidden.status, 404)
    const manager = await fetch(`${baseUrl}/api/invoices/drafts/draft-uuid`, { headers: { 'X-Test-Role': 'Manager' } })
    assert.equal(manager.status, 200)
  })
  assert.equal(seen.filter(call => call.sql.includes('SELECT public_id, created_by FROM invoice_drafts')).length, 2)
  assert.equal(seen.filter(call => call.sql.includes('FROM invoice_drafts d')).length, 1)
})

test('Owner/Admin temporary-password reset revokes target sessions and commits with audit', async () => {
  const calls = []
  const state = { committed: false, rolledBack: false, released: false }
  const connection = {
    async beginTransaction() { calls.push('begin') },
    async execute(sql, values) {
      calls.push({ sql, values })
      if (sql.includes('SELECT id FROM app_users')) return [[{ id: 8 }], []]
      if (sql.includes('UPDATE app_users SET password_hash')) return [{ affectedRows: 1 }, []]
      if (sql.includes('UPDATE user_sessions SET revoked_at')) return [{ affectedRows: 3 }, []]
      if (sql.includes('INSERT INTO audit_events')) return [{ affectedRows: 1 }, []]
      throw new Error(`Unexpected connection query: ${sql}`)
    },
    async commit() { state.committed = true; calls.push('commit') },
    async rollback() { state.rolledBack = true },
    release() { state.released = true },
  }
  const pool = {
    async execute(sql) {
      if (sql.includes('FROM user_sessions s JOIN app_users')) return [[{ id: 4, email: 'owner@example.test', display_name: 'Owner', role: 'Owner/Admin' }], []]
      throw new Error(`Unexpected pool query: ${sql}`)
    },
    async getConnection() { return connection },
  }
  const app = express().use(express.json())
  createAuthentication(pool).registerRoutes(app)
  await withServer(app, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/auth/users/8/password`, {
      method: 'PUT',
      headers: { Cookie: `vocal_session=${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ temporaryPassword: 'temporary reset password' }),
    })
    assert.equal(response.status, 200)
    assert.equal(state.committed, true)
    assert.equal(state.rolledBack, false)
  })
  const revoke = calls.find(call => typeof call === 'object' && call.sql.includes('UPDATE user_sessions SET revoked_at'))
  assert.deepEqual(revoke.values, [8])
  const auditIndex = calls.findIndex(call => typeof call === 'object' && call.sql.includes('INSERT INTO audit_events'))
  assert.ok(auditIndex >= 0)
  assert.ok(calls.indexOf('commit') > auditIndex)
  assert.equal(state.released, true)
})

test('Owner/Admin temporary-password reset rolls back when audit persistence fails', async () => {
  const state = { committed: false, rolledBack: false }
  const connection = {
    async beginTransaction() {},
    async execute(sql) {
      if (sql.includes('SELECT id FROM app_users')) return [[{ id: 8 }], []]
      if (sql.includes('UPDATE app_users SET password_hash')) return [{ affectedRows: 1 }, []]
      if (sql.includes('UPDATE user_sessions SET revoked_at')) return [{ affectedRows: 3 }, []]
      if (sql.includes('INSERT INTO audit_events')) throw new Error('audit insert unavailable')
      throw new Error(`Unexpected connection query: ${sql}`)
    },
    async commit() { state.committed = true },
    async rollback() { state.rolledBack = true },
    release() {},
  }
  const pool = {
    async execute(sql) {
      if (sql.includes('FROM user_sessions s JOIN app_users')) return [[{ id: 4, email: 'owner@example.test', display_name: 'Owner', role: 'Owner/Admin' }], []]
      throw new Error(`Unexpected pool query: ${sql}`)
    },
    async getConnection() { return connection },
  }
  const app = express().use(express.json())
  createAuthentication(pool).registerRoutes(app)
  app.use((error, _req, res, _next) => res.status(500).json({ error: error.message }))
  await withServer(app, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/auth/users/8/password`, {
      method: 'PUT',
      headers: { Cookie: `vocal_session=${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ temporaryPassword: 'temporary reset password' }),
    })
    assert.equal(response.status, 500)
    assert.equal(state.committed, false)
    assert.equal(state.rolledBack, true)
  })
})
