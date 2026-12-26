
import {
  validDate,
  dayDifference,
  nextMonth
} from '../server/domain.js';

export function calculateSafeToSpend(
  state,
  nextIncomeDate,
  plannedExpenses = 0
) {
  const today = state.today;

  if (
    !validDate(nextIncomeDate) ||
    nextIncomeDate <= today
  ) {
    return null;
  }

  if (
    !Number.isFinite(plannedExpenses) ||
    plannedExpenses < 0
  ) {
    return null;
  }

  const days = dayDifference(nextIncomeDate, today);

  // Current balance
  const balanceMinor = state.transactions
    .filter(item => item.occurredAt.slice(0, 10) <= today)
    .reduce((sum, item) => sum + item.amountMinor, 0);

  // Reserved savings
  const savingsMinor = (state.savingsChallenges || [])
    .reduce((sum, item) => sum + item.savedMinor, 0);

  // Upcoming recurring payments
  let subscriptionsMinor = 0;

  for (const subscription of state.subscriptions || []) {
    let date = subscription.nextDate;

    if (!validDate(date)) continue;

    const anchorDay =
      subscription.anchorDay || Number(date.slice(8, 10));

    while (date < nextIncomeDate) {
      subscriptionsMinor += Math.round(
        subscription.price * 100
      );

      date = nextMonth(date, anchorDay);
    }
  }

  // Additional planned expenses
  const plannedMinor = Math.round(plannedExpenses * 100);

  // Available money
  const availableMinor =
    balanceMinor -
    savingsMinor -
    subscriptionsMinor -
    plannedMinor;

  return {
    days,
    balance: balanceMinor / 100,
    savings: savingsMinor / 100,
    subscriptions: subscriptionsMinor / 100,
    plannedExpenses: plannedMinor / 100,

    safeToSpend: Math.max(0, availableMinor) / 100,

    dailyLimit:
      Math.floor(Math.max(0, availableMinor) / days) / 100,

    shortfall: Math.max(0, -availableMinor) / 100
  };
}
