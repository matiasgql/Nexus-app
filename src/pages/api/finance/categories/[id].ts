import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { financeCategories } from '../../../../db/schema';
import { errorJson, json, parseBody } from '../../../../lib/http';

const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  type: z.enum(['expense', 'income']).optional(),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  icon: z.string().trim().max(32).optional(),
  budgetLimit: z.number().min(0).nullable().optional(),
});

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing category id', 400);

  const parsed = await parseBody(request, updateCategorySchema);
  if (!parsed.ok) return parsed.response;

  const existing = await locals.db
    .select()
    .from(financeCategories)
    .where(and(eq(financeCategories.id, id), eq(financeCategories.userId, locals.user.id)))
    .limit(1);

  if (!existing.length) return errorJson('Category not found', 404);

  await locals.db
    .update(financeCategories)
    .set(parsed.data)
    .where(and(eq(financeCategories.id, id), eq(financeCategories.userId, locals.user.id)));

  return json({ category: { ...existing[0], ...parsed.data } });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing category id', 400);

  await locals.db
    .delete(financeCategories)
    .where(and(eq(financeCategories.id, id), eq(financeCategories.userId, locals.user.id)));

  return json({ ok: true });
};
