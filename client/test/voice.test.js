import test from 'node:test'
import assert from 'node:assert/strict'
import { applyVoiceLines } from '../src/features/voice/voiceCart.js'
import { encodePcmToWav } from '../src/features/voice/encodePcmToWav.js'

test('apply changes to one existing target and preserve the rest of the cart', () => {
  const tea = { productId: 1, unitId: 2, quantity: '1' }
  const oil = { productId: 3, unitId: '4', quantity: '1' }
  const cart = applyVoiceLines([tea], [oil])
  assert.deepEqual(cart, [tea, oil])
  const changed = applyVoiceLines(cart, [{ productId: '3', quantity: '2' }], 'set')
  assert.deepEqual(changed, [tea, { ...oil, quantity: '2' }])
  assert.deepEqual(applyVoiceLines(changed, [oil], 'remove'), [tea])
  assert.deepEqual(applyVoiceLines([oil], [oil], 'remove'), [])
  assert.throws(() => applyVoiceLines([oil], [tea], 'set'), /not on this bill/)
  assert.throws(() => applyVoiceLines([oil, oil], [oil], 'remove'), /more than once/)
  assert.throws(() => applyVoiceLines(cart, [{ ...tea, unitId: 7 }], 'set'), /unit differs/)
  assert.throws(() => applyVoiceLines(cart, [], 'add'), /matching product/)
  assert.equal(oil.quantity, '1')
})

test('audio chunks are combined into 16 kHz mono PCM for transcription', async () => {
  const audio = encodePcmToWav([new Float32Array([-2, 0]), new Float32Array([2, 0])], 32000)
  assert.equal(audio.type, 'audio/wav')
  const wav = new DataView(await audio.arrayBuffer())
  assert.equal(wav.getUint16(22, true), 1)
  assert.equal(wav.getUint32(24, true), 16000)
  assert.equal(wav.getUint32(40, true), 4)
  assert.equal(wav.getInt16(44, true), -32768)
  assert.equal(wav.getInt16(46, true), 32767)
})
