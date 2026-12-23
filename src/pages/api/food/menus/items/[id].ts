import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { mealMenuItems } from '../../../../../db/schema';
import { errorJson, json, parseBody } from '../../../../../lib/http';

const patchItemSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  mealSlot: z.enum(['desayuno', 'almuerzo', 'merienda', 'cena', 'otro']).optional(),
  customTitle: z.string().trim().min(1).max(160).optional(),
  servings: z.number().int().min(1).max(50).optional(),
  done: z.boolean().optional(),
  position: z.number().int().optional(),
});

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing item id', 400);

  const parsed = await parseBody(request, patchItemSchema);
  if (!parsed.ok) return parsed.response;

  await locals.db
    .update(mealMenuItems)
    .set(parsed.data)
    .where(and(eq(mealMenuItems.id, id), eq(mealMenuItems.userId, locals.user.id)));

  return json({ ok: true });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing item id', 400);

  await locals.db
    .delete(mealMenuItems)
    .where(and(eq(mealMenuItems.id, id), eq(mealMenuItems.userId, locals.user.id)));

  return json({ ok: true });
};
