import type { APIRoute } from 'astro';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { recipes } from '../../../../db/schema';
import { classifyAisle, safeJsonParse } from '../../../../lib/food';
import { errorJson, json, parseBody } from '../../../../lib/http';
import type { RecipeIngredientDTO } from '../../../../lib/types';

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

const createRecipeSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().max(1500).nullable().optional(),
  photoId: z.string().trim().nullable().optional(),
  category: z
    .enum(['desayuno', 'almuerzo', 'cena', 'snack', 'postre', 'bebida', 'otro'])
    .default('almuerzo'),
  prepMinutes: z.number().int().min(0).max(1440).nullable().optional(),
  cookMinutes: z.number().int().min(0).max(1440).nullable().optional(),
  servings: z.number().int().min(1).max(50).default(2),
  ingredients: z.array(ingredientSchema).max(80).default([]),
  steps: z.array(z.string().trim().min(1).max(2000)).max(60).default([]),
  sourceUrl: z.string().trim().max(500).nullable().optional(),
  isFavorite: z.boolean().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
});

export function toRecipeDto(r: typeof recipes.$inferSelect) {
  return {
    id: r.id,
    userId: r.userId,
    title: r.title,
    description: r.description,
    photoId: r.photoId,
    photoUrl: r.photoId ? `/api/media/${r.photoId}` : null,
    category: r.category,
    prepMinutes: r.prepMinutes,
    cookMinutes: r.cookMinutes,
    servings: r.servings,
    ingredients: safeJsonParse<RecipeIngredientDTO[]>(r.ingredientsJson, []),
    steps: safeJsonParse<string[]>(r.stepsJson, []),
    sourceUrl: r.sourceUrl,
    isFavorite: r.isFavorite,
    tags: safeJsonParse<string[]>(r.tagsJson, []),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const category = url.searchParams.get('category');

  const conditions = [eq(recipes.userId, locals.user.id)];
  if (
    category &&
    ['desayuno', 'almuerzo', 'cena', 'snack', 'postre', 'bebida', 'otro'].includes(category)
  ) {
    conditions.push(eq(recipes.category, category as typeof recipes.$inferSelect.category));
  }

  const rows = await locals.db
    .select()
    .from(recipes)
    .where(and(...conditions))
    .orderBy(desc(recipes.isFavorite), desc(recipes.updatedAt));

  return json({ recipes: rows.map(toRecipeDto) });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, createRecipeSchema);
  if (!parsed.ok) return parsed.response;

  const d = parsed.data;
  const now = new Date().toISOString();
  const normalizedIngredients: RecipeIngredientDTO[] = d.ingredients.map((i) => ({
    name: i.name,
    amount: i.amount,
    unit: i.unit,
    aisle: i.aisle ?? classifyAisle(i.name),
  }));

  const row = {
    id: crypto.randomUUID(),
    userId: locals.user.id,
    title: d.title,
    description: d.description ?? null,
    photoId: d.photoId ?? null,
    category: d.category,
    prepMinutes: d.prepMinutes ?? null,
    cookMinutes: d.cookMinutes ?? null,
    servings: d.servings,
    ingredientsJson: JSON.stringify(normalizedIngredients),
    stepsJson: JSON.stringify(d.steps),
    sourceUrl: d.sourceUrl ?? null,
    isFavorite: Boolean(d.isFavorite),
    tagsJson: JSON.stringify(d.tags),
    createdAt: now,
    updatedAt: now,
  };

  await locals.db.insert(recipes).values(row);
  return json({ recipe: toRecipeDto(row) }, 201);
};
