import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { commandSchema, matchCatalogProposal, registerVoiceInterpretRoute, reviewLocalTranscript, validateInterpretation } from '../src/modules/voice/voiceInterpret.js'
import { normalizeLocalTranscript, parseLocalGroceryTranscript } from '../src/modules/voice/localVoice.js'

const proposal = (overrides = {}) => ({
  intent: 'grocery_bill', customerName: 'Rahul Sharma',
  items: [{ spokenName: 'Basmati rice', quantity: 2, unit: 'kg' }], clarifications: [], ...overrides,
})

test('misheard Hindi unit isolates the unclear phrase while keeping the surrounding order', async () => {
  const transcript = 'दो किलो आटा पांच किलोवाट प्रति ईसा की एक बोतल नारियल का तेल दो लीटर सरसों का तेल एक किलो दाल और एक पैकेट नमक'
  const products = ['atta', 'coconut oil', 'mustard oil', 'dal', 'salt']
  const units = ['kg', 'bottle', 'l', 'kg', 'packet']
  const pool = { execute: async (sql, params) => {
    if (sql.includes('FROM product_unit_conversions')) return [[]]
    const index = products.indexOf(params[1])
    assert.ok(index >= 0, 'unclear words must not be used for a product lookup')
    return [[{ id: index + 1, name: products[index], baseUnitId: index + 1,
      baseUnitCode: units[index], baseUnitLabel: units[index] }]]
  } }
  const result = await reviewLocalTranscript(pool, transcript)
  assert.deepEqual(result.items.map(item => item.spokenName), products)
  assert.deepEqual(result.items.map(item => item.quantity), [2, 1, 2, 1, 1])
  assert.deepEqual(result.items.map(item => item.unitMatch.code), units)
  assert.equal(result.unmatchedItems.length, 1)
  assert.equal(result.unmatchedItems[0].quantity, 5)
  assert.equal(result.unmatchedItems[0].unit, null)
  assert.match(result.unmatchedItems[0].spokenName, /^किलोवाट/)
  assert.match(result.clarifications.join(' '), /missing items/)
  assert.equal(parseLocalGroceryTranscript('दो किलोग्राम आटा').items[0].unit, 'kg')
})

test('names alone use whole catalog phrases, preserve unknowns and require quantities', async () => {
  const products = ['Atta', 'Rice', 'Basmati Rice', 'Biscuit', 'Coconut Oil', 'Mustard Oil'].map((name, id) => ({
    id: id + 1, name: 'DEMO ONLY - ' + name, baseUnitId: 1, baseUnitCode: 'kg', baseUnitLabel: 'Kilogram',
  }))
  const pool = { execute: async (sql, params) => {
    if (sql.includes('SELECT p.name, a.phrase')) return [products]
    if (sql.includes('FROM product_unit_conversions')) return [[]]
    return [products.filter(product => [params[0], params[2]].some(pattern =>
      pattern && product.name.toLowerCase().includes(pattern.slice(1, -1))))]
  } }
  const result = await reviewLocalTranscript(pool, 'Arta Basmati Rice biscuit coconut oil mustard oil')
  assert.deepEqual(result.items.map(item => item.spokenName), ['basmati rice', 'biscuit', 'coconut oil', 'mustard oil'])
  assert.ok(result.items.every(item => item.quantity === null && !item.unitMatch))
  assert.deepEqual(result.unmatchedItems.map(item => item.spokenName), ['arta'])
  assert.equal(result.unmatchedItems[0].productCandidates[0].name, 'DEMO ONLY - Atta')
  assert.equal((await reviewLocalTranscript(pool, 'remove rice and biscuit')).items.length, 0)
  assert.equal((await reviewLocalTranscript(pool, 'rice, biscuit and rice')).items.length, 3)
})

test('accepts a structured grocery proposal and retains missing values as null', () => {
  const result = validateInterpretation(proposal({ items: [{ spokenName: 'chini', quantity: null, unit: null }] }))
  assert.equal(result.items[0].quantity, null)
  assert.equal(result.items[0].unit, null)
  assert.equal(commandSchema.additionalProperties, false)
})

test('rejects invalid intent, non-positive quantity, oversized items, and malformed proposal', () => {
  assert.throws(() => validateInterpretation(null), /could not be safely interpreted/)
  assert.throws(() => validateInterpretation(proposal({ intent: 'save_invoice' })), /could not be safely interpreted/)
  assert.throws(() => validateInterpretation(proposal({ items: [{ spokenName: 'rice', quantity: 0, unit: 'kg' }] })), /invalid item details/)
  assert.throws(() => validateInterpretation(proposal({ items: Array(51).fill({ spokenName: 'rice', quantity: 1, unit: 'kg' }) })), /could not be safely interpreted/)
})

