import type { APIRoute } from 'astro';
import { asc, desc, eq } from 'drizzle-orm';
import {
  financeAccounts,
  financeCategories,
  financeRecurring,
  financeTransactions,
} from '../../../db/schema';
import { todayIsoDate } from '../../../lib/dates';
import {
  addMonthsIso,
  computeAccountBalances,
  effectiveBillingMonth,
  ensureDefaultFinanceCategories,
} from '../../../lib/finance';
import { errorJson, json } from '../../../lib/http';

export const GET: APIRoute = async ({ locals, url }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const userId = locals.user.id;
  await ensureDefaultFinanceCategories(locals.db, userId);

  const tzOffset = url.searchParams.get('tzOffset')
    ? Number(url.searchParams.get('tzOffset'))
    : undefined;
  const today = todayIsoDate(Number.isFinite(tzOffset) ? tzOffset : undefined);
  const monthParam = url.searchParams.get('month');
  const month =
    monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : today.slice(0, 7);

  const [accounts, categories, transactions, recurring] = await Promise.all([
    locals.db
      .select()
      .from(financeAccounts)
      .where(eq(financeAccounts.userId, userId))
      .orderBy(asc(financeAccounts.createdAt)),
    locals.db
      .select()
      .from(financeCategories)
      .where(eq(financeCategories.userId, userId))
      .orderBy(asc(financeCategories.type), asc(financeCategories.name)),
    locals.db
      .select()
      .from(financeTransactions)
      .where(eq(financeTransactions.userId, userId))
      .orderBy(desc(financeTransactions.date), desc(financeTransactions.createdAt)),
    locals.db
      .select()
      .from(financeRecurring)
      .where(eq(financeRecurring.userId, userId))
      .orderBy(asc(financeRecurring.nextDueDate)),
  ]);

  const accountsWithBalance = computeAccountBalances(accounts, transactions, month);
  const activeRecurring = recurring.filter((r) => r.active);

  const liquidAccountsRaw = accountsWithBalance.filter((a) => a.type !== 'credit');
  const creditCards = accountsWithBalance.filter((a) => a.type === 'credit');

  // Liquid balance grouped by currency (NEVER subtracts unpaid credit card purchases)
  const balanceByCurrency: Record<string, number> = {};
  for (const acc of liquidAccountsRaw) {
    if (acc.archived) continue;
    balanceByCurrency[acc.currency] = +(
      (balanceByCurrency[acc.currency] ?? 0) + acc.currentBalance
    ).toFixed(2);
  }

  // Pending card statements & recurring projections per liquid account for selected month
  const liquidAccounts = liquidAccountsRaw.map((acc) => {
    let pendingDelta = 0;
    for (const r of activeRecurring) {
      if (r.accountId !== acc.id) continue;
      if (r.nextDueDate.slice(0, 7) <= month) {
        pendingDelta += r.type === 'income' ? r.amount : -r.amount;
      }
    }
    for (const card of creditCards) {
      if (card.defaultPayFromAccountId === acc.id && card.currency === acc.currency) {
        pendingDelta -= card.monthUnpaid ?? 0;
      }
    }
    return {
      ...acc,
      projectedBalance: +(acc.currentBalance + pendingDelta).toFixed(2),
    };
  });

  // Credit cards totals for selected month & total debt
  const cardsMonthByCurrency: Record<string, number> = {};
  const cardsTotalDebtByCurrency: Record<string, number> = {};
  for (const c of creditCards) {
    if (c.archived) continue;
    cardsMonthByCurrency[c.currency] = +(
      (cardsMonthByCurrency[c.currency] ?? 0) + (c.monthUnpaid ?? 0)
    ).toFixed(2);
    cardsTotalDebtByCurrency[c.currency] = +(
      (cardsTotalDebtByCurrency[c.currency] ?? 0) + (c.totalPendingDebt ?? 0)
    ).toFixed(2);
  }

  // Monthly totals filtered by COALESCE(billingMonth, substr(date, 1, 7)) === month
  const monthTxs = transactions.filter((t) => effectiveBillingMonth(t) === month);
  let monthIncome = 0;
  let monthExpense = 0;
  const expenseByCategory = new Map<string, number>();

  for (const t of monthTxs) {
    if (t.type === 'income') {
      monthIncome += t.amount;
    } else if (t.type === 'expense') {
      monthExpense += t.amount;
      const key = t.categoryId ?? 'uncategorized';
      expenseByCategory.set(key, (expenseByCategory.get(key) ?? 0) + t.amount);
    }
  }

  const netMonth = +(monthIncome - monthExpense).toFixed(2);
  const savingsRate =
    monthIncome > 0 ? Math.round(((monthIncome - monthExpense) / monthIncome) * 100) : 0;

  const categoryBreakdown = categories
    .filter((c) => c.type === 'expense')
    .map((c) => {
      const spent = +(expenseByCategory.get(c.id) ?? 0).toFixed(2);
      const pct =
        c.budgetLimit && c.budgetLimit > 0
          ? Math.round((spent / c.budgetLimit) * 100)
          : null;
      return {
        ...c,
        spent,
        pct,
      };
    });

  // 6-month series using effectiveBillingMonth
  const baseMonthFirst = `${month}-01`;
  const monthlySeries = Array.from({ length: 6 }, (_, idx) => {
    const mStr = addMonthsIso(baseMonthFirst, idx - 5).slice(0, 7);
    let inc = 0;
    let exp = 0;
    for (const t of transactions) {
      if (effectiveBillingMonth(t) !== mStr) continue;
      if (t.type === 'income') inc += t.amount;
      else if (t.type === 'expense') exp += t.amount;
    }
    return {
      month: mStr,
      income: +inc.toFixed(2),
      expense: +exp.toFixed(2),
    };
  });

  return json({
    month,
    today,
    balanceByCurrency,
    cardsMonthByCurrency,
    cardsTotalDebtByCurrency,
    monthIncome: +monthIncome.toFixed(2),
    monthExpense: +monthExpense.toFixed(2),
    netMonth,
    savingsRate,
    accounts: [...liquidAccounts, ...creditCards],
    liquidAccounts,
    creditCards,
    categories,
    categoryBreakdown,
    monthlySeries,
    upcomingRecurring: activeRecurring,
  });
};
