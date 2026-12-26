import test from 'node:test'
import assert from 'node:assert/strict'
import { scryptSync } from 'node:crypto'
import express from 'express'
import { createAuthentication } from '../src/modules/auth/auth.js'
import { registerProductRoutes } from '../src/modules/catalog/products.js'

const ownerToken = 'a'.repeat(64)

async function withServer(pool, run, bootstrapToken = '') {
  const app = express()
  app.use(express.json())
  createAuthentication(pool, { bootstrapToken }).registerRoutes(app)
  app.use((error, _req, res, _next) => res.status(500).json({ error: error.message }))
  const server = app.listen(0)
  try {
    await new Promise(resolve => server.once('listening', resolve))
    return await run(`http://127.0.0.1:${server.address().port}`)
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
}

function createPool({ failAudit = false, bootstrapCount = 0, logoutSession = true, loginRows = [] } = {}) {
  const calls = []
  const transaction = { committed: false, rolledBack: false, released: false }
  const connection = {
    async beginTransaction() { calls.push('begin') },
    async execute(sql, values) {
      calls.push({ sql, values })
      if (sql.includes('GET_LOCK')) return [[{ acquired: 1 }], []]
      if (sql.includes('COUNT(*) AS count')) return [[{ count: bootstrapCount }], []]
      if (sql.includes('INSERT INTO app_users')) return [{ insertId: 22 }, []]
      if (sql.includes('INSERT INTO user_sessions')) return [{ insertId: 1 }, []]
      if (sql.includes('SELECT user_id FROM user_sessions')) return [logoutSession ? [{ user_id: 1 }] : [], []]
      if (sql.includes('UPDATE user_sessions') || sql.includes('DELETE FROM user_sessions')) return [{ affectedRows: 1 }, []]
      if (sql.includes('RELEASE_LOCK')) return [[{ released: 1 }], []]
      if (sql.includes('INSERT INTO audit_events')) {
        if (failAudit) throw new Error('audit insert unavailable')
        return [{ affectedRows: 1 }, []]
      }
      throw new Error(`Unexpected connection query: ${sql}`)
    },
    async commit() { transaction.committed = true; calls.push('commit') },
    async rollback() { transaction.rolledBack = true; calls.push('rollback') },
    release() { transaction.released = true },
  }
  return {
    calls,
    transaction,
    async execute(sql) {
      if (sql.includes('FROM app_users WHERE email')) return [loginRows, []]
      if (sql.includes('FROM user_sessions')) return [[{ id: 1, email: 'owner@example.test', display_name: 'Owner', role: 'Owner/Admin' }], []]
      throw new Error(`Unexpected pool query: ${sql}`)
    },
    async getConnection() { return connection },
  }
}

test('first-owner bootstrap writes user, session, and audit event in one transaction', async () => {
  const pool = createPool()
  await withServer(pool, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/auth/bootstrap`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bootstrapToken: 'bootstrap-secret-with-more-than-32-characters', email: 'owner@example.test', displayName: 'Owner', password: 'correct horse battery' }),
    })
    assert.equal(response.status, 201)
    assert.match(response.headers.get('set-cookie') || '', /vocal_session=/)
    assert.equal(pool.transaction.committed, true)
    assert.equal(pool.calls.filter(call => typeof call === 'object' && call.sql.includes('INSERT INTO user_sessions')).length, 1)
    const auditIndex = pool.calls.findIndex(call => typeof call === 'object' && call.sql.includes('INSERT INTO audit_events'))
    assert.ok(auditIndex >= 0)
    assert.ok(pool.calls.indexOf('commit') > auditIndex)
    assert.deepEqual(pool.calls[auditIndex].values, [22, 'auth.owner_bootstrapped', 'POST', '/api/auth/bootstrap', 201])
  }, 'bootstrap-secret-with-more-than-32-characters')
})

test('first-owner bootstrap rolls back account and session if its audit write fails', async () => {
  const pool = createPool({ failAudit: true })
  await withServer(pool, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/auth/bootstrap`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bootstrapToken: 'bootstrap-secret-with-more-than-32-characters', email: 'owner@example.test', displayName: 'Owner', password: 'correct horse battery' }),
    })
    assert.equal(response.status, 500)
    assert.equal(response.headers.get('set-cookie'), null)
    assert.equal(pool.transaction.committed, false)
    assert.equal(pool.transaction.rolledBack, true)
  }, 'bootstrap-secret-with-more-than-32-characters')
})

test('successful login creates session only with its audit event', async () => {
  const salt = Buffer.from('00112233445566778899aabbccddeeff', 'hex')
  const key = scryptSync('correct horse battery', salt, 64, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 })
  const pool = createPool({ loginRows: [{ id: 1, email: 'owner@example.test', display_name: 'Owner', role: 'Owner/Admin', password_hash: `scrypt$32768$8$1$${salt.toString('hex')}$${key.toString('hex')}` }] })
  await withServer(pool, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'OWNER@example.test', password: 'correct horse battery' }),
    })
    assert.equal(response.status, 200)
    assert.match(response.headers.get('set-cookie') || '', /vocal_session=/)
    assert.equal(pool.transaction.committed, true)
    const auditIndex = pool.calls.findIndex(call => typeof call === 'object' && call.sql.includes('INSERT INTO audit_events'))
    assert.ok(auditIndex >= 0)
    assert.ok(pool.calls.indexOf('commit') > auditIndex)
    assert.deepEqual(pool.calls[auditIndex].values, [1, 'auth.login_succeeded', 'POST', '/api/auth/login', 200])
  })
})

test('logout does not revoke a session when its audit write fails', async () => {
  const pool = createPool({ failAudit: true })
  await withServer(pool, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST', headers: { Cookie: `vocal_session=${ownerToken}` },
    })
    assert.equal(response.status, 500)
    assert.equal(pool.transaction.committed, false)
    assert.equal(pool.transaction.rolledBack, true)
  })
})

