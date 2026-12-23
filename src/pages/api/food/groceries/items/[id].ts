import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { groceryItems } from '../../../../../db/schema';
import { errorJson, json, parseBody } from '../../../../../lib/http';

const patchItemSchema = z.object({
  name: z.string().trim().min(1).max(140).optional(),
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
  checked: z.boolean().optional(),
});

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing item id', 400);

  const parsed = await parseBody(request, patchItemSchema);
  if (!parsed.ok) return parsed.response;

  await locals.db
    .update(groceryItems)
    .set(parsed.data)
    .where(and(eq(groceryItems.id, id), eq(groceryItems.userId, locals.user.id)));

  return json({ ok: true });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing item id', 400);

  await locals.db
    .delete(groceryItems)
    .where(and(eq(groceryItems.id, id), eq(groceryItems.userId, locals.user.id)));

  return json({ ok: true });
};
