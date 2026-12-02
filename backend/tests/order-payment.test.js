import test from 'node:test';
import assert from 'node:assert/strict';
import { receivedAmountToStore } from '../lib/order-payment.js';

test('KBZ Pay received amount is stored after deducting delivery fee', () => {
  assert.equal(receivedAmountToStore('KBZ Pay', 10500, 500), 10000);
});

test('COD statement paid amount is stored without deducting delivery fee', () => {
  assert.equal(receivedAmountToStore('COD', 10500, 500), 10500);
});

test('empty KBZ Pay received amount stays zero instead of becoming a negative delivery fee', () => {
  assert.equal(receivedAmountToStore('KBZ Pay', 0, 500), 0);
});
