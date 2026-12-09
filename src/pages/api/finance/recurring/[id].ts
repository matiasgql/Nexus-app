import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { financeRecurring } from '../../../../db/schema';
import { errorJson, json, parseBody } from '../../../../lib/http';

const updateRecurringSchema = z.object({
  type: z.enum(['expense', 'income']).optional(),
  title: z.string().trim().min(1).max(120).optional(),
  amount: z.number().positive().optional(),
  currency: z.string().trim().min(2).max(6).toUpperCase().optional(),
  accountId: z.string().trim().optional(),
  categoryId: z.string().trim().nullable().optional(),
  frequency: z.enum(['weekly', 'monthly', 'yearly']).optional(),
  nextDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  active: z.boolean().optional(),
});

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing recurring id', 400);

  const parsed = await parseBody(request, updateRecurringSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await locals.db
    .select()
    .from(financeRecurring)
    .where(and(eq(financeRecurring.id, id), eq(financeRecurring.userId, locals.user.id)))
    .limit(1);

  if (!existing.length) return errorJson('Recurring bill not found', 404);

  await locals.db
    .update(financeRecurring)
    .set(parsed.data)
    .where(and(eq(financeRecurring.id, id), eq(financeRecurring.userId, locals.user.id)));

  return json({ recurring: { ...existing[0], ...parsed.data } });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing recurring id', 400);

  await locals.db
    .delete(financeRecurring)
    .where(and(eq(financeRecurring.id, id), eq(financeRecurring.userId, locals.user.id)));

  return json({ ok: true });
};
