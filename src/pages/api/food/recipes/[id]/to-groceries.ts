import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { groceryItems, groceryLists, recipes } from '../../../../../db/schema';
import { classifyAisle, safeJsonParse, scaleAmount } from '../../../../../lib/food';
import { errorJson, json, parseBody } from '../../../../../lib/http';
import type { RecipeIngredientDTO } from '../../../../../lib/types';

const bodySchema = z.object({
  listId: z.string().trim().optional(),
  servings: z.number().int().min(1).max(50).optional(),
});

export const POST: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing recipe id', 400);

  const parsed = await parseBody(request, bodySchema);
  const opts = parsed.ok ? parsed.data : {};

  const [recipe] = await locals.db
    .select()
    .from(recipes)
    .where(and(eq(recipes.id, id), eq(recipes.userId, locals.user.id)))
    .limit(1);

  if (!recipe) return errorJson('Recipe not found', 404);

  let targetListId = opts.listId;
  if (!targetListId) {
    const existingLists = await locals.db
      .select({ id: groceryLists.id })
      .from(groceryLists)
      .where(and(eq(groceryLists.userId, locals.user.id), eq(groceryLists.archived, false)))
      .limit(1);
    if (existingLists.length > 0) {
      targetListId = existingLists[0].id;
    } else {
      targetListId = crypto.randomUUID();
      await locals.db.insert(groceryLists).values({
        id: targetListId,
        userId: locals.user.id,
        name: 'Supermercado',
        archived: false,
        createdAt: new Date().toISOString(),
      });
    }
  }

  const ingredients = safeJsonParse<RecipeIngredientDTO[]>(recipe.ingredientsJson, []);
  if (ingredients.length === 0) {
    return json({ ok: true, added: 0, listId: targetListId });
  }

  const existingItems = await locals.db
    .select({ id: groceryItems.id, name: groceryItems.name, checked: groceryItems.checked })
    .from(groceryItems)
    .where(and(eq(groceryItems.listId, targetListId), eq(groceryItems.userId, locals.user.id)));

  const existingNames = new Set(
    existingItems.filter((x) => !x.checked).map((x) => x.name.trim().toLowerCase())
  );

  const ratio = opts.servings && recipe.servings > 0 ? opts.servings / recipe.servings : 1;
  const now = new Date().toISOString();

  const inserts = ingredients
    .filter((ing) => !existingNames.has(ing.name.trim().toLowerCase()))
    .map((ing) => {
      const scaled = scaleAmount(ing.amount, ratio);
      const qty = [scaled, ing.unit].filter(Boolean).join(' ').trim() || null;
      return locals.db.insert(groceryItems).values({
        id: crypto.randomUUID(),
        listId: targetListId!,
        userId: locals.user!.id,
        name: ing.name.trim(),
        quantity: qty,
        aisle: ing.aisle || classifyAisle(ing.name),
        checked: false,
        sourceRecipeId: recipe.id,
        createdAt: now,
      });
    });

  if (inserts.length > 0) {
    await locals.db.batch(inserts as unknown as [typeof inserts[0], ...typeof inserts]);
  }

  return json({ ok: true, added: inserts.length, listId: targetListId });
};
