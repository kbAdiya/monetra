// Calendar dates come from the account snapshot. Never shift a local transaction
// into another date by parsing its wall-clock time in the browser's timezone.
function shiftDay(day, offset) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function analyzeTransactions(transactions, today, period = 'month') {
  const starts = { all: '', week: shiftDay(today, -6), month: today.slice(0, 7) + '-01',
    year: today.slice(0, 4) + '-01-01' };
  if (!Object.hasOwn(starts, period)) throw new RangeError('Unknown analysis period');
  return summarize(transactions, starts[period], today);
}

function summarize(transactions, start, end) {
  const costs = new Map();
  let incomeMinor = 0, expenseMinor = 0, count = 0;
  for (const { occurredAt, amountMinor, category } of transactions) {
    const day = occurredAt.slice(0, 10);
    if (day < start || day > end || !amountMinor) continue;
    count++;
    if (amountMinor > 0) incomeMinor += amountMinor;
    else {
      expenseMinor -= amountMinor;
      costs.set(category, (costs.get(category) ?? 0) - amountMinor);
    }
  }
  const netMinor = incomeMinor - expenseMinor;
  return { start, end, count, incomeMinor, expenseMinor, netMinor,
    retainedShare: incomeMinor ? netMinor / incomeMinor : null,
    categories: [...costs].sort((a, b) => b[1] - a[1]) };
}

// Challenge deposits reserve funds without creating an expense.
export function analyzeBalance({ transactions, today, savingsChallenges = [] }) {
  const { netMinor: balanceMinor } = analyzeTransactions(transactions, today, 'all');
  const reservedMinor = savingsChallenges.reduce((sum, item) => sum + item.savedMinor, 0);
  return { balanceMinor, reservedMinor, availableMinor: balanceMinor - reservedMinor };
}

export function financialHealth(transactions, today) {
  const summary = summarize(transactions, shiftDay(today, -89), today);
  const periods = [60, 30, 0].map(offset =>
    summarize(transactions, shiftDay(today, -offset - 29), shiftDay(today, -offset)));
  const active = periods.filter(p => p.count > 0);
  const balanced = active.filter(p => p.netMinor >= 0).length;
  const result = { summary, periods, balanced, active: active.length };
  if (!summary.incomeMinor || !summary.expenseMinor) return { ...result, score: null };

  // Monetra's heuristic: break-even earns half the cash-flow points.
  // Scale minor units before division so half-point ties survive rounding.
  const adjustment = (150 * summary.netMinor) / summary.incomeMinor;
  const cashFlow = Math.round(Math.min(60, Math.max(0, 30 + adjustment)));
  const consistency = Math.round(40 * balanced / active.length);
  return { ...result, cashFlow, consistency, score: cashFlow + consistency };
}
