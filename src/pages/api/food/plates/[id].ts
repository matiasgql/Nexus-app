import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { foodPlates } from '../../../../db/schema';
import { errorJson, json, parseBody } from '../../../../lib/http';

const patchPlateSchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  recipeId: z.string().trim().nullable().optional(),
  photoId: z.string().trim().nullable().optional(),
  mealType: z.enum(['desayuno', 'almuerzo', 'merienda', 'cena', 'snack']).optional(),
  context: z.enum(['casa', 'afuera', 'cafe', 'delivery']).optional(),
  eatenAt: z.string().trim().optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  notes: z.string().max(1000).nullable().optional(),
  isFavorite: z.boolean().optional(),
});

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing plate id', 400);

  const parsed = await parseBody(request, patchPlateSchema);
  if (!parsed.ok) return parsed.response;

  const [existing] = await locals.db
    .select()
    .from(foodPlates)
    .where(and(eq(foodPlates.id, id), eq(foodPlates.userId, locals.user.id)))
    .limit(1);

  if (!existing) return errorJson('Plate not found', 404);

  await locals.db
    .update(foodPlates)
    .set(parsed.data)
    .where(and(eq(foodPlates.id, id), eq(foodPlates.userId, locals.user.id)));

  const merged = { ...existing, ...parsed.data };
  return json({
    plate: {
      ...merged,
      photoUrl: merged.photoId ? `/api/media/${merged.photoId}` : null,
    },
  });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing plate id', 400);

  await locals.db
    .delete(foodPlates)
    .where(and(eq(foodPlates.id, id), eq(foodPlates.userId, locals.user.id)));

  return json({ ok: true });
};
