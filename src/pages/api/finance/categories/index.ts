import type { APIRoute } from 'astro';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { financeCategories } from '../../../../db/schema';
import { ensureDefaultFinanceCategories } from '../../../../lib/finance';
import { errorJson, json, parseBody } from '../../../../lib/http';

const createCategorySchema = z.object({
  name: z.string().trim().min(1).max(60),
  type: z.enum(['expense', 'income']).default('expense'),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  icon: z.string().trim().max(32).optional(),
  budgetLimit: z.number().min(0).nullable().optional(),
});

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  await ensureDefaultFinanceCategories(locals.db, locals.user.id);

  const rows = await locals.db
    .select()
    .from(financeCategories)
    .where(eq(financeCategories.userId, locals.user.id))
    .orderBy(asc(financeCategories.type), asc(financeCategories.name));

  return json({ categories: rows });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, createCategorySchema);
  if (!parsed.ok) return parsed.response;

  const d = parsed.data;
  const item = {
    id: crypto.randomUUID(),
    userId: locals.user.id,
    name: d.name,
    type: d.type,
    color: d.color ?? '#0A84FF',
    icon: d.icon ?? 'tag',
    budgetLimit: d.budgetLimit ?? null,
  };

  await locals.db.insert(financeCategories).values(item);
  return json({ category: item }, 201);
};
