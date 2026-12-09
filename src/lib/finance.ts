import { count, eq } from 'drizzle-orm';
import type { AppDb } from '../db';
import { financeAccounts, financeCategories, financeTransactions } from '../db/schema';

export const DEFAULT_FINANCE_CATEGORIES: Array<{
  name: string;
  type: 'expense' | 'income';
  color: string;
  icon: string;
}> = [
  { name: 'Comida', type: 'expense', color: '#F59E0B', icon: 'utensils' },
  { name: 'Transporte', type: 'expense', color: '#38BDF8', icon: 'car' },
  { name: 'Vivienda/Servicios', type: 'expense', color: '#8B5CF6', icon: 'home' },
  { name: 'Ocio', type: 'expense', color: '#EC4899', icon: 'sparkles' },
  { name: 'Salud', type: 'expense', color: '#10B981', icon: 'heart' },
  { name: 'Compras', type: 'expense', color: '#F43F5E', icon: 'bag' },
  { name: 'Trabajo/Negocio', type: 'expense', color: '#0A84FF', icon: 'briefcase' },
  { name: 'Suscripciones', type: 'expense', color: '#06B6D4', icon: 'repeat' },
  { name: 'Otros', type: 'expense', color: '#8E8E93', icon: 'tag' },
  { name: 'Sueldo', type: 'income', color: '#10B981', icon: 'banknote' },
  { name: 'Ventas/Proyectos', type: 'income', color: '#0A84FF', icon: 'rocket' },
  { name: 'Inversiones', type: 'income', color: '#8B5CF6', icon: 'trending' },
  { name: 'Otros', type: 'income', color: '#8E8E93', icon: 'tag' },
];

export async function ensureDefaultFinanceCategories(db: AppDb, userId: string) {
  const [{ total }] = await db
    .select({ total: count() })
    .from(financeCategories)
    .where(eq(financeCategories.userId, userId));

  if (total > 0) return;

  await db.insert(financeCategories).values(
    DEFAULT_FINANCE_CATEGORIES.map((c) => ({
      id: crypto.randomUUID(),
      userId,
      name: c.name,
      type: c.type,
      color: c.color,
      icon: c.icon,
      budgetLimit: null,
    }))
  );
}

export async function ensureDefaultAccount(db: AppDb, userId: string) {
  const existing = await db
    .select()
    .from(financeAccounts)
    .where(eq(financeAccounts.userId, userId))
    .limit(1);

  if (existing.length > 0) return existing[0];

  const account = {
    id: crypto.randomUUID(),
    userId,
    name: 'Efectivo',
    type: 'cash' as const,
    currency: 'ARS',
    initialBalance: 0,
    color: '#10B981',
    icon: 'wallet',
    closingDay: null,
    dueDay: null,
    creditLimit: null,
    defaultPayFromAccountId: null,
    archived: false,
    createdAt: new Date().toISOString(),
  };
  await db.insert(financeAccounts).values(account);
  return account;
}

export function addMonthsIso(dateStr: string, monthsDelta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const targetMonth = new Date(Date.UTC(y, m - 1 + monthsDelta, 1));
  const lastDay = new Date(
    Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0)
  ).getUTCDate();
  const clampedDay = Math.min(d, lastDay);
  const finalDate = new Date(
    Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth(), clampedDay)
  );
  return finalDate.toISOString().slice(0, 10);
}

export function advanceRecurringDate(
  dateStr: string,
  frequency: 'weekly' | 'monthly' | 'yearly'
): string {
  if (frequency === 'weekly') {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + 7)).toISOString().slice(0, 10);
  }
  if (frequency === 'yearly') {
    return addMonthsIso(dateStr, 12);
  }
  return addMonthsIso(dateStr, 1);
}

export function effectiveBillingMonth(tx: {
  billingMonth?: string | null;
  date: string;
}): string {
  if (tx.billingMonth && /^\d{4}-\d{2}$/.test(tx.billingMonth)) {
    return tx.billingMonth;
  }
  return tx.date.slice(0, 7);
}

export function computeDefaultFirstBillingMonth(
  dateStr: string,
  closingDay?: number | null,
  dueDay?: number | null
): string {
  const day = Number(dateStr.slice(8, 10)) || 1;
  let monthShift = 0;

  if (closingDay && closingDay >= 1 && closingDay <= 31 && day > closingDay) {
    monthShift += 1;
  }
  if (
    closingDay &&
    dueDay &&
    closingDay >= 1 &&
    dueDay >= 1 &&
    dueDay < closingDay
  ) {
    monthShift += 1;
  }

  return addMonthsIso(`${dateStr.slice(0, 7)}-01`, monthShift).slice(0, 7);
}

export function computeAccountBalances(
  accounts: Array<typeof financeAccounts.$inferSelect>,
  transactions: Array<typeof financeTransactions.$inferSelect>,
  targetMonth?: string
) {
  const activeMonth = targetMonth ?? new Date().toISOString().slice(0, 7);
  const deltaByAccount = new Map<string, number>();
  for (const a of accounts) {
    deltaByAccount.set(a.id, a.initialBalance);
  }

  for (const tx of transactions) {
    if (tx.type === 'income') {
      deltaByAccount.set(
        tx.accountId,
        (deltaByAccount.get(tx.accountId) ?? 0) + tx.amount
      );
    } else if (tx.type === 'expense') {
      deltaByAccount.set(
        tx.accountId,
        (deltaByAccount.get(tx.accountId) ?? 0) - tx.amount
      );
    } else if (tx.type === 'transfer') {
      deltaByAccount.set(
        tx.accountId,
        (deltaByAccount.get(tx.accountId) ?? 0) - tx.amount
      );
      if (tx.toAccountId) {
        deltaByAccount.set(
          tx.toAccountId,
          (deltaByAccount.get(tx.toAccountId) ?? 0) + tx.amount
        );
      }
    }
  }

  return accounts.map((a) => {
    if (a.type !== 'credit') {
      return {
        ...a,
        currentBalance: +(deltaByAccount.get(a.id) ?? a.initialBalance).toFixed(2),
        monthStatement: 0,
        monthUnpaid: 0,
        totalPendingDebt: 0,
      };
    }

    let monthStatement = 0;
    let monthUnpaid = 0;
    let totalPendingDebt = 0;

    for (const tx of transactions) {
      if (tx.accountId !== a.id || tx.type !== 'expense') continue;
      const bm = effectiveBillingMonth(tx);
      if (bm === activeMonth) {
        monthStatement += tx.amount;
        if (!tx.isPaid) monthUnpaid += tx.amount;
      }
      if (!tx.isPaid && bm >= activeMonth) {
        totalPendingDebt += tx.amount;
      }
    }

    return {
      ...a,
      currentBalance: +(-totalPendingDebt).toFixed(2),
      monthStatement: +monthStatement.toFixed(2),
      monthUnpaid: +monthUnpaid.toFixed(2),
      totalPendingDebt: +totalPendingDebt.toFixed(2),
    };
  });
}
