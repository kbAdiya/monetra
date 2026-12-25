import test from 'node:test';
import assert from 'node:assert/strict';
import { createFinancialNews, parsePressReleases } from '../server/financialNews.js';
import { monthlyExpenses, projectSavings } from '../src/savings.js';

const release = (language, id, title, date) =>
  `<h3><a href="/${language}/news/press-relizy/${id}">${title}</a></h3>
    <time datetime="${date}">${date}</time>`;

test('monthly expense totals exclude income and separate years and categories', () => {
  const totals = monthlyExpenses([
    { occurredAt: '2026-10-01T12:00', category: 'Food', amountMinor: -2500000 },
    { occurredAt: '2026-10-02T12:00', category: 'Food', amountMinor: -1500000 },
    { occurredAt: '2026-10-01T12:00', category: 'Food', amountMinor: 100000 },
    { occurredAt: '2026-10-01T12:00', category: 'Transit', amountMinor: -500 },
    { occurredAt: '2025-10-01T12:00', category: 'Food', amountMinor: -100000 },
  ]);
  const octoberFood = totals.get('2026-10').get('Food');
  assert.equal(octoberFood.amountMinor, 4000000);
  assert.deepEqual(octoberFood.transactions.map(tx => tx.amountMinor), [-2500000, -1500000]);
  assert.equal(totals.get('2026-10').get('Transit').amountMinor, 500);
  assert.equal(totals.get('2025-10').get('Food').amountMinor, 100000);
  assert.equal(monthlyExpenses([]).size, 0);
});

test('savings projection uses the full scenario before rounding and rejects invalid ranges', () => {
  assert.deepEqual(projectSavings(4000000, 25, 6), { monthly: 1000000, total: 6000000 });
  assert.deepEqual(projectSavings(10, 25, 6), { monthly: 3, total: 15 });
  assert.deepEqual(projectSavings(100, 0, 1), { monthly: 0, total: 0 });
  assert.deepEqual(projectSavings(100, 100, 60), { monthly: 100, total: 6000 });
  for (const invalid of [[0, 25, 6], [100, -1, 6], [100, 101, 6], [100, 1.5, 6], [100, 10, 0], [100, 10, 61], [100, 10, 2.5]]) {
    assert.equal(projectSavings(...invalid), null);
  }
});

test('news takes dated press releases only from the expected official page', () => {
  const html = release('en', 10, 'News &amp; <b>policy</b>', '2026-09-02') +
    release('en', 11, 'Invalid date', '2026-02-30') +
    release('ru', 12, 'Russian release', '2026-09-03') +
    '<a href="https://example.com/en/news/press-relizy/42">External</a>';
  assert.deepEqual(parsePressReleases(html, 'en'), [{
    title: 'News & policy', date: '2026-09-02', url: 'https://nationalbank.kz/en/news/press-relizy/10',
  }]);
});

test('news is fetched once per locale and a failed feed returns an explicit fallback state', async () => {
  const requests = [];
  const load = createFinancialNews(async url => {
    requests.push(url);
    if (url.includes('/ru/')) throw new Error('Unavailable');
    return { ok: true, text: async () => release('en', 10, 'English release', '2026-09-02') };
  });
  const [first, second, fallback] = await Promise.all([load('en'), load('en'), load('ru')]);
  assert.equal(first.available, true);
  assert.deepEqual(first, second);
  assert.deepEqual(fallback, { available: false, items: [] });
  assert.deepEqual(await load('ru'), fallback);
  assert.equal(requests.length, 2);
});
