import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { recipes } from '../../../../db/schema';
import { classifyAisle } from '../../../../lib/food';
import { errorJson, json, parseBody } from '../../../../lib/http';
import type { RecipeIngredientDTO } from '../../../../lib/types';
import { toRecipeDto } from './index';

const ingredientSchema = z.object({
  name: z.string().trim().min(1).max(160),
  amount: z.string().trim().max(32).optional(),
  unit: z.string().trim().max(32).optional(),
  aisle: z
    .enum([
      'verduleria',
      'carniceria',
      'lacteos',
      'almacen',
      'panaderia',
      'congelados',
      'bebidas',
      'limpieza',
      'otros',
    ])
    .optional(),
});

const patchRecipeSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().max(1500).nullable().optional(),
  photoId: z.string().trim().nullable().optional(),
  category: z
    .enum(['desayuno', 'almuerzo', 'cena', 'snack', 'postre', 'bebida', 'otro'])
    .optional(),
  prepMinutes: z.number().int().min(0).max(1440).nullable().optional(),
  cookMinutes: z.number().int().min(0).max(1440).nullable().optional(),
  servings: z.number().int().min(1).max(50).optional(),
  ingredients: z.array(ingredientSchema).max(80).optional(),
  steps: z.array(z.string().trim().min(1).max(2000)).max(60).optional(),
  sourceUrl: z.string().trim().max(500).nullable().optional(),
  isFavorite: z.boolean().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(15).optional(),
});

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing recipe id', 400);

  const parsed = await parseBody(request, patchRecipeSchema);
  if (!parsed.ok) return parsed.response;

  const [existing] = await locals.db
    .select()
    .from(recipes)
    .where(and(eq(recipes.id, id), eq(recipes.userId, locals.user.id)))
    .limit(1);

  if (!existing) return errorJson('Recipe not found', 404);

  const d = parsed.data;
  const now = new Date().toISOString();
  const updates: Record<string, unknown> = { updatedAt: now };

  if (d.title !== undefined) updates.title = d.title;
  if (d.description !== undefined) updates.description = d.description;
  if (d.photoId !== undefined) updates.photoId = d.photoId;
  if (d.category !== undefined) updates.category = d.category;
  if (d.prepMinutes !== undefined) updates.prepMinutes = d.prepMinutes;
  if (d.cookMinutes !== undefined) updates.cookMinutes = d.cookMinutes;
  if (d.servings !== undefined) updates.servings = d.servings;
  if (d.sourceUrl !== undefined) updates.sourceUrl = d.sourceUrl;
  if (d.isFavorite !== undefined) updates.isFavorite = d.isFavorite;
  if (d.ingredients !== undefined) {
    const normalized: RecipeIngredientDTO[] = d.ingredients.map((i) => ({
      name: i.name,
      amount: i.amount,
      unit: i.unit,
      aisle: i.aisle ?? classifyAisle(i.name),
    }));
    updates.ingredientsJson = JSON.stringify(normalized);
  }
  if (d.steps !== undefined) updates.stepsJson = JSON.stringify(d.steps);
  if (d.tags !== undefined) updates.tagsJson = JSON.stringify(d.tags);

  await locals.db
    .update(recipes)
    .set(updates)
    .where(and(eq(recipes.id, id), eq(recipes.userId, locals.user.id)));

  const merged = { ...existing, ...updates } as typeof recipes.$inferSelect;
  return json({ recipe: toRecipeDto(merged) });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing recipe id', 400);

  await locals.db
    .delete(recipes)
    .where(and(eq(recipes.id, id), eq(recipes.userId, locals.user.id)));

  return json({ ok: true });
};
