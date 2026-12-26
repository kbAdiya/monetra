
import { analyzeBalance } from '../shared/financialAnalysis.js';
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

  const { balanceMinor, reservedMinor, availableMinor: unreservedMinor } = analyzeBalance(state);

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
    unreservedMinor -
    subscriptionsMinor -
    plannedMinor;

  return {
    days,
    balance: balanceMinor / 100,
    savings: reservedMinor / 100,
    subscriptions: subscriptionsMinor / 100,
    plannedExpenses: plannedMinor / 100,

    safeToSpend: Math.max(0, availableMinor) / 100,

    dailyLimit:
      Math.floor(Math.max(0, availableMinor) / days) / 100,

    shortfall: Math.max(0, -availableMinor) / 100
  };
}
