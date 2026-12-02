import test from 'node:test';
import assert from 'node:assert/strict';
import { customerCashCollection, receivedAmountForSummary, receivedAmountToStore } from '../lib/order-payment.js';

test('KBZ Pay received amount is stored after deducting delivery fee', () => {
  assert.equal(receivedAmountToStore('KBZ Pay', 10500, 500), 10000);
});

test('COD statement paid amount is stored without deducting delivery fee', () => {
  assert.equal(receivedAmountToStore('COD', 10500, 500), 10500);
});

test('empty KBZ Pay received amount stays zero instead of becoming a negative delivery fee', () => {
  assert.equal(receivedAmountToStore('KBZ Pay', 0, 500), 0);
});

test('COD summary uses the Royal statement COD charge', () => {
  assert.equal(receivedAmountForSummary({
    paymentMethod: 'COD',
    storedReceived: 12000,
    deliveryFee: 500,
    codStatementCharge: 10000
  }), 10000);
});

test('KBZ Pay summary preserves entered gross amount and leaves empty received at zero', () => {
  const base = { paymentMethod: 'KBZ Pay', storedReceived: 0, deliveryFee: 500 };
  assert.equal(receivedAmountForSummary({ ...base, enteredReceived: 1500 }), 1500);
  assert.equal(receivedAmountForSummary(base), 0);
});

test('legacy KBZ Pay summary reconstructs gross amount from stored net amount', () => {
  assert.equal(receivedAmountForSummary({
    paymentMethod: 'KBZ Pay',
    storedReceived: 1000,
    deliveryFee: 500
  }), 1500);
});

test('Customer COD history shows the cash collection while non-COD shows zero', () => {
  assert.equal(customerCashCollection('COD', 12500), 12500);
  assert.equal(customerCashCollection('KBZ Pay', 12500), 0);
});
