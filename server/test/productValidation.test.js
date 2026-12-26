import test from 'node:test'
import assert from 'node:assert/strict'
import { InputValidationError, validateConversions, validateProductInput } from '../src/modules/catalog/productValidation.js'

const validProduct = () => ({ name: 'Basmati rice', baseUnitId: '1', sellingPrice: '120.50' })

test('validates required catalog fields and leaves unverified GST unset', () => {
  const product = validateProductInput(validProduct())
  assert.equal(product.name, 'Basmati rice')
  assert.equal(product.sellingPrice, '120.50')
  assert.equal(product.gstRate, null)
  assert.equal(product.hsnCode, null)
  assert.deepEqual(product.conversions, [])
})

test('normalizes optional blank fields and preserves decimal strings', () => {
  const product = validateProductInput({ ...validProduct(), sku: '  RICE-01  ', purchaseCost: '', mrp: '145', reorderLevel: '2.500' })
  assert.equal(product.sku, 'RICE-01')
  assert.equal(product.purchaseCost, null)
  assert.equal(product.mrp, '145')
  assert.equal(product.reorderLevel, '2.500')
})

test('requires a name and rejects invalid prices, precision, and GST rates', () => {
  assert.throws(() => validateProductInput({ baseUnitId: 1, sellingPrice: '2' }), InputValidationError)
  assert.throws(() => validateProductInput({ ...validProduct(), sellingPrice: '-1' }), /non-negative number/)
  assert.throws(() => validateProductInput({ ...validProduct(), sellingPrice: '1.999' }), /decimal places/)
  assert.throws(() => validateProductInput({ ...validProduct(), gstRate: '100.01' }), /between 0 and 100/)
})

test('accepts a product-specific alternate unit conversion', () => {
  const conversions = validateConversions([{ unitId: '4', conversionToBase: '0.500000' }], 1)
  assert.deepEqual(conversions, [{ unitId: 4, conversionToBase: '0.500000' }])
})

test('rejects duplicate, base-unit, zero, and over-precision conversions', () => {
  assert.throws(() => validateConversions([{ unitId: 1, conversionToBase: '1' }], 1), /base unit is implicit/)
  assert.throws(() => validateConversions([{ unitId: 2, conversionToBase: '1' }, { unitId: 2, conversionToBase: '2' }], 1), /only once/)
  assert.throws(() => validateConversions([{ unitId: 2, conversionToBase: '0' }], 1), /greater than zero/)
  assert.throws(() => validateConversions([{ unitId: 2, conversionToBase: '0.1234567' }], 1), /6 decimal places/)
})
