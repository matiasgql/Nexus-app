import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { financeAccounts, financeTransactions } from '../../../../../db/schema';
import { todayIsoDate } from '../../../../../lib/dates';
import { effectiveBillingMonth } from '../../../../../lib/finance';
import { errorJson, json, parseBody } from '../../../../../lib/http';

const payStatementSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  fromAccountId: z.string().trim().min(1),
  amount: z.number().positive().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const POST: APIRoute = async ({ params, request, locals }) => {
  try {
    if (!locals.user) return errorJson('Unauthorized', 401);
    const cardId = params.id;
    if (!cardId) return errorJson('Missing credit card id', 400);

    const parsed = await parseBody(request, payStatementSchema);
    if (!parsed.ok) return parsed.response;

    const { month, fromAccountId, date } = parsed.data;
    const userId = locals.user.id;

    const [cardRows, fromRows, cardTxs] = await Promise.all([
      locals.db
        .select()
        .from(financeAccounts)
        .where(and(eq(financeAccounts.id, cardId), eq(financeAccounts.userId, userId)))
        .limit(1),
      locals.db
        .select()
        .from(financeAccounts)
        .where(and(eq(financeAccounts.id, fromAccountId), eq(financeAccounts.userId, userId)))
        .limit(1),
      locals.db
        .select()
        .from(financeTransactions)
        .where(
          and(
            eq(financeTransactions.accountId, cardId),
            eq(financeTransactions.userId, userId)
          )
        ),
    ]);

    if (!cardRows.length || cardRows[0].type !== 'credit') {
      return errorJson('Tarjeta de crédito no encontrada', 404);
    }
    if (!fromRows.length || fromRows[0].type === 'credit') {
      return errorJson('Cuenta líquida de origen inválida', 400);
    }

    const card = cardRows[0];
    const fromAcc = fromRows[0];

    const unpaidMonthTxs = cardTxs.filter(
      (t) =>
        t.type === 'expense' &&
        !t.isPaid &&
        effectiveBillingMonth(t) === month
    );

    const computedAmount = unpaidMonthTxs.reduce((acc, t) => acc + t.amount, 0);
    const payAmount = +(parsed.data.amount ?? computedAmount).toFixed(2);
    if (payAmount <= 0) {
      return errorJson('No hay saldo pendiente para pagar en este resumen.', 400);
    }

    const txDate = date ?? todayIsoDate();
    const now = new Date().toISOString();

    const paymentTx: typeof financeTransactions.$inferInsert = {
      id: crypto.randomUUID(),
      userId,
      type: 'transfer',
      amount: payAmount,
      currency: fromAcc.currency,
      accountId: fromAcc.id,
      toAccountId: card.id,
      categoryId: null,
      projectId: null,
      title: `Pago resumen ${card.name} (${month})`,
      notes: 'Pago de resumen de tarjeta de crédito',
      paymentMethod: 'transfer',
      tags: JSON.stringify(['resumen', 'tarjeta']),
      date: txDate,
      billingMonth: txDate.slice(0, 7),
      isPaid: true,
      installmentGroupId: null,
      installmentCurrent: null,
      installmentTotal: null,
      createdAt: now,
    };

    const stmts = [
      locals.db.insert(financeTransactions).values(paymentTx),
      ...unpaidMonthTxs.map((t) =>
        locals.db
          .update(financeTransactions)
          .set({ isPaid: true })
          .where(and(eq(financeTransactions.id, t.id), eq(financeTransactions.userId, userId)))
      ),
    ];

    await locals.db.batch(stmts as [typeof stmts[0], ...typeof stmts]);

    return json({ ok: true, paidAmount: payAmount, markedCount: unpaidMonthTxs.length });
  } catch (err) {
    return errorJson(err instanceof Error ? err.message : String(err), 500);
  }
};
