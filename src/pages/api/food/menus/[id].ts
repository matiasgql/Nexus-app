import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { mealMenus } from '../../../../db/schema';
import { errorJson, json, parseBody } from '../../../../lib/http';

const patchMenuSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  type: z.enum(['weekly', 'event']).optional(),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  archived: z.boolean().optional(),
});

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing menu id', 400);

  const parsed = await parseBody(request, patchMenuSchema);
  if (!parsed.ok) return parsed.response;

  const [existing] = await locals.db
    .select()
    .from(mealMenus)
    .where(and(eq(mealMenus.id, id), eq(mealMenus.userId, locals.user.id)))
    .limit(1);

  if (!existing) return errorJson('Menu not found', 404);

  await locals.db
    .update(mealMenus)
    .set(parsed.data)
    .where(and(eq(mealMenus.id, id), eq(mealMenus.userId, locals.user.id)));

  return json({ menu: { ...existing, ...parsed.data } });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing menu id', 400);

  await locals.db
    .delete(mealMenus)
    .where(and(eq(mealMenus.id, id), eq(mealMenus.userId, locals.user.id)));

  return json({ ok: true });
};
