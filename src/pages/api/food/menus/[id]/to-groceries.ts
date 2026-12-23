import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { groceryItems, groceryLists, mealMenuItems, recipes } from '../../../../../db/schema';
import { classifyAisle, safeJsonParse, scaleAmount } from '../../../../../lib/food';
import { errorJson, json, parseBody } from '../../../../../lib/http';
import type { RecipeIngredientDTO } from '../../../../../lib/types';

const bodySchema = z.object({
  listId: z.string().trim().optional(),
});

export const POST: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const menuId = params.id;
  if (!menuId) return errorJson('Missing menu id', 400);

  const parsed = await parseBody(request, bodySchema);
  const opts = parsed.ok ? parsed.data : {};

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

  const [menuItems, userRecipes, existingGrocery] = await Promise.all([
    locals.db
      .select()
      .from(mealMenuItems)
      .where(and(eq(mealMenuItems.menuId, menuId), eq(mealMenuItems.userId, locals.user.id))),
    locals.db.select().from(recipes).where(eq(recipes.userId, locals.user.id)),
    locals.db
      .select({ name: groceryItems.name, checked: groceryItems.checked })
      .from(groceryItems)
      .where(and(eq(groceryItems.listId, targetListId), eq(groceryItems.userId, locals.user.id))),
  ]);

  const recipeMap = new Map(userRecipes.map((r) => [r.id, r]));
  const seenNames = new Set(
    existingGrocery.filter((x) => !x.checked).map((x) => x.name.trim().toLowerCase())
  );

  const now = new Date().toISOString();
  const toInsert: (typeof groceryItems.$inferInsert)[] = [];

  for (const item of menuItems) {
    if (!item.recipeId) continue;
    const recipe = recipeMap.get(item.recipeId);
    if (!recipe) continue;
    const ratio = recipe.servings > 0 ? item.servings / recipe.servings : 1;
    const ingredients = safeJsonParse<RecipeIngredientDTO[]>(recipe.ingredientsJson, []);

    for (const ing of ingredients) {
      const key = ing.name.trim().toLowerCase();
      if (!key || seenNames.has(key)) continue;
      seenNames.add(key);
      const scaled = scaleAmount(ing.amount, ratio);
      const qty = [scaled, ing.unit].filter(Boolean).join(' ').trim() || null;
      toInsert.push({
        id: crypto.randomUUID(),
        listId: targetListId,
        userId: locals.user.id,
        name: ing.name.trim(),
        quantity: qty,
        aisle: ing.aisle || classifyAisle(ing.name),
        checked: false,
        sourceRecipeId: recipe.id,
        createdAt: now,
      });
    }
  }

  if (toInsert.length > 0) {
    const stmts = toInsert.map((row) => locals.db.insert(groceryItems).values(row));
    await locals.db.batch(stmts as unknown as [typeof stmts[0], ...typeof stmts]);
  }

  return json({ ok: true, added: toInsert.length, listId: targetListId });
};
