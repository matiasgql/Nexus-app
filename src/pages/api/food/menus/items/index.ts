import type { APIRoute } from 'astro';
import { z } from 'zod';
import { mealMenuItems } from '../../../../../db/schema';
import { errorJson, json, parseBody } from '../../../../../lib/http';

const createItemSchema = z.object({
  menuId: z.string().trim().min(1),
  dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  mealSlot: z
    .enum(['desayuno', 'almuerzo', 'merienda', 'cena', 'otro'])
    .default('almuerzo'),
  recipeId: z.string().trim().nullable().optional(),
  customTitle: z.string().trim().min(1).max(160),
  servings: z.number().int().min(1).max(50).default(2),
  position: z.number().int().default(0),
});

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, createItemSchema);
  if (!parsed.ok) return parsed.response;

  const d = parsed.data;
  const row = {
    id: crypto.randomUUID(),
    menuId: d.menuId,
    userId: locals.user.id,
    dayOfWeek: d.dayOfWeek ?? null,
    date: d.date ?? null,
    mealSlot: d.mealSlot,
    recipeId: d.recipeId ?? null,
    customTitle: d.customTitle,
    servings: d.servings,
    done: false,
    position: d.position,
  };

  await locals.db.insert(mealMenuItems).values(row);
  return json({ item: row }, 201);
};