test('catalog matching resolves only a unique exact product and asks about unclear items', async () => {
  const calls = []
  const pool = { execute: async (sql, values) => {
    calls.push(sql)
    if (sql.includes('FROM products')) return [[{ id: 7, name: 'Basmati rice', sku: null, barcode: null, sellingPrice: '120.00', baseUnitId: 1, baseUnitCode: 'kg', baseUnitLabel: 'Kilogram' }]]
    if (sql.includes('product_unit_conversions')) return [[{ productId: 7, id: 2, code: 'g', label: 'Gram' }]]
    return [[{ id: 9, name: 'Rahul Sharma' }]]
  } }
  const result = await matchCatalogProposal(pool, validateInterpretation(proposal({ items: [{ spokenName: 'Basmati rice', quantity: 2, unit: 'g' }] })))
  assert.deepEqual(result.items[0].productMatch, { id: 7, name: 'Basmati rice' })
  assert.deepEqual(result.items[0].unitMatch, { id: 2, code: 'g', label: 'Gram' })
  assert.deepEqual(result.items[0].productCandidates[0].unitCandidates, [
    { id: 1, code: 'kg', label: 'Kilogram' },
    { id: 2, code: 'g', label: 'Gram' },
  ])
  assert.deepEqual(result.customerMatch, { id: 9, name: 'Rahul Sharma' })
  assert.ok(calls.every(sql => /^\s*SELECT/i.test(sql)))
})

test('catalog matching ignores the DEMO ONLY label for exact spoken-name resolution', async () => {
  const pool = { execute: async (sql) => {
    if (sql.includes('FROM products')) return [[{ id: 12, name: 'DEMO ONLY - Basmati rice', sku: 'DEMO-RICE-001', barcode: null, sellingPrice: '120.00', baseUnitId: 1, baseUnitCode: 'kg', baseUnitLabel: 'Kilogram' }]]
    if (sql.includes('product_unit_conversions')) return [[{ productId: 12, id: 7, code: 'g', label: 'Gram' }]]
    return [[]]
  } }
  const result = await matchCatalogProposal(pool, validateInterpretation(proposal({ items: [{ spokenName: 'basmati rice', quantity: 2, unit: 'kg' }], customerName: null })))
  assert.deepEqual(result.items[0].productMatch, { id: 12, name: 'DEMO ONLY - Basmati rice' })
  assert.deepEqual(result.items[0].unitMatch, { id: 1, code: 'kg', label: 'Kilogram' })
})

test('disabled interpretation endpoint makes no provider request and does not save', async t => {
  let providerCalls = 0
  const app = express().use(express.json())
  registerVoiceInterpretRoute(app, {
    pool: { execute: async () => { throw new Error('DB should not be queried when disabled') } },
    openai: { chat: { completions: { create: async () => { providerCalls++; throw new Error('unexpected call') } } } },
    enabled: false,
    model: 'gpt-4o-mini',
  })
  const server = app.listen(0)
  t.after(() => server.close())
  const { port } = server.address()
  const response = await fetch(`http://127.0.0.1:${port}/api/voice/interpret`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transcript: 'two kilo rice' }),
  })
  assert.equal(response.status, 503)
  assert.equal(providerCalls, 0)
})

test('local parser extracts quantity, unit, and grocery items without provider calls', () => {
  const result = parseLocalGroceryTranscript('Do kilo basmati rice aur ek litre mustard oil add karo')
  assert.equal(result.intent, 'grocery_bill')
  assert.equal(result.items.length, 2)
  assert.deepEqual(result.items[0], { spokenName: 'basmati rice', quantity: 2, unit: 'kg' })
  assert.deepEqual(result.items[1], { spokenName: 'mustard oil', quantity: 1, unit: 'l' })
})

test('normalizeLocalTranscript extracts quantity, unit, and grocery items locally', () => {
  assert.equal(normalizeLocalTranscript('Do kilo basmati rice aur ek litre mustard oil'), 'Do kilo basmati rice aur ek litre mustard oil')
  const result = parseLocalGroceryTranscript('Do kilo basmati rice aur ek litre mustard oil')
  assert.equal(result.intent, 'grocery_bill')
  assert.deepEqual(result.items, [
    { spokenName: 'basmati rice', quantity: 2, unit: 'kg' },
    { spokenName: 'mustard oil', quantity: 1, unit: 'l' },
  ])
})

test('local transcript correction maps word dal mishearing to toor dal', () => {
  assert.equal(normalizeLocalTranscript('Add 2 word dal'), 'Add 2 toor dal')
  const result = parseLocalGroceryTranscript('Add 2 word dal')
  assert.equal(result.intent, 'grocery_bill')
  assert.deepEqual(result.items, [{ spokenName: 'toor dal', quantity: 2, unit: null }])
})

test('local parser retains multiple spoken items including unresolved past materialize', () => {
  const result = parseLocalGroceryTranscript('2 kg past materialize add 1 liter mustard oil add 1 packet tea add 2 kg toor dal')
  assert.equal(result.intent, 'grocery_bill')
  assert.deepEqual(result.items, [
    { spokenName: 'past materialize', quantity: 2, unit: 'kg' },
    { spokenName: 'mustard oil', quantity: 1, unit: 'l' },
    { spokenName: 'tea', quantity: 1, unit: 'packet' },
    { spokenName: 'toor dal', quantity: 2, unit: 'kg' },
  ])
})

