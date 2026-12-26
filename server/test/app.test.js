import { once } from 'node:events'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { withTransaction } from '../src/database/transaction.js'

async function serve(t, role = 'Cashier') {
  const app = createApp({
    query: async sql => assert.equal(sql, 'SELECT 1'),
    execute: async sql => {
      if (sql.includes('FROM user_sessions')) return [[{ id: 1, display_name: 'Test', role }]]
      if (sql.includes('FROM invoices i')) return [[]]
      if (sql.includes('FROM voice_settings')) return [[{ provider: 'local', language: 'auto', credentials: {}, revision: 1 }]]
      throw Error('Unexpected database query')
    },
  })
  const server = app.listen(0, '127.0.0.1')
  t.after(() => new Promise(resolve => server.close(resolve)))
  await once(server, 'listening')
  return (path, options) => fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, options)
}

const session = { headers: { Cookie: 'vocal_session=' + 'a'.repeat(64) } }

test('Express protects feature routes while keeping health public', async t => {
  const request = await serve(t)
  assert.equal((await request('health')).status, 200)
  for (const path of ['products', 'invoices/drafts', 'sales', 'suppliers', 'inventory', 'purchases', 'voice/options', 'invoices']) {
    assert.equal((await request(path)).status, 401, path)
  }
  assert.equal((await request('voice/options', session)).status, 200)
  for (const path of ['invoices', 'Invoices/', 'inventory', 'purchases', 'settings/shop', 'settings/voice', 'suppliers']) {
    assert.equal((await request(path, session)).status, 403, path)
  }
})

test('manager can reach the archive router, unknown API routes and invalid JSON get JSON errors', async t => {
  const request = await serve(t, 'Manager')
  assert.deepEqual(await (await request('invoices', session)).json(), [])
  const missing = await request('missing', session)
  assert.equal(missing.status, 404)
  assert.ok((await missing.json()).error)
  const invalid = await request('voice/interpret', {
    method: 'POST', headers: { ...session.headers, 'Content-Type': 'application/json' }, body: '{',
  })
  assert.equal(invalid.status, 400)
  assert.ok((await invalid.json()).error)
})

test('stale or overridden provider selection is rejected before transcription', async t => {
  const request = await serve(t)
  const body = new FormData()
  body.set('audio', new Blob(['test'], { type: 'audio/wav' }), 'test.wav')
  body.set('provider', 'gemini')
  assert.equal((await request('voice/transcribe', { ...session, method: 'POST', body })).status, 409)
  body.set('provider', 'local')
  body.set('revision', '0')
  assert.equal((await request('voice/transcribe', { ...session, method: 'POST', body })).status, 409)
})

test('transactions commit before returning and roll back on failed work or commit', async () => {
  for (const failure of ['none', 'work', 'commit']) {
    const events = []
    const step = name => () => {
      events.push(name)
      if (name === failure) throw Error(name)
      return name
    }
    const connection = {
      beginTransaction: step('begin'), commit: step('commit'), rollback: step('rollback'), release: step('release'),
    }
    const result = withTransaction({ getConnection: async () => connection }, step('work'))
    if (failure === 'none') assert.equal(await result, 'work')
    else await assert.rejects(result, new RegExp(failure))
    assert.deepEqual(events, ['begin', 'work', ...(failure === 'work' ? [] : ['commit']),
      ...(failure === 'none' ? [] : ['rollback']), 'release'])
  }
})
