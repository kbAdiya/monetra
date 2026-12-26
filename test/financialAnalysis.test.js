import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeBalance, analyzeTransactions, financialHealth } from '../shared/financialAnalysis.js';

const today = '2026-03-31';
const tx = (amountMinor, day = today, category = 'Food') =>
  ({ amountMinor, occurredAt: day + 'T23:59', category });

test('period totals use minor units, inclusive dates and descending category amounts', () => {
  const rows = [tx(101), tx(-10), tx(-9, '2026-03-25'), tx(-20, today, 'Bus'),
    tx(-1, '2026-03-24'), tx(-2, '2026-02-28'), tx(-3, '2025-12-31'), tx(999, '2026-04-01')];
  const week = analyzeTransactions(rows, today, 'week');
  assert.equal(week.netMinor, 62);
  assert.deepEqual(week.categories, [['Bus', 20], ['Food', 19]]);
  assert.equal(analyzeTransactions(rows, today).expenseMinor, 40);
  assert.equal(analyzeTransactions(rows, today, 'year').expenseMinor, 42);
  assert.equal(analyzeTransactions(rows, today, 'all').netMinor, 56);
});

test('a 17% deficit yields 4.5 cash flow points rounded up to 5', () => {
  assert.equal(financialHealth([tx(30000), tx(-35100)], today).score, 5);
});

test('challenge funds reduce spendable balance once and future income is excluded', () => {
  const transactions = [tx(10000), tx(-2000), tx(9000, '2026-04-01')];
  const savingsChallenges = [{ savedMinor: 1000 }, { savedMinor: 500 }];
  assert.deepEqual(analyzeBalance({ today, transactions, savingsChallenges }),
    { balanceMinor: 8000, reservedMinor: 1500, availableMinor: 6500 });
});

test('missing income or expenses does not fabricate a score', () => {
  for (const rows of [[], [tx(100)], [tx(-100)]]) {
    assert.equal(financialHealth(rows, today).score, null);
  }
});

test('score boundaries and break-even, skipping inactive periods', () => {
  for (const [expense, score] of [[10, 100], [80, 100], [90, 85], [100, 70], [110, 15], [130, 0]]) {
    assert.equal(financialHealth([tx(100), tx(-expense)], today).score, score);
  }
});

test('90 days split into disjoint windows, excluding old and future records', () => {
  const rows = [tx(100, '2026-01-01'), tx(-50, '2026-01-30'), tx(-20, '2026-01-31'),
    tx(100, '2026-03-02'), tx(-110), tx(500, '2025-12-31'), tx(-500, '2026-04-01')];
  const result = financialHealth(rows, today);
  assert.deepEqual(result.periods.map(p => p.netMinor), [50, -20, -10]);
  assert.equal(result.cashFlow, 45);
  assert.equal(result.consistency, 13);
  assert.equal(result.score, 58);
});
