
import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSafeToSpend } from '../src/safeToSpend.js';

const state = {
  today: '2026-12-26',

  transactions: [
    {
      amountMinor: 12000000,
      occurredAt: '2026-12-25T10:00'
    },
    {
      amountMinor: -2000000,
      occurredAt: '2026-12-26T12:00'
    }
  ],

  subscriptions: [
    {
      price: 10000,
      nextDate: '2027-01-05',
      anchorDay: 5
    }
  ],

  savingsChallenges: [
    {
      targetMinor: 5000000,
      savedMinor: 3000000
    }
  ]
};

test('calculates current balance', () => {
  const result = calculateSafeToSpend(
    state, '2027-01-10'
  );

  assert.equal(result.balance, 100000);
});

test('calculates safe-to-spend amount', () => {
  const result = calculateSafeToSpend(
    state, '2027-01-10', 15000
  );

  assert.equal(result.safeToSpend, 45000);
});

test('calculates daily spending limit', () => {
  const result = calculateSafeToSpend(
    state, '2027-01-10', 15000
  );

  assert.equal(result.days, 15);
  assert.equal(result.dailyLimit, 3000);
});

test('handles budget shortfall', () => {
  const result = calculateSafeToSpend(
    state, '2027-01-10', 70000
  );

  assert.equal(result.safeToSpend, 0);
  assert.equal(result.dailyLimit, 0);
  assert.equal(result.shortfall, 10000);
});

test('rejects past income date', () => {
  assert.equal(
    calculateSafeToSpend(state, '2026-12-20'),
    null
  );
});

test('rejects current date', () => {
  assert.equal(
    calculateSafeToSpend(state, '2026-12-26'),
    null
  );
});

test('rejects negative planned expenses', () => {
  assert.equal(
    calculateSafeToSpend(state, '2027-01-10', -500),
    null
  );
});

test('excludes subscriptions after income date', () => {
  const result = calculateSafeToSpend(
    state, '2027-01-01'
  );

  assert.equal(result.subscriptions, 0);
});

test('counts multiple monthly payments', () => {
  const result = calculateSafeToSpend(
    state, '2027-03-01'
  );

  assert.equal(result.subscriptions, 20000);
});

test('handles empty financial data', () => {
  const result = calculateSafeToSpend({
    today: '2026-12-26',
    transactions: [],
    subscriptions: [],
    savingsChallenges: []
  }, '2027-01-10');

  assert.equal(result.safeToSpend, 0);
  assert.equal(result.dailyLimit, 0);
  assert.equal(result.shortfall, 0);
});
