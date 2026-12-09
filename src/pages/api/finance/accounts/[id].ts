import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { financeAccounts } from '../../../../db/schema';
import { errorJson, json, parseBody } from '../../../../lib/http';

const updateAccountSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  type: z.enum(['bank', 'cash', 'wallet', 'savings', 'credit']).optional(),
  currency: z.string().trim().min(2).max(6).toUpperCase().optional(),
  initialBalance: z.number().optional(),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  icon: z.string().trim().max(32).optional(),
  closingDay: z.number().int().min(1).max(31).nullable().optional(),
  dueDay: z.number().int().min(1).max(31).nullable().optional(),
  creditLimit: z.number().min(0).nullable().optional(),
  defaultPayFromAccountId: z.string().trim().nullable().optional(),
  archived: z.boolean().optional(),
});

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing account id', 400);

  const parsed = await parseBody(request, updateAccountSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await locals.db
    .select()
    .from(financeAccounts)
    .where(and(eq(financeAccounts.id, id), eq(financeAccounts.userId, locals.user.id)))
    .limit(1);

  if (!existing.length) return errorJson('Account not found', 404);

  await locals.db
    .update(financeAccounts)
    .set(parsed.data)
    .where(and(eq(financeAccounts.id, id), eq(financeAccounts.userId, locals.user.id)));

  return json({ account: { ...existing[0], ...parsed.data } });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing account id', 400);

  await locals.db
    .delete(financeAccounts)
    .where(and(eq(financeAccounts.id, id), eq(financeAccounts.userId, locals.user.id)));

  return json({ ok: true });
};
