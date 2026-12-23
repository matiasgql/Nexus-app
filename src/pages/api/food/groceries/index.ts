import type { APIRoute } from 'astro';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { groceryItems, groceryLists } from '../../../../db/schema';
import { classifyAisle } from '../../../../lib/food';
import { errorJson, json, parseBody } from '../../../../lib/http';

const postSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create_list'),
    name: z.string().trim().min(1).max(80),
  }),
  z.object({
    action: z.literal('delete_list'),
    listId: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal('add_item'),
    listId: z.string().trim().optional(),
    name: z.string().trim().min(1).max(140),
    quantity: z.string().trim().max(40).nullable().optional(),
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
  }),
  z.object({
    action: z.literal('clear_checked'),
    listId: z.string().trim().min(1),
  }),
]);

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const userId = locals.user.id;

  let lists = await locals.db
    .select()
    .from(groceryLists)
    .where(and(eq(groceryLists.userId, userId), eq(groceryLists.archived, false)))
    .orderBy(desc(groceryLists.createdAt));

  if (lists.length === 0) {
    const defList = {
      id: crypto.randomUUID(),
      userId,
      name: 'Supermercado',
      archived: false,
      createdAt: new Date().toISOString(),
    };
    await locals.db.insert(groceryLists).values(defList);
    lists = [defList];
  }

  const items = await locals.db
    .select()
    .from(groceryItems)
    .where(eq(groceryItems.userId, userId))
    .orderBy(asc(groceryItems.checked), asc(groceryItems.createdAt));

  const byList = new Map<string, (typeof items)[number][]>();
  for (const it of items) {
    const arr = byList.get(it.listId) ?? [];
    arr.push(it);
    byList.set(it.listId, arr);
  }

  return json({
    lists: lists.map((l) => ({
      ...l,
      items: byList.get(l.id) ?? [],
    })),
  });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, postSchema);
  if (!parsed.ok) return parsed.response;

  const d = parsed.data;
  const userId = locals.user.id;
  const now = new Date().toISOString();

  if (d.action === 'create_list') {
    const row = {
      id: crypto.randomUUID(),
      userId,
      name: d.name,
      archived: false,
      createdAt: now,
    };
    await locals.db.insert(groceryLists).values(row);
    return json({ list: { ...row, items: [] } }, 201);
  }

  if (d.action === 'delete_list') {
    await locals.db
      .delete(groceryLists)
      .where(and(eq(groceryLists.id, d.listId), eq(groceryLists.userId, userId)));
    return json({ ok: true });
  }

  if (d.action === 'clear_checked') {
    await locals.db
      .delete(groceryItems)
      .where(
        and(
          eq(groceryItems.listId, d.listId),
          eq(groceryItems.userId, userId),
          eq(groceryItems.checked, true)
        )
      );
    return json({ ok: true });
  }

  // add_item
  let targetListId = d.listId;
  if (!targetListId) {
    const existingLists = await locals.db
      .select({ id: groceryLists.id })
      .from(groceryLists)
      .where(and(eq(groceryLists.userId, userId), eq(groceryLists.archived, false)))
      .limit(1);
    if (existingLists.length > 0) {
      targetListId = existingLists[0].id;
    } else {
      targetListId = crypto.randomUUID();
      await locals.db.insert(groceryLists).values({
        id: targetListId,
        userId,
        name: 'Supermercado',
        archived: false,
        createdAt: now,
      });
    }
  }

  const itemRow = {
    id: crypto.randomUUID(),
    listId: targetListId,
    userId,
    name: d.name,
    quantity: d.quantity ?? null,
    aisle: d.aisle ?? classifyAisle(d.name),
    checked: false,
    sourceRecipeId: null,
    createdAt: now,
  };
  await locals.db.insert(groceryItems).values(itemRow);
  return json({ item: itemRow }, 201);
};
