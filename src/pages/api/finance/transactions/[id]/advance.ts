import type { APIRoute } from 'astro';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { financeTransactions } from '../../../../../db/schema';
import { errorJson, json, parseBody } from '../../../../../lib/http';

const advanceSchema = z.object({
  targetMonth: z.string().regex(/^\d{4}-\d{2}$/),
  count: z.number().int().min(1).max(48).default(1),
});

export const POST: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing transaction id', 400);

  const parsed = await parseBody(request, advanceSchema);
  if (!parsed.ok) return parsed.response;

  const { targetMonth, count } = parsed.data;

  const [tx] = await locals.db
    .select()
    .from(financeTransactions)
    .where(and(eq(financeTransactions.id, id), eq(financeTransactions.userId, locals.user.id)))
    .limit(1);

  if (!tx) return errorJson('Transaction not found', 404);

  if (!tx.installmentGroupId) {
    // Single transaction: just move its billingMonth to targetMonth
    await locals.db
      .update(financeTransactions)
      .set({ billingMonth: targetMonth })
      .where(and(eq(financeTransactions.id, id), eq(financeTransactions.userId, locals.user.id)));
    return json({ ok: true, advancedCount: 1 });
  }

  // Find all unpaid installments in this group whose billingMonth > targetMonth, ordered by installmentCurrent ASC
  const groupRows = await locals.db
    .select()
    .from(financeTransactions)
    .where(
      and(
        eq(financeTransactions.userId, locals.user.id),
        eq(financeTransactions.installmentGroupId, tx.installmentGroupId)
      )
    )
    .orderBy(asc(financeTransactions.installmentCurrent));

  const candidates = groupRows.filter(
    (r) => !r.isPaid && (r.billingMonth ?? r.date.slice(0, 7)) > targetMonth
  );

  const toAdvance = candidates.slice(0, count);
  if (toAdvance.length === 0) {
    return errorJson('No hay cuotas futuras pendientes para adelantar a este mes', 400);
  }

  await locals.db.batch(
    toAdvance.map((row) =>
      locals.db
        .update(financeTransactions)
        .set({ billingMonth: targetMonth })
        .where(
          and(
            eq(financeTransactions.id, row.id),
            eq(financeTransactions.userId, locals.user!.id)
          )
        )
    )
  );

  return json({ ok: true, advancedCount: toAdvance.length });
};