test('rejected bootstrap and login attempts await their audit insert', async () => {
  for (const route of ['bootstrap', 'login']) {
    const auditCalls = []
    const pool = {
      async execute(sql, values) {
        if (sql.includes('FROM app_users WHERE email')) return [[], []]
        if (sql.includes('INSERT INTO audit_events')) { auditCalls.push({ sql, values }); return [{ affectedRows: 1 }, []] }
        throw new Error(`Unexpected pool query: ${sql}`)
      },
    }
    await withServer(pool, async baseUrl => {
      const response = await fetch(`${baseUrl}/api/auth/${route}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(route === 'bootstrap'
          ? { bootstrapToken: 'invalid-token', email: 'owner@example.test', displayName: 'Owner', password: 'correct horse battery' }
          : { email: 'owner@example.test', password: 'wrong password' }),
      })
      assert.equal(response.status, route === 'bootstrap' ? 403 : 401)
    }, route === 'bootstrap' ? 'bootstrap-secret-with-more-than-32-characters' : '')
    assert.equal(auditCalls.length, 1)
    assert.equal(auditCalls[0].values[3], `/api/auth/${route}`)
  }
})

test('rejected login surfaces audit persistence failure instead of silently dropping it', async () => {
  const pool = {
    async execute(sql) {
      if (sql.includes('FROM app_users WHERE email')) return [[], []]
      if (sql.includes('INSERT INTO audit_events')) throw new Error('audit unavailable')
      throw new Error(`Unexpected pool query: ${sql}`)
    },
  }
  await withServer(pool, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@example.test', password: 'wrong password' }),
    })
    assert.equal(response.status, 500)
  })
})

test('account creation commits only after its audit event is inserted', async () => {
  const pool = createPool()
  await withServer(pool, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/auth/users`, {
      method: 'POST',
      headers: { Cookie: `vocal_session=${ownerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'new@example.test', displayName: 'New User', password: 'correct horse battery', role: 'Cashier' }),
    })
    assert.equal(response.status, 201)
    assert.equal(pool.transaction.committed, true)
    assert.equal(pool.transaction.rolledBack, false)
    const auditIndex = pool.calls.findIndex(call => typeof call === 'object' && call.sql.includes('INSERT INTO audit_events'))
    assert.ok(auditIndex >= 0)
    assert.ok(pool.calls.indexOf('commit') > auditIndex)
    assert.deepEqual(pool.calls[auditIndex].values, [1, 'auth.user_created', 'POST', '/api/auth/users', 201])
  })
  assert.equal(pool.transaction.released, true)
})

test('account creation rolls back when the audit insert fails', async () => {
  const pool = createPool({ failAudit: true })
  await withServer(pool, async baseUrl => {
    const response = await fetch(`${baseUrl}/api/auth/users`, {
      method: 'POST',
      headers: { Cookie: `vocal_session=${ownerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'new@example.test', displayName: 'New User', password: 'correct horse battery', role: 'Cashier' }),
    })
    assert.equal(response.status, 500)
    assert.equal(pool.transaction.committed, false)
    assert.equal(pool.transaction.rolledBack, true)
  })
  assert.equal(pool.transaction.released, true)
})

test('all category and product writes roll back when their audit insert fails', async () => {
  const transactions = []
  const productRow = { id: 7, name: 'Test product', categoryId: null, categoryName: null, baseUnitId: 1, baseUnitCode: 'ea', baseUnitLabel: 'Each', taxInclusive: 0, isActive: 1 }
  const pool = {
    async getConnection() {
      const transaction = { committed: false, rolledBack: false }
      transactions.push(transaction)
      return {
        async beginTransaction() {},
        async execute(sql) {
          if (sql.includes('INSERT INTO audit_events')) throw new Error('audit insert unavailable')
          if (sql.includes('INSERT INTO product_categories') || sql.includes('INSERT INTO products')) return [{ insertId: 7 }, []]
          if (sql.includes('UPDATE product_categories') || sql.includes('UPDATE products')) return [{ affectedRows: 1 }, []]
          if (sql.includes('SELECT id, name, is_active')) return [[{ id: 7, name: 'Test category', isActive: 1 }], []]
          if (sql.includes('SELECT p.id')) return [[productRow], []]
          if (sql.includes('product_unit_conversions')) return [{ affectedRows: 1 }, []]
          throw new Error(`Unexpected query: ${sql}`)
        },
        async commit() { transaction.committed = true },
        async rollback() { transaction.rolledBack = true },
        release() {},
      }
    },
    async execute() { throw new Error('Unexpected pool query') },
  }
  const app = express().use(express.json())
  registerProductRoutes(app, pool)
  app.use((error, _req, res, _next) => res.status(500).json({ error: error.message }))
  const server = app.listen(0)
  try {
    await new Promise(resolve => server.once('listening', resolve))
    const requests = [
      ['POST', '/api/categories', { name: 'Test category' }],
      ['PATCH', '/api/categories/7', { name: 'Updated category' }],
      ['POST', '/api/products', { name: 'Test product', baseUnitId: '1', sellingPrice: '12.50' }],
      ['PUT', '/api/products/7', { name: 'Test product', baseUnitId: '1', sellingPrice: '12.50' }],
      ['PATCH', '/api/products/7/status', { isActive: false }],
    ]
    for (const [method, path, body] of requests) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      assert.equal(response.status, 500, `${method} ${path} should fail when audit persistence fails`)
    }
    assert.equal(transactions.length, requests.length)
    assert.ok(transactions.every(transaction => !transaction.committed && transaction.rolledBack))
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
})
