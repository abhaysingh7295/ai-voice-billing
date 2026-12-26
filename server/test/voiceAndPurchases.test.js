import test from 'node:test'
import assert from 'node:assert/strict'
import wav from 'node-wav'
import { chooseLocalTranscript, parseLocalGroceryTranscript as parse, recognizeLocal, localRecording } from '../src/modules/voice/localVoice.js'
import { transcribeCommand, voiceOptions } from '../src/modules/voice/voiceTranscription.js'
import { pricePurchase } from '../src/modules/purchases/purchaseService.js'

test('Hindi and phonetic English groceries stay separate even when dal repeats without a unit', () => {
  const expected = [
    { spokenName: 'mustard oil', quantity: 1, unit: 'l' },
    { spokenName: 'toor dal', quantity: 1, unit: 'kg' },
    { spokenName: 'rice', quantity: 1, unit: 'kg' },
    { spokenName: 'dal', quantity: 1, unit: null },
  ]
  for (const command of [
    'एक लीटर मस्टर्ड ऑयल, एक किलो तुअर दाल, एक केजी राइस और एक दाल.',
    '१ लीटर मस्टर्ड ऑयल १ किलो तुवर दाल १ के.जी. राईस और एक दाल',
    'ek litre mustard oil ek kilo tuar dal ek kg rice aur ek dal',
  ]) assert.deepEqual(parse(command).items, expected)
})

test('Hindi lists preserve unknown words and never guess a missing pack size', () => {
  const expected = [
    [1, 'kg', 'sugar'], [1, 'kg', 'dal'], [10, 'kg', 'rice'], [5, 'kg', 'atta'],
    [6, 'kg', 'रिहर'], [1, null, 'coconut oil'], [1, null, 'biscuit'], [1, 'packet', 'salt'],
  ]
  const text = 'एक किलो शक्कर, एक किलो दाल, दस किलो चावल, पांच किलो आटा, छह किलो रिहर, एक नारियल का तेल, एक बिस्किट, एक नमक का पैकेट.'
  for (const transcript of [text, text.replaceAll(',', ''), '1kg shakkar 1 kg daal 10 kg chawal 5 kilo aata 6 kg रिहर ek nariyal ka tel ek biskut ek namak ka packet']) {
    assert.deepEqual(parse(transcript).items.map(item => [item.quantity, item.unit, item.spokenName]), expected)
  }
})

test('Auto takes one pass for complete matches and compares actual catalog hits on retry', async () => {
  const calls = []
  const transcribe = async (_, { language }) => { calls.push(language); return { text: language } }
  const matched = { items: [{ productMatch: { id: 1 }, unitMatch: { id: 2 }, quantity: 1 }], unmatchedItems: [], clarifications: [] }
  assert.equal(await recognizeLocal([], 'auto', transcribe, async () => matched), 'hi')
  assert.deepEqual(calls, ['hi'])
  const retry = async code => code === 'hi' ? { items: [], unmatchedItems: [{}] } : matched
  assert.equal(await recognizeLocal([], 'auto', transcribe, retry), 'en')
  assert.deepEqual(calls, ['hi', 'hi', 'en'])
})

test('Hindi and Hinglish number, unit and product variants produce a reviewable list', () => {
  const expected = [{ spokenName: 'mustard oil', unit: 'l', quantity: 1 }, { spokenName: 'tea', unit: 'packet', quantity: 2 }]
  assert.deepEqual(parse('एक लीटर सरसों का तेल और २ पैकेट चाय।').items, expected)
  assert.deepEqual(parse('ek litre sarson ka tel aur do packet chai').items, expected)
  assert.equal(parse('तीन किलो बासमती चावल').items[0].spokenName, 'basmati rice')
  assert.equal(parse('दो किलो अरहर दाल').items[0].spokenName, 'toor dal')
  assert.equal(chooseLocalTranscript(['unknown', '1 litre mustard oil']), '1 litre mustard oil')
})

test('single product edits cannot silently become additions', () => {
  for (const command of ['set mustard oil to 3 litres', 'mustard oil ki quantity teen litre kar do', 'सरसों का तेल तीन लीटर कर दो']) {
    const proposal = parse(command)
    assert.equal(proposal.operation, 'set')
    assert.deepEqual(proposal.items, [{ spokenName: 'mustard oil', quantity: 3, unit: 'l' }])
  }
  assert.equal(parse('change quantity of tea to 2').items[0].unit, null)
  for (const command of ['remove tea', 'chai hata do', 'चाय हटाओ']) {
    assert.equal(parse(command).operation, 'remove')
    assert.equal(parse(command).items[0].spokenName, 'tea')
  }
  for (const command of ['remove tea and add 2 kg rice', 'set mustard oil to 0 litres', 'set oil to 2 litres, remove tea']) {
    assert.equal(parse(command).intent, 'unclear')
  }
})

