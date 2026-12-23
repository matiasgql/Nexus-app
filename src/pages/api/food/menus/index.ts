import type { APIRoute } from 'astro';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { mealMenuItems, mealMenus } from '../../../../db/schema';
import { errorJson, json, parseBody } from '../../../../lib/http';

const createMenuSchema = z.object({
  name: z.string().trim().min(1).max(100),
  type: z.enum(['weekly', 'event']).default('weekly'),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
});

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const userId = locals.user.id;

  let menus = await locals.db
    .select()
    .from(mealMenus)
    .where(and(eq(mealMenus.userId, userId), eq(mealMenus.archived, false)))
    .orderBy(desc(mealMenus.createdAt));

  if (menus.length === 0) {
    const defaultMenu = {
      id: crypto.randomUUID(),
      userId,
      name: 'Semana actual',
      type: 'weekly' as const,
      startDate: null,
      archived: false,
      createdAt: new Date().toISOString(),
    };
    await locals.db.insert(mealMenus).values(defaultMenu);
    menus = [defaultMenu];
  }

  const items = await locals.db
    .select()
    .from(mealMenuItems)
    .where(eq(mealMenuItems.userId, userId))
    .orderBy(asc(mealMenuItems.position));

  const byMenu = new Map<string, (typeof items)[number][]>();
  for (const it of items) {
    const arr = byMenu.get(it.menuId) ?? [];
    arr.push(it);
    byMenu.set(it.menuId, arr);
  }

  return json({
    menus: menus.map((m) => ({
      ...m,
      items: byMenu.get(m.id) ?? [],
    })),
  });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, createMenuSchema);
  if (!parsed.ok) return parsed.response;

  const row = {
    id: crypto.randomUUID(),
    userId: locals.user.id,
    name: parsed.data.name,
    type: parsed.data.type,
    startDate: parsed.data.startDate ?? null,
    archived: false,
    createdAt: new Date().toISOString(),
  };

  await locals.db.insert(mealMenus).values(row);
  return json({ menu: { ...row, items: [] } }, 201);
};
