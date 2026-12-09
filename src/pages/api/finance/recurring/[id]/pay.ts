import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import {
  financeAccounts,
  financeRecurring,
  financeTransactions,
} from '../../../../../db/schema';
import { todayIsoDate } from '../../../../../lib/dates';
import { advanceRecurringDate } from '../../../../../lib/finance';
import { errorJson, json } from '../../../../../lib/http';

export const POST: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing recurring id', 400);

  const rows = await locals.db
    .select()
    .from(financeRecurring)
    .where(and(eq(financeRecurring.id, id), eq(financeRecurring.userId, locals.user.id)))
    .limit(1);

  if (!rows.length) return errorJson('Recurring item not found', 404);
  const rec = rows[0];
  const now = new Date().toISOString();
  const txDate = todayIsoDate();

  const accRows = await locals.db
    .select()
    .from(financeAccounts)
    .where(eq(financeAccounts.id, rec.accountId))
    .limit(1);
  const isCredit = accRows[0]?.type === 'credit' && rec.type === 'expense';

  const tx: typeof financeTransactions.$inferInsert = {
    id: crypto.randomUUID(),
    userId: locals.user.id,
    type: rec.type,
    amount: rec.amount,
    currency: rec.currency,
    accountId: rec.accountId,
    toAccountId: null,
    categoryId: rec.categoryId,
    projectId: rec.projectId ?? null,
    title: rec.title,
    notes:
      rec.type === 'income'
        ? 'Ingreso fijo registrado'
        : 'Gasto fijo registrado',
    paymentMethod: isCredit ? 'credit' : 'debit',
    tags: JSON.stringify(['fijo']),
    date: txDate,
    billingMonth: txDate.slice(0, 7),
    isPaid: !isCredit,
    installmentGroupId: null,
    installmentCurrent: null,
    installmentTotal: null,
    createdAt: now,
  };

  const nextDueDate = advanceRecurringDate(rec.nextDueDate, rec.frequency);

  await Promise.all([
    locals.db.insert(financeTransactions).values(tx),
    locals.db
      .update(financeRecurring)
      .set({ nextDueDate })
      .where(and(eq(financeRecurring.id, id), eq(financeRecurring.userId, locals.user.id))),
  ]);

  return json({
    ok: true,
    transaction: { ...tx, tags: ['fijo'] },
    recurring: { ...rec, nextDueDate },
  });
};