const audio = wav.encode([new Float32Array(1600)], { sampleRate: 16000, bitDepth: 16 })
const env = { SARVAM_TRANSCRIPTION_ENABLED: 'true', SARVAM_API_KEY: 'synthetic-test-key' }
const local = async (buffer, { language }) => 'local ' + language

test('Hindi and Auto preserve the Hindi recognizer text and quantities without an English pass', async () => {
  const text = 'दो किलो आटा, पांच किलो बासमती चावल, तीन पैकेट बिस्किट, एक बोतल नारियल का तेल, दो लीटर सरसों का तेल, एक किलो तुअर दाल और एक पैकेट नमक।'
  for (const language of ['hi', 'auto']) {
    const hindi = async () => ({ text, uncertain: true })
    const result = await localRecording(audio, { language, hindi })
    assert.equal(result.transcript, text)
    assert.ok(result.uncertain)
    assert.deepEqual(parse(result.transcript).items.map(i => [i.quantity, i.unit, i.spokenName]), [
      [2, 'kg', 'atta'], [5, 'kg', 'basmati rice'], [3, 'packet', 'biscuit'], [1, 'bottle', 'coconut oil'],
      [2, 'l', 'mustard oil'], [1, 'kg', 'toor dal'], [1, 'packet', 'salt'],
    ])
  }
  await assert.rejects(localRecording(audio, { language: 'hi', hindi: async () => ({ text: '' }) }), /No Hindi/)
  const uncertain = parse('एक पैकेट नामक')
  assert.equal(uncertain.items[0].spokenName, 'salt')
  assert.ok(uncertain.clarifications.length)
  assert.notEqual(parse('एक किलो नामक').items[0].spokenName, 'salt')
})

test('Local is default, cloud needs explicit server and client opt-in, options contain no key', async () => {
  let requests = 0
  const request = async () => { requests++ }
  assert.deepEqual(voiceOptions(env), { sarvam: true, language: 'auto', provider: 'local' })
  assert.equal((await transcribeCommand(audio, {}, { env, local, request })).provider, 'local')
  const fallback = await transcribeCommand(audio, { provider: 'sarvam' }, { env: {}, local, request })
  assert.ok(fallback.fallback)
  const long = wav.encode([new Float32Array(16000 * 30)], { sampleRate: 16000 })
  assert.equal((await transcribeCommand(long, { provider: 'sarvam' }, { env, local, request })).provider, 'local')
  await assert.rejects(transcribeCommand(audio, { provider: 'custom' }, { env, local, request }), /provider/)
  assert.equal(requests, 0)
})

test('Sarvam WAV request and local retry on network, quota and empty transcript', async () => {
  const fields = { provider: 'sarvam', language: 'hinglish' }
  const calls = []
  const result = await transcribeCommand(audio, fields, { env, local, request: async (...args) => {
    calls.push(args)
    return { ok: true, json: async () => ({ transcript: 'do packet chai' }) }
  } })
  assert.equal(result.provider, 'sarvam')
  const [[url, options]] = calls
  assert.equal(url, 'https://api.sarvam.ai/speech-to-text')
  assert.equal(options.headers['api-subscription-key'], env.SARVAM_API_KEY)
  assert.equal(options.body.get('file').type, 'audio/wav')
  assert.equal(options.body.get('language_code'), 'unknown')
  assert.equal(options.body.get('mode'), 'translit')
  for (const request of [async () => { throw Error('offline') }, async () => ({ ok: false, status: 429 }), async () => ({ ok: true, json: async () => ({ transcript: '' }) })]) {
    const retry = await transcribeCommand(audio, fields, { env, local, request })
    assert.equal(retry.transcript, 'local hinglish')
    assert.ok(retry.fallback)
  }
})

test('purchase cost uses selected unit once, discount before sample tax, extra charges and balance', () => {
  const lines = [{ quantity: '1.500', conversionToBase: '5.000000', hsnCode: '1006', gstRate: '5.00', taxInclusive: true }]
  const order = { items: [{ rate: '450', discount: '75' }], supplyStateCode: '29', paid: '400', fees: '20' }
  const quote = pricePurchase(lines, order)
  assert.equal(quote.items[0].quantityBase, '7.500000')
  assert.equal(quote.igst, '30.00')
  assert.equal(quote.total, '650.00')
  assert.equal(quote.paid, '400.00')
  assert.throws(() => pricePurchase(lines, { ...order, items: [{ rate: '1', discount: '2' }] }), /discount/)
})
