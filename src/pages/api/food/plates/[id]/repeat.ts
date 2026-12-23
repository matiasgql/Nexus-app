import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { foodPlates } from '../../../../../db/schema';
import { todayIsoDate } from '../../../../../lib/dates';
import { errorJson, json } from '../../../../../lib/http';

export const POST: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing plate id', 400);

  const body = (await request.json().catch(() => ({}))) as { tzOffset?: number };

  const [existing] = await locals.db
    .select()
    .from(foodPlates)
    .where(and(eq(foodPlates.id, id), eq(foodPlates.userId, locals.user.id)))
    .limit(1);

  if (!existing) return errorJson('Plate not found', 404);

  const now = new Date().toISOString();
  const date = todayIsoDate(typeof body.tzOffset === 'number' ? body.tzOffset : undefined);

  const row = {
    id: crypto.randomUUID(),
    userId: locals.user.id,
    title: existing.title,
    recipeId: existing.recipeId,
    photoId: existing.photoId,
    mealType: existing.mealType,
    context: existing.context,
    eatenAt: now,
    date,
    notes: existing.notes,
    isFavorite: existing.isFavorite,
    createdAt: now,
  };

  await locals.db.insert(foodPlates).values(row);
  return json(
    {
      plate: {
        ...row,
        photoUrl: row.photoId ? `/api/media/${row.photoId}` : null,
      },
    },
    201
  );
};
