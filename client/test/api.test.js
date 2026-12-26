import test from 'node:test'
import assert from 'node:assert/strict'
import { requestJson } from '../src/shared/api.js'

test('JSON writes carry the retry key while multipart requests keep their browser boundary', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }))
  const input = { invoiceNumber: 'TEST' }
  assert.deepEqual(await requestJson('/api/purchases', { method: 'POST', key: 'test-key', body: input }), { ok: true })
  const [, options] = fetch.mock.calls[0].arguments
  assert.equal(options.headers['Idempotency-Key'], 'test-key')
  assert.equal(options.headers['Content-Type'], 'application/json')
  assert.deepEqual(JSON.parse(options.body), input)

  const body = new FormData()
  await requestJson('/api/voice/transcribe', { method: 'POST', body })
  const [, upload] = fetch.mock.calls[1].arguments
  assert.equal(upload.body, body)
  assert.equal(upload.headers['Content-Type'], undefined)
})

test('API failures preserve the server message and response status', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'Already received' }, { status: 409 }))
  await assert.rejects(requestJson('/api/purchases'), { message: 'Already received', status: 409 })
})
