import type { APIRoute } from 'astro';
import { and, desc, eq, like } from 'drizzle-orm';
import { z } from 'zod';
import { foodPlates } from '../../../../db/schema';
import { todayIsoDate } from '../../../../lib/dates';
import { errorJson, json, parseBody } from '../../../../lib/http';

const createPlateSchema = z.object({
  title: z.string().trim().min(1).max(140),
  recipeId: z.string().trim().nullable().optional(),
  photoId: z.string().trim().nullable().optional(),
  mealType: z
    .enum(['desayuno', 'almuerzo', 'merienda', 'cena', 'snack'])
    .default('almuerzo'),
  context: z.enum(['casa', 'afuera', 'cafe', 'delivery']).default('casa'),
  eatenAt: z.string().trim().optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  notes: z.string().max(1000).nullable().optional(),
  isFavorite: z.boolean().optional(),
  tzOffset: z.number().int().optional(),
});

function toPlateDto(p: typeof foodPlates.$inferSelect) {
  return {
    ...p,
    photoUrl: p.photoId ? `/api/media/${p.photoId}` : null,
  };
}

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const month = url.searchParams.get('month');
  const date = url.searchParams.get('date');

  const conditions = [eq(foodPlates.userId, locals.user.id)];
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    conditions.push(eq(foodPlates.date, date));
  } else if (month && /^\d{4}-\d{2}$/.test(month)) {
    conditions.push(like(foodPlates.date, `${month}-%`));
  }

  const rows = await locals.db
    .select()
    .from(foodPlates)
    .where(and(...conditions))
    .orderBy(desc(foodPlates.date), desc(foodPlates.eatenAt))
    .limit(200);

  return json({ plates: rows.map(toPlateDto) });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, createPlateSchema);
  if (!parsed.ok) return parsed.response;

  const d = parsed.data;
  const now = new Date().toISOString();
  const date = d.date ?? todayIsoDate(d.tzOffset);
  const row = {
    id: crypto.randomUUID(),
    userId: locals.user.id,
    title: d.title,
    recipeId: d.recipeId ?? null,
    photoId: d.photoId ?? null,
    mealType: d.mealType,
    context: d.context,
    eatenAt: d.eatenAt || now,
    date,
    notes: d.notes ?? null,
    isFavorite: Boolean(d.isFavorite),
    createdAt: now,
  };

  await locals.db.insert(foodPlates).values(row);
  return json({ plate: toPlateDto(row) }, 201);
};