test('the local parser keeps the tea packet quantity and unit', () => {
  assert.equal(normalizeLocalTranscript('Add 1 packet tea'), 'Add 1 packet tea')
  const result = parseLocalGroceryTranscript('Add 1 packet tea')
  assert.deepEqual(result.items, [{ spokenName: 'tea', quantity: 1, unit: 'packet' }])
})

test('local review preserves repeated oil and tea lines and calls out phonetic corrections', () => {
  const transcript = '3 leeta mustard oil, 2 pekati, 1 leeta mustard oil, 2 pekati, 3 leeta mustard oil, 4 chehr pekati.'
  const result = validateInterpretation(parseLocalGroceryTranscript(transcript))
  const oil = quantity => ({ quantity, spokenName: 'mustard oil', unit: 'l' })
  const tea = quantity => ({ quantity, spokenName: 'tea', unit: 'packet' })
  assert.deepEqual(result.items, [oil(3), tea(2), oil(1), tea(2), oil(3), tea(4)])
  assert.equal(result.clarifications.length, 2)
  assert.match(result.clarifications.join(' '), /leeta.*pekati/i)
  assert.deepEqual(parseLocalGroceryTranscript('Ek LEETA mustard oil aur do PEKATI').items, [oil(1), tea(2)])
  assert.deepEqual(parseLocalGroceryTranscript('1 l mustard oil, 2 packets tea.').clarifications, [])
})

test('unit names match whole words, and a product following pekati is preserved', () => {
  for (const phrase of ['2 lavender', '2 green beans', '1 longer', '2 pekatish']) {
    assert.equal(parseLocalGroceryTranscript(phrase).intent, 'unclear')
  }
  assert.deepEqual(parseLocalGroceryTranscript('2 pekati sugar, 2 grams spice').items, [
    { quantity: 2, spokenName: 'sugar', unit: 'packet' },
    { quantity: 2, spokenName: 'spice', unit: 'g' },
  ])
})

test('a missing product does not borrow the next item or query the full catalog', async () => {
  const input = parseLocalGroceryTranscript('2 packets, 1 litre mustard oil')
  const lookups = []
  const pool = { execute: async (sql, values) => { lookups.push(values[0]); return [[]] } }
  const result = await matchCatalogProposal(pool, validateInterpretation(input))
  assert.deepEqual(result.items, [])
  assert.deepEqual(result.unmatchedItems.map(item => item.spokenName), ['', 'mustard oil'])
  assert.deepEqual(result.unmatchedItems[0].productCandidates, [])
  assert.deepEqual(lookups, ['%mustard oil%'])
})

test('a mixed voice command keeps only exact active product matches in the proposed bill', async () => {
  const oil = { id: 12, name: 'Mustard oil', baseUnitId: 4, baseUnitCode: 'l', baseUnitLabel: 'Litre' }
  const pool = { execute: async (sql, values) => {
    assert.match(sql, /^\s*SELECT/i)
    if (sql.includes('product_unit_conversions')) return [[]]
    assert.match(sql, /p\.is_active = 1 AND u\.is_active = 1/)
    return [values[0].includes('oil') ? [oil] : []]
  } }
  const input = parseLocalGroceryTranscript('1 litre mustard oil, 2 kg past materialize, 1 litre oil, 3 litres mustard oil')
  const result = await matchCatalogProposal(pool, validateInterpretation(input))
  assert.deepEqual(result.items.map(item => [item.productMatch.id, item.quantity, item.unitMatch.code]), [[12, 1, 'l'], [12, 3, 'l']])
  assert.deepEqual(result.unmatchedItems.map(item => [item.spokenName, item.productCandidates.length]), [['past materialize', 0], ['oil', 1]])
  assert.ok(result.unmatchedItems.every(item => !item.productMatch))
  assert.deepEqual(result.clarifications, [])
})

test('ambiguous catalog names remain separate while valid products still require a compatible unit', async () => {
  const tea = { id: 5, name: 'Tea', baseUnitId: 3, baseUnitCode: 'packet', baseUnitLabel: 'Packet' }
  const pool = { execute: async (sql, values) => {
    if (sql.includes('product_unit_conversions')) return [[]]
    return [values[0] === '%tea%' ? [tea, { ...tea, name: 'Tea Pack', id: 6 }] : [{ ...tea, name: 'Coffee', id: 8 }]]
  } }
  const result = await matchCatalogProposal(pool, parseLocalGroceryTranscript('2 packets tea, 1 litre coffee'))
  assert.equal(result.unmatchedItems[0].productCandidates.length, 2)
  assert.deepEqual(result.items.map(item => item.productMatch.name), ['Coffee'])
  assert.equal(result.items[0].unitMatch, null)
  assert.match(result.clarifications[0], /valid unit/)
})
