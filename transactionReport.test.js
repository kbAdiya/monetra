import test from 'node:test';
import assert from 'node:assert/strict';
import { transactionCsv } from '../src/transactionReport.js';

test('transaction export preserves numeric amounts and escapes spreadsheet text', () => {
  const csv = transactionCsv([{
    occurredAt: '2026-11-01T12:24',
    name: '=1+1',
    category: 'Продукты',
    amount: -1500.25,
    note: 'чай, "кофе"\nмолоко',
    recurring: false,
  }], text => ({ 'Продукты': 'Groceries', 'Нет': 'No' }[text] ?? text));

  assert.ok(csv.startsWith('\ufeff'));
  assert.ok(csv.includes('"2026-11-01 12:24","\'=1+1","Groceries",-1500.25,"чай, ""кофе""\nмолоко","No"\r\n'));
});
