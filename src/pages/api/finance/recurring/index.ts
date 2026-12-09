import type { APIRoute } from 'astro';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { financeRecurring } from '../../../../db/schema';
import { ensureDefaultAccount } from '../../../../lib/finance';
import { errorJson, json, parseBody } from '../../../../lib/http';

const createRecurringSchema = z.object({
  type: z.enum(['expense', 'income']).default('expense'),
  title: z.string().trim().min(1).max(120),
  amount: z.number().positive(),
  currency: z.string().trim().min(2).max(6).toUpperCase().default('ARS'),
  accountId: z.string().trim().optional(),
  categoryId: z.string().trim().nullable().optional(),
  frequency: z.enum(['weekly', 'monthly', 'yearly']).default('monthly'),
  nextDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  active: z.boolean().default(true),
});

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const rows = await locals.db
    .select()
    .from(financeRecurring)
    .where(eq(financeRecurring.userId, locals.user.id))
    .orderBy(asc(financeRecurring.nextDueDate));
  return json({ recurring: rows });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, createRecurringSchema);
  if (!parsed.ok) return parsed.response;

  const d = parsed.data;
  const accountId =
    d.accountId || (await ensureDefaultAccount(locals.db, locals.user.id)).id;

  const item = {
    id: crypto.randomUUID(),
    userId: locals.user.id,
    type: d.type,
    title: d.title,
    amount: +d.amount.toFixed(2),
    currency: d.currency,
    accountId,
    categoryId: d.categoryId ?? null,
    frequency: d.frequency,
    nextDueDate: d.nextDueDate,
    active: d.active,
    createdAt: new Date().toISOString(),
  };

  await locals.db.insert(financeRecurring).values(item);
  return json({ recurring: item }, 201);
};
