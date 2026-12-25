export function monthlyExpenses(transactions) {
  const months = new Map();
  for (const transaction of transactions) {
    const { amountMinor, category, occurredAt } = transaction;
    if (amountMinor >= 0) continue;
    const month = occurredAt.slice(0, 7);
    const totals = months.get(month) ?? new Map();
    const group = totals.get(category) ?? { amountMinor: 0, transactions: [] };
    group.amountMinor -= amountMinor;
    group.transactions.push(transaction);
    totals.set(category, group);
    months.set(month, totals);
  }
  return months;
}

export function projectSavings(amountMinor, reduction, months) {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 ||
      !Number.isInteger(reduction) || reduction < 0 || reduction > 100 ||
      !Number.isInteger(months) || months < 1 || months > 60) return null;
  const monthly = amountMinor * reduction / 100;
  return {
    monthly: Math.round(monthly),
    total: Math.round(monthly * months),
  };
}
