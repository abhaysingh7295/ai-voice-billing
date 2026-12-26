import test from 'node:test'
import assert from 'node:assert/strict'
import { checkoutPayment, settlement } from '../src/modules/payments/payments.js'

test('default cash and exact split preserve paise', () => {
  assert.equal(checkoutPayment('25.60').amount, '25.60')
  const plan = { parts: [{ method: 'upi', amount: '20.05', reference: 'TEST' }, { method: 'cash', amount: '5.55' }] }
  const payment = checkoutPayment('25.60', plan)
  assert.equal(payment.balance, '0.00')
  assert.equal(payment.parts[0].reference, 'TEST')
  assert.throws(() => checkoutPayment('25.59', plan), /exceeds/)
})

test('credit requires a linked customer and explicit owner approval', () => {
  const credit = { parts: [], credit: true }
  assert.equal(checkoutPayment('5.00', credit, 1, 'Owner/Admin').balance, '5.00')
  for (const role of ['Manager', 'Cashier']) assert.throws(() => checkoutPayment('5.00', credit, 1, role))
  assert.throws(() => checkoutPayment('5.00', credit, null, 'Owner/Admin'))
  assert.throws(() => checkoutPayment('5.00', { parts: [] }, 1, 'Owner/Admin'))
})

test('malformed tenders and unsupported methods are rejected', () => {
  for (const amount of ['0', '-1', '1.001', '1e2', null]) {
    assert.throws(() => checkoutPayment('1.00', { parts: [{ amount, method: 'card' }] }))
  }
  assert.throws(() => checkoutPayment('1.00', { parts: [{ amount: '1', method: 'unknown' }] }))
})

test('only payments above the remaining net value are refunded', () => {
  assert.equal(settlement('21.00', '20.00').due, '1.00')
  assert.equal(settlement('19.99', '20.00').refundedPayment, '0.01')
})
