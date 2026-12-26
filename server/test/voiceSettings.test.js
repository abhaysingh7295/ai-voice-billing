import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { openKey, sealKey } from '../src/modules/voice/voiceSettings.js'
import { transcribeRecording } from '../src/modules/voice/cloudAudio.js'

const file = { mimetype: 'audio/wav', buffer: Buffer.from('synthetic-recording'), originalname: 'command.wav' }
const credential = async () => 'test-only-api-key'

test('saved keys use random nonces and bind the key to its provider', () => {
  const master = randomBytes(32)
  const saved = sealKey('gemini', 'test-key', master)
  assert.notEqual(saved, sealKey('gemini', 'test-key', master))
  assert.equal(openKey('gemini', saved, master), 'test-key')
  assert.throws(() => openKey('openai', saved, master))
  assert.throws(() => openKey('gemini', saved, randomBytes(32)))
})

test('OpenAI receives multipart audio and Gemini receives inline audio only at their respective endpoints', async () => {
  for (const provider of ['openai', 'gemini']) {
    let call
    const result = await transcribeRecording(file, { provider }, 'hi', {
      credential,
      request: async (url, options) => {
        call = { url, options }
        return Response.json(provider === 'openai' ? { text: 'do packet chai' } :
          { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'do packet chai' }] } }] })
      },
    })
    assert.equal(result.provider, provider)
    assert.equal(result.transcript, 'do packet chai')
    assert.equal(call.options.redirect, 'error')
    assert.ok(!call.url.includes(await credential()))
    if (provider === 'openai') {
      assert.equal(call.url, 'https://api.openai.com/v1/audio/transcriptions')
      assert.equal(call.options.headers.Authorization, 'Bearer ' + await credential())
      assert.equal(call.options.body.get('file').size, file.buffer.length)
    } else {
      assert.equal(new URL(call.url).hostname, 'generativelanguage.googleapis.com')
      assert.equal(call.options.headers['x-goog-api-key'], await credential())
      assert.equal(JSON.parse(call.options.body).contents[0].parts[1].inlineData.data, file.buffer.toString('base64'))
    }
  }
})

test('cloud errors or blocked responses use local recognition without leaking service details', async () => {
  for (const request of [async () => { throw Error('private') }, async () => Response.json({}, { status: 429 }),
    async () => Response.json({ candidates: [{ finishReason: 'SAFETY' }] })]) {
    const result = await transcribeRecording(file, { provider: 'gemini' }, 'en', { credential, request, local: async () => 'tea' })
    assert.equal(result.provider, 'local')
    assert.ok(result.fallback)
    assert.doesNotMatch(JSON.stringify(result), /private|test-only-api-key/)
  }
})

test('local mode never loads credentials or makes a cloud request', async () => {
  const unexpected = () => assert.fail('cloud access')
  const result = await transcribeRecording(file, { provider: 'local' }, 'hi', {
    credential: unexpected, request: unexpected, local: async () => 'chai',
  })
  assert.equal(result.transcript, 'chai')
})
